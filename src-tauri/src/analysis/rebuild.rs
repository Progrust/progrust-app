//! 分析の再構築（`rebuild`）のジョブの処理（spec/learning-record-and-analysis/ai-jobs.md「分析の再構築（rebuild）」、
//! ADR 0294）。ジョブを実行する仕組み（[`crate::jobs::executor`]）に差し込む。
//!
//! 0. 現在の `analysis.md` を解析でき、`last_job_id` がこのジョブの `job_id` と同じなら、既に保存し終えているので、
//!    何もせずに成功として終える（ADR 0308）。
//! 1. 再構築する前の `analysis.md` を読み、要素ごとの `level` を覚える（最後の `previous_level` に使う）。無いときと、
//!    解析できないときは、無いとする。
//! 2. `records/` の解析できた学習記録（解析できない記録を除く。manual-edit.md）を、`completed_at` の古い順に並べ、
//!    [`CHUNK_SIZE`] 件ずつのまとまりに分ける。
//! 3. まとまりごとに、古い順に、分析セッションを 1 回呼び（[`super::job`] と同じ入力・検証）、作業用の分析ファイルを
//!    更新する。作業用の分析ファイルはメモリに持ち、`analysis/` に書かない。
//!    - 入力 3 は作業用の分析ファイル（最初のまとまりではテンプレート）。
//!    - 入力 4 は、まとまりの学習記録を古い順にすべて。
//!    - 入力 5 の集計結果は、まとまりの最後の記録までの記録から計算する。`previous_level` は、分析セッションで
//!      「更新前の分析ファイル」に当たる、作業用の分析ファイルの `level` とする（最初のまとまりでは無い。ADR 0308）。
//! 4. すべてのまとまりが通ったら、全記録から、再構築する前の `level` を `previous_level` として、保存する日の日付で
//!    集計し直し、作業用の分析ファイルの AI 管理フィールドと本文に合わせて、`analysis.md` に保存する（旧版は
//!    `history/` に退避される）。`last_job_id` は、この `rebuild` ジョブの `job_id`。
//! 5. 記録が 1 件も無いときは、`claude` を呼ばずに、テンプレートにアプリ管理フィールドを合わせて保存する。
//!
//! どれかのまとまりで失敗したら（出力の検証に失敗したときを含む）、ジョブを失敗にし、`analysis/` を変えない。進み
//! 具合は残さないので、再実行は最初のまとまりからになる。

use std::collections::BTreeMap;
use std::path::PathBuf;
use std::time::Duration;

use tauri::{AppHandle, Runtime};

use super::aggregate::{aggregate, chronological};
use super::job::{
    AnalysisJobHandler, Session, levels, parsed_records, read_current_analysis, timestamp,
};
use super::output::{AnalysisOutput, Level, assemble_analysis};
use super::{Analysis, LoadedAnalysis, parse_analysis, render_analysis, save_analysis_at};
use crate::jobs::executor::{JobContext, JobHandler, JobOutcome, now};
use crate::jobs::{Job, JobFailure};
use crate::records::job::{Halt, state};
use crate::storage::AppDataDir;

/// 1 回の分析セッションに渡す学習記録の件数（まとまりの大きさ）。
pub const CHUNK_SIZE: usize = 10;

/// 再構築のジョブの処理。分析セッションの呼び出しは、分析ジョブの処理と同じものを使う。
#[derive(Debug, Clone, Default)]
pub struct RebuildJobHandler {
    sessions: AnalysisJobHandler,
}

impl RebuildJobHandler {
    /// 1 回の呼び出しの制限時間を `time_limit` にし、呼び出しごとの作業ディレクトリを `work_dir_parent` の中に作る。
    pub fn new(time_limit: Duration, work_dir_parent: PathBuf) -> Self {
        Self {
            sessions: AnalysisJobHandler::new(time_limit, work_dir_parent),
        }
    }

    /// 1 回の呼び出しの制限時間。
    pub fn time_limit(&self) -> Duration {
        self.sessions.time_limit()
    }
}

impl<R: Runtime> JobHandler<R> for RebuildJobHandler {
    fn run(&self, app: &AppHandle<R>, job: &Job, context: &JobContext) -> JobOutcome {
        match self.rebuild(app, job, context) {
            Ok(()) => JobOutcome::Done,
            Err(Halt::Failed(failure)) => JobOutcome::Failed(failure),
            Err(Halt::Stopped) => JobOutcome::Stopped,
        }
    }
}

