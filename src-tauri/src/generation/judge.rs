//! 生成問題の模範解答と初期コードを、実際にビルドして判定し、確かめる
//! （spec/exercise-generation/output-and-validation.md「検証」の 7・8、「初回準備のやり直しが要る失敗になった場合」）。
//!
//! - 判定は、提出と同じ手順・制限値（[`judge_submission`]）で、学習者の `project/` とは別の `validate/` と、別の
//!   ビルド先（`target-validate/`・`target-std-validate/`）で行う（spec/exercise-runner/project-assembly.md
//!   「生成問題の検証（validate/）」、ADR 0098）。学習者の実行・提出と重なっても、互いのコードを使わない。
//! - 模範解答（7）と初期コード（8）を、この順に、どちらも判定する。模範解答が通らなくても、初期コードを判定し、
//!   外れた項目をすべて返す（ADR 0320）。失敗の `Display` の文を、修正の依頼に検証の結果として渡す。
//! - 許可クレートを使う問題は、初回準備が済んでいない（呼ぶ側が渡す初回準備の状態が `ready` でない）ときは、判定せずに
//!   [`BuildValidation::CratesNotReady`] を返す（spec/exercise-runner/crates-and-workspace.md「準備中・失敗時の動作」）。
//! - 判定のビルドが、初回準備のやり直しが要る失敗に当てはまったときは、検証の失敗とせずに
//!   [`BuildValidation::CratesUnavailable`] を返す。学習者のビルドと同じく、`prepared.json` の `status` を `failed` に
//!   する。初回準備を始めることと、終わるのを待ってやり直すことは、呼ぶ側（生成のジョブ）が行う。
//! - 止める指示は、呼ぶ側の [`JudgeHooks::stop_requested`] で受け取る。ビルドとテストケースの実行の間も、ときどき
//!   （[`STOP_POLL_INTERVAL`] ごとに）見て、止める指示があれば、動いているビルドかテストケースのプロセスを止める。

use std::fmt;
use std::path::Path;
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::Duration;

use super::output::{GenerationOutput, OutputJudge};
use super::validate::FileSet;
use crate::attempts::BuildOutput;
use crate::attempts::output::attempt_stderr;
use crate::commands::error::CommandError;
use crate::content::ExerciseJudge;
use crate::logging::Level;
use crate::runner::RunnerDir;
use crate::runner::build::{BuildHandle, BuildOutcome, BuildOutputKind, BuildOutputPiece};
use crate::runner::judge::{
    CaseDetail, CaseLimits, CaseResult, CaseStatus, JudgeStatus, StdoutCase,
};
use crate::runner::log::error_result;
use crate::runner::prepared::{LOST_CRATES_ERROR, mark_prepared_failed};
use crate::runner::process::Stopper;
use crate::runner::project::uses_allowed_crates;
use crate::runner::submit::{JudgeHooks, JudgeRequest, Judged, SubmitPhase, judge_submission};
use crate::runner::workspace::{ProjectPlace, WorkspaceDir};

/// ビルドとテストケースの実行の間に、止める指示を見る間隔。
pub const STOP_POLL_INTERVAL: Duration = Duration::from_millis(50);

/// 判定に使うもの。
#[derive(Debug, Clone, Copy)]
pub struct BuildValidationRequest<'a> {
    /// `cargo` の絶対パス。
    pub cargo: &'a Path,
    pub workspace: &'a WorkspaceDir,
    pub runner: &'a RunnerDir,
    /// 初回準備の状態が `ready` か（spec/exercise-runner/crates-and-workspace.md「初回準備の状態」）。許可クレートを
    /// 使う問題は、`ready` でないときは判定しない。
    pub crates_ready: bool,
    /// ビルド時間の制限。
    pub build_time: Duration,
    /// `stdout` 方式の、1 テストケースの制限値。
    pub case_limits: CaseLimits,
}

/// 判定の結果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BuildValidation {
    /// 模範解答がすべてのテストケースに通り、初期コードが正解にならず、`compile_error` にもならなかった。
    Passed,
    /// 外れた項目がある。模範解答（7）、初期コード（8）の順に並ぶ。
    Failed(Vec<BuildValidationFailure>),
    /// 許可クレートを使う問題で、初回準備が済んでいないので、判定しなかった。
    CratesNotReady,
    /// 判定のビルドが、初回準備のやり直しが要る失敗に当てはまった。検証の失敗ではない。`prepared.json` の `status` は
    /// `failed` にしてある。
    CratesUnavailable,
    /// 止める指示で、途中で止めた。
    Stopped,
}

