//! C の演習の提出の判定の部品のテスト。
//!
//! - 結果の決め方の表と、判定結果の組み立て（`memory_error` があれば `wrong` など）と、起動するプロセスの指定は、
//!   どの OS でも実行する。
//! - 手順の流れ（ビルドの順と表示するビルド、ライブラリのビルドの失敗、進み具合、止める操作、環境変数）は、`clang`
//!   と学習者のプログラムの代わりの `/bin/sh` のスクリプトで、どの OS でも確かめる。
//! - 実物の `clang` で作ったプログラムで結果の決め方の表を確かめるテストは、macOS のときだけ実行する
//!   （spec/non-functional/testing.md「CI」、ADR 0276）。

use std::{
    cell::{Cell, RefCell},
    collections::BTreeMap,
    fs,
    os::unix::fs::PermissionsExt,
    path::PathBuf,
    process::Command,
};

use super::*;
use crate::runner::leak_check::LeakReportProblem;

fn case(name: &str, stdin: &str, expected: &str) -> StdoutCase {
    StdoutCase {
        name: name.into(),
        stdin: stdin.into(),
        expected_stdout: expected.into(),
    }
}

fn collected(termination: Termination, stdout: &str, stderr: &str) -> CollectedOutput {
    CollectedOutput {
        termination,
        stdout: stdout.into(),
        stderr: stderr.into(),
    }
}

fn result(status: CaseStatus, detail: Option<CaseDetail>) -> CaseResult {
    CaseResult {
        name: "基本".into(),
        status,
        detail,
    }
}

fn decided(status: CaseStatus, detail: CaseDetail) -> Option<CheckedOutcome> {
    Some(CheckedOutcome::Decided(result(status, Some(detail))))
}

fn use_after_free() -> MemoryError {
    MemoryError {
        kind: MemoryErrorKind::UseAfterFree,
        location: Some("main.c:10".into()),
        report: "ERROR: AddressSanitizer: heap-use-after-free".into(),
    }
}

fn stderr(text: &str) -> CaseDetail {
    CaseDetail::Stderr(text.into())
}

// ---- 決まった値 ----

#[test]
fn asan_options_follow_the_spec() {
    assert_eq!(
        asan_options(3),
        "detect_stack_use_after_return=1:allocator_may_return_null=1:\
         external_symbolizer_path=/usr/bin/atos:log_path=reports/case-3"
    );
}

#[test]
fn the_leak_report_and_the_lines_follow_the_spec() {
    assert_eq!(
        leak_report_text(2, 24),
        "解放されていない領域が 2 件あります（合計 24 バイト）。"
    );
    assert_eq!(
        LEAK_OVERFLOW_LINE,
        "メモリリークを検査できませんでした（同時に確保している領域が多すぎます）。"
    );
    assert_eq!(
        LEAK_UNAVAILABLE_LINE,
        "メモリリークを検査できませんでした（プログラムが、main から戻るか exit を呼ぶ以外の方法で終わりました）。"
    );
}

// ---- 手順の 3 の表 ----

#[test]
fn timeout_comes_before_everything_else() {
    let case = case("基本", "1\n", "1\n");
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::TimedOut, "1\n", "途中"),
            Some(use_after_free())
        ),
        decided(CaseStatus::Timeout, stderr("途中"))
    );
}

#[test]
fn too_much_output_is_fail_before_memory_errors() {
    let case = case("基本", "1\n", "1\n");
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::OutputLimitExceeded, "aaaa", "e"),
            Some(use_after_free())
        ),
        decided(
            CaseStatus::Fail,
            CaseDetail::Output {
                input: "1\n".into(),
                expected: "1\n".into(),
                actual: "aaaa".into(),
            }
        )
    );
}

#[test]
fn a_memory_error_wins_even_when_the_output_matches_or_the_exit_code_is_not_zero() {
    let case = case("基本", "", "7\n");
    for termination in [
        Termination::Exited(0),
        Termination::Exited(1),
        Termination::Signaled(libc::SIGABRT),
    ] {
        assert_eq!(
            checked_case_result(
                &case,
                &collected(termination, "7\n", "=="),
                Some(use_after_free())
            ),
            decided(
                CaseStatus::MemoryError,
                CaseDetail::Memory(use_after_free())
            ),
            "{termination:?}"
        );
    }
}

#[test]
fn a_nonzero_exit_or_a_signal_is_runtime_error_even_when_the_output_matches() {
    let case = case("基本", "", "7\n");
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::Exited(3), "7\n", "e\n"),
            None
        ),
        decided(CaseStatus::RuntimeError, stderr("e\n"))
    );
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::Signaled(libc::SIGSEGV), "7\n", "e"),
            None
        ),
        decided(
            CaseStatus::RuntimeError,
            stderr("e\nシグナル SIGSEGV で終了しました（不正なメモリアクセス）")
        )
    );
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::Signaled(libc::SIGTERM), "", ""),
            None
        ),
        decided(
            CaseStatus::RuntimeError,
            stderr("シグナル SIGTERM で終了しました")
        )
    );
}

#[test]
fn a_different_output_is_fail_and_a_matching_one_goes_on_to_the_leak_check() {
    let case = case("基本", "in", "a\nb\n");
    assert_eq!(
        checked_case_result(&case, &collected(Termination::Exited(0), "a\n", ""), None),
        decided(
            CaseStatus::Fail,
            CaseDetail::Output {
                input: "in".into(),
                expected: "a\nb\n".into(),
                actual: "a\n".into(),
            }
        )
    );
    // 出力は正規化して比べる。
    assert_eq!(
        checked_case_result(
            &case,
            &collected(Termination::Exited(0), "a  \r\nb\n\n", "警告"),
            None
        ),
        Some(CheckedOutcome::CheckLeaks)
    );
}

#[test]
fn a_stopped_checked_run_has_no_result() {
    let case = case("基本", "", "");
    assert_eq!(
        checked_case_result(&case, &collected(Termination::Stopped, "", ""), None),
        None
    );
}

// ---- 手順の 4 の表 ----

const MISSING: LeakReport = LeakReport::Unavailable(LeakReportProblem::Missing);

#[test]
fn leak_check_timeout_and_nonzero_exits_are_decided_before_the_report() {
    let case = case("基本", "", "");
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::TimedOut, "", "途中"),
            MISSING
        ),
        Some(result(CaseStatus::Timeout, Some(stderr("途中"))))
    );
    // 終了コード 0 以外では、結果のファイルが無くても、検査できなかった 1 行を続けない。
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::Exited(2), "", "e"),
            LeakReport::Leaks { count: 0, bytes: 0 }
        ),
        Some(result(CaseStatus::RuntimeError, Some(stderr("e"))))
    );
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::Signaled(libc::SIGABRT), "", ""),
            MISSING
        ),
        Some(result(
            CaseStatus::RuntimeError,
            Some(stderr(
                "シグナル SIGABRT で終了しました（異常終了。free の誤り、配列の範囲外への書き込み、abort の呼び出しなど）"
            ))
        ))
    );
}

