//! 判定だけを行うコマンドラインのプログラム（`src/bin/progrust-judge.rs`）の中身
//! （spec/content-guidelines/check-tool.md、ADR 0208）。
//!
//! - 教材のレッスンのディレクトリと、判定するファイル（`solution/` か `starter/`）を受け取り、提出
//!   （spec/exercise-runner/submit.md）と同じ手順・制限値（[`super::submit::judge_submission`]）で判定して、
//!   判定結果を JSON で標準出力に書く。Tauri の実行時を使わない。
//! - 作業領域は、既定では `src-tauri/target/content-check/`（[`DEFAULT_WORKSPACE`]）にする。アプリの学習者データは
//!   読み書きしない。同梱の許可クレートの定義は、リポジトリの `runner/` を使う。
//! - 同じ作業領域で、判定を同時に 2 つ動かさない。判定の前に、作業領域のロックのファイル（[`LOCK_FILE`]）を取り、
//!   ほかが持っているときは、標準エラー出力に知らせてから、外れるまで待つ（[`lock_for_judging`]）。
//! - 許可クレートを使う演習（`dependencies` が空でない演習）は、判定の前に、作業領域で初回準備の「実行する条件」を
//!   判定し、当てはまれば初回準備をする（[`prepare_crates`]。ADR 0242）。初回準備では、`target-validate/` への複製
//!   （手順の 4）をしない。初回準備に失敗したら、判定せずに失敗する。
//! - 判定のビルドが、初回準備のやり直しが要る失敗になったときは、`prepared.json` の `status` を `failed` にし、
//!   初回準備をやり直してから、1 回だけ判定し直す。また同じ失敗になったら、判定せずに失敗する（ADR 0245）。
//! - C のレッスン（属する章の `language` が `c` のレッスン。`--lesson` のディレクトリの 2 つ上を教材のディレクトリと
//!   して、その `chapters.json` から決める）は、C の演習の提出と同じ手順・制限値
//!   （[`super::c_judge::judge_c_submission`]。spec/exercise-runner/c-submit.md）で、メモリの検査つきで判定する。
//!   作業領域は、Rust の判定と同じ作業領域の下の `c-project/` で、Rust の判定の `project/` とは別のディレクトリである。
//!   `cargo`・`rustc` と初回準備は使わない。
//! - C のレッスンの判定に使う `clang` は、C のレッスンを判定するときだけ、アプリの検出と同じ部品
//!   （[`ClangSearch`]）で、`PATH` → `/usr/bin` の順に探す。アプリの設定（`tool_paths.clang`）は読まない
//!   （ADR 0285）。見つからないときは、判定せずに失敗する。
//! - C のレッスンの判定結果の `cases[].detail` には、`memory_error` のテストケースの `kind`・`location`・`report` が
//!   入る。`build_output` は、提出で表示するビルド（検査なしのビルドと、失敗したときの検査つきのビルド）の `clang` の
//!   出力を、表示する順に連結したもの（ANSI エスケープを除く）。
//! - プログラムは、Cargo の feature `content-check` を付けたときだけビルドする。アプリの `.app` には入れない（ADR 0222）。
//!
//! 引数:
//!
//! ```text
//! progrust-judge --lesson <レッスンのディレクトリ> --files <solution|starter> [--workspace <作業領域のディレクトリ>]
//! ```
//!
//! 終了コード: 判定結果を書いたときは 0（判定結果の `status` によらない）。判定できなかったとき（初回準備に
//! 失敗したとき、C のレッスンで `clang` が見つからないときを含む）は 1、引数が誤っているときは 2。

use std::ffi::OsString;
use std::fmt;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use serde::Serialize;

