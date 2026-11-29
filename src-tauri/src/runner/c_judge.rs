//! C の演習の提出の判定の手順（spec/exercise-runner/c-submit.md「手順」の 1〜5、「判定結果」、
//! spec/exercise-runner/limits.md「C の演習」、spec/exercise-runner/submit.md「stdout 方式」の「正規化」「判定結果」、
//! ADR 0266、ADR 0272、ADR 0273、ADR 0289）。
//!
//! - [`judge_c_submission`] は、`c-project/` を組み立て（[`super::c_project`]）、検査なし・検査つきの順にビルドし
//!   （[`super::c_build`]）、メモリリークの検査のライブラリをビルドして（[`super::leak_check`]）から、テストケースを
//!   `cases.json` の順に判定する。アプリの提出と、教材チェックツールの判定が、同じ手順で判定するために使う。
//! - ビルドの出力は、検査なしのビルドは成功しても失敗しても、検査つきのビルドは失敗したときだけ表示する。表示する
//!   ビルドは、決まったときに [`CJudgeHooks::built`] で知らせ、結果（[`CJudged`]）にも順に入れる。メモリリークの検査の
//!   ライブラリのビルドの出力は表示しない。
//! - メモリリークの検査のライブラリのビルドに失敗したとき（ビルド時間の制限を超えたときを含む）は、`compile_error` に
//!   せず、アプリの側の失敗（`Err`）にする。
//! - テストケースごとに、検査つきの実行ファイル `main-checked` を `ASAN_OPTIONS`（[`asan_options`]）を付けて起動し、
//!   結果を c-submit.md「手順」の 3 の表のとおり決める（[`checked_case_result`]）。`memory_error` の `kind`・`location`・
//!   `report` は、検査の報告から取り出す（[`super::sanitizer_report`]）。表で 4 へ進んだテストケースだけ、検査なしの
//!   実行ファイル `main` にライブラリを差し込んで起動し、手順の 4 の表のとおり決める（[`leak_case_result`]）。
//! - 1 テストケースの実行時間の制限は、2 つの起動に別々に当てる。出力量の上限は、検査つきの起動にだけ当てる。
//!   メモリリークの検査の起動の標準出力は、判定に使わないので、読んで捨てる。
//! - ビルドしたばかりの実行ファイルの最初の起動（最初のテストケースの検査つきの起動と、この提出で最初のメモリリークの
//!   検査の起動）が実行時間の制限で止まったときは、前の起動の報告を消して、1 回だけ起動し直す
//!   （[`collect_retrying_first_launch`]）。macOS が最初の起動を待たせて、正しいコードが時間切れになるのを防ぐ。
//! - 1 件失敗しても、残りのテストケースをすべて実行する。`main-checked.dSYM/`（報告の行番号に使う）は消さない。
//! - 進み具合は [`CJudgeHooks::progress`] で知らせる。`build` は 3 つのビルドの間、`judge` はテストケースの実行の間で、
//!   テストケースの結果が決まるたびに `completed` を増やす。
//! - 学習者のプログラムには、アプリが受け取った環境変数をそのまま渡し、判定に要るものだけを足す。`claude` のように
//!   6 つに絞らない（spec/claude-integration/invocation.md「環境変数」）。
//!
//! Tauri の実行時に頼らない（教材チェックツールの判定からも使う。ADR 0273）。

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::time::Duration;

use super::build::BuildStatus;
use super::c_build::{CBuildHandle, CBuildKind, CBuildOutcome, CBuildSpec, start_c_build};
use super::c_project::{assemble_c_project, leakcheck_library};
use super::c_run::signal_message;
use super::judge::{
    CaseDetail, CaseLimits, CaseResult, CaseStatus, JudgeProgress, JudgeResult, JudgeStatus,
    StdoutCase, normalize,
};
use super::leak_check::{
    INSERT_LIBRARIES_ENV, LEAK_REPORT_ENV, LeakReport, leak_report_path, read_leak_report,
    remove_leak_report, start_leak_check_build,
};
use super::process::{
    CollectStdout, Collected, CollectedOutput, Limits, OutputLimit, ProcessSpec, StdinMode,
    Stopper, Termination, TimeoutOutput,
};
use super::run::app_failure;
use super::sanitizer_report::{
    MemoryError, MemoryErrorKind, REPORTS_DIR, read_memory_error, remove_case_reports,
};
use super::submit::{NoHooks, SubmitPhase};
use super::workspace::WorkspaceDir;
use crate::commands::error::{CommandError, ErrorCode};