#[test]
fn an_unusable_report_after_exit_zero_is_runtime_error_with_the_line() {
    let case = case("基本", "", "");
    for problem in [
        LeakReportProblem::Missing,
        LeakReportProblem::Unreadable,
        LeakReportProblem::Malformed,
    ] {
        for (stderr_head, detail) in [
            ("", LEAK_UNAVAILABLE_LINE.to_string()),
            ("警告\n", format!("警告\n{LEAK_UNAVAILABLE_LINE}")),
            ("警告", format!("警告\n{LEAK_UNAVAILABLE_LINE}")),
        ] {
            assert_eq!(
                leak_case_result(
                    &case,
                    &collected(Termination::Exited(0), "", stderr_head),
                    LeakReport::Unavailable(problem)
                ),
                Some(result(CaseStatus::RuntimeError, Some(stderr(&detail)))),
                "{problem:?} {stderr_head:?}"
            );
        }
    }
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::Exited(0), "", "w\n"),
            LeakReport::Overflow
        ),
        Some(result(
            CaseStatus::RuntimeError,
            Some(stderr(&format!("w\n{LEAK_OVERFLOW_LINE}")))
        ))
    );
}

#[test]
fn unfreed_regions_are_a_leak_and_none_is_pass() {
    let case = case("基本", "", "");
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::Exited(0), "", "e"),
            LeakReport::Leaks {
                count: 2,
                bytes: 24
            }
        ),
        Some(result(
            CaseStatus::MemoryError,
            Some(CaseDetail::Memory(MemoryError {
                kind: MemoryErrorKind::Leak,
                location: None,
                report: "解放されていない領域が 2 件あります（合計 24 バイト）。".into(),
            }))
        ))
    );
    assert_eq!(
        leak_case_result(
            &case,
            &collected(Termination::Exited(0), "", "e"),
            LeakReport::Leaks { count: 0, bytes: 0 }
        ),
        Some(result(CaseStatus::Pass, None))
    );
    assert_eq!(
        leak_case_result(&case, &collected(Termination::Stopped, "", ""), MISSING),
        None
    );
}

// ---- 判定結果の組み立て ----

#[test]
fn a_memory_error_makes_the_judgement_wrong_and_is_serialized_as_an_object() {
    let leak = CaseResult {
        name: "リーク".into(),
        status: CaseStatus::MemoryError,
        detail: Some(CaseDetail::Memory(MemoryError {
            kind: MemoryErrorKind::Leak,
            location: None,
            report: leak_report_text(1, 16),
        })),
    };
    let uaf = CaseResult {
        name: "解放後".into(),
        status: CaseStatus::MemoryError,
        detail: Some(CaseDetail::Memory(use_after_free())),
    };
    let pass = CaseResult {
        name: "基本".into(),
        status: CaseStatus::Pass,
        detail: None,
    };

    let only_memory_error = JudgeResult::from_cases(vec![leak.clone()]);
    assert_eq!(only_memory_error.status, JudgeStatus::Wrong);
    assert_eq!((only_memory_error.passed, only_memory_error.total), (0, 1));

    let judged = JudgeResult::from_cases(vec![pass, leak, uaf]);
    assert_eq!(judged.status, JudgeStatus::Wrong);
    assert_eq!(
        serde_json::to_value(&judged).unwrap(),
        serde_json::json!({
            "status": "wrong",
            "passed": 1,
            "total": 3,
            "cases": [
                { "name": "基本", "status": "pass", "detail": null },
                {
                    "name": "リーク",
                    "status": "memory_error",
                    "detail": {
                        "kind": "leak",
                        "location": null,
                        "report": "解放されていない領域が 1 件あります（合計 16 バイト）。"
                    }
                },
                {
                    "name": "解放後",
                    "status": "memory_error",
                    "detail": {
                        "kind": "use_after_free",
                        "location": "main.c:10",
                        "report": "ERROR: AddressSanitizer: heap-use-after-free"
                    }
                }
            ]
        })
    );
}

// ---- 起動するプロセス ----

#[test]
fn the_checked_run_and_the_leak_check_run_are_started_as_the_spec_says() {
    let cases = [case("基本", "入力\n", "出力\n")];
    let limits = CaseLimits {
        time: Duration::from_secs(7),
        stdout: 123,
    };
    let run = CaseRun {
        project_dir: PathBuf::from("/data/workspace/c-project"),
        library: PathBuf::from("/data/workspace/c-project/leakcheck/libprogrust_leakcheck.dylib"),
        cases: &cases,
        limits,
    };

    let checked = checked_process(&run, &cases[0], 2);
    assert_eq!(
        checked.program,
        PathBuf::from("/data/workspace/c-project/main-checked")
    );
    assert_eq!(
        checked.current_dir,
        PathBuf::from("/data/workspace/c-project")
    );
    assert!(checked.args.is_empty());
    // アプリの環境変数に、ASAN_OPTIONS だけを足す。
    assert_eq!(
        checked.envs,
        [(
            OsString::from("ASAN_OPTIONS"),
            OsString::from(asan_options(2))
        )]
    );
    assert_eq!(
        checked.stdin,
        StdinMode::Input("入力\n".as_bytes().to_vec())
    );
    assert_eq!(
        checked.limits,
        Limits {
            time: Duration::from_secs(7),
            output: OutputLimit::Stdout(123),
        }
    );
    assert_eq!(checked.on_timeout, TimeoutOutput::Deliver);

    let leak = leak_check_process(&run, &cases[0], 2);
    assert_eq!(
        leak.program,
        PathBuf::from("/data/workspace/c-project/main")
    );
    assert_eq!(leak.current_dir, PathBuf::from("/data/workspace/c-project"));
    assert!(leak.args.is_empty());
    // アプリの環境変数に、ライブラリの絶対パスと結果のファイルの相対パスだけを足す。
    assert_eq!(
        leak.envs,
        [
            (
                OsString::from("DYLD_INSERT_LIBRARIES"),
                OsString::from("/data/workspace/c-project/leakcheck/libprogrust_leakcheck.dylib")
            ),
            (
                OsString::from("PROGRUST_LEAK_REPORT"),
                OsString::from("reports/leak-2")
            ),
        ]
    );
    assert_eq!(leak.stdin, StdinMode::Input("入力\n".as_bytes().to_vec()));
    // 実行時間の制限は別に当て、出力量の上限は当てない。
    assert_eq!(
        leak.limits,
        Limits {
            time: Duration::from_secs(7),
            output: OutputLimit::Stdout(usize::MAX),
        }
    );
    assert_eq!(leak.on_timeout, TimeoutOutput::Deliver);
}