use super::RunnerDir;
use super::build::BUILD_TIME_LIMIT;
use super::c_judge::{CJudgeRequest, CJudged, judge_c_submission};
use super::content_run::{WorkspaceLock, lock_workspace_file};
use super::judge::CaseLimits;
use super::preparation::{PreparationOutcome, PreparationSpec, prepare};
use super::prepared::{LOST_CRATES_ERROR, PreparedStatus, mark_prepared_failed};
use super::process::Stopper;
use super::submit::{
    JudgeRequest, Judged, NoHooks, SubmitJudgement, SubmitResultStatus, judge_submission,
    shown_build_output,
};
use super::workspace::{ProjectPlace, WorkspaceDir};
use crate::attempts::output::attempt_stderr;
use crate::commands::error::{CommandError, ErrorCode};
use crate::content::{
    ContentDir, ContentError, ExerciseJudge, Language, has_exercise, read_exercise_dependencies,
    read_exercise_files, read_exercise_judge, read_lesson_kind,
};
use crate::environment::ClangSearch;
use crate::environment::preparation::{Judgment, judge};

/// 判定の作業領域のロックのファイルの名前（作業領域の直下）。
pub const LOCK_FILE: &str = "content-check.lock";

/// 既定の作業領域。`src-tauri/target/` の下の、教材チェックツール専用のディレクトリ。
pub const DEFAULT_WORKSPACE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/target/content-check");
/// リポジトリの `runner/`（同梱の許可クレートの定義）。
pub const REPOSITORY_RUNNER: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../runner");

const USAGE: &str = "使い方: progrust-judge --lesson <レッスンのディレクトリ> --files <solution|starter> [--workspace <作業領域のディレクトリ>]";

/// 判定するファイル。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum LessonFiles {
    /// 模範解答（`exercise/solution/`）。
    Solution,
    /// 初期コード（`exercise/starter/`）。
    Starter,
}

impl LessonFiles {
    /// `exercise/` の下のディレクトリの名前。
    pub fn dir_name(self) -> &'static str {
        match self {
            Self::Solution => "solution",
            Self::Starter => "starter",
        }
    }

    fn parse(text: &str) -> Option<Self> {
        match text {
            "solution" => Some(Self::Solution),
            "starter" => Some(Self::Starter),
            _ => None,
        }
    }
}

/// 判定するものと、使うもの。
#[derive(Debug, Clone)]
pub struct LessonJudgeOptions {
    /// レッスンのディレクトリ（`content/lessons/{lesson_id}/`）。
    pub lesson_dir: PathBuf,
    pub files: LessonFiles,
    pub workspace: WorkspaceDir,
    pub runner: RunnerDir,
    /// `cargo` のパス。
    pub cargo: PathBuf,
    /// `rustc` のパス。初回準備の「実行する条件」の判定と、`prepared.json` の `rustc_version` に使う。
    pub rustc: PathBuf,
    /// `clang` を探すときの入力。C のレッスンを判定するときだけ探す。
    pub clang: ClangSearch,
}

/// 標準出力に書く判定結果。提出の判定結果（`run_finished` の `submit`）と同じ項目に、ビルドの出力を足す。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LessonJudgement {
    #[serde(flatten)]
    pub judgement: SubmitJudgement,
    /// ビルドの出力（コンパイラの診断と cargo 自身の標準エラー出力。C のレッスンでは、提出で表示するビルドの
    /// `clang` の出力。ANSI エスケープを除く）。`compile_error` の理由を、教材の作者に見せるために使う。
    pub build_output: String,
}

/// 判定できなかった理由。
#[derive(Debug)]
pub enum LessonJudgeError {
    /// 演習の無いレッスン（動画のみのレッスン）。
    NoExercise,
    /// 許可クレートを使う演習で、作業領域の初回準備に失敗した。値は失敗の内容。
    Preparation(String),
    /// 初回準備をやり直しても、判定のビルドが、初回準備のやり直しが要る失敗になった。値はビルドの出力。
    /// `prepared.json` の `status` は `failed` にしてある。
    CratesUnavailable(String),
    /// C のレッスンで、`clang` が見つからなかった。
    ClangUnavailable,
    /// 教材を読めなかった。
    Content(ContentError),
    /// 判定の途中で、アプリの側の失敗が起きた。
    Judge(CommandError),
    /// 判定の作業領域のロックを取れなかった。値は失敗の内容。
    Lock(String),
}