/// 判定で外れた項目 1 つ。`Display` の文を、修正の依頼に検証の結果として渡す。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum BuildValidationFailure {
    /// 7: 模範解答のビルドに失敗した（ビルド時間の制限を超えたときを含む）。値はビルドの出力（ANSI エスケープを除く）。
    SolutionCompileError { build_output: String },
    /// 7: 模範解答が通らないテストケースがある。`failed` は通らなかったテストケースだけを、テストケースの順に並べる。
    SolutionWrong {
        passed: u32,
        total: u32,
        failed: Vec<CaseResult>,
    },
    /// 8: 初期コードが、判定で正解になった。
    StarterPassed,
    /// 8: 初期コードのビルドに失敗した（`test` 方式では、隠しテストと合わせたビルド）。値はビルドの出力。
    StarterCompileError { build_output: String },
}

impl BuildValidationFailure {
    /// 外れた項目の、検証の項目の番号（output-and-validation.md「検証」の番号）。
    pub fn item(&self) -> u8 {
        match self {
            Self::SolutionCompileError { .. } | Self::SolutionWrong { .. } => 7,
            Self::StarterPassed | Self::StarterCompileError { .. } => 8,
        }
    }

    /// 外れたのが、模範解答と初期コードのどちらか。
    pub fn files(&self) -> FileSet {
        match self {
            Self::SolutionCompileError { .. } | Self::SolutionWrong { .. } => FileSet::Solution,
            Self::StarterPassed | Self::StarterCompileError { .. } => FileSet::Starter,
        }
    }
}

impl fmt::Display for BuildValidationFailure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::SolutionCompileError { build_output } => {
                write!(
                    f,
                    "模範解答（solution_files）のビルドに失敗しました。模範解答は、ビルドが通り、すべてのテストケースに通るようにしてください。"
                )?;
                write_build_output(f, build_output)
            }
            Self::SolutionWrong {
                passed,
                total,
                failed,
            } => {
                write!(
                    f,
                    "模範解答（solution_files）が、判定で通らないテストケースがあります（{total} 件のうち {passed} 件が通過）。模範解答は、すべてのテストケースに通るようにしてください。"
                )?;
                for case in failed {
                    write!(f, "\n- {}: {}", case.name, status_text(case.status))?;
                    if let Some(detail) = &case.detail {
                        write_case_detail(f, detail)?;
                    }
                }
                Ok(())
            }
            Self::StarterPassed => write!(
                f,
                "初期コード（starter_files）が、判定で正解になります（すべてのテストケースに通ります）。初期コードは、学習者が書き足すまで正解にならないようにしてください。"
            ),
            Self::StarterCompileError { build_output } => {
                write!(
                    f,
                    "初期コード（starter_files）のビルドに失敗しました。初期コードは、そのままでビルドが通るようにしてください（test 方式では、judge_tests_rs の隠しテストと合わせてビルドが通ること）。"
                )?;
                write_build_output(f, build_output)
            }
        }
    }
}

/// ビルドの出力を、説明の後ろに付ける。
fn write_build_output(f: &mut fmt::Formatter<'_>, build_output: &str) -> fmt::Result {
    let build_output = build_output.trim_end();
    if !build_output.is_empty() {
        write!(f, "\nビルドの出力:\n{build_output}")?;
    }
    Ok(())
}

/// テストケースの結果の名前。
fn status_text(status: CaseStatus) -> &'static str {
    match status {
        CaseStatus::Pass => "通過（pass）",
        CaseStatus::Fail => "不正解（fail）",
        CaseStatus::Timeout => "時間切れ（timeout）",
        CaseStatus::RuntimeError => "実行時エラー（runtime_error）",
        CaseStatus::MemoryError => "メモリエラー（memory_error）",
    }
}