// ---- clang と学習者のプログラムの代わりのスクリプトで、手順の流れを確かめる ----

/// 検査つきの実行ファイルの代わり。標準入力の内容で動きを変える。`ASAN_OPTIONS` の `log_path` に、検査の報告の
/// 代わりを書く。
const FAKE_CHECKED: &str = r#"#!/bin/sh
input=$(cat)
log="${ASAN_OPTIONS##*log_path=}"
n="${log##*case-}"
env > "reports/env-checked-$n"
pwd > "reports/pwd-checked-$n"
case "$input" in
  mem)
    printf '==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x1\n    #0 0x2 in main main.c:5\n=====\nSUMMARY: AddressSanitizer: heap-use-after-free main.c:5 in main\n' > "$log.$$"
    echo mem
    exit 1 ;;
  *) echo "$input" ;;
esac
"#;

/// 検査なしの実行ファイルの代わり。標準入力の内容で、メモリリークの検査の結果のファイルを書く。
const FAKE_UNCHECKED: &str = r#"#!/bin/sh
input=$(cat)
env > "$PROGRUST_LEAK_REPORT.env"
pwd > "$PROGRUST_LEAK_REPORT.pwd"
echo "$PROGRUST_LEAK_REPORT" >> leak-runs.txt
case "$input" in
  ok) printf '0\n0\n' > "$PROGRUST_LEAK_REPORT" ;;
  leak) printf '2\n24\n' > "$PROGRUST_LEAK_REPORT" ;;
  *) ;;
esac
echo "判定に使わない出力"
"#;

/// 検査つきの実行ファイルの代わりで、起動のやり直しを確かめるもの。起動するたびに、テストケースの番号を
/// `checked-runs.txt` に足す。標準入力の内容で動きを変える。
///
/// - `slow` で始まる: テストケースごとに、最初の起動だけ、検査の報告の代わり（誤りの行のあるもの）を書いてから
///   止まらなくなる。やり直す前に消されなければ、やり直した起動の結果が `memory_error` になる。2 回目からは入力を書く。
/// - `hang`: 標準エラー出力に何回目の起動かを書いて、止まらなくなる。
/// - `wrong`: 違う出力を書く。
/// - そのほか: 入力を書く。
const FAKE_CHECKED_RETRY: &str = r#"#!/bin/sh
input=$(cat)
log="${ASAN_OPTIONS##*log_path=}"
n="${log##*case-}"
echo "$n" >> checked-runs.txt
case "$input" in
  slow*)
    if [ ! -e "checked-started-$n" ]; then
      : > "checked-started-$n"
      printf '==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x1\n    #0 0x2 in main main.c:5\nSUMMARY: AddressSanitizer: heap-use-after-free main.c:5 in main\n' > "$log.$$"
      exec sleep 60
    fi
    echo "$input" ;;
  hang)
    echo "run-$(grep -c . checked-runs.txt)" >&2
    exec sleep 60 ;;
  wrong) echo different ;;
  *) echo "$input" ;;
esac
"#;

/// 検査なしの実行ファイルの代わりで、起動のやり直しを確かめるもの。起動するたびに、結果のファイルのパスを
/// `leak-runs.txt` に足す。標準入力の内容で動きを変える。
///
/// - `slow` を含む: 結果のファイルごとに、最初の起動だけ、メモリリークのある結果を書いてから止まらなくなる。
///   2 回目からは、入力が `-none` で終わるときは結果を書かず、そのほかは解放し忘れが無い結果を書く。
/// - `hang`: 止まらなくなる。
/// - そのほか: 解放し忘れが無い結果を書く。
const FAKE_UNCHECKED_RETRY: &str = r#"#!/bin/sh
input=$(cat)
echo "$PROGRUST_LEAK_REPORT" >> leak-runs.txt
case "$input" in
  hang) exec sleep 60 ;;
  *slow*)
    if [ ! -e "$PROGRUST_LEAK_REPORT.started" ]; then
      : > "$PROGRUST_LEAK_REPORT.started"
      printf '2\n24\n' > "$PROGRUST_LEAK_REPORT"
      exec sleep 60
    fi
    case "$input" in
      *-none) ;;
      *) printf '0\n0\n' > "$PROGRUST_LEAK_REPORT" ;;
    esac ;;
  *) printf '0\n0\n' > "$PROGRUST_LEAK_REPORT" ;;
esac
"#;

/// 3 つのビルドで、それぞれ `clang` の代わりが実行するスクリプトの本体。
struct FakeBuilds<'a> {
    unchecked: &'a str,
    checked: &'a str,
    library: &'a str,
}

const BUILDS_OK: FakeBuilds<'static> = FakeBuilds {
    unchecked: "echo 'main.c:1:1: warning: 検査なし' >&2\ncp \"$FAKE/main.sh\" main",
    checked: "echo 'main.c:1:1: warning: 検査つき' >&2\ncp \"$FAKE/main-checked.sh\" main-checked",
    library: ": > leakcheck/libprogrust_leakcheck.dylib",
};

/// 起動のやり直しを確かめるときのビルド。
const BUILDS_RETRY: FakeBuilds<'static> = FakeBuilds {
    unchecked: "cp \"$FAKE/main-retry.sh\" main",
    checked: "cp \"$FAKE/main-checked-retry.sh\" main-checked",
    library: ": > leakcheck/libprogrust_leakcheck.dylib",
};

struct Fake {
    _temp: tempfile::TempDir,
    workspace: WorkspaceDir,
    clang: PathBuf,
    files: BTreeMap<String, String>,
}