/// 検査つきの実行ファイルに、メモリの検査の設定を渡す環境変数。
pub const ASAN_OPTIONS_ENV: &str = "ASAN_OPTIONS";

/// メモリリークの検査の結果のファイルが `overflow` だったときに、`runtime_error` の `detail` に続ける 1 行。
pub const LEAK_OVERFLOW_LINE: &str =
    "メモリリークを検査できませんでした（同時に確保している領域が多すぎます）。";
/// メモリリークの検査の起動が終了コード 0 で終わったのに、結果のファイルを使えなかったときに、`runtime_error` の
/// `detail` に続ける 1 行。
pub const LEAK_UNAVAILABLE_LINE: &str = "メモリリークを検査できませんでした（プログラムが、main から戻るか exit を呼ぶ以外の方法で終わりました）。";

/// `case_number` 番目（最初を 1 とする）のテストケースで、検査つきの実行ファイルに渡す `ASAN_OPTIONS` の値
/// （c-submit.md「手順」の 2）。`log_path` は `c-project/` からの相対パスで書く。
pub fn asan_options(case_number: usize) -> String {
    format!(
        "detect_stack_use_after_return=1:allocator_may_return_null=1:\
         external_symbolizer_path=/usr/bin/atos:log_path={REPORTS_DIR}/case-{case_number}"
    )
}

/// メモリリーク（`kind` が `leak`）の `report` の文（c-submit.md「判定結果」）。
pub fn leak_report_text(count: u64, bytes: u64) -> String {
    format!("解放されていない領域が {count} 件あります（合計 {bytes} バイト）。")
}

/// C の演習の提出で判定するもの。
#[derive(Debug, Clone, Copy)]
pub struct CJudgeRequest<'a> {
    pub workspace: &'a WorkspaceDir,
    /// 検出した `clang` の絶対パス。
    pub clang: &'a Path,
    /// エディタ上の全ファイル（キーはファイルパス）。`main.c` だけを受け付ける。
    pub files: &'a BTreeMap<String, String>,
    /// テストケース（`cases.json`）。この順に実行する。
    pub cases: &'a [StdoutCase],
    /// ビルド時間の制限。3 つのビルドのそれぞれ（`clang` の起動 1 回ごと）に当てる。
    pub build_time: Duration,
    /// 1 テストケースの制限値。実行時間は 2 つの起動に別々に当て、出力量は検査つきの起動にだけ当てる。
    pub limits: CaseLimits,
}

/// 判定の手順の途中で呼ぶもの。アプリの提出は、止める操作の受け付けと、イベントの送信に使う。
/// 教材チェックツールの判定は、何もしない既定の実装（[`NoHooks`]）を使う。
pub trait CJudgeHooks {
    /// 止める指示があったか。
    fn stop_requested(&self) -> bool {
        false
    }
    /// ビルドを始めた（3 つのビルドのそれぞれで呼ぶ）。
    fn building(&self, _build: CBuildHandle) {}
    /// 表示するビルドの出力が決まった。検査なしのビルドが終わったとき（成功と失敗）と、検査つきのビルドに失敗した
    /// ときに呼ぶ。止めたときと、メモリリークの検査のライブラリのビルドでは呼ばない。
    fn built(&self, _kind: CBuildKind, _built: &CBuildOutcome) {}
    /// テストケースの実行を始めた。
    fn judging(&self, _stopper: Stopper) {}
    /// テストケースの実行が終わった。
    fn judged(&self) {}
    /// 判定の進み具合が変わった。
    fn progress(&self, _phase: SubmitPhase, _completed: usize, _total: Option<usize>) {}
}

impl CJudgeHooks for NoHooks {}

/// 出力を表示するビルド。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ShownBuild {
    pub kind: CBuildKind,
    pub outcome: CBuildOutcome,
}