impl fmt::Display for LessonJudgeError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NoExercise => write!(f, "演習の無いレッスンは判定できない"),
            Self::Preparation(error) => {
                write!(
                    f,
                    "許可クレートの初回準備に失敗したので、判定できない: {error}"
                )
            }
            Self::CratesUnavailable(build_output) => {
                write!(
                    f,
                    "初回準備をやり直しても、許可クレートのソースかビルド済みの依存が失われていたので、\
                     判定できない。prepared.json の status を failed にした。"
                )?;
                let build_output = build_output.trim_end();
                if !build_output.is_empty() {
                    write!(f, "\nビルドの出力:\n{build_output}")?;
                }
                Ok(())
            }
            Self::ClangUnavailable => write!(
                f,
                "C のコンパイラ（clang）が PATH と /usr/bin に見つからないので、C のレッスンを判定できない"
            ),
            Self::Content(error) => write!(f, "教材を読めない: {error}"),
            Self::Judge(error) => {
                write!(f, "判定できなかった: {}", error.message)?;
                if let Some(detail) = &error.detail {
                    write!(f, "（{detail}）")?;
                }
                Ok(())
            }
            Self::Lock(error) => write!(f, "判定の作業領域のロックを取れない: {error}"),
        }
    }
}

impl std::error::Error for LessonJudgeError {}

/// 判定の作業領域のロックを取る。判定が作業領域を使い始める直前に呼ぶ（判定しないレッスンでは、作業領域を作らない）。
/// 作業領域を作れないときは、ロックを取らずに進む。ほかの判定も同じ作業領域を使えないので取り合いにならず、判定の側が、
/// 何ができなかったか（初回準備の失敗など）をエラーにする。
fn lock_for_judging(
    options: &LessonJudgeOptions,
) -> Result<Option<WorkspaceLock>, LessonJudgeError> {
    let root = options.workspace.root();
    match lock_workspace_file(root, LOCK_FILE, "content:check の判定") {
        Ok(lock) => Ok(Some(lock)),
        Err(_) if !root.is_dir() => Ok(None),
        Err(error) => Err(LessonJudgeError::Lock(error)),
    }
}

impl From<ContentError> for LessonJudgeError {
    fn from(error: ContentError) -> Self {
        Self::Content(error)
    }
}

/// レッスンの `solution/` か `starter/` を、提出と同じ手順・制限値で判定する。C のレッスンは、C の演習の提出と
/// 同じ手順・制限値で判定する。
pub fn judge_lesson(options: &LessonJudgeOptions) -> Result<LessonJudgement, LessonJudgeError> {
    let lesson_dir = &options.lesson_dir;
    if !has_exercise(&read_lesson_kind(lesson_dir)?) {
        return Err(LessonJudgeError::NoExercise);
    }
    match lesson_language(lesson_dir)? {
        Language::C => judge_c_lesson(options),
        Language::Rust => judge_rust_lesson(options),
    }
}

/// レッスンの言語（属する章の `language`。spec/content-format/chapters-json.md）。レッスンのディレクトリ
/// （`{教材のディレクトリ}/lessons/{lesson_id}/`）の 2 つ上を教材のディレクトリとして、その `chapters.json` から、
/// アプリと同じ部品（[`ContentDir::lesson_language`]）で決める。
fn lesson_language(lesson_dir: &Path) -> Result<Language, ContentError> {
    let not_found = || ContentError::LessonNotFound {
        lesson_id: lesson_dir.display().to_string(),
    };
    let lesson_dir = std::path::absolute(lesson_dir).map_err(|source| ContentError::Io {
        path: lesson_dir.to_path_buf(),
        source,
    })?;
    let lesson_id = lesson_dir
        .file_name()
        .and_then(|name| name.to_str())
        .ok_or_else(not_found)?;
    let content = lesson_dir
        .parent()
        .and_then(Path::parent)
        .ok_or_else(not_found)?;
    ContentDir::new(content).lesson_language(lesson_id)
}