impl Fake {
    fn new(builds: &FakeBuilds<'_>) -> Self {
        let temp = tempfile::tempdir().unwrap();
        let fake = temp.path().join("fake");
        fs::create_dir_all(&fake).unwrap();
        for (name, content) in [
            ("main-checked.sh", FAKE_CHECKED),
            ("main.sh", FAKE_UNCHECKED),
            ("main-checked-retry.sh", FAKE_CHECKED_RETRY),
            ("main-retry.sh", FAKE_UNCHECKED_RETRY),
        ] {
            let path = fake.join(name);
            fs::write(&path, content).unwrap();
            fs::set_permissions(&path, fs::Permissions::from_mode(0o755)).unwrap();
        }
        let script = format!(
            "#!/bin/sh\nFAKE='{}'\nout=''\nprev=''\nfor arg in \"$@\"; do\n  if [ \"$prev\" = '-o' ]; then out=\"$arg\"; fi\n  prev=\"$arg\"\ndone\necho \"$out\" >> builds.txt\ncase \"$out\" in\n  main)\n{}\n  ;;\n  main-checked)\n{}\n  ;;\n  leakcheck/libprogrust_leakcheck.dylib)\n{}\n  ;;\nesac\n",
            fake.display(),
            builds.unchecked,
            builds.checked,
            builds.library
        );
        // 書くために開いたファイルを、このプロセスから実行すると、ほかのテストのスレッドが同時に起動した子プロセスが
        // その書き込みの口を持っていて ETXTBSY で失敗することがある。書くのは別のプロセス（cp）に任せる。
        let draft = temp.path().join("fake-clang.txt");
        fs::write(&draft, script).unwrap();
        let clang = temp.path().join("bin/clang");
        fs::create_dir_all(clang.parent().unwrap()).unwrap();
        let copied = Command::new("cp").arg(&draft).arg(&clang).status().unwrap();
        assert!(copied.success());
        fs::set_permissions(&clang, fs::Permissions::from_mode(0o755)).unwrap();
        Self {
            workspace: WorkspaceDir::new(temp.path().join("workspace")),
            _temp: temp,
            clang,
            files: BTreeMap::from([(
                "main.c".to_string(),
                "int main(void) { return 0; }\n".into(),
            )]),
        }
    }

    fn judge(
        &self,
        cases: &[StdoutCase],
        build_time: Duration,
        hooks: &dyn CJudgeHooks,
    ) -> Result<CJudged, CommandError> {
        self.judge_with_case_time(cases, build_time, Duration::from_secs(20), hooks)
    }

    /// 1 テストケースの実行時間の制限を `case_time` にして判定する。
    fn judge_with_case_time(
        &self,
        cases: &[StdoutCase],
        build_time: Duration,
        case_time: Duration,
        hooks: &dyn CJudgeHooks,
    ) -> Result<CJudged, CommandError> {
        judge_c_submission(
            &CJudgeRequest {
                workspace: &self.workspace,
                clang: &self.clang,
                files: &self.files,
                cases,
                build_time,
                limits: CaseLimits {
                    time: case_time,
                    stdout: 64 * 1024,
                },
            },
            hooks,
        )
    }

    fn read(&self, path: &str) -> String {
        fs::read_to_string(self.workspace.c_project().join(path))
            .unwrap_or_else(|error| panic!("{path}: {error}"))
    }
}

/// 呼ばれたことを記録する。
#[derive(Default)]
struct Recorder {
    built: RefCell<Vec<(CBuildKind, String)>>,
    buildings: Cell<usize>,
    progress: RefCell<Vec<(SubmitPhase, usize, Option<usize>)>>,
    judging: Cell<bool>,
    judged: Cell<bool>,
    /// 止める指示があるか。
    stop: Cell<bool>,
    /// テストケースの実行を始めたら止める。
    stop_on_judging: bool,
    /// この回数目（最初を 1 とする）のビルドを始めたら止める。
    stop_on_building: Option<usize>,
}

impl CJudgeHooks for Recorder {
    fn stop_requested(&self) -> bool {
        self.stop.get()
    }
    fn building(&self, build: CBuildHandle) {
        self.buildings.set(self.buildings.get() + 1);
        if self.stop_on_building == Some(self.buildings.get()) {
            self.stop.set(true);
            build.stop();
        }
    }
    fn built(&self, kind: CBuildKind, built: &CBuildOutcome) {
        self.built.borrow_mut().push((kind, built.clang_output()));
    }
    fn judging(&self, stopper: Stopper) {
        self.judging.set(true);
        if self.stop_on_judging {
            self.stop.set(true);
            stopper.stop();
        }
    }
    fn judged(&self) {
        self.judged.set(true);
    }
    fn progress(&self, phase: SubmitPhase, completed: usize, total: Option<usize>) {
        self.progress.borrow_mut().push((phase, completed, total));
    }
}

fn shown_kinds(shown: &[ShownBuild]) -> Vec<CBuildKind> {
    shown.iter().map(|build| build.kind).collect()
}

#[test]
fn every_case_runs_and_only_passing_cases_are_checked_for_leaks() {
    let fake = Fake::new(&BUILDS_OK);
    let cases = [
        case("通る", "ok", "ok\n"),
        case("誤り", "mem", "mem\n"),
        case("リーク", "leak", "leak\n"),
        case("検査できない", "exit", "exit\n"),
        case("違う", "wrong", "other\n"),
    ];
    let hooks = Recorder::default();
    let judged = fake.judge(&cases, Duration::from_secs(30), &hooks).unwrap();

    let CJudged::Done { result, shown } = judged else {
        panic!("判定していない: {judged:?}");
    };
    let statuses: Vec<CaseStatus> = result.cases.iter().map(|case| case.status).collect();
    assert_eq!(
        statuses,
        [
            CaseStatus::Pass,
            CaseStatus::MemoryError,
            CaseStatus::MemoryError,
            CaseStatus::RuntimeError,
            CaseStatus::Fail,
        ]
    );
    assert_eq!(result.status, JudgeStatus::Wrong);
    assert_eq!((result.passed, result.total), (1, 5));
    assert_eq!(
        result.cases[1].detail,
        Some(CaseDetail::Memory(MemoryError {
            kind: MemoryErrorKind::UseAfterFree,
            location: Some("main.c:5".into()),
            report: "==1==ERROR: AddressSanitizer: heap-use-after-free on address 0x1\n    #0 0x2 in main main.c:5\nSUMMARY: AddressSanitizer: heap-use-after-free main.c:5 in main".into(),
        }))
    );
    assert_eq!(
        result.cases[2].detail,
        Some(CaseDetail::Memory(MemoryError {
            kind: MemoryErrorKind::Leak,
            location: None,
            report: leak_report_text(2, 24),
        }))
    );
    assert_eq!(result.cases[3].detail, Some(stderr(LEAK_UNAVAILABLE_LINE)));
    // メモリリークの検査は、手順の 3 を通ったテストケースだけに行う。
    assert_eq!(
        fake.read("leak-runs.txt"),
        "reports/leak-1\nreports/leak-3\nreports/leak-4\n"
    );

    // 表示するビルドは、検査なしのビルドだけ（成功した検査つきのビルドの出力は表示しない）。
    assert_eq!(shown_kinds(&shown), [CBuildKind::Unchecked]);
    assert_eq!(
        *hooks.built.borrow(),
        [(
            CBuildKind::Unchecked,
            "main.c:1:1: warning: 検査なし\n".to_string()
        )]
    );
    assert_eq!(
        fake.read("builds.txt"),
        "main\nmain-checked\nleakcheck/libprogrust_leakcheck.dylib\n"
    );
    assert_eq!(hooks.buildings.get(), 3);
    assert!(hooks.judging.get() && hooks.judged.get());

    // 進み具合: ビルド中、判定の始め、テストケースの結果が決まるたび。
    assert_eq!(
        *hooks.progress.borrow(),
        [
            (SubmitPhase::Build, 0, None),
            (SubmitPhase::Judge, 0, Some(5)),
            (SubmitPhase::Judge, 1, Some(5)),
            (SubmitPhase::Judge, 2, Some(5)),
            (SubmitPhase::Judge, 3, Some(5)),
            (SubmitPhase::Judge, 4, Some(5)),
            (SubmitPhase::Judge, 5, Some(5)),
        ]
    );
}