/// 判定の手順の結果。
#[derive(Debug)]
pub enum CJudged {
    /// 途中で止めた。
    Stopped,
    /// 検査なしか検査つきのビルドに失敗した（ビルド時間の制限を超えたときを含む）。テストケースは 1 件も実行していない。
    /// `shown` は、出力を表示するビルドを、表示する順に並べたもの（検査なしのビルドと、検査つきのビルドに失敗したときは
    /// 検査つきのビルド）。
    CompileError { shown: Vec<ShownBuild> },
    /// テストケースを実行した。`shown` は、出力を表示するビルド（検査なしのビルドだけ）。
    Done {
        result: JudgeResult,
        shown: Vec<ShownBuild>,
    },
}

/// C の演習の提出の判定の手順（c-submit.md「手順」の 1〜5）。アプリの側の失敗（メモリリークの検査のライブラリの
/// ビルドの失敗を含む）は `Err` で返す。
pub fn judge_c_submission(
    request: &CJudgeRequest<'_>,
    hooks: &dyn CJudgeHooks,
) -> Result<CJudged, CommandError> {
    if hooks.stop_requested() {
        return Ok(CJudged::Stopped);
    }
    hooks.progress(SubmitPhase::Build, 0, None);
    // ファイルパスを満たさないときは invalid_argument、書き込めないときは io_error になる。
    assemble_c_project(request.workspace, request.files)?;

    let mut shown = Vec::new();
    for kind in [CBuildKind::Unchecked, CBuildKind::Checked] {
        let built = build(request, kind, hooks)?;
        // ビルドが終わる直前に止める指示が来たときも、ビルドの出力を表示しない。
        if built.status == BuildStatus::Stopped || hooks.stop_requested() {
            return Ok(CJudged::Stopped);
        }
        let succeeded = built.status == BuildStatus::Succeeded;
        // 検査つきのビルドの出力は、失敗したときだけ表示する（同じ警告を 2 回表示しない）。
        if kind == CBuildKind::Unchecked || !succeeded {
            hooks.built(kind, &built);
            shown.push(ShownBuild {
                kind,
                outcome: built,
            });
        }
        if !succeeded {
            return Ok(CJudged::CompileError { shown });
        }
    }

    let running = start_leak_check_build(request.clang, request.workspace, request.build_time)
        .map_err(|error| {
            app_failure(
                "メモリリークの検査のライブラリをビルドできませんでした。",
                error,
            )
        })?;
    hooks.building(running.handle());
    let library = running.wait().map_err(|error| {
        app_failure(
            "メモリリークの検査のライブラリのビルドの結果を受け取れませんでした。",
            error,
        )
    })?;
    if library.status == BuildStatus::Stopped || hooks.stop_requested() {
        return Ok(CJudged::Stopped);
    }
    if library.status != BuildStatus::Succeeded {
        return Err(library_build_failure(&library));
    }

    let run = CaseRun {
        project_dir: request.workspace.c_project(),
        library: std::path::absolute(leakcheck_library(request.workspace)).map_err(|error| {
            app_failure(
                "メモリリークの検査のライブラリの場所を決められませんでした。",
                error,
            )
        })?,
        cases: request.cases,
        limits: request.limits,
    };
    let stopper = Stopper::new();
    hooks.judging(stopper.clone());
    hooks.progress(SubmitPhase::Judge, 0, Some(request.cases.len()));
    let result = judge_cases(&run, &stopper, |step| {
        hooks.progress(SubmitPhase::Judge, step.completed, Some(step.total));
    });
    hooks.judged();

    // 判定の途中か、最後のテストケースが終わった直後に止める指示が来たときは、判定の結果にかかわらず止めた提出にする
    // （ADR 0202）。
    if hooks.stop_requested() {
        return Ok(CJudged::Stopped);
    }
    let result = result.map_err(|error| app_failure("判定できませんでした。", error))?;
    if result.status == JudgeStatus::Stopped {
        return Ok(CJudged::Stopped);
    }
    Ok(CJudged::Done { result, shown })
}

/// 検査なしか検査つきのビルドをして、終わるまで待つ。
fn build(
    request: &CJudgeRequest<'_>,
    kind: CBuildKind,
    hooks: &dyn CJudgeHooks,
) -> Result<CBuildOutcome, CommandError> {
    let mut spec = CBuildSpec::new(request.clang, request.workspace.c_project(), kind);
    spec.time_limit = request.build_time;
    let running = start_c_build(spec)
        .map_err(|error| app_failure("clang を起動できませんでした。", error))?;
    hooks.building(running.handle());
    running
        .wait()
        .map_err(|error| app_failure("ビルドの結果を受け取れませんでした。", error))
}