/// C のレッスンを、C の演習の提出と同じ手順・制限値（[`judge_c_submission`]）で判定する。`clang` は、ここで探す。
fn judge_c_lesson(options: &LessonJudgeOptions) -> Result<LessonJudgement, LessonJudgeError> {
    let lesson_dir = &options.lesson_dir;
    // C の演習の判定は、テストケース（cases.json）で行う（spec/content-format/lesson-json.md「C のレッスン」）。
    let ExerciseJudge::Stdout { cases } = read_exercise_judge(lesson_dir)? else {
        return Err(LessonJudgeError::Content(ContentError::Invalid {
            path: lesson_dir.join("lesson.json"),
            reason: "C のレッスンの exercise.judge.mode が stdout でない".into(),
        }));
    };
    let files = read_exercise_files(&lesson_dir.join("exercise").join(options.files.dir_name()))?;
    let clang = options
        .clang
        .detect()
        .ok_or(LessonJudgeError::ClangUnavailable)?;
    let _lock = lock_for_judging(options)?;
    let request = CJudgeRequest {
        workspace: &options.workspace,
        clang: &clang.path,
        files: &files,
        cases: &cases,
        build_time: BUILD_TIME_LIMIT,
        limits: CaseLimits::default(),
    };
    let (judgement, shown) =
        match judge_c_submission(&request, &NoHooks).map_err(LessonJudgeError::Judge)? {
            CJudged::Done { result, shown } => (SubmitJudgement::judged(result), shown),
            CJudged::CompileError { shown } => (
                SubmitJudgement::without_cases(SubmitResultStatus::CompileError),
                shown,
            ),
            // 止める操作が無いので、ここには来ない。
            CJudged::Stopped => return Err(stopped()),
        };
    Ok(LessonJudgement {
        judgement,
        build_output: attempt_stderr(&shown_build_output(&shown), ""),
    })
}

/// 止める操作が無いのに、判定が途中で止まったときの失敗。
fn stopped() -> LessonJudgeError {
    LessonJudgeError::Judge(CommandError {
        code: ErrorCode::Internal,
        message: "判定が途中で止まりました。".into(),
        detail: None,
    })
}

/// Rust のレッスンを、提出と同じ手順・制限値（[`judge_submission`]）で判定する。
fn judge_rust_lesson(options: &LessonJudgeOptions) -> Result<LessonJudgement, LessonJudgeError> {
    let lesson_dir = &options.lesson_dir;
    let dependencies = read_exercise_dependencies(lesson_dir)?;
    let judge = read_exercise_judge(lesson_dir)?;
    let files = read_exercise_files(&lesson_dir.join("exercise").join(options.files.dir_name()))?;
    let request = JudgeRequest {
        cargo: &options.cargo,
        workspace: &options.workspace,
        place: ProjectPlace::Learner,
        runner: &options.runner,
        dependencies: &dependencies,
        files: &files,
        judge: &judge,
        build_time: BUILD_TIME_LIMIT,
        case_limits: CaseLimits::default(),
    };
    let _lock = lock_for_judging(options)?;
    if !dependencies.is_empty() {
        prepare_crates(options)?;
    }
    let mut judged = judge_submission(&request, &NoHooks).map_err(LessonJudgeError::Judge)?;
    if let Judged::CratesUnavailable(_) = judged {
        // アプリと同じく `prepared.json` の `status` を `failed` にし、初回準備をやり直してから、1 回だけ判定し直す
        // （ADR 0245）。
        mark_failed(&options.workspace);
        prepare_crates(options)?;
        judged = judge_submission(&request, &NoHooks).map_err(LessonJudgeError::Judge)?;
    }
    let (judgement, built) = match judged {
        Judged::Done { result, built } => (SubmitJudgement::judged(result), built),
        Judged::CompileError(built) => (
            SubmitJudgement::without_cases(SubmitResultStatus::CompileError),
            built,
        ),
        // 初回準備をやり直しても、許可クレートが失われていた。判定結果（`crates_unavailable`）は返さない。返すと、
        // 「初期コード」の検査が、判定せずに通ってしまう（ADR 0245）。
        Judged::CratesUnavailable(built) => {
            mark_failed(&options.workspace);
            return Err(LessonJudgeError::CratesUnavailable(attempt_stderr(
                &built.attempt_output(),
                "",
            )));
        }
        // 止める操作が無いので、ここには来ない。
        Judged::Stopped => return Err(stopped()),
    };
    Ok(LessonJudgement {
        judgement,
        build_output: attempt_stderr(&built.attempt_output(), ""),
    })
}