#[test]
fn programs_run_in_c_project_with_the_environment_not_narrowed() {
    // `claude` に渡す 6 つのほかの環境変数として、cargo がテストのプロセスに渡す `CARGO_` で始まるもの
    // （`CARGO_MANIFEST_DIR` など）を使う。値に改行を含むものは、行ごとに比べられないので除く。
    let others: Vec<(String, String)> = std::env::vars()
        .filter(|(name, value)| name.starts_with("CARGO_") && !value.contains('\n'))
        .collect();
    assert!(
        !others.is_empty(),
        "cargo がテストに渡す環境変数が無く、確かめられない"
    );
    assert!(
        others
            .iter()
            .all(|(name, _)| !crate::claude::ENV_VAR_NAMES.contains(&name.as_str()))
    );

    let fake = Fake::new(&BUILDS_OK);
    let cases = [case("1", "x", "x\n"), case("2", "ok", "ok\n")];
    let judged = fake
        .judge(&cases, Duration::from_secs(30), &NoHooks)
        .unwrap();
    assert!(matches!(judged, CJudged::Done { .. }), "{judged:?}");

    let project_dir = fs::canonicalize(fake.workspace.c_project()).unwrap();
    for (env_file, pwd_file) in [
        ("reports/env-checked-2", "reports/pwd-checked-2"),
        ("reports/leak-2.env", "reports/leak-2.pwd"),
    ] {
        let env = fake.read(env_file);
        let lines: Vec<&str> = env.lines().collect();
        for (name, value) in &others {
            let line = format!("{name}={value}");
            assert!(
                lines.contains(&line.as_str()),
                "{name} が {env_file} の起動に渡っていない"
            );
        }
        assert_eq!(
            fs::canonicalize(fake.read(pwd_file).trim_end()).unwrap(),
            project_dir
        );
    }
    let checked_env = fake.read("reports/env-checked-2");
    assert!(
        checked_env
            .lines()
            .any(|line| line == format!("ASAN_OPTIONS={}", asan_options(2))),
        "{checked_env}"
    );
    assert!(
        fake.read("reports/leak-2.env")
            .lines()
            .any(|line| line == "PROGRUST_LEAK_REPORT=reports/leak-2")
    );
}

// ---- ビルドしたばかりの実行ファイルの最初の起動のやり直し（c-submit.md「手順」の、5 の後の項目。ADR 0289） ----

/// やり直しを確かめるときの、1 テストケースの実行時間の制限。止まらなくなる代わりのプログラムを、この時間で止める。
/// 止まらない起動のほかは、`/bin/sh` のスクリプトがすぐに終わるので、負荷があっても間に合う長さにする。
const RETRY_CASE_TIME: Duration = Duration::from_secs(3);

/// 起動のやり直しを確かめる代わりのプログラムで判定する。
fn judge_retry(cases: &[StdoutCase]) -> (Fake, JudgeResult, Recorder) {
    let fake = Fake::new(&BUILDS_RETRY);
    let hooks = Recorder::default();
    let judged = fake
        .judge_with_case_time(cases, Duration::from_secs(30), RETRY_CASE_TIME, &hooks)
        .unwrap();
    let CJudged::Done { result, .. } = judged else {
        panic!("判定していない: {judged:?}");
    };
    (fake, result, hooks)
}

fn statuses(result: &JudgeResult) -> Vec<CaseStatus> {
    result.cases.iter().map(|case| case.status).collect()
}

#[test]
fn the_first_checked_launch_and_the_first_leak_check_launch_are_retried_once_after_a_timeout() {
    // 最初のテストケースで、検査つきの起動も、メモリリークの検査の起動も、1 回目だけ止まらなくなる。
    let (fake, result, hooks) = judge_retry(&[case("1", "slow", "slow\n")]);

    // どちらの 1 回目も、止まる前に報告を書いている。やり直す前に消したので、やり直した起動の結果で pass になる。
    assert_eq!(statuses(&result), [CaseStatus::Pass], "{result:?}");
    assert_eq!(fake.read("checked-runs.txt"), "1\n1\n");
    assert_eq!(
        fake.read("leak-runs.txt"),
        "reports/leak-1\nreports/leak-1\n"
    );
    // やり直しは、進み具合の数に入れない。
    assert_eq!(
        *hooks.progress.borrow(),
        [
            (SubmitPhase::Build, 0, None),
            (SubmitPhase::Judge, 0, Some(1)),
            (SubmitPhase::Judge, 1, Some(1)),
        ]
    );
}

#[test]
fn the_first_leak_check_launch_may_be_in_a_later_case_and_its_old_report_is_removed() {
    // 最初のテストケースは不正解なので、メモリリークの検査の最初の起動は、2 番目のテストケースになる。
    let (fake, result, _) = judge_retry(&[
        case("1", "wrong", "x\n"),
        case("2", "leakslow-none", "leakslow-none\n"),
    ]);

    // やり直した起動は結果のファイルを書かない。1 回目が書いたもの（メモリリークあり）を消したので、
    // 検査できなかった runtime_error になる。
    assert_eq!(
        statuses(&result),
        [CaseStatus::Fail, CaseStatus::RuntimeError],
        "{result:?}"
    );
    assert_eq!(result.cases[1].detail, Some(stderr(LEAK_UNAVAILABLE_LINE)));
    assert_eq!(fake.read("checked-runs.txt"), "1\n2\n");
    assert_eq!(
        fake.read("leak-runs.txt"),
        "reports/leak-2\nreports/leak-2\n"
    );
}