/// メモリリークの検査のライブラリのビルドに失敗したときの、アプリの側の失敗。`detail` に、ビルドの出力（`clang` の
/// 出力と、ビルド時間の制限を超えたときはその旨）を入れる。
fn library_build_failure(library: &CBuildOutcome) -> CommandError {
    let output: String = library
        .output
        .iter()
        .map(|piece| piece.text.as_str())
        .collect();
    let status = match library.status {
        BuildStatus::TimedOut => "ビルド時間の制限を超えた".to_string(),
        BuildStatus::Failed {
            exit_code: Some(code),
        } => format!("clang が終了コード {code} で終わった"),
        _ => "clang がふつうに終わらなかった".to_string(),
    };
    CommandError {
        code: ErrorCode::Internal,
        message: "メモリリークの検査のライブラリをビルドできませんでした。".into(),
        detail: Some(if output.is_empty() {
            status
        } else {
            format!("{status}\n{output}")
        }),
    }
}

/// テストケースを実行するのに使うもの。
struct CaseRun<'a> {
    /// `c-project/`。実行ファイルの作業ディレクトリにする。
    project_dir: PathBuf,
    /// メモリリークの検査のライブラリの絶対パス。
    library: PathBuf,
    cases: &'a [StdoutCase],
    limits: CaseLimits,
}

