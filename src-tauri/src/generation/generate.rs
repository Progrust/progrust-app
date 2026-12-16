//! generate ジョブの処理（spec/exercise-generation/flow.md、spec/exercise-generation/output-and-validation.md、
//! ADR 0034）。ジョブを実行する仕組み（[`crate::jobs::executor`]）に差し込む。
//!
//! 0. 生成問題の `meta.json` を読み、生成中でなければ、`claude` を呼ばずに終える（[`start_generate_job`]）。
//! 1. `cargo` を確かめる。見つからないときは、`claude` を呼ぶ前に、ふつうの失敗にする（再実行を待つ）。検証の 7・8 で
//!    ビルドできず、`claude` の呼び出しが無駄になるからである。
//! 2. 生成の入力を組み立てる（[`build_generation_input`]。ジョブを実行するたびに作る。ADR 0316）。
//! 3. `settings.json` の `models.background` のモデルと、600 秒の制限時間で `claude -p` を呼ぶ
//!    （[`JobContext::run_claude`]。止められる）。呼び出し自体の失敗は、ふつうの失敗にする（再実行を待つ）。
//! 4. 出力を検証する。1（解析）→ 2〜6 と 9 → 7・8（`validate/` での判定）の順で、前の段階で外れたら、後の段階は
//!    行わない。判定の間も、止める指示（[`JobContext::is_stopped`]）でビルドとテストケースの実行を止める。
//! 5. 検証に通らなければ、修正を依頼する（[`build_fix_input`]。最大 [`MAX_FIXES`] 回）。修正を使い切っても通らなければ、
//!    `invalid_output` の、再実行しない失敗にする（`detail` は、最後の検証の結果）。
//! 6. 検証に通ったら、`lesson.json`・`exercise/` を書き、`meta.json` を `ready` にする
//!    （[`AppDataDir::save_generated_exercise`]）。止めると決めた後は、保存しない（ADR 0312）。
//!
//! - 判定が「初回準備が済んでいない」と「初回準備のやり直しが要る失敗」を返したときは、検証の失敗とせず、修正を依頼せず、
//!   修正の回数にも数えない（spec/exercise-generation/output-and-validation.md「初回準備のやり直しが要る失敗になった
//!   場合」、ADR 0126）。初回準備の状態が `ready` になるまで、ジョブを `running` のまま待ち（初回準備が失敗したときも、
//!   成功するまで待つ）、同じ出力の検証を 1 からやり直す（[`check_with_prepared_crates`]）。待つ間も、止める指示で止まる。
//!   - やり直しが要る失敗では、待つ前に初回準備を始める（spec/exercise-runner/crates-and-workspace.md「初回準備のやり直しが
//!     要る失敗」）。同じ出力の検証で 2 度目に当てはまったら、初回準備を始めてから、再実行しない失敗にする。数えるのは
//!     1 つの出力ごとで、修正した出力は、また 0 から数える（ADR 0324）。
//!   - 済んでいないとき（許可クレートを使う問題の判定を始めないとき）は、ビルドをしていないので、2 度目には数えない
//!     （ADR 0324）。
//! - アプリの側の失敗（教材・指示文・設定を読めない、判定のためにファイルを書けないなど）は、ふつうの失敗にする。
//! - 時刻（`ready_at`）は、ジョブを実行する仕組みの時計（[`now`]）から得る。
//! - 検証の 7・8 の判定（ビルドと実行）の開始と終了は、アプリのログの `runner` の領域に書く（[`judge_logged`]）。

use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use tauri::{AppHandle, Runtime};

use super::id::LESSON_ID_PREFIX;
use super::input::{
    GenerationRulesDir, GenerationSources, ValidationResultItem, build_fix_input,
    build_generation_input, learning_state, render_validation_result,
};
use super::job::{GenerateStart, start_generate_job};
use super::judge::{
    BuildValidation, BuildValidationRequest, STOP_POLL_INTERVAL, judge_generation_output,
    validation_log_result, waits_for_preparation,
};
use super::meta::GenerationMeta;
use super::output::{GenerationOutput, parse_generation_output};
use super::validate::{ValidationContext, validate_generation_output};
use crate::chat::PromptDir;
use crate::claude::{ClaudeCall, ClaudeEnv, ClaudeOutcome, ClaudeRequest};
use crate::commands::error::CommandError;
use crate::content::{ContentDir, Element, Language};
use crate::environment::preparation::restart_crate_preparation;
use crate::environment::{CratesState, Environment};
use crate::jobs::executor::{JobContext, JobHandler, JobOutcome, now};
use crate::jobs::{Job, JobFailure};
use crate::logging::{self, Area, Level};
use crate::records::job::state;
use crate::runner::RunnerDir;
use crate::runner::build::BUILD_TIME_LIMIT;
use crate::runner::judge::CaseLimits;
use crate::runner::log::{finished_line, language_name, started_line};
use crate::runner::project::read_allowed_crates;
use crate::runner::submit::JudgeHooks;
use crate::runner::workspace::WorkspaceDir;
use crate::storage::AppDataDir;