#[test]
fn other_launches_are_not_retried_after_a_timeout() {
    let (fake, result, _) = judge_retry(&[
        // 検査つきの起動とメモリリークの検査の起動の、どちらの最初の起動も、ここで済む。
        case("1", "ok", "ok\n"),
        // 2 番目のテストケースの検査つきの起動は、最初の起動ではない。
        case("2", "slow", "slow\n"),
        // 2 回目のメモリリークの検査の起動は、最初の起動ではない。
        case("3", "leakslow", "leakslow\n"),
    ]);

    assert_eq!(
        statuses(&result),
        [CaseStatus::Pass, CaseStatus::Timeout, CaseStatus::Timeout],
        "{result:?}"
    );
    assert_eq!(fake.read("checked-runs.txt"), "1\n2\n3\n");
    assert_eq!(
        fake.read("leak-runs.txt"),
        "reports/leak-1\nreports/leak-3\n"
    );
}

#[test]
fn a_retried_launch_that_times_out_again_is_timeout_with_its_own_stderr() {
    let (fake, result, _) = judge_retry(&[case("1", "hang", "x\n")]);

    assert_eq!(statuses(&result), [CaseStatus::Timeout], "{result:?}");
    // detail は、やり直した（2 回目の）起動の標準エラー出力である。
    assert_eq!(result.cases[0].detail, Some(stderr("run-2\n")));
    assert_eq!(fake.read("checked-runs.txt"), "1\n1\n");
}

#[test]
fn a_failed_leak_check_library_build_is_an_app_failure_not_compile_error() {
    for (library, build_time) in [
        ("echo 'error: だめ' >&2\nexit 1", Duration::from_secs(30)),
        // ビルド時間の制限を超えたとき。
        ("sleep 30", Duration::from_secs(3)),
    ] {
        let fake = Fake::new(&FakeBuilds {
            library,
            ..BUILDS_OK
        });
        let hooks = Recorder::default();
        let error = fake
            .judge(&[case("1", "ok", "ok\n")], build_time, &hooks)
            .unwrap_err();
        assert_eq!(error.code, ErrorCode::Internal, "{library}");
        assert_eq!(
            error.message,
            "メモリリークの検査のライブラリをビルドできませんでした。"
        );
        // 検査なしのビルドの出力は、ライブラリのビルドの前に知らせている。
        assert_eq!(
            *hooks.built.borrow(),
            [(
                CBuildKind::Unchecked,
                "main.c:1:1: warning: 検査なし\n".to_string()
            )]
        );
        // テストケースは実行しない。
        assert!(!hooks.judging.get());
        assert!(!fake.workspace.c_project().join(REPORTS_DIR).exists());
    }
}

#[test]
fn a_failed_unchecked_build_is_compile_error_without_the_checked_build() {
    let fake = Fake::new(&FakeBuilds {
        unchecked: "echo 'main.c:1:1: error: 検査なし' >&2\nexit 1",
        ..BUILDS_OK
    });
    let hooks = Recorder::default();
    let judged = fake
        .judge(&[case("1", "ok", "ok\n")], Duration::from_secs(30), &hooks)
        .unwrap();
    let CJudged::CompileError { shown } = judged else {
        panic!("compile_error でない: {judged:?}");
    };
    assert_eq!(shown_kinds(&shown), [CBuildKind::Unchecked]);
    assert_eq!(
        shown[0].outcome.status,
        BuildStatus::Failed { exit_code: Some(1) }
    );
    assert_eq!(
        *hooks.built.borrow(),
        [(
            CBuildKind::Unchecked,
            "main.c:1:1: error: 検査なし\n".to_string()
        )]
    );
    assert_eq!(fake.read("builds.txt"), "main\n");
    assert!(!hooks.judging.get());
}

#[test]
fn a_failed_checked_build_shows_both_builds_and_is_compile_error() {
    let fake = Fake::new(&FakeBuilds {
        checked: "echo 'main.c:1:1: error: 検査つき' >&2\nexit 1",
        ..BUILDS_OK
    });
    let hooks = Recorder::default();
    let judged = fake
        .judge(&[case("1", "ok", "ok\n")], Duration::from_secs(30), &hooks)
        .unwrap();
    let CJudged::CompileError { shown } = judged else {
        panic!("compile_error でない: {judged:?}");
    };
    assert_eq!(
        shown_kinds(&shown),
        [CBuildKind::Unchecked, CBuildKind::Checked]
    );
    assert_eq!(
        *hooks.built.borrow(),
        [
            (
                CBuildKind::Unchecked,
                "main.c:1:1: warning: 検査なし\n".to_string()
            ),
            (
                CBuildKind::Checked,
                "main.c:1:1: error: 検査つき\n".to_string()
            ),
        ]
    );
    assert_eq!(fake.read("builds.txt"), "main\nmain-checked\n");
    assert!(!hooks.judging.get());
}

#[test]
fn a_timed_out_checked_build_is_compile_error() {
    let fake = Fake::new(&FakeBuilds {
        checked: "sleep 30",
        ..BUILDS_OK
    });
    let judged = fake
        .judge(&[case("1", "ok", "ok\n")], Duration::from_secs(3), &NoHooks)
        .unwrap();
    let CJudged::CompileError { shown } = judged else {
        panic!("compile_error でない: {judged:?}");
    };
    assert_eq!(
        shown_kinds(&shown),
        [CBuildKind::Unchecked, CBuildKind::Checked]
    );
    assert_eq!(shown[1].outcome.status, BuildStatus::TimedOut);
}

#[test]
fn stopping_before_or_while_judging_is_stopped() {
    let fake = Fake::new(&BUILDS_OK);
    let cases = [case("1", "ok", "ok\n")];

    let hooks = Recorder::default();
    hooks.stop.set(true);
    let judged = fake.judge(&cases, Duration::from_secs(30), &hooks).unwrap();
    assert!(matches!(judged, CJudged::Stopped), "{judged:?}");
    // 組み立ても始めない。
    assert!(!fake.workspace.c_project().exists());
    assert!(hooks.progress.borrow().is_empty());

    let hooks = Recorder {
        stop_on_judging: true,
        ..Recorder::default()
    };
    let judged = fake.judge(&cases, Duration::from_secs(30), &hooks).unwrap();
    assert!(matches!(judged, CJudged::Stopped), "{judged:?}");
    assert!(!fake.workspace.c_project().join("leak-runs.txt").exists());
}