/// テストケースを順に実行して判定する（c-submit.md「手順」の 2〜5）。テストケースの結果が決まるたびに
/// `on_progress` を呼ぶ。`stop` で止めたときは、残りのテストケースを実行せずに、途中で止めた判定結果を返す。
/// 実行ファイルを起動できなかったとき、報告のファイルを読めなかったときなど、アプリの側の失敗は `Err` で返す。
fn judge_cases<F>(run: &CaseRun<'_>, stop: &Stopper, mut on_progress: F) -> io::Result<JudgeResult>
where
    F: FnMut(JudgeProgress),
{
    let reports = run.project_dir.join(REPORTS_DIR);
    fs::create_dir_all(&reports)?;
    let total = run.cases.len();
    let mut results = Vec::with_capacity(total);
    // この提出で、メモリリークの検査の起動をもうしたか。
    let mut leak_checked = false;
    for (index, case) in run.cases.iter().enumerate() {
        let number = index + 1;
        // 最初のテストケースの検査つきの起動は、ビルドしたばかりの `main-checked` の最初の起動である。
        let checked = collect_retrying_first_launch(
            stop,
            number == 1,
            CollectStdout::Keep,
            || checked_process(run, case, number),
            || remove_case_reports(&reports, number),
        )?;
        let memory_error = match (checked.output.termination, checked.pid) {
            (Termination::Stopped, _) | (_, None) => return Ok(JudgeResult::stopped()),
            // 時間切れと出力過多は、表で memory_error より上の行なので、報告を読まない。
            (Termination::TimedOut | Termination::OutputLimitExceeded, _) => None,
            (_, Some(pid)) => read_memory_error(&reports, number, pid)?,
        };
        let result = match checked_case_result(case, &checked.output, memory_error) {
            None => return Ok(JudgeResult::stopped()),
            Some(CheckedOutcome::Decided(result)) => result,
            Some(CheckedOutcome::CheckLeaks) => {
                // この提出で最初のメモリリークの検査の起動は、ビルドしたばかりの `main` とライブラリの最初の起動である。
                // 最初のテストケースとは限らない。
                let first_launch = !leak_checked;
                leak_checked = true;
                let leak = collect_retrying_first_launch(
                    stop,
                    first_launch,
                    CollectStdout::Discard,
                    || leak_check_process(run, case, number),
                    || remove_leak_report(&reports, number),
                )?;
                let report = read_leak_report(&reports, number);
                match leak_case_result(case, &leak.output, report) {
                    None => return Ok(JudgeResult::stopped()),
                    Some(result) => result,
                }
            }
        };
        results.push(result);
        on_progress(JudgeProgress {
            completed: results.len(),
            total,
        });
    }
    Ok(JudgeResult::from_cases(results))
}

/// `process` のプロセスを起動して、終わるまで待つ。`first_launch` が真（ビルドしたばかりの実行ファイルの最初の
/// 起動）で、1 テストケースの実行時間の制限で止めたときは、`clear` で前の起動の報告を消してから、1 回だけ起動し直し、
/// その結果を返す（c-submit.md「手順」の、5 の後の項目。ADR 0289）。
///
/// macOS は、ビルドしたばかりの実行ファイルを最初に起動するとき、動き出す前に待たせる。止めても待ちは裏で進むので、
/// 起動し直すと、待ちの残りだけを待つ（documents/verification/issue-352-relaunch-after-first-launch-wait.md）。
fn collect_retrying_first_launch(
    stop: &Stopper,
    first_launch: bool,
    stdout: CollectStdout,
    process: impl Fn() -> ProcessSpec,
    clear: impl FnOnce() -> io::Result<()>,
) -> io::Result<Collected> {
    let collected = stop.collect(process(), stdout)?;
    if !first_launch || collected.output.termination != Termination::TimedOut {
        return Ok(collected);
    }
    clear()?;
    // 止める指示が先に来ていたときは、起動せずに止めた結果が返る。
    stop.collect(process(), stdout)
}

/// 検査つきの実行ファイルで、テストケース 1 件を動かすプロセス（c-submit.md「手順」の 2）。
fn checked_process(run: &CaseRun<'_>, case: &StdoutCase, number: usize) -> ProcessSpec {
    let mut process = ProcessSpec::new(
        run.project_dir.join(CBuildKind::Checked.output_file()),
        &run.project_dir,
        Limits {
            time: run.limits.time,
            output: OutputLimit::Stdout(run.limits.stdout),
        },
    );
    process.envs = vec![(
        OsString::from(ASAN_OPTIONS_ENV),
        OsString::from(asan_options(number)),
    )];
    process.stdin = StdinMode::Input(case.stdin.clone().into_bytes());
    // 時間切れの `detail` に、止めるまでに受け取った標準エラー出力を使う。
    process.on_timeout = TimeoutOutput::Deliver;
    process
}

/// 検査なしの実行ファイルにメモリリークの検査のライブラリを差し込んで、テストケース 1 件を動かすプロセス
/// （c-submit.md「手順」の 4）。出力量の上限は当てない（標準出力は判定に使わず、読んで捨てる）。
fn leak_check_process(run: &CaseRun<'_>, case: &StdoutCase, number: usize) -> ProcessSpec {
    let mut process = ProcessSpec::new(
        run.project_dir.join(CBuildKind::Unchecked.output_file()),
        &run.project_dir,
        Limits {
            time: run.limits.time,
            // 標準出力は数えず（上限を数えきれない大きさにする）、標準エラー出力は先頭だけを受け取る。
            output: OutputLimit::Stdout(usize::MAX),
        },
    );
    process.envs = vec![
        (
            OsString::from(INSERT_LIBRARIES_ENV),
            run.library.clone().into_os_string(),
        ),
        (
            OsString::from(LEAK_REPORT_ENV),
            OsString::from(leak_report_path(number)),
        ),
    ];
    process.stdin = StdinMode::Input(case.stdin.clone().into_bytes());
    process.on_timeout = TimeoutOutput::Deliver;
    process
}

/// 検査つきの起動の後に決まったこと。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum CheckedOutcome {
    /// テストケースの結果が決まった。
    Decided(CaseResult),
    /// 通ったので、メモリリークを検査する（c-submit.md「手順」の 3 の表の「4 へ進む」）。
    CheckLeaks,
}