/// テストケースの `detail` を、失敗したテストケースの行の後ろに付ける。
fn write_case_detail(f: &mut fmt::Formatter<'_>, detail: &CaseDetail) -> fmt::Result {
    match detail {
        CaseDetail::Output {
            input,
            expected,
            actual,
        } => {
            write_block(f, "入力", input)?;
            write_block(f, "期待する出力", expected)?;
            write_block(f, "実際の出力", actual)
        }
        CaseDetail::Stderr(text) => write_block(f, "標準エラー出力", text),
        CaseDetail::PanicMessage(text) => write_block(f, "panic メッセージ", text),
        CaseDetail::LearnerTests(text) | CaseDetail::OutputLimit(text) => {
            write!(f, "\n  {}", text.trim_end())
        }
        CaseDetail::Memory(error) => write_block(f, "メモリの検査の報告", &error.report),
    }
}

/// 見出し `label` と、字下げした `text` を書く。
fn write_block(f: &mut fmt::Formatter<'_>, label: &str, text: &str) -> fmt::Result {
    write!(f, "\n  {label}:")?;
    let text = text.trim_end_matches('\n');
    if text.is_empty() {
        return write!(f, "（空）");
    }
    for line in text.split('\n') {
        write!(f, "\n    {line}")?;
    }
    Ok(())
}

/// 生成問題の出力 `output` の模範解答と初期コードを、`validate/` で判定して確かめる（検証の 7・8）。
///
/// 検証の 1〜6 は済ませておくこと（ファイルパスと許可クレートが受け付けられないときは、アプリの側の失敗になる）。
/// 判定の途中のアプリの側の失敗（`cargo` を起動できない、ファイルを書けないなど）は `Err` で返す。
pub fn judge_generation_output(
    output: &GenerationOutput,
    request: &BuildValidationRequest<'_>,
    hooks: &(dyn JudgeHooks + Sync),
) -> Result<BuildValidation, CommandError> {
    if waits_for_preparation(output, request) {
        return Ok(BuildValidation::CratesNotReady);
    }
    let judge = exercise_judge(output);
    let mut failures = Vec::new();

    for files in [FileSet::Solution, FileSet::Starter] {
        let judge_request = JudgeRequest {
            cargo: request.cargo,
            workspace: request.workspace,
            place: ProjectPlace::Validation,
            runner: request.runner,
            dependencies: &output.dependencies,
            files: match files {
                FileSet::Solution => &output.solution_files,
                FileSet::Starter => &output.starter_files,
            },
            judge: &judge,
            build_time: request.build_time,
            case_limits: request.case_limits,
        };
        let failure = match judge_watching_stop(&judge_request, hooks)? {
            Judged::Stopped => return Ok(BuildValidation::Stopped),
            Judged::CratesUnavailable(built) => {
                lost_crates(request.workspace, &built);
                return Ok(BuildValidation::CratesUnavailable);
            }
            Judged::CompileError(built) => {
                let build_output = build_output_text(&built.output);
                Some(match files {
                    FileSet::Solution => {
                        BuildValidationFailure::SolutionCompileError { build_output }
                    }
                    FileSet::Starter => {
                        BuildValidationFailure::StarterCompileError { build_output }
                    }
                })
            }
            Judged::Done { result, .. } => match (files, result.status) {
                (FileSet::Solution, JudgeStatus::Passed)
                | (FileSet::Starter, JudgeStatus::Wrong) => None,
                (FileSet::Solution, JudgeStatus::Wrong) => {
                    Some(BuildValidationFailure::SolutionWrong {
                        passed: result.passed,
                        total: result.total,
                        failed: result
                            .cases
                            .into_iter()
                            .filter(|case| case.status != CaseStatus::Pass)
                            .collect(),
                    })
                }
                (FileSet::Starter, JudgeStatus::Passed) => {
                    Some(BuildValidationFailure::StarterPassed)
                }
                // judge_submission は、止めた判定を Judged::Stopped で返す。
                (_, JudgeStatus::Stopped) => return Ok(BuildValidation::Stopped),
            },
        };
        failures.extend(failure);
    }

    Ok(if failures.is_empty() {
        BuildValidation::Passed
    } else {
        BuildValidation::Failed(failures)
    })
}

/// 許可クレートを使う問題で、初回準備が済んでいないので、判定しない（ビルドもしない）か。
/// [`judge_generation_output`] は、このとき [`BuildValidation::CratesNotReady`] を返す。
pub fn waits_for_preparation(
    output: &GenerationOutput,
    request: &BuildValidationRequest<'_>,
) -> bool {
    uses_allowed_crates(&output.dependencies) && !request.crates_ready
}