#[test]
fn stopping_during_any_of_the_three_builds_is_stopped() {
    for (nth, builds) in [
        (
            1,
            FakeBuilds {
                unchecked: "sleep 30",
                ..BUILDS_OK
            },
        ),
        (
            2,
            FakeBuilds {
                checked: "sleep 30",
                ..BUILDS_OK
            },
        ),
        (
            3,
            FakeBuilds {
                library: "sleep 30",
                ..BUILDS_OK
            },
        ),
    ] {
        let fake = Fake::new(&builds);
        let hooks = Recorder {
            stop_on_building: Some(nth),
            ..Recorder::default()
        };
        let started = std::time::Instant::now();
        let judged = fake
            .judge(&[case("1", "ok", "ok\n")], Duration::from_secs(60), &hooks)
            .unwrap();
        assert!(matches!(judged, CJudged::Stopped), "{nth}: {judged:?}");
        assert!(started.elapsed() < Duration::from_secs(20), "{nth}");
        assert_eq!(hooks.buildings.get(), nth);
        // 止めたビルドの出力は表示しない。
        let shown: Vec<CBuildKind> = hooks.built.borrow().iter().map(|(kind, _)| *kind).collect();
        let expected: &[CBuildKind] = if nth == 1 {
            &[]
        } else {
            &[CBuildKind::Unchecked]
        };
        assert_eq!(shown, expected, "{nth}");
        assert!(!hooks.judging.get(), "{nth}");
    }
}

#[test]
fn file_paths_other_than_main_c_are_invalid_argument() {
    let mut fake = Fake::new(&BUILDS_OK);
    fake.files.insert("../outside.c".into(), "int x;\n".into());
    let error = fake
        .judge(
            &[case("1", "ok", "ok\n")],
            Duration::from_secs(30),
            &NoHooks,
        )
        .unwrap_err();
    assert_eq!(error.code, ErrorCode::InvalidArgument);
}

// ---- 実物の clang で作ったプログラムで確かめる（macOS のときだけ） ----

#[cfg(target_os = "macos")]
mod macos {
    use super::*;

    use crate::environment::ClangSearch;

    /// 時間切れを確かめないテストの、1 テストケースの制限値。検査つきの実行ファイルと `atos` は、テストを並べて
    /// 動かすと遅くなることがあるので、仕様の値より長くする。
    const LONG: CaseLimits = CaseLimits {
        time: Duration::from_secs(30),
        stdout: 64 * 1024,
    };

    /// `main_c` を、作業領域のパスに空白と日本語を含めて判定する。
    fn judge(main_c: &str, cases: &[StdoutCase], limits: CaseLimits) -> JudgeResult {
        let temp = tempfile::tempdir().unwrap();
        let workspace = WorkspaceDir::new(
            temp.path()
                .join("Application Support/日本語 データ/workspace"),
        );
        let clang = ClangSearch::from_process(None)
            .detect()
            .expect("clang が見つからない（Command Line Tools を入れる）")
            .path;
        let files = BTreeMap::from([("main.c".to_string(), main_c.to_string())]);
        let judged = judge_c_submission(
            &CJudgeRequest {
                workspace: &workspace,
                clang: &clang,
                files: &files,
                cases,
                build_time: Duration::from_secs(120),
                limits,
            },
            &NoHooks,
        )
        .unwrap();
        match judged {
            CJudged::Done { result, .. } => result,
            other => panic!("判定していない: {other:?}"),
        }
    }

    /// テストケース 1 件で判定し、その結果を返す。
    fn judge_one(main_c: &str, stdin: &str, expected: &str, limits: CaseLimits) -> CaseResult {
        let result = judge(main_c, &[case("基本", stdin, expected)], limits);
        assert_eq!(result.cases.len(), 1);
        result.cases.into_iter().next().unwrap()
    }

    /// `source` のうち、`marker` を含む行の `main.c:{行番号}`。
    fn line_of(source: &str, marker: &str) -> String {
        let index = source
            .lines()
            .position(|line| line.contains(marker))
            .unwrap_or_else(|| panic!("{marker} が無い"));
        format!("main.c:{}", index + 1)
    }

    /// `memory_error` で、`kind` と `location` が期待どおりであることを確かめる。
    fn assert_memory_error(result: &CaseResult, kind: MemoryErrorKind, location: &str) {
        assert_eq!(result.status, CaseStatus::MemoryError, "{result:?}");
        let Some(CaseDetail::Memory(error)) = &result.detail else {
            panic!("memory_error の detail でない: {result:?}");
        };
        assert_eq!(error.kind, kind, "{}", error.report);
        assert_eq!(
            error.location.as_deref(),
            Some(location),
            "{}",
            error.report
        );
        assert!(!error.report.is_empty());
    }