/// 作業領域の `prepared.json` の `status` を `failed` にする。書けなかったときは、標準エラー出力に書いて続ける。
fn mark_failed(workspace: &WorkspaceDir) {
    if let Err(error) = mark_prepared_failed(workspace, LOST_CRATES_ERROR) {
        eprintln!("prepared.json の status を failed にできなかった: {error}");
    }
}

/// 作業領域で、初回準備の「実行する条件」（spec/exercise-runner/crates-and-workspace.md「初回準備」）を判定し、
/// 当てはまれば初回準備をする。判定と手順は、アプリと同じ部品（[`judge`]、[`prepare`]）を使う。手順の 4
/// （`target-validate/` への複製）はしない（ADR 0242）。
///
/// 初回準備が失敗したとき（`prepared.json` に `status: failed` を書いたとき、`prepared.json` を書けなかったとき）は、
/// [`LessonJudgeError::Preparation`] を返す。
fn prepare_crates(options: &LessonJudgeOptions) -> Result<(), LessonJudgeError> {
    if let Judgment::Ready { .. } = judge(&options.rustc, &options.runner, &options.workspace) {
        return Ok(());
    }
    let spec = PreparationSpec {
        runner: options.runner.clone(),
        workspace: options.workspace.clone(),
        cargo: options.cargo.clone(),
        rustc: options.rustc.clone(),
        copy_validate_target: false,
        // 判定のプログラムは作業領域のロックを持って 1 つずつ動き、作業領域でほかのビルドが動いていないので、古いビルド結果を
        // 消してよい。
        remove_stale_target: true,
    };
    // 止める操作は無い（判定のプログラムは、初回準備が終わるまで待つ）。
    match prepare(&spec, &Stopper::new()) {
        Ok(PreparationOutcome::Finished(record)) => match record.status {
            PreparedStatus::Ready => Ok(()),
            PreparedStatus::Failed => Err(LessonJudgeError::Preparation(
                record.error.unwrap_or_default(),
            )),
        },
        Ok(PreparationOutcome::Stopped) => Err(LessonJudgeError::Preparation(
            "初回準備が途中で止まりました。".into(),
        )),
        Err(error) => Err(LessonJudgeError::Preparation(format!(
            "初回準備の結果を prepared.json に書けませんでした: {error}"
        ))),
    }
}