/// 問題生成の 1 回の呼び出しの制限時間（spec/claude-integration/invocation.md「制限時間」）。
pub const GENERATION_TIME_LIMIT: Duration = Duration::from_secs(600);

/// 検証に通らなかったときに、修正を依頼する最大の回数（spec/exercise-generation/output-and-validation.md
/// 「検証に失敗した場合」）。`claude` は、最初の生成と合わせて、最大でこの回数 + 1 回呼ぶ。
pub const MAX_FIXES: usize = 2;

/// 問題生成で `--system-prompt` に渡す、既定のシステムプロンプトに代わる文（spec/claude-integration/invocation.md）。
/// 問題の作り方と出力形式は、標準入力で渡す指示文（`prompts/generate.md`・`prompts/generate-fix.md`）に書く。
pub const GENERATE_SYSTEM_PROMPT: &str = "あなたは Rust 学習アプリ「Progrust」の演習問題の作成係です。\
     ツールは使えません。入力の指示文に従い、JSON オブジェクト 1 つだけを出力してください。";

/// generate ジョブの処理。
#[derive(Debug, Clone)]
pub struct GenerateJobHandler {
    time_limit: Duration,
    work_dir_parent: PathBuf,
}

impl Default for GenerateJobHandler {
    /// 制限時間を 600 秒にし、呼び出しごとの作業ディレクトリを OS の一時ディレクトリの中に作る。
    fn default() -> Self {
        Self::new(GENERATION_TIME_LIMIT, std::env::temp_dir())
    }
}

impl GenerateJobHandler {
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

impl<R: Runtime> JobHandler<R> for GenerateJobHandler {
    fn run(&self, app: &AppHandle<R>, job: &Job, context: &JobContext) -> JobOutcome {
        let data_dir = match state::<R, AppDataDir>(app, "学習者データのディレクトリ")
        {
            Ok(data_dir) => data_dir,
            Err(failure) => return JobOutcome::Failed(failure),
        };
        let meta = match start_generate_job(&data_dir, job) {
            GenerateStart::Generate(meta) => meta,
            GenerateStart::Finish(outcome) => return outcome,
        };
        match self.generate(app, &data_dir, context, &meta) {
            Ok(()) => JobOutcome::Done,
            Err(outcome) => outcome,
        }
    }
}

/// アプリの側の失敗（ふつうの失敗。再実行を待つ）。
fn failed(detail: impl Into<String>) -> JobOutcome {
    JobOutcome::Failed(JobFailure::other(detail))
}

/// 1 つの出力を検証した結果。
enum Checked {
    /// 検証に通った。
    Passed(Box<GenerationOutput>),
    /// 外れた項目がある。
    Failed(Vec<ValidationResultItem>),
}

/// 検証の 2〜6 と 9 に使う、ジョブの中で変わらないもの。
struct ValidationInputs {
    elements: Vec<Element>,
    allowed_crates: Vec<String>,
    module_files_completed: bool,
}

/// 検証の 7・8 の判定に使う、ジョブの中で変わらないもの。初回準備の状態は、判定のたびに `environment` から読む。
struct Judging<'a> {
    /// 生成問題のレッスン ID（`gen-{generation_id}`）。アプリのログに書く。
    lesson_id: String,
    cargo: &'a Path,
    workspace: &'a WorkspaceDir,
    runner: &'a RunnerDir,
    environment: &'a Environment,
}

/// 1 回の検証の結果。初回準備を待つ必要があるときは、検証の結果にしない。
enum Attempt {
    /// 検証を終えた。
    Checked(Checked),
    /// 許可クレートを使う問題で、初回準備が済んでいないので、判定を始めなかった。
    CratesNotReady,
    /// 判定のビルドが、初回準備のやり直しが要る失敗に当てはまった。`prepared.json` の `status` は `failed` にしてある。
    CratesUnavailable,
}

