//! 記録ジョブの処理（spec/learning-record-and-analysis/ai-jobs.md「記録セッション」、
//! spec/learning-record-and-analysis/flow.md）。ジョブを実行する仕組み（[`crate::jobs::executor`]）に差し込む。
//!
//! 1. 試行ログを読む。無いか読めないときは、`other` の失敗にする。
//! 2. 試行ログとレッスンの定義から、アプリ管理フィールドと `record_id` を計算する（[`super::app_fields`]）。
//!    レッスンの定義は、レッスンなら教材の、生成問題（`gen-{generation_id}`）なら学習者データの
//!    `generated/{generation_id}/` の `lesson.json` から読む。
//! 3. 記録セッションの入力を組み立てる（[`super::record_input`]）。
//! 4. `settings.json` の `models.background` のモデルと、300 秒の制限時間で `claude -p` を呼ぶ。
//! 5. 出力を確かめる（[`super::output`]）。通らなければ、`invalid_output` の失敗にする（再実行される）。
//! 6. AI 管理フィールドと本文に、2 で計算したアプリ管理フィールドを合わせて、`records/{record_id}.md` に保存する。
//! 7. その学習記録の分析ジョブを登録する。
//!
//! 再実行のときに、同じ試行セッションの学習記録が `records/` に既にあれば（前の実行が、保存した後、ジョブを `done` に
//! する前に止まったとき）、`claude` を呼ばずに、その学習記録を使って 7 から行う。1 つの試行セッションに、学習記録を
//! 2 つ作らない（spec/learning-record-and-analysis/record-file.md「1 セッションにつき 1 ファイル」。ADR 0303）。

use std::path::PathBuf;
use std::time::Duration;

use tauri::{AppHandle, Manager, Runtime};

use super::app_fields::{LessonDefinition, compute_app_fields};
use super::output::validate_record_output;
use super::record_input::build_record_input;
use super::templates::TemplateDir;
use super::{RECORDS_DIR, Record, list_records, write_record};
use crate::chat::PromptDir;
use crate::claude::{ClaudeCall, ClaudeEnv, ClaudeOutcome, ClaudeRequest};
use crate::content::{ContentDir, lesson_source};
use crate::jobs::executor::{JobContext, JobHandler, JobOutcome, NewJob, register_job};
use crate::jobs::{Job, JobFailure, JobType};
use crate::storage::AppDataDir;

/// 記録セッションの 1 回の呼び出しの制限時間（spec/claude-integration/invocation.md「制限時間」）。
pub const RECORD_TIME_LIMIT: Duration = Duration::from_secs(300);

/// 記録セッションで `--system-prompt` に渡す、既定のシステムプロンプトに代わる文
/// （spec/claude-integration/invocation.md）。記録の書き方は、標準入力で渡す指示文（`prompts/record.md`）に書く。
pub const RECORD_SYSTEM_PROMPT: &str = "あなたは Rust 学習アプリ「Progrust」の学習記録係です。\
     ツールは使えません。入力の指示文に従い、frontmatter（---）から始まる Markdown の学習記録だけを出力してください。";

/// 記録ジョブの処理。
#[derive(Debug, Clone)]
pub struct RecordJobHandler {
    time_limit: Duration,
    work_dir_parent: PathBuf,
}

impl Default for RecordJobHandler {
    /// 制限時間を 300 秒にし、呼び出しごとの作業ディレクトリを OS の一時ディレクトリの中に作る。
    fn default() -> Self {
        Self::new(RECORD_TIME_LIMIT, std::env::temp_dir())
    }
}

impl RecordJobHandler {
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

/// 処理を途中でやめた理由。
pub(crate) enum Halt {
    Failed(JobFailure),
    Stopped,
}

impl From<JobFailure> for Halt {
    fn from(failure: JobFailure) -> Self {
        Self::Failed(failure)
    }
}

impl<R: Runtime> JobHandler<R> for RecordJobHandler {
    fn run(&self, app: &AppHandle<R>, job: &Job, context: &JobContext) -> JobOutcome {
        match self.save_record(app, job, context) {
            Ok(record_id) => match register_analysis(app, &record_id) {
                Ok(()) => JobOutcome::Done,
                Err(failure) => JobOutcome::Failed(failure),
            },
            Err(Halt::Failed(failure)) => JobOutcome::Failed(failure),
            Err(Halt::Stopped) => JobOutcome::Stopped,
        }
    }
}

/// アプリの状態に置いたもの。
pub(crate) fn state<'a, R: Runtime, T: Send + Sync + 'static>(
    app: &'a AppHandle<R>,
    name: &str,
) -> Result<tauri::State<'a, T>, JobFailure> {
    app.try_state::<T>()
        .ok_or_else(|| JobFailure::other(format!("{name}を使えません。")))
}

