//! 分析ジョブの処理（spec/learning-record-and-analysis/ai-jobs.md「分析セッション」、
//! spec/learning-record-and-analysis/flow.md）。ジョブを実行する仕組み（[`crate::jobs::executor`]）に差し込む。
//!
//! 0. 現在の `analysis.md` を解析でき、`last_job_id` がこのジョブの `job_id` と同じなら、既に保存し終えているので、
//!    何もせずに成功として終える（ADR 0307）。
//! 1. ジョブの `record_id` の学習記録を、`records/` の解析できた学習記録から探す。無いか、解析できないときは、
//!    `other` の失敗にする。
//! 2. 現在の `analysis.md` を読む。無いときと、解析できないときは、テンプレートを現在の分析ファイルとして使い
//!    （ADR 0297）、`previous_level` を `null` にする。
//! 3. 解析できた全記録（今回の記録を含む）から、集計結果を計算する（[`super::aggregate`]）。
//! 4. 分析セッションの入力を組み立てる（[`super::input`]）。
//! 5. `settings.json` の `models.background` のモデルと、300 秒の制限時間で `claude -p` を呼ぶ。
//! 6. 出力を確かめて補正する（[`super::output`]）。通らなければ、`invalid_output` の失敗にする（再実行される）。
//!    このときは、`analysis/` を変えない。
//! 7. 補正した AI の出力に、保存する日の日付で計算した集計結果を合わせて分析ファイルを組み立て、旧版を `history/`
//!    に退避して保存する（[`super::history`]）。`updated_at` は保存する時刻。
//!
//! 時刻（今日の日付と `updated_at`、退避の名前の日時）は、ジョブを実行する仕組みの時計（[`now`]）から得る。

use std::path::PathBuf;
use std::time::Duration;

use chrono::{DateTime, FixedOffset, SecondsFormat};
use tauri::{AppHandle, Runtime};

use super::aggregate::aggregate;
use super::input::{AnalysisInput, read_analysis_prompt, render_analysis_input};
use super::output::{assemble_analysis, validate_analysis_output};
use super::{LoadedAnalysis, read_analysis, render_analysis, save_analysis_at};
use crate::chat::PromptDir;
use crate::claude::{ClaudeCall, ClaudeEnv, ClaudeOutcome, ClaudeRequest};
use crate::content::ContentDir;
use crate::jobs::executor::{JobContext, JobHandler, JobOutcome, now};
use crate::jobs::{Job, JobFailure};
use crate::records::job::{Halt, state};
use crate::records::list_records;
use crate::records::templates::{ANALYSIS_TEMPLATE, TemplateDir};
use crate::storage::AppDataDir;

/// 分析セッションの 1 回の呼び出しの制限時間（spec/claude-integration/invocation.md「制限時間」）。
pub const ANALYSIS_TIME_LIMIT: Duration = Duration::from_secs(300);

/// 分析セッションで `--system-prompt` に渡す、既定のシステムプロンプトに代わる文
/// （spec/claude-integration/invocation.md）。分析の書き方は、標準入力で渡す指示文（`prompts/analysis.md`）に書く。
pub const ANALYSIS_SYSTEM_PROMPT: &str = "あなたは Rust 学習アプリ「Progrust」の学習分析係です。\
     ツールは使えません。入力の指示文に従い、frontmatter（---）から始まる Markdown の分析だけを出力してください。";

/// 分析ジョブの処理。
#[derive(Debug, Clone)]
pub struct AnalysisJobHandler {
    time_limit: Duration,
    work_dir_parent: PathBuf,
}

impl Default for AnalysisJobHandler {
    /// 制限時間を 300 秒にし、呼び出しごとの作業ディレクトリを OS の一時ディレクトリの中に作る。
    fn default() -> Self {
        Self::new(ANALYSIS_TIME_LIMIT, std::env::temp_dir())
    }
}

impl AnalysisJobHandler {
    /// 1 回の呼び出しの制限時間を `time_limit` にし、呼び出しごとの作業ディレクトリを `work_dir_parent` の中に作る。
    pub fn new(time_limit: Duration, work_dir_parent: PathBuf) -> Self {
        Self {
            time_limit,
            work_dir_parent,
        }
    }

    /// 1 回の呼び出しの制限時間。
    pub fn time_limit(&self) -> Duration {
        self.time_limit
    }
}

impl<R: Runtime> JobHandler<R> for AnalysisJobHandler {
    fn run(&self, app: &AppHandle<R>, job: &Job, context: &JobContext) -> JobOutcome {
        match self.update_analysis(app, job, context) {
            Ok(()) => JobOutcome::Done,
            Err(Halt::Failed(failure)) => JobOutcome::Failed(failure),
            Err(Halt::Stopped) => JobOutcome::Stopped,
        }
    }
}

/// 分析ファイルの `updated_at` の書き方（秒まで、時差付き）。
fn timestamp(at: &DateTime<FixedOffset>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Secs, false)
}