/// 判定の間に、ジョブを止める指示を伝える。
struct StopHooks<'a>(&'a JobContext);

impl JudgeHooks for StopHooks<'_> {
    fn stop_requested(&self) -> bool {
        self.0.is_stopped()
    }
}

impl GenerateJobHandler {
    /// 問題を生成し、検証に通ったら保存する。終えるときの結果（成功以外）を `Err` で返す。
    fn generate<R: Runtime>(
        &self,
        app: &AppHandle<R>,
        data_dir: &AppDataDir,
        context: &JobContext,
        meta: &GenerationMeta,
    ) -> Result<(), JobOutcome> {
        let content = state::<R, ContentDir>(app, "教材").map_err(JobOutcome::Failed)?;
        let prompts = state::<R, PromptDir>(app, "指示文").map_err(JobOutcome::Failed)?;
        let rules =
            state::<R, GenerationRulesDir>(app, "問題生成の文書").map_err(JobOutcome::Failed)?;
        let runner =
            state::<R, RunnerDir>(app, "許可クレートの定義").map_err(JobOutcome::Failed)?;
        let environment = state::<R, Environment>(app, "環境").map_err(JobOutcome::Failed)?;

        let cargo = environment
            .rust_tools()
            .map_err(|error| failed(format!("生成した問題を検証できません: {}", error.message)))?
            .cargo;
        let input = build_generation_input(
            GenerationSources {
                content: &content,
                prompts: &prompts,
                rules: &rules,
                runner: &runner,
                data_dir,
            },
            &meta.settings,
        )
        .map_err(|error| failed(format!("問題生成の入力を作れません: {error}")))?;
        let inputs = validation_inputs(&content, &runner, data_dir)?;
        let model = data_dir
            .read_settings()
            .map_err(|error| failed(format!("設定を読めません: {error}")))?
            .models
            .background;
        let workspace = WorkspaceDir::in_app_data(data_dir);

        let validation = ValidationContext {
            selected_elements: &meta.settings.elements,
            elements: &inputs.elements,
            allowed_crates: &inputs.allowed_crates,
            module_files_completed: inputs.module_files_completed,
        };
        let judging = Judging {
            lesson_id: format!("{LESSON_ID_PREFIX}{}", meta.generation_id),
            cargo: &cargo,
            workspace: &workspace,
            runner: &runner,
            environment: &environment,
        };
        let mut prompt = input.clone();
        let mut fixes = 0;
        loop {
            let text = self.call_claude(context, &model, prompt)?;
            let failures =
                match check_with_prepared_crates(app, &text, &validation, &judging, context)? {
                    Checked::Passed(output) => return save(app, data_dir, context, meta, &output),
                    Checked::Failed(failures) => failures,
                };
            if fixes == MAX_FIXES {
                // 1 行目は決まった文にする。アプリのログには 1 行目だけを書き、2 行目からの検証の結果（ビルドの出力や
                // 判定の詳細、AI の出力の値を含む）は書かない（JobFailure::invalid_output）。
                return Err(JobOutcome::FailedWithoutRetry(JobFailure::invalid_output(
                    format!(
                        "修正を {MAX_FIXES} 回依頼しても、生成した問題が検証に通りませんでした。\n{}",
                        render_validation_result(&failures)
                    ),
                )));
            }
            fixes += 1;
            prompt = build_fix_input(&prompts, &input, &text, &failures)
                .map_err(|error| failed(format!("修正の依頼の入力を作れません: {error}")))?;
        }
    }

    /// `prompt` を標準入力で渡して `claude` を 1 回呼び、結果のテキストを返す。
    fn call_claude(
        &self,
        context: &JobContext,
        model: &str,
        prompt: String,
    ) -> Result<String, JobOutcome> {
        let call = ClaudeCall::new(ClaudeRequest {
            claude: context.claude().path.clone(),
            env: ClaudeEnv::from_process(),
            model: model.to_string(),
            system_prompt: GENERATE_SYSTEM_PROMPT.into(),
            prompt,
            time_limit: self.time_limit,
            work_dir_parent: self.work_dir_parent.clone(),
        });
        match context.run_claude(call) {
            ClaudeOutcome::Completed { text } => Ok(text),
            ClaudeOutcome::Failed(error) => Err(JobOutcome::Failed(error.into())),
            ClaudeOutcome::Cancelled => Err(JobOutcome::Stopped),
        }
    }
}