    const USE_AFTER_FREE: &str = r#"#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *p = malloc(sizeof *p);
    *p = 7;
    printf("%d\n", *p);
    fflush(stdout);
    free(p);
    *p = 8; /* 誤り */
    return 0;
}
"#;

    #[test]
    fn use_after_free_is_a_memory_error_even_when_the_output_matches() {
        let result = judge_one(USE_AFTER_FREE, "", "7\n", LONG);
        assert_memory_error(
            &result,
            MemoryErrorKind::UseAfterFree,
            &line_of(USE_AFTER_FREE, "/* 誤り */"),
        );
    }

    #[test]
    fn double_free_is_a_memory_error() {
        let source = r#"#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *p = malloc(sizeof *p);
    printf("ok\n");
    fflush(stdout);
    free(p);
    free(p); /* 誤り */
    return 0;
}
"#;
        let result = judge_one(source, "", "ok\n", LONG);
        assert_memory_error(
            &result,
            MemoryErrorKind::DoubleFree,
            &line_of(source, "/* 誤り */"),
        );
    }

    #[test]
    fn out_of_bounds_is_a_memory_error() {
        let source = r#"#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int *a = malloc(3 * sizeof *a);
    printf("ok\n");
    fflush(stdout);
    for (int i = 0; i <= 3; i++) { a[i] = i; } /* 誤り */
    free(a);
    return 0;
}
"#;
        let result = judge_one(source, "", "ok\n", LONG);
        assert_memory_error(
            &result,
            MemoryErrorKind::OutOfBounds,
            &line_of(source, "/* 誤り */"),
        );
    }

    #[test]
    fn use_after_return_is_a_memory_error() {
        let source = r#"#include <stdio.h>

int *dangling(void) {
    int local = 42;
    int *p = &local;
    return p;
}

int main(void) {
    int *p = dangling();
    printf("%d\n", *p); /* 誤り */
    return 0;
}
"#;
        let result = judge_one(source, "", "42\n", LONG);
        assert_memory_error(
            &result,
            MemoryErrorKind::UseAfterReturn,
            &line_of(source, "/* 誤り */"),
        );
    }

    #[test]
    fn a_leak_is_a_memory_error_with_the_count_and_bytes() {
        let source = r#"#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char *s = malloc(16);
    strcpy(s, "leak");
    printf("%s\n", s);
    return 0;
}
"#;
        let result = judge_one(source, "", "leak\n", LONG);
        assert_eq!(
            result,
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::MemoryError,
                detail: Some(CaseDetail::Memory(MemoryError {
                    kind: MemoryErrorKind::Leak,
                    location: None,
                    report: "解放されていない領域が 1 件あります（合計 16 バイト）。".into(),
                })),
            }
        );
    }

    #[test]
    fn a_correct_answer_that_frees_everything_passes() {
        let source = r#"#include <stdio.h>
#include <stdlib.h>

int main(void) {
    int n;
    if (scanf("%d", &n) != 1) {
        return 1;
    }
    int *a = malloc((size_t)n * sizeof *a);
    long sum = 0;
    for (int i = 0; i < n; i++) {
        a[i] = i + 1;
        sum += a[i];
    }
    printf("%ld\n", sum);
    free(a);
    return 0;
}
"#;
        let result = judge(
            source,
            &[case("1", "3\n", "6\n"), case("2", "10\n", "55\n")],
            LONG,
        );
        assert_eq!(result.status, JudgeStatus::Passed, "{result:?}");
        assert_eq!((result.passed, result.total), (2, 2));
    }

    #[test]
    fn a_failing_case_does_not_stop_the_rest() {
        let source = r#"#include <stdio.h>
#include <stdlib.h>
#include <string.h>

int main(void) {
    char word[16] = "";
    if (scanf("%15s", word) != 1) {
        return 1;
    }
    int *p = malloc(sizeof *p);
    *p = 1;
    free(p);
    if (strcmp(word, "uaf") == 0) {
        printf("%d\n", *p); /* 誤り */
    } else {
        printf("%s\n", word);
    }
    return 0;
}
"#;
        let result = judge(
            source,
            &[
                case("1", "ok\n", "ok\n"),
                case("2", "uaf\n", "1\n"),
                case("3", "fine\n", "fine\n"),
            ],
            LONG,
        );
        assert_eq!(result.status, JudgeStatus::Wrong);
        assert_eq!((result.passed, result.total), (2, 3));
        assert_eq!(result.cases[0].status, CaseStatus::Pass);
        assert_memory_error(
            &result.cases[1],
            MemoryErrorKind::UseAfterFree,
            &line_of(source, "/* 誤り */"),
        );
        assert_eq!(result.cases[2].status, CaseStatus::Pass);
    }

    #[test]
    fn ending_with_exit_underscore_cannot_be_checked_for_leaks() {
        let source = r#"#include <stdio.h>
#include <unistd.h>

int main(void) {
    printf("ok\n");
    fflush(stdout);
    _exit(0);
}
"#;
        let result = judge_one(source, "", "ok\n", LONG);
        assert_eq!(
            result,
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr(LEAK_UNAVAILABLE_LINE)),
            }
        );
    }

    #[test]
    fn timeout_too_much_output_nonzero_exit_signal_and_wrong_output_in_the_checked_run() {
        let short = CaseLimits {
            time: Duration::from_secs(2),
            stdout: 64 * 1024,
        };
        let forever = "int main(void) {\n    while (1) {\n    }\n}\n";
        assert_eq!(
            judge_one(forever, "", "", short).status,
            CaseStatus::Timeout
        );

        let flood = "#include <stdio.h>\n\nint main(void) {\n    while (1) {\n        printf(\"aaaaaaaa\\n\");\n    }\n}\n";
        let result = judge_one(flood, "in", "a\n", LONG);
        assert_eq!(result.status, CaseStatus::Fail);
        let Some(CaseDetail::Output { actual, .. }) = &result.detail else {
            panic!("{result:?}");
        };
        assert_eq!(actual.len(), 64 * 1024);

        let nonzero = "#include <stdio.h>\n\nint main(void) {\n    printf(\"ok\\n\");\n    fprintf(stderr, \"だめ\\n\");\n    return 3;\n}\n";
        assert_eq!(
            judge_one(nonzero, "", "ok\n", LONG),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr("だめ\n")),
            }
        );

        let signal = "#include <signal.h>\n#include <stdio.h>\n\nint main(void) {\n    printf(\"ok\\n\");\n    fflush(stdout);\n    raise(SIGTERM);\n    return 0;\n}\n";
        assert_eq!(
            judge_one(signal, "", "ok\n", LONG),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr("シグナル SIGTERM で終了しました")),
            }
        );

        let wrong =
            "#include <stdio.h>\n\nint main(void) {\n    printf(\"1\\n\");\n    return 0;\n}\n";
        assert_eq!(judge_one(wrong, "", "2\n", LONG).status, CaseStatus::Fail);
    }

    /// 検査つきの実行（`ASAN_OPTIONS` がある）では通り、メモリリークの検査の起動でだけ `body` を行うプログラム。
    /// メモリリークの検査のライブラリは、読み込まれたときに自分の環境変数を消すので、`ASAN_OPTIONS` で見分ける。
    fn only_in_the_leak_check(body: &str) -> String {
        format!(
            "#include <signal.h>\n#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {{\n    printf(\"ok\\n\");\n    fflush(stdout);\n    if (getenv(\"ASAN_OPTIONS\") != NULL) {{\n        return 0;\n    }}\n{body}\n}}\n"
        )
    }

    #[test]
    fn the_leak_check_run_has_its_own_results() {
        let nonzero = only_in_the_leak_check("    fprintf(stderr, \"検査\\n\");\n    return 4;");
        assert_eq!(
            judge_one(&nonzero, "", "ok\n", LONG),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr("検査\n")),
            }
        );

        let signal = only_in_the_leak_check("    raise(SIGTERM);\n    return 0;");
        assert_eq!(
            judge_one(&signal, "", "ok\n", LONG),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr("シグナル SIGTERM で終了しました")),
            }
        );

        let overflow = only_in_the_leak_check(
            "    for (int i = 0; i < 524289; i++) {\n        if (malloc(1) == NULL) {\n            return 1;\n        }\n    }\n    return 0;",
        );
        assert_eq!(
            judge_one(&overflow, "", "ok\n", LONG),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::RuntimeError,
                detail: Some(stderr(LEAK_OVERFLOW_LINE)),
            }
        );

        // 実行時間の制限は、メモリリークの検査の起動にも、検査つきの起動とは別に当てる。
        // 止まったのがメモリリークの検査の起動であることを、標準エラー出力で確かめる。
        let forever = only_in_the_leak_check(
            "    fprintf(stderr, \"検査の起動\\n\");\n    while (1) {\n    }",
        );
        let short = CaseLimits {
            time: Duration::from_secs(2),
            stdout: 64 * 1024,
        };
        assert_eq!(
            judge_one(&forever, "", "ok\n", short),
            CaseResult {
                name: "基本".into(),
                status: CaseStatus::Timeout,
                detail: Some(stderr("検査の起動\n")),
            }
        );
    }
}