impl AnalysisJobHandler {
    /// 分析ファイルを更新する。
    fn update_analysis<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        job: &Job,
        context: &JobContext,
    ) -> Result<(), Halt> {
        let record_id = job
            .record_id
            .as_deref()
            .ok_or_else(|| JobFailure::other("分析ジョブに学習記録の ID がありません。"))?;
        let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;
        let content = state::<R, ContentDir>(app, "教材")?;
        let prompts = state::<R, PromptDir>(app, "指示文")?;
        let templates = state::<R, TemplateDir>(app, "分析のテンプレート")?;

        // 前の実行が、分析ファイルを保存した後、ジョブを終える前に止まったときは、もう一度分析しない（ADR 0307）。
        let loaded = read_analysis(&data_dir)
            .map_err(|error| JobFailure::other(format!("分析ファイルを読めません: {error}")))?;
        if let LoadedAnalysis::Readable(analysis) = &loaded
            && analysis.app.last_job_id.as_deref() == Some(job.job_id.as_str())
        {
            return Ok(());
        }

        let elements = content
            .elements()
            .map_err(|error| JobFailure::other(format!("要素マスタを読めません: {error}")))?;
        let records: Vec<_> = list_records(&data_dir, &elements)
            .map_err(|error| JobFailure::other(format!("学習記録を読めません: {error}")))?
            .records
            .into_iter()
            .map(|listed| listed.record)
            .collect();
        let record = records
            .iter()
            .find(|record| record.app.record_id == record_id)
            .ok_or_else(|| {
                JobFailure::other(format!("学習記録 {record_id} が無いか、解析できません。"))
            })?;

        let template = templates.read(ANALYSIS_TEMPLATE).map_err(|error| {
            JobFailure::other(format!("分析のテンプレートを読めません: {error}"))
        })?;
        let (current_analysis, previous_levels) = match loaded {
            LoadedAnalysis::Readable(analysis) => {
                let levels = analysis
                    .elements
                    .iter()
                    .map(|(id, state)| (id.clone(), state.level))
                    .collect();
                (render_analysis(&analysis), levels)
            }
            LoadedAnalysis::Missing | LoadedAnalysis::Unreadable(_) => {
                (template.clone(), Default::default())
            }
        };

        let today = now(app).date_naive();
        let aggregation = aggregate(&records, &previous_levels, today);
        let prompt = read_analysis_prompt(prompts.root()).map_err(|error| {
            JobFailure::other(format!("分析セッションの入力を作れません: {error}"))
        })?;
        let input = render_analysis_input(
            &prompt,
            &AnalysisInput {
                analysis_template: &template,
                current_analysis: &current_analysis,
                records: &[record],
                aggregation: &aggregation,
                elements: &elements,
                today,
            },
        )
        .map_err(|error| JobFailure::other(format!("分析セッションの入力を作れません: {error}")))?;
        let model = data_dir
            .read_settings()
            .map_err(|error| JobFailure::other(format!("設定を読めません: {error}")))?
            .models
            .background;

        let call = ClaudeCall::new(ClaudeRequest {
            claude: context.claude().path.clone(),
            env: ClaudeEnv::from_process(),
            model,
            system_prompt: ANALYSIS_SYSTEM_PROMPT.into(),
            prompt: input,
            time_limit: self.time_limit,
            work_dir_parent: self.work_dir_parent.clone(),
        });
        let text = match context.run_claude(call) {
            ClaudeOutcome::Completed { text } => text,
            ClaudeOutcome::Failed(error) => return Err(Halt::Failed(error.into())),
            ClaudeOutcome::Cancelled => return Err(Halt::Stopped),
        };
        let output = validate_analysis_output(&text, &aggregation, &elements)
            .map_err(JobFailure::invalid_output)?;

        // `review_due` と `last_4_weeks` は、保存する日の日付で計算する（analysis-file.md「推移と時間軸」）。
        let saved_at = now(app);
        let saved_on = saved_at.date_naive();
        let final_aggregation = if saved_on == today {
            aggregation
        } else {
            aggregate(&records, &previous_levels, saved_on)
        };
        let analysis = assemble_analysis(
            &final_aggregation,
            output,
            timestamp(&saved_at),
            &job.job_id,
            saved_on,
        );
        save_analysis_at(&data_dir, &analysis, saved_at.naive_local())
            .map_err(|error| JobFailure::other(format!("分析ファイルを保存できません: {error}")))?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 分析セッションの制限時間は 300 秒（spec/claude-integration/invocation.md「制限時間」）。
    #[test]
    fn the_time_limit_is_300_seconds() {
        assert_eq!(ANALYSIS_TIME_LIMIT, Duration::from_secs(300));
        assert_eq!(
            AnalysisJobHandler::default().time_limit(),
            ANALYSIS_TIME_LIMIT
        );
    }

    #[test]
    fn the_system_prompt_is_not_empty() {
        assert!(!ANALYSIS_SYSTEM_PROMPT.trim().is_empty());
    }
}