/// 判定の結果を、アプリのログの終了の行のレベルと結果の欄にする（spec/non-functional/logging.md「記録する内容」）。
///
/// 結果の欄は、`passed`（検証に通った）・`failed`（外れた項目がある）・`stopped`・`crates_unavailable`・
/// `error（code: …）` のどれかにする（判定しなかった `crates_not_ready` は、呼ぶ側が書かないが、書くなら
/// `crates_not_ready` にする）。`passed`・`failed` には、模範解答と初期コードの判定の状態（`passed`・`wrong`・
/// `compile_error`。`wrong` の模範解答は件数も）を添える。ビルドの出力、テストケースの名前と詳細、外れた項目の説明の文は
/// 書かない（AI が書いたコードや値を含むため）。
pub fn validation_log_result(result: &Result<BuildValidation, CommandError>) -> (Level, String) {
    let failures = match result {
        Ok(BuildValidation::Passed) => &[][..],
        Ok(BuildValidation::Failed(failures)) => failures.as_slice(),
        Ok(BuildValidation::Stopped) => return (Level::Info, "stopped".into()),
        Ok(BuildValidation::CratesUnavailable) => {
            return (Level::Warn, "crates_unavailable".into());
        }
        Ok(BuildValidation::CratesNotReady) => return (Level::Info, "crates_not_ready".into()),
        Err(error) => return (Level::Error, error_result(error)),
    };
    let mut solution = "passed".to_string();
    let mut starter = "wrong".to_string();
    for failure in failures {
        match failure {
            BuildValidationFailure::SolutionCompileError { .. } => {
                solution = "compile_error".into();
            }
            BuildValidationFailure::SolutionWrong { passed, total, .. } => {
                solution = format!("wrong（{total} 件のうち {passed} 件が通過）");
            }
            BuildValidationFailure::StarterPassed => starter = "passed".into(),
            BuildValidationFailure::StarterCompileError { .. } => {
                starter = "compile_error".into();
            }
        }
    }
    let outcome = if failures.is_empty() {
        "passed"
    } else {
        "failed"
    };
    (
        Level::Info,
        format!("{outcome}, 模範解答: {solution}, 初期コード: {starter}"),
    )
}

/// 出力の `judge`（と `case_labels`）を、判定の手順が使う形にする。
fn exercise_judge(output: &GenerationOutput) -> ExerciseJudge {
    match &output.judge {
        OutputJudge::Stdout { cases, .. } => ExerciseJudge::Stdout {
            cases: cases
                .iter()
                .map(|case| StdoutCase {
                    name: case.name.clone(),
                    stdin: case.stdin.clone(),
                    expected_stdout: case.expected_stdout.clone(),
                })
                .collect(),
        },
        OutputJudge::Test {
            target,
            min_learner_tests,
            judge_tests_rs,
        } => ExerciseJudge::Test {
            target: target.clone(),
            judge_tests: judge_tests_rs.clone(),
            case_labels: output.case_labels.clone(),
            min_learner_tests: *min_learner_tests,
        },
    }
}

/// 初回準備のやり直しが要る失敗になったときの後始末。`prepared.json` の `status` を `failed` にし、捨てるビルドの出力を、
/// 原因を後から確かめられるよう、アプリのログ（標準エラー出力）に書く（学習者のビルドと同じ。ADR 0125）。
fn lost_crates(workspace: &WorkspaceDir, built: &BuildOutcome) {
    let output = built.attempt_output();
    eprintln!(
        "生成問題の検証のビルドで、外部クレートが失われていた:\n{}{}",
        output.compiler_messages, output.cargo_stderr
    );
    if let Err(error) = mark_prepared_failed(workspace, LOST_CRATES_ERROR) {
        eprintln!("prepared.json の status を failed にできなかった: {error}");
    }
}