/// 検査つきの起動の結果から、c-submit.md「手順」の 3 の表を上の行から順に当てはめて決める。`memory_error` は、
/// 検査の報告から取り出したもの（誤りの行のある報告が無ければ `None`）。止める操作で止めたときは `None`。
pub fn checked_case_result(
    case: &StdoutCase,
    collected: &CollectedOutput,
    memory_error: Option<MemoryError>,
) -> Option<CheckedOutcome> {
    let decided = |status, detail| {
        Some(CheckedOutcome::Decided(CaseResult {
            name: case.name.clone(),
            status,
            detail: Some(detail),
        }))
    };
    let output_detail = || CaseDetail::Output {
        input: case.stdin.clone(),
        expected: case.expected_stdout.clone(),
        actual: collected.stdout.clone(),
    };
    match collected.termination {
        Termination::Stopped => return None,
        Termination::TimedOut => {
            return decided(
                CaseStatus::Timeout,
                CaseDetail::Stderr(collected.stderr.clone()),
            );
        }
        Termination::OutputLimitExceeded => return decided(CaseStatus::Fail, output_detail()),
        Termination::Exited(_) | Termination::Signaled(_) => {}
    }
    if let Some(error) = memory_error {
        return decided(CaseStatus::MemoryError, CaseDetail::Memory(error));
    }
    match collected.termination {
        Termination::Exited(0) => {
            if normalize(&collected.stdout) == normalize(&case.expected_stdout) {
                Some(CheckedOutcome::CheckLeaks)
            } else {
                decided(CaseStatus::Fail, output_detail())
            }
        }
        _ => decided(
            CaseStatus::RuntimeError,
            CaseDetail::Stderr(runtime_error_detail(collected, None)),
        ),
    }
}

/// メモリリークの検査の起動の結果と、結果のファイルから読んだもの（`report`）から、c-submit.md「手順」の 4 の表を
/// 上の行から順に当てはめて決める。`report` は、終了コード 0 で終わったときだけ使う。止める操作で止めたときは `None`。
pub fn leak_case_result(
    case: &StdoutCase,
    collected: &CollectedOutput,
    report: LeakReport,
) -> Option<CaseResult> {
    let (status, detail) = match collected.termination {
        Termination::Stopped => return None,
        Termination::TimedOut => (
            CaseStatus::Timeout,
            Some(CaseDetail::Stderr(collected.stderr.clone())),
        ),
        // 出力量の上限は当てていないので、ここには来ない。来たときは、ふつうに終わらなかったものとする。
        Termination::OutputLimitExceeded | Termination::Signaled(_) => (
            CaseStatus::RuntimeError,
            Some(CaseDetail::Stderr(runtime_error_detail(collected, None))),
        ),
        Termination::Exited(code) if code != 0 => (
            CaseStatus::RuntimeError,
            Some(CaseDetail::Stderr(runtime_error_detail(collected, None))),
        ),
        Termination::Exited(_) => match report {
            LeakReport::Leaks { count: 0, .. } => (CaseStatus::Pass, None),
            LeakReport::Leaks { count, bytes } => (
                CaseStatus::MemoryError,
                Some(CaseDetail::Memory(MemoryError {
                    kind: MemoryErrorKind::Leak,
                    location: None,
                    report: leak_report_text(count, bytes),
                })),
            ),
            LeakReport::Overflow => (
                CaseStatus::RuntimeError,
                Some(CaseDetail::Stderr(runtime_error_detail(
                    collected,
                    Some(LEAK_OVERFLOW_LINE),
                ))),
            ),
            LeakReport::Unavailable(_) => (
                CaseStatus::RuntimeError,
                Some(CaseDetail::Stderr(runtime_error_detail(
                    collected,
                    Some(LEAK_UNAVAILABLE_LINE),
                ))),
            ),
        },
    };
    Some(CaseResult {
        name: case.name.clone(),
        status,
        detail,
    })
}

/// `runtime_error` の `detail`（c-submit.md「判定結果」）。標準エラー出力の先頭に、シグナルで終わったときは
/// シグナルの 1 行（c-run.md「シグナルで終わったとき」）を、メモリリークを検査できなかったときは `leak_line` を続ける。
fn runtime_error_detail(collected: &CollectedOutput, leak_line: Option<&str>) -> String {
    let signal_line = match collected.termination {
        Termination::Signaled(signal) => Some(signal_message(signal)),
        _ => None,
    };
    let mut detail = collected.stderr.clone();
    for line in signal_line.as_deref().into_iter().chain(leak_line) {
        if !detail.is_empty() && !detail.ends_with('\n') {
            detail.push('\n');
        }
        detail.push_str(line);
    }
    detail
}

#[cfg(test)]
mod tests;