/// 判定だけを行うコマンドラインのプログラムの本体。`args` はプログラムの名前を除いた引数。
pub fn main(args: impl IntoIterator<Item = OsString>) -> ExitCode {
    let options = match parse_args(args) {
        Ok(options) => options,
        Err(message) => {
            eprintln!("{message}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    match judge_lesson(&options) {
        Ok(judgement) => match serde_json::to_string(&judgement) {
            Ok(json) => {
                println!("{json}");
                ExitCode::SUCCESS
            }
            Err(error) => {
                eprintln!("判定結果を JSON にできなかった: {error}");
                ExitCode::FAILURE
            }
        },
        Err(error) => {
            eprintln!("{}: {error}", options.lesson_dir.display());
            ExitCode::FAILURE
        }
    }
}

/// 引数を読む。`--workspace` が無いときは [`DEFAULT_WORKSPACE`] にする。`cargo` は、`cargo run` が渡す環境変数
/// `CARGO` を使い、無いときは、このプログラムをビルドした `cargo` を使う。`rustc` は、アプリの検出と同じく、
/// `cargo` と同じディレクトリのものを使う。
fn parse_args(args: impl IntoIterator<Item = OsString>) -> Result<LessonJudgeOptions, String> {
    let mut lesson_dir = None;
    let mut files = None;
    let mut workspace = None;
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        let name = arg.to_string_lossy().into_owned();
        let value = match name.as_str() {
            "--lesson" | "--files" | "--workspace" => args
                .next()
                .ok_or_else(|| format!("{name} の値がありません。"))?,
            _ => return Err(format!("知らない引数です: {name}")),
        };
        match name.as_str() {
            "--lesson" => lesson_dir = Some(PathBuf::from(value)),
            "--workspace" => workspace = Some(PathBuf::from(value)),
            _ => {
                let text = value.to_string_lossy();
                files = Some(LessonFiles::parse(&text).ok_or_else(|| {
                    format!("--files は solution か starter にしてください: {text}")
                })?);
            }
        }
    }
    let cargo = std::env::var_os("CARGO")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO")));
    let rustc = cargo.with_file_name("rustc");
    Ok(LessonJudgeOptions {
        lesson_dir: lesson_dir.ok_or("--lesson がありません。")?,
        files: files.ok_or("--files がありません。")?,
        workspace: WorkspaceDir::new(workspace.unwrap_or_else(|| PathBuf::from(DEFAULT_WORKSPACE))),
        runner: RunnerDir::new(REPOSITORY_RUNNER),
        cargo,
        rustc,
        // アプリの検出と同じ順に探す。アプリの設定（tool_paths.clang）は、学習者データなので読まない（ADR 0285）。
        clang: ClangSearch::from_process(None),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    use std::path::Path;

    fn args(list: &[&str]) -> Vec<OsString> {
        list.iter().map(OsString::from).collect()
    }

    #[test]
    fn parses_lesson_files_and_workspace() {
        let options = parse_args(args(&[
            "--lesson",
            "/c/lessons/ch01-01",
            "--files",
            "starter",
            "--workspace",
            "/w",
        ]))
        .unwrap();
        assert_eq!(options.lesson_dir, Path::new("/c/lessons/ch01-01"));
        assert_eq!(options.files, LessonFiles::Starter);
        assert_eq!(options.workspace.root(), Path::new("/w"));
        assert_eq!(options.runner.root(), Path::new(REPOSITORY_RUNNER));
        // rustc は、cargo と同じディレクトリのもの。
        assert_eq!(options.rustc, options.cargo.with_file_name("rustc"));
    }

    #[test]
    fn workspace_defaults_to_the_content_check_directory_under_target() {
        let options = parse_args(args(&["--files", "solution", "--lesson", "l"])).unwrap();
        assert_eq!(options.files, LessonFiles::Solution);
        assert_eq!(
            options.workspace.root(),
            Path::new(env!("CARGO_MANIFEST_DIR")).join("target/content-check")
        );
        // 作業領域のビルド先の分け方は、アプリの作業領域と同じ。
        assert_eq!(
            options.workspace.project_target(false),
            Path::new(env!("CARGO_MANIFEST_DIR")).join("target/content-check/target-std")
        );
    }

    #[test]
    fn rejects_missing_or_unknown_arguments() {
        for list in [
            &["--files", "solution"][..],
            &["--lesson", "l"],
            &["--lesson", "l", "--files", "answer"],
            &["--lesson", "l", "--files"],
            &["--lesson", "l", "--files", "solution", "--verbose"],
        ] {
            assert!(parse_args(args(list)).is_err(), "{list:?}");
        }
    }

    #[test]
    fn judgement_serializes_with_the_build_output() {
        let judgement = LessonJudgement {
            judgement: SubmitJudgement::without_cases(SubmitResultStatus::CompileError),
            build_output: "error[E0382]: borrow of moved value\n".into(),
        };
        assert_eq!(
            serde_json::to_value(&judgement).unwrap(),
            serde_json::json!({
                "status": "compile_error",
                "passed": 0,
                "total": 0,
                "cases": [],
                "build_output": "error[E0382]: borrow of moved value\n",
            })
        );
    }

    /// C のレッスンの判定結果は、`memory_error` のテストケースの `detail` に `kind`・`location`・`report` を含む。
    #[test]
    fn c_judgement_serializes_memory_errors_with_kind_location_and_report() {
        use super::super::judge::{CaseDetail, CaseResult, CaseStatus, JudgeResult};
        use super::super::sanitizer_report::{MemoryError, MemoryErrorKind};

        let judgement = LessonJudgement {
            judgement: SubmitJudgement::judged(JudgeResult::from_cases(vec![
                CaseResult {
                    name: "基本".into(),
                    status: CaseStatus::Pass,
                    detail: None,
                },
                CaseResult {
                    name: "空".into(),
                    status: CaseStatus::MemoryError,
                    detail: Some(CaseDetail::Memory(MemoryError {
                        kind: MemoryErrorKind::UseAfterFree,
                        location: Some("main.c:10".into()),
                        report: "ERROR: AddressSanitizer: heap-use-after-free".into(),
                    })),
                },
            ])),
            build_output: String::new(),
        };
        assert_eq!(
            serde_json::to_value(&judgement).unwrap(),
            serde_json::json!({
                "status": "wrong",
                "passed": 1,
                "total": 2,
                "cases": [
                    { "name": "基本", "status": "pass", "detail": null },
                    {
                        "name": "空",
                        "status": "memory_error",
                        "detail": {
                            "kind": "use_after_free",
                            "location": "main.c:10",
                            "report": "ERROR: AddressSanitizer: heap-use-after-free",
                        },
                    },
                ],
                "build_output": "",
            })
        );
    }

    #[test]
    fn clang_is_searched_like_the_app_without_the_app_settings() {
        let options = parse_args(args(&["--lesson", "l", "--files", "solution"])).unwrap();
        assert_eq!(options.clang.configured_clang, None);
        assert_eq!(options.clang.path_var, std::env::var_os("PATH"));
        assert_eq!(
            options.clang.system_dir.as_deref(),
            Some(Path::new("/usr/bin"))
        );
    }

    fn write(path: &Path, content: &str) {
        std::fs::create_dir_all(path.parent().unwrap()).unwrap();
        std::fs::write(path, content).unwrap();
    }

    /// 教材のディレクトリ `content` に、C の章 `c01` の演習のあるレッスン `c01-01` を作り、そのディレクトリを返す。
    fn c_lesson(content: &Path) -> PathBuf {
        write(
            &content.join("chapters.json"),
            r#"[{ "id": "c01", "language": "c", "title": "t", "description": "d", "lessons": ["c01-01"] },
                { "id": "ch01", "title": "t", "description": "d", "lessons": ["ch01-01"] }]"#,
        );
        let dir = content.join("lessons/c01-01");
        write(
            &dir.join("lesson.json"),
            r#"{ "id": "c01-01", "chapter": "c01", "kind": "lesson", "title": "t",
                 "exercise": { "layout": "single", "judge": { "mode": "stdout", "target": "main.c" },
                               "dependencies": [], "readonly_files": [], "case_labels": {} } }"#,
        );
        write(
            &dir.join("exercise/cases.json"),
            r#"[{ "name": "基本", "stdin": "", "expected_stdout": "1\n" }]"#,
        );
        write(
            &dir.join("exercise/solution/main.c"),
            "#include <stdio.h>\nint main(void) { printf(\"1\\n\"); return 0; }\n",
        );
        std::fs::create_dir_all(content.join("lessons/ch01-01")).unwrap();
        dir
    }

    #[test]
    fn the_lesson_language_comes_from_the_chapters_json_two_levels_up() {
        let temp = tempfile::tempdir().unwrap();
        let content = temp.path().join("content");
        let dir = c_lesson(&content);
        assert_eq!(lesson_language(&dir).unwrap(), Language::C);
        assert_eq!(
            lesson_language(&content.join("lessons/ch01-01")).unwrap(),
            Language::Rust
        );
        // chapters.json に無いレッスンは、判定できない。
        std::fs::create_dir_all(content.join("lessons/other")).unwrap();
        assert!(matches!(
            lesson_language(&content.join("lessons/other")),
            Err(ContentError::LessonNotFound { .. })
        ));
    }

    /// C のレッスンで `clang` が見つからないときは、判定せずに失敗する。`cargo` と作業領域は使わない。
    #[test]
    fn c_lessons_fail_without_judging_when_clang_is_not_found() {
        let temp = tempfile::tempdir().unwrap();
        let dir = c_lesson(&temp.path().join("content"));
        let workspace = temp.path().join("workspace");
        let options = LessonJudgeOptions {
            lesson_dir: dir,
            files: LessonFiles::Solution,
            workspace: WorkspaceDir::new(&workspace),
            runner: RunnerDir::new(REPOSITORY_RUNNER),
            cargo: temp.path().join("no-cargo"),
            rustc: temp.path().join("no-rustc"),
            clang: ClangSearch::nowhere(),
        };
        let error = judge_lesson(&options).unwrap_err();
        assert!(
            matches!(error, LessonJudgeError::ClangUnavailable),
            "{error}"
        );
        assert!(error.to_string().contains("clang"), "{error}");
        assert!(!workspace.exists());
    }
}