impl RebuildJobHandler {
    /// 全記録から分析ファイルを作り直す。
    fn rebuild<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        job: &Job,
        context: &JobContext,
    ) -> Result<(), Halt> {
        let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;
        let previous_levels = match read_current_analysis(&data_dir)? {
            // 前の実行が、分析ファイルを保存した後、ジョブを終える前に止まったときは、もう一度作り直さない（ADR 0308）。
            LoadedAnalysis::Readable(analysis)
                if analysis.app.last_job_id.as_deref() == Some(job.job_id.as_str()) =>
            {
                return Ok(());
            }
            LoadedAnalysis::Readable(analysis) => levels(&analysis),
            LoadedAnalysis::Missing | LoadedAnalysis::Unreadable(_) => BTreeMap::new(),
        };
        let session = Session::load(app, &data_dir)?;
        let records = parsed_records(&data_dir, &session.elements)?;
        let sorted = chronological(&records);

        let today = now(app).date_naive();
        let started_at = timestamp(&now(app));
        let mut working: Option<Analysis> = None;
        for (index, chunk) in sorted.chunks(CHUNK_SIZE).enumerate() {
            let through = &sorted[..index * CHUNK_SIZE + chunk.len()];
            let (current_analysis, working_levels) = match &working {
                Some(analysis) => (render_analysis(analysis), levels(analysis)),
                None => (session.template.clone(), BTreeMap::new()),
            };
            let aggregation = aggregate(through.iter().copied(), &working_levels, today);
            let output = self.sessions.analyze(
                context,
                &session,
                &current_analysis,
                chunk,
                &aggregation,
                today,
            )?;
            working = Some(assemble_analysis(
                &aggregation,
                output,
                started_at.clone(),
                &job.job_id,
                today,
            ));
        }

        let output = match working {
            Some(analysis) => ai_output_of(analysis),
            // 記録が 1 件も無い。テンプレートの AI 管理フィールドと本文を使う。
            None => ai_output_of(parse_analysis(&session.template).map_err(|reason| {
                JobFailure::other(format!("分析のテンプレートを解析できません: {reason}"))
            })?),
        };
        // `review_due` と `last_4_weeks` は、保存する日の日付で計算する（analysis-file.md「推移と時間軸」）。
        let saved_at = now(app);
        let saved_on = saved_at.date_naive();
        let final_aggregation = aggregate(sorted.iter().copied(), &previous_levels, saved_on);
        let analysis = assemble_analysis(
            &final_aggregation,
            output,
            timestamp(&saved_at),
            &job.job_id,
            saved_on,
        );
        // 止めると決めた後は、出力を保存しない（リセットで止めたときなど。spec/screens/settings-screen.md
        // 「リセット操作」）。
        if context.is_stopped() {
            return Err(Halt::Stopped);
        }
        save_analysis_at(&data_dir, &analysis, saved_at.naive_local())
            .map_err(|error| JobFailure::other(format!("分析ファイルを保存できません: {error}")))?;
        Ok(())
    }
}

/// 分析ファイルの AI 管理フィールド（要素ごとの `level`・`level_reason`、`focus_recommendation`、
/// `recommended_difficulty`）と本文。最後のまとまりの出力は、集計し直した全記録の集計結果と `base_level` が同じ
/// （`base_level` は記録だけで決まる）なので、補正し直さずに使える。
fn ai_output_of(analysis: Analysis) -> AnalysisOutput {
    AnalysisOutput {
        levels: analysis
            .elements
            .into_iter()
            .map(|(id, state)| {
                (
                    id,
                    Level {
                        level: state.level,
                        level_reason: state.level_reason,
                    },
                )
            })
            .collect(),
        ai: analysis.ai,
        body: analysis.body,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analysis::job::ANALYSIS_TIME_LIMIT;

    /// 1 回の呼び出しの制限時間は、分析セッションと同じ 300 秒（spec/claude-integration/invocation.md「制限時間」）。
    #[test]
    fn the_time_limit_is_that_of_the_analysis_session() {
        assert_eq!(
            RebuildJobHandler::default().time_limit(),
            ANALYSIS_TIME_LIMIT
        );
    }

    /// まとまりは 10 件ずつ（ai-jobs.md「分析の再構築（rebuild）」）。
    #[test]
    fn a_chunk_has_ten_records() {
        assert_eq!(CHUNK_SIZE, 10);
    }
}