/// 失敗したビルドの出力 `pieces`（[`BuildOutcome::output`]）を、説明に付ける文にする。コンパイラの診断と cargo 自身の
/// 標準エラー出力を、試行ログと同じく ANSI エスケープを除いて切り詰め（[`attempt_stderr`]）、アプリの知らせ（ビルド時間の
/// 制限を超えた旨と、隠しテストの側のエラーの案内）を続ける。
fn build_output_text(pieces: &[BuildOutputPiece]) -> String {
    let mut output = BuildOutput::default();
    let mut notices = Vec::new();
    for piece in pieces {
        match piece.kind {
            BuildOutputKind::CompilerMessage => output.compiler_messages.push_str(&piece.text),
            BuildOutputKind::CargoStderr => output.cargo_stderr.push_str(&piece.text),
            BuildOutputKind::System => notices.push(piece.text.as_str()),
        }
    }
    let mut text = attempt_stderr(&output, "");
    for notice in notices {
        if !text.is_empty() && !text.ends_with('\n') {
            text.push('\n');
        }
        text.push_str(notice);
    }
    text
}

/// [`judge_submission`] を呼び、その間、止める指示を [`STOP_POLL_INTERVAL`] ごとに見る。止める指示があれば、動いている
/// ビルドかテストケースのプロセスを止める。
fn judge_watching_stop(
    request: &JudgeRequest<'_>,
    hooks: &(dyn JudgeHooks + Sync),
) -> Result<Judged, CommandError> {
    let watched = WatchedHooks {
        inner: hooks,
        state: Mutex::new(Running::default()),
    };
    let (finished, wait) = mpsc::channel::<()>();
    let watched = &watched;
    thread::scope(|scope| {
        scope.spawn(move || {
            loop {
                match wait.recv_timeout(STOP_POLL_INTERVAL) {
                    Err(RecvTimeoutError::Timeout) => {
                        if watched.inner.stop_requested() {
                            watched.stop();
                            return;
                        }
                    }
                    // 判定が終わった。
                    Ok(()) | Err(RecvTimeoutError::Disconnected) => return,
                }
            }
        });
        let judged = judge_submission(request, watched);
        drop(finished);
        judged
    })
}

/// 動いているビルドとテストケースの実行。止める指示があったときに止める相手。
#[derive(Default)]
struct Running {
    stopped: bool,
    build: Option<BuildHandle>,
    judge: Option<Stopper>,
}

/// 呼ぶ側の [`JudgeHooks`] に渡しつつ、動いているビルドとテストケースの実行を覚えておく。
struct WatchedHooks<'a> {
    inner: &'a (dyn JudgeHooks + Sync),
    state: Mutex<Running>,
}

impl WatchedHooks<'_> {
    fn state(&self) -> MutexGuard<'_, Running> {
        self.state.lock().unwrap_or_else(PoisonError::into_inner)
    }

    /// 動いているビルドとテストケースの実行を止め、この後に始めるものも、始めたときに止める。
    fn stop(&self) {
        let mut state = self.state();
        state.stopped = true;
        if let Some(build) = &state.build {
            build.stop();
        }
        if let Some(stopper) = &state.judge {
            stopper.stop();
        }
    }
}