/// 検証の 2〜6 と 9 に使う、要素マスタ・許可クレートの名前・ch10-04 を完了しているかを読む。
fn validation_inputs(
    content: &ContentDir,
    runner: &RunnerDir,
    data_dir: &AppDataDir,
) -> Result<ValidationInputs, JobOutcome> {
    let elements = content
        .elements()
        .map_err(|error| failed(format!("要素マスタを読めません: {error}")))?;
    let allowed_crates = read_allowed_crates(runner)
        .map_err(|error| failed(format!("許可クレートの一覧を読めません: {error}")))?
        .into_keys()
        .collect();
    let progress = data_dir
        .read_progress()
        .map_err(|error| failed(format!("進捗を読めません: {error}")))?;
    let module_files_completed = learning_state(content, &progress)
        .map_err(|error| failed(format!("学習の状態を求められません: {error}")))?
        .module_files_completed;
    Ok(ValidationInputs {
        elements,
        allowed_crates,
        module_files_completed,
    })
}

/// AI の出力 `text` を検証する。初回準備を待つ必要があるときは、待ってから、同じ出力の検証を 1 からやり直す
/// （spec/exercise-generation/output-and-validation.md「初回準備のやり直しが要る失敗になった場合」、ADR 0126）。
///
/// - 済んでいないときは、初回準備の状態が `ready` になるまで待つ（spec/exercise-runner/crates-and-workspace.md
///   「準備中・失敗時の動作」）。
/// - やり直しが要る失敗に当てはまったときは、初回準備を始めてから待つ。始めると、初回準備の状態は、その場で
///   `preparing` になるので、待つ前の `ready` を見て、すぐにやり直すことはない。この出力の検証で 2 度目に当てはまった
///   ときは、待たずに、再実行しない失敗にする（初回準備をした直後に同じ失敗になるなら、準備では直らない）。
fn check_with_prepared_crates<R: Runtime>(
    app: &AppHandle<R>,
    text: &str,
    validation: &ValidationContext<'_>,
    judging: &Judging<'_>,
    context: &JobContext,
) -> Result<Checked, JobOutcome> {
    let mut crates_lost = false;
    loop {
        // 初回準備の状態は、判定のたびに見る（生成の間と、待つ間に、初回準備が終わる）。
        let request = BuildValidationRequest {
            cargo: judging.cargo,
            workspace: judging.workspace,
            runner: judging.runner,
            crates_ready: judging.environment.crates_status().status == CratesState::Ready,
            build_time: BUILD_TIME_LIMIT,
            case_limits: CaseLimits::default(),
        };
        match check_output(app, text, validation, &request, judging, context)? {
            Attempt::Checked(checked) => return Ok(checked),
            Attempt::CratesNotReady => {}
            Attempt::CratesUnavailable => {
                // 判定が prepared.json を failed にしてある。学習者のビルドと同じく、初回準備を始める。
                restart_crate_preparation(app);
                if crates_lost {
                    return Err(JobOutcome::FailedWithoutRetry(JobFailure::other(
                        "許可クレートの初回準備をやり直した後も、生成した問題の検証のビルドで、許可クレートが失われて\
                         いたので、検証できませんでした。",
                    )));
                }
                crates_lost = true;
            }
        }
        wait_for_crates(judging.environment, context)?;
    }
}

/// 初回準備の状態が `ready` になるまで待つ。`failed` のときも、成功するまで待つ（再試行・再検出・次の起動で、
/// 初回準備をやり直す）。止める指示があれば、[`JobOutcome::Stopped`] で終える。
///
/// 状態の変わり目を知らせる仕組みに頼らず、[`STOP_POLL_INTERVAL`] ごとに、止める指示と初回準備の状態を見る。
fn wait_for_crates(environment: &Environment, context: &JobContext) -> Result<(), JobOutcome> {
    loop {
        if context.is_stopped() {
            return Err(JobOutcome::Stopped);
        }
        if environment.crates_status().status == CratesState::Ready {
            return Ok(());
        }
        std::thread::sleep(STOP_POLL_INTERVAL);
    }
}