impl RecordJobHandler {
    /// 学習記録を作って保存し、その `record_id` を返す。同じ試行セッションの学習記録が既にあれば、その `record_id` を返す。
    fn save_record<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        job: &Job,
        context: &JobContext,
    ) -> Result<String, Halt> {
        let session_id = job
            .session_id
            .as_deref()
            .ok_or_else(|| JobFailure::other("記録ジョブに試行セッションの ID がありません。"))?;
        let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;
        let content = state::<R, ContentDir>(app, "教材")?;
        let prompts = state::<R, PromptDir>(app, "指示文")?;
        let templates = state::<R, TemplateDir>(app, "学習記録のテンプレート")?;

        let elements = content
            .elements()
            .map_err(|error| JobFailure::other(format!("要素マスタを読めません: {error}")))?;
        let saved = list_records(&data_dir, &elements)
            .map_err(|error| JobFailure::other(format!("学習記録を読めません: {error}")))?;
        if let Some(listed) = saved
            .records
            .iter()
            .find(|listed| listed.record.app.session_id == session_id)
        {
            return Ok(listed.record.app.record_id.clone());
        }

        let log = data_dir
            .read_attempt_log(session_id)
            .map_err(|error| JobFailure::other(format!("試行ログを読めません: {error}")))?
            .ok_or_else(|| {
                JobFailure::other(format!("試行ログ {session_id} が無いか、読めません。"))
            })?;
        // 生成問題（`gen-{generation_id}`）の定義は、学習者データの `generated/{generation_id}/lesson.json` から読む。
        let (lesson, language) = lesson_source(&content, &data_dir, &log.lesson_id)
            .and_then(|source| Ok((source.definition()?, source.language())))
            .map_err(|error| error.to_string())
            .and_then(|(value, language)| Ok((LessonDefinition::from_value(&value)?, language)))
            .map_err(|reason| {
                JobFailure::other(format!("レッスン {} を読めません: {reason}", log.lesson_id))
            })?;
        let file_names = data_dir
            .list_file_names(RECORDS_DIR, ".md")
            .map_err(|error| JobFailure::other(format!("学習記録の一覧を読めません: {error}")))?;
        let app_fields =
            compute_app_fields(&log, &lesson, &file_names).map_err(JobFailure::other)?;
        let input =
            build_record_input(&content, &prompts, &templates, &data_dir, &log, &app_fields)
                .map_err(|error| {
                    JobFailure::other(format!("記録セッションの入力を作れません: {error}"))
                })?;
        let model = data_dir
            .read_settings()
            .map_err(|error| JobFailure::other(format!("設定を読めません: {error}")))?
            .models
            .background;

        let call = ClaudeCall::new(ClaudeRequest {
            claude: context.claude().path.clone(),
            env: ClaudeEnv::from_process(),
            model,
            system_prompt: RECORD_SYSTEM_PROMPT.into(),
            prompt: input,
            time_limit: self.time_limit,
            work_dir_parent: self.work_dir_parent.clone(),
        });
        let text = match context.run_claude(call) {
            ClaudeOutcome::Completed { text } => text,
            ClaudeOutcome::Failed(error) => return Err(Halt::Failed(error.into())),
            ClaudeOutcome::Cancelled => return Err(Halt::Stopped),
        };
        let output = validate_record_output(&text, &elements, language)
            .map_err(JobFailure::invalid_output)?;

        let record = Record {
            app: app_fields,
            ai: output.ai,
            body: output.body,
        };
        // 止めると決めた後は、出力を保存しない（リセットで止めたときなど。spec/screens/settings-screen.md
        // 「リセット操作」）。
        if context.is_stopped() {
            return Err(Halt::Stopped);
        }
        write_record(&data_dir, &record)
            .map_err(|error| JobFailure::other(format!("学習記録を保存できません: {error}")))?;
        Ok(record.app.record_id)
    }
}

/// 学習記録 `record_id` の分析ジョブを登録する。その学習記録の分析ジョブが既にあれば、登録しない（再実行のとき）。
fn register_analysis<R: Runtime>(app: &AppHandle<R>, record_id: &str) -> Result<(), JobFailure> {
    let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;
    let failure = |error: crate::storage::StorageError| {
        JobFailure::other(format!("分析ジョブを登録できません: {error}"))
    };
    let registered = data_dir
        .read_jobs()
        .map_err(failure)?
        .jobs
        .iter()
        .any(|job| {
            job.job_type == JobType::Analysis && job.record_id.as_deref() == Some(record_id)
        });
    if !registered {
        register_job(app, NewJob::Analysis { record_id }).map_err(failure)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 記録セッションの制限時間は 300 秒（spec/claude-integration/invocation.md「制限時間」）。
    #[test]
    fn the_time_limit_is_300_seconds() {
        assert_eq!(RECORD_TIME_LIMIT, Duration::from_secs(300));
        assert_eq!(RecordJobHandler::default().time_limit(), RECORD_TIME_LIMIT);
    }

    #[test]
    fn the_system_prompt_is_not_empty() {
        assert!(!RECORD_SYSTEM_PROMPT.trim().is_empty());
    }
}