impl JudgeHooks for WatchedHooks<'_> {
    fn stop_requested(&self) -> bool {
        self.state().stopped || self.inner.stop_requested()
    }

    fn building(&self, build: BuildHandle) {
        {
            let mut state = self.state();
            if state.stopped {
                build.stop();
            }
            state.build = Some(build.clone());
        }
        self.inner.building(build);
    }

    fn built(&self, built: &BuildOutcome) {
        self.inner.built(built);
    }

    fn judging(&self, stopper: Stopper) {
        {
            let mut state = self.state();
            state.build = None;
            if state.stopped {
                stopper.stop();
            }
            state.judge = Some(stopper.clone());
        }
        self.inner.judging(stopper);
    }

    fn judged(&self) {
        self.state().judge = None;
        self.inner.judged();
    }

    fn progress(&self, phase: SubmitPhase, completed: usize, total: Option<usize>) {
        self.inner.progress(phase, completed, total);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::collections::BTreeMap;
    use std::num::NonZeroU32;
    use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

    use crate::generation::output::{GeneratedCase, Layout};
    use crate::runner::submit::NoHooks;

    fn files(entries: &[(&str, &str)]) -> BTreeMap<String, String> {
        entries
            .iter()
            .map(|(path, content)| (path.to_string(), content.to_string()))
            .collect()
    }

    fn output(judge: OutputJudge, dependencies: &[&str]) -> GenerationOutput {
        GenerationOutput {
            title: "t".into(),
            summary: "s".into(),
            primary_elements: vec!["ownership.move".into()],
            secondary_elements: Vec::new(),
            layout: Layout::Single,
            judge,
            dependencies: dependencies.iter().map(|name| name.to_string()).collect(),
            readonly_files: Vec::new(),
            case_labels: BTreeMap::from([("adds".to_string(), "足し算".to_string())]),
            problem_md: String::new(),
            explanation_md: String::new(),
            starter_files: files(&[("src/main.rs", "fn main() {}\n")]),
            solution_files: files(&[("src/main.rs", "fn main() {}\n")]),
        }
    }

    fn case(name: &str, status: CaseStatus, detail: Option<CaseDetail>) -> CaseResult {
        CaseResult {
            name: name.into(),
            status,
            detail,
        }
    }

    #[test]
    fn the_stdout_judge_uses_the_cases_of_the_output() {
        let judge = exercise_judge(&output(
            OutputJudge::Stdout {
                target: "src/main.rs".into(),
                cases: vec![GeneratedCase {
                    name: "基本".into(),
                    stdin: "1\n".into(),
                    expected_stdout: "2\n".into(),
                }],
            },
            &[],
        ));
        assert_eq!(
            judge,
            ExerciseJudge::Stdout {
                cases: vec![StdoutCase {
                    name: "基本".into(),
                    stdin: "1\n".into(),
                    expected_stdout: "2\n".into(),
                }],
            }
        );
    }

    #[test]
    fn the_test_judge_uses_the_hidden_tests_case_labels_and_min_learner_tests() {
        let judge = exercise_judge(&output(
            OutputJudge::Test {
                target: "src/lib.rs".into(),
                min_learner_tests: NonZeroU32::new(2),
                judge_tests_rs: "use super::*;\n".into(),
            },
            &[],
        ));
        assert_eq!(
            judge,
            ExerciseJudge::Test {
                target: "src/lib.rs".into(),
                judge_tests: "use super::*;\n".into(),
                case_labels: BTreeMap::from([("adds".to_string(), "足し算".to_string())]),
                min_learner_tests: NonZeroU32::new(2),
            }
        );
    }

    #[test]
    fn failures_have_the_item_number_and_the_file_set() {
        let solution = BuildValidationFailure::SolutionCompileError {
            build_output: String::new(),
        };
        let wrong = BuildValidationFailure::SolutionWrong {
            passed: 0,
            total: 0,
            failed: Vec::new(),
        };
        let starter = BuildValidationFailure::StarterCompileError {
            build_output: String::new(),
        };
        assert_eq!((solution.item(), solution.files()), (7, FileSet::Solution));
        assert_eq!((wrong.item(), wrong.files()), (7, FileSet::Solution));
        assert_eq!(
            (
                BuildValidationFailure::StarterPassed.item(),
                BuildValidationFailure::StarterPassed.files()
            ),
            (8, FileSet::Starter)
        );
        assert_eq!((starter.item(), starter.files()), (8, FileSet::Starter));
    }

    /// アプリのログの結果の欄は、状態の名前と件数だけで、ビルドの出力やテストケースの名前・詳細を含まない。
    #[test]
    fn the_log_result_has_only_the_statuses_and_counts() {
        use crate::commands::error::ErrorCode;

        let log = |result: Result<BuildValidation, CommandError>| validation_log_result(&result);
        assert_eq!(
            log(Ok(BuildValidation::Passed)),
            (
                Level::Info,
                "passed, 模範解答: passed, 初期コード: wrong".into()
            )
        );
        let failures = vec![
            BuildValidationFailure::SolutionWrong {
                passed: 1,
                total: 3,
                failed: vec![case(
                    "MARKER_CASE",
                    CaseStatus::Fail,
                    Some(CaseDetail::Stderr("MARKER_DETAIL".into())),
                )],
            },
            BuildValidationFailure::StarterCompileError {
                build_output: "MARKER_BUILD".into(),
            },
        ];
        assert_eq!(
            log(Ok(BuildValidation::Failed(failures))),
            (
                Level::Info,
                "failed, 模範解答: wrong（3 件のうち 1 件が通過）, 初期コード: compile_error"
                    .into()
            )
        );
        let failures = vec![
            BuildValidationFailure::SolutionCompileError {
                build_output: "MARKER_BUILD".into(),
            },
            BuildValidationFailure::StarterPassed,
        ];
        assert_eq!(
            log(Ok(BuildValidation::Failed(failures))),
            (
                Level::Info,
                "failed, 模範解答: compile_error, 初期コード: passed".into()
            )
        );
        assert_eq!(
            log(Ok(BuildValidation::Stopped)),
            (Level::Info, "stopped".into())
        );
        assert_eq!(
            log(Ok(BuildValidation::CratesUnavailable)),
            (Level::Warn, "crates_unavailable".into())
        );
        let error = CommandError {
            code: ErrorCode::IoError,
            message: "MARKER_MESSAGE".into(),
            detail: Some("MARKER_DETAIL".into()),
        };
        assert_eq!(
            log(Err(error)),
            (Level::Error, "error（code: io_error）".into())
        );
    }

    #[test]
    fn a_wrong_solution_is_explained_with_every_failed_case() {
        let failure = BuildValidationFailure::SolutionWrong {
            passed: 1,
            total: 4,
            failed: vec![
                case(
                    "空の入力",
                    CaseStatus::Fail,
                    Some(CaseDetail::Output {
                        input: "".into(),
                        expected: "0\n".into(),
                        actual: "1\n2\n".into(),
                    }),
                ),
                case(
                    "大きな数",
                    CaseStatus::RuntimeError,
                    Some(CaseDetail::Stderr(
                        "thread 'main' panicked at src/main.rs:3:5:\noverflow\n".into(),
                    )),
                ),
                case(
                    "足し算",
                    CaseStatus::Fail,
                    Some(CaseDetail::PanicMessage(
                        "assertion `left == right` failed\n  left: 1\n right: 3".into(),
                    )),
                ),
            ],
        };
        assert_eq!(
            failure.to_string(),
            "模範解答（solution_files）が、判定で通らないテストケースがあります（4 件のうち 1 件が通過）。\
             模範解答は、すべてのテストケースに通るようにしてください。\n\
             - 空の入力: 不正解（fail）\n\
             \x20 入力:（空）\n\
             \x20 期待する出力:\n\
             \x20   0\n\
             \x20 実際の出力:\n\
             \x20   1\n\
             \x20   2\n\
             - 大きな数: 実行時エラー（runtime_error）\n\
             \x20 標準エラー出力:\n\
             \x20   thread 'main' panicked at src/main.rs:3:5:\n\
             \x20   overflow\n\
             - 足し算: 不正解（fail）\n\
             \x20 panic メッセージ:\n\
             \x20   assertion `left == right` failed\n\
             \x20     left: 1\n\
             \x20    right: 3"
        );
    }

    #[test]
    fn compile_errors_are_explained_with_the_build_output() {
        let solution = BuildValidationFailure::SolutionCompileError {
            build_output: "error[E0425]: cannot find value `x`\n".into(),
        };
        assert_eq!(
            solution.to_string(),
            "模範解答（solution_files）のビルドに失敗しました。模範解答は、ビルドが通り、すべてのテストケースに通るようにしてください。\n\
             ビルドの出力:\n\
             error[E0425]: cannot find value `x`"
        );
        let starter = BuildValidationFailure::StarterCompileError {
            build_output: String::new(),
        };
        assert_eq!(
            starter.to_string(),
            "初期コード（starter_files）のビルドに失敗しました。初期コードは、そのままでビルドが通るようにしてください\
             （test 方式では、judge_tests_rs の隠しテストと合わせてビルドが通ること）。"
        );
        assert!(
            BuildValidationFailure::StarterPassed
                .to_string()
                .contains("初期コード（starter_files）が、判定で正解になります")
        );
    }

    /// ビルドの出力は、ANSI エスケープを除き、アプリの知らせ（ビルド時間の制限、隠しテストの案内）も含める。
    #[test]
    fn the_build_output_text_includes_the_app_notices() {
        let pieces = [
            BuildOutputPiece {
                kind: BuildOutputKind::CompilerMessage,
                text: "\u{1b}[31merror\u{1b}[0m: a\n".into(),
            },
            BuildOutputPiece {
                kind: BuildOutputKind::CargoStderr,
                text: "error: could not compile".into(),
            },
            BuildOutputPiece {
                kind: BuildOutputKind::System,
                text: "ビルド時間の制限を超えました".into(),
            },
        ];
        assert_eq!(
            build_output_text(&pieces),
            "error: a\nerror: could not compile\nビルド時間の制限を超えました"
        );
    }

    /// 許可クレートを使う問題は、初回準備が済んでいないときは、cargo を呼ばずに `CratesNotReady` を返す。
    #[test]
    fn problems_with_allowed_crates_are_not_judged_before_the_preparation() {
        let temp = tempfile::tempdir().unwrap();
        let workspace = WorkspaceDir::new(temp.path().join("workspace"));
        let runner = RunnerDir::new(temp.path().join("runner"));
        let cargo = temp.path().join("no-cargo");
        let request = BuildValidationRequest {
            cargo: &cargo,
            workspace: &workspace,
            runner: &runner,
            crates_ready: false,
            build_time: Duration::from_secs(1),
            case_limits: CaseLimits::default(),
        };
        let judge = OutputJudge::Stdout {
            target: "src/main.rs".into(),
            cases: Vec::new(),
        };
        assert_eq!(
            judge_generation_output(&output(judge, &["rand"]), &request, &NoHooks).unwrap(),
            BuildValidation::CratesNotReady
        );
        assert!(!workspace.root().exists());
    }

    /// 判定を始める前に止める指示があれば、何も組み立てずに止める。
    #[test]
    fn a_stop_before_judging_stops_without_assembling() {
        struct Stopped;
        impl JudgeHooks for Stopped {
            fn stop_requested(&self) -> bool {
                true
            }
        }
        let temp = tempfile::tempdir().unwrap();
        let workspace = WorkspaceDir::new(temp.path().join("workspace"));
        let runner = RunnerDir::new(temp.path().join("runner"));
        let cargo = temp.path().join("no-cargo");
        let request = BuildValidationRequest {
            cargo: &cargo,
            workspace: &workspace,
            runner: &runner,
            crates_ready: true,
            build_time: Duration::from_secs(1),
            case_limits: CaseLimits::default(),
        };
        let judge = OutputJudge::Stdout {
            target: "src/main.rs".into(),
            cases: Vec::new(),
        };
        assert_eq!(
            judge_generation_output(&output(judge, &[]), &request, &Stopped).unwrap(),
            BuildValidation::Stopped
        );
        assert!(!workspace.root().exists());
    }

    /// 止める指示を見張るスレッドは、止める指示があると、動いているビルドとテストケースの実行を止め、この後に始める
    /// ものも止める。呼ぶ側の hooks には、すべて渡す。
    #[test]
    fn watched_hooks_forward_and_stop_what_is_running() {
        #[derive(Default)]
        struct Recording {
            stop: AtomicBool,
            calls: AtomicUsize,
        }
        impl JudgeHooks for Recording {
            fn stop_requested(&self) -> bool {
                self.stop.load(Ordering::SeqCst)
            }
            fn judging(&self, _stopper: Stopper) {
                self.calls.fetch_add(1, Ordering::SeqCst);
            }
            fn judged(&self) {
                self.calls.fetch_add(1, Ordering::SeqCst);
            }
            fn progress(&self, _phase: SubmitPhase, _completed: usize, _total: Option<usize>) {
                self.calls.fetch_add(1, Ordering::SeqCst);
            }
        }
        let inner = Recording::default();
        let watched = WatchedHooks {
            inner: &inner,
            state: Mutex::new(Running::default()),
        };
        let running = Stopper::new();
        watched.judging(running.clone());
        watched.progress(SubmitPhase::Judge, 0, None);
        assert!(!watched.stop_requested());
        assert!(!running.is_stopped());

        inner.stop.store(true, Ordering::SeqCst);
        assert!(watched.stop_requested());
        watched.stop();
        assert!(running.is_stopped());
        watched.judged();

        // 止めた後に始めたものは、始めたときに止める。
        let later = Stopper::new();
        watched.judging(later.clone());
        assert!(later.is_stopped());
        assert_eq!(inner.calls.load(Ordering::SeqCst), 4);
    }
}