/// AI の出力 `text` を 1 回検証する（spec/exercise-generation/output-and-validation.md「検証」）。1 で外れたら 2〜6 と 9 を、
/// 2〜6 と 9 で外れたら 7・8 を行わない（前の段階が通らないと、後の段階を確かめられないか、ビルドできないため）。
fn check_output<R: Runtime>(
    app: &AppHandle<R>,
    text: &str,
    validation: &ValidationContext<'_>,
    request: &BuildValidationRequest<'_>,
    judging: &Judging<'_>,
    context: &JobContext,
) -> Result<Attempt, JobOutcome> {
    let output = match parse_generation_output(text) {
        Ok(output) => output,
        Err(error) => {
            return Ok(Attempt::Checked(Checked::Failed(vec![
                ValidationResultItem::from(&error),
            ])));
        }
    };
    if let Err(failures) = validate_generation_output(&output, validation) {
        return Ok(Attempt::Checked(Checked::Failed(
            failures.iter().map(ValidationResultItem::from).collect(),
        )));
    }
    match judge_logged(app, &output, request, judging, context) {
        Ok(BuildValidation::Passed) => Ok(Attempt::Checked(Checked::Passed(Box::new(output)))),
        Ok(BuildValidation::Failed(failures)) => Ok(Attempt::Checked(Checked::Failed(
            failures.iter().map(ValidationResultItem::from).collect(),
        ))),
        Ok(BuildValidation::Stopped) => Err(JobOutcome::Stopped),
        Ok(BuildValidation::CratesNotReady) => Ok(Attempt::CratesNotReady),
        Ok(BuildValidation::CratesUnavailable) => Ok(Attempt::CratesUnavailable),
        Err(error) => Err(failed(match error.detail {
            Some(detail) => format!(
                "生成した問題を判定できません: {}（{detail}）",
                error.message
            ),
            None => format!("生成した問題を判定できません: {}", error.message),
        })),
    }
}

/// 検証の 7・8 の判定（[`judge_generation_output`]）をし、判定の開始と終了を、アプリのログの `runner` の領域に書く
/// （spec/non-functional/logging.md「記録する内容」）。初回準備を待つために判定しない（ビルドしない）ときは、書かない。
fn judge_logged<R: Runtime>(
    app: &AppHandle<R>,
    output: &GenerationOutput,
    request: &BuildValidationRequest<'_>,
    judging: &Judging<'_>,
    context: &JobContext,
) -> Result<BuildValidation, CommandError> {
    if waits_for_preparation(output, request) {
        return judge_generation_output(output, request, &StopHooks(context));
    }
    const WHAT: &str = "生成問題の検証の判定";
    let log_context = format!(
        "lesson_id: {}, 言語: {}",
        judging.lesson_id,
        language_name(Language::Rust)
    );
    logging::log(
        app,
        Level::Info,
        Area::Runner,
        &started_line(WHAT, &log_context),
    );
    let started = Instant::now();
    let result = judge_generation_output(output, request, &StopHooks(context));
    let (level, result_text) = validation_log_result(&result);
    logging::log(
        app,
        level,
        Area::Runner,
        &finished_line(WHAT, &log_context, &result_text, started.elapsed()),
    );
    result
}

/// 検証に通った出力を保存し、`meta.json` を `ready` にする。止めると決めた後は、保存しない（ADR 0312）。
fn save<R: Runtime>(
    app: &AppHandle<R>,
    data_dir: &AppDataDir,
    context: &JobContext,
    meta: &GenerationMeta,
    output: &GenerationOutput,
) -> Result<(), JobOutcome> {
    if context.is_stopped() {
        return Err(JobOutcome::Stopped);
    }
    match data_dir.save_generated_exercise(&meta.generation_id, output, now(app)) {
        Ok(Some(_)) => Ok(()),
        // 生成の間に、生成問題が無くなった。保存する先が無いので、やり直さない。
        Ok(None) => Err(JobOutcome::FailedWithoutRetry(JobFailure::other(
            "生成問題の meta.json が無いか、読み込めません。",
        ))),
        Err(error) => Err(failed(format!("生成した問題を保存できません: {error}"))),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// 問題生成の制限時間は 600 秒（spec/claude-integration/invocation.md「制限時間」）。
    #[test]
    fn the_time_limit_is_600_seconds() {
        assert_eq!(GENERATION_TIME_LIMIT, Duration::from_secs(600));
        assert_eq!(
            GenerateJobHandler::default().time_limit(),
            GENERATION_TIME_LIMIT
        );
    }

    /// 修正は最大 2 回（spec/exercise-generation/output-and-validation.md「検証に失敗した場合」）。
    #[test]
    fn fixes_are_requested_at_most_twice() {
        assert_eq!(MAX_FIXES, 2);
    }

    #[test]
    fn the_system_prompt_is_not_empty() {
        assert!(!GENERATE_SYSTEM_PROMPT.trim().is_empty());
    }
}
