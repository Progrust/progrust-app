//! 生成問題の模範解答と初期コードを、学習者の作業領域と別の `validate/` で判定して確かめる（検証の 7・8。
//! spec/exercise-generation/output-and-validation.md「検証」「初回準備のやり直しが要る失敗になった場合」）。
//!
//! 判定は、実物の `cargo` で動かす。初回準備のやり直しが要る失敗は、演習のビルドだけを実物の `cargo` にして空の
//! `CARGO_HOME` で動かす振り分け（`fake_tools/offline_cargo.rs`）で、止める指示は、止められるまで終わらない偽の `cargo`
//! で確かめる。どれもネットワークを使わない。

#[path = "fake_tools/cargo_behavior.rs"]
mod fake_cargo;
#[path = "fake_tools/rust.rs"]
mod fake_rust;
#[path = "fake_tools/offline_cargo.rs"]
mod offline_cargo;

use std::collections::BTreeMap;
use std::fs;
use std::num::NonZeroU32;
use std::path::Path;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Barrier, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use fake_cargo::{cargo_calls, hanging_pid, set_behavior};
use fake_rust::FakeRust;
use offline_cargo::OfflineCargo;
use progrust_lib::content::ExerciseJudge;
use progrust_lib::generation::{
    BuildValidation, BuildValidationFailure, BuildValidationRequest, GeneratedCase,
    GenerationOutput, Layout, OutputJudge, judge_generation_output,
};
use progrust_lib::runner::RunnerDir;
use progrust_lib::runner::build::BUILD_TIME_LIMIT;
use progrust_lib::runner::judge::{CaseDetail, CaseLimits, CaseStatus, JudgeStatus, StdoutCase};
use progrust_lib::runner::prepared::{
    LOST_CRATES_ERROR, PreparedRecord, PreparedStatus, read_prepared, write_prepared,
};
use progrust_lib::runner::process::Stopper;
use progrust_lib::runner::submit::{JudgeHooks, JudgeRequest, Judged, NoHooks, judge_submission};
use progrust_lib::runner::workspace::{ProjectPlace, WorkspaceDir};

/// リポジトリの `runner/`（同梱の許可クレートの定義）。
fn runner() -> RunnerDir {
    RunnerDir::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../runner"))
}

fn real_cargo() -> &'static Path {
    Path::new(env!("CARGO"))
}

fn files(entries: &[(&str, &str)]) -> BTreeMap<String, String> {
    entries
        .iter()
        .map(|(path, content)| (path.to_string(), content.to_string()))
        .collect()
}

/// 標準入力の 2 つの整数から `expr` を計算して出力するプログラム。
fn program(expr: &str) -> String {
    format!(
        "use std::io::Read;\n\
         fn main() {{\n\
         \x20   let mut input = String::new();\n\
         \x20   std::io::stdin().read_to_string(&mut input).unwrap();\n\
         \x20   let n: Vec<i64> = input.split_whitespace().map(|s| s.parse().unwrap()).collect();\n\
         \x20   let (a, b) = (n[0], n[1]);\n\
         \x20   println!(\"{{}}\", {expr});\n\
         }}\n"
    )
}

fn cases() -> Vec<GeneratedCase> {
    [
        ("基本", "2 3\n", "5\n"),
        ("負の数", "-1 1\n", "0\n"),
        ("同じ数", "4 4\n", "8\n"),
    ]
    .into_iter()
    .map(|(name, stdin, expected)| GeneratedCase {
        name: name.into(),
        stdin: stdin.into(),
        expected_stdout: expected.into(),
    })
    .collect()
}

/// 2 つの整数の和を出力する `stdout` 方式の問題。
fn stdout_output(solution: &str, starter: &str) -> GenerationOutput {
    GenerationOutput {
        title: "足し算".into(),
        summary: "2 つの整数の和".into(),
        primary_elements: vec!["ownership.move".into()],
        secondary_elements: Vec::new(),
        layout: Layout::Single,
        judge: OutputJudge::Stdout {
            target: "src/main.rs".into(),
            cases: cases(),
        },
        dependencies: Vec::new(),
        readonly_files: Vec::new(),
        case_labels: BTreeMap::new(),
        problem_md: String::new(),
        explanation_md: String::new(),
        starter_files: files(&[("src/main.rs", starter)]),
        solution_files: files(&[("src/main.rs", solution)]),
    }
}

const HIDDEN_TESTS: &str = "use super::*;\n\n\
                            #[test]\nfn adds() {\n    assert_eq!(add(1, 2), 3);\n}\n\n\
                            #[test]\nfn adds_negative() {\n    assert_eq!(add(-1, 1), 0);\n}\n\n\
                            #[test]\nfn adds_zero() {\n    assert_eq!(add(0, 0), 0);\n}\n";

/// `add` を作る `test` 方式の問題。
fn test_output(solution: &str, starter: &str) -> GenerationOutput {
    GenerationOutput {
        judge: OutputJudge::Test {
            target: "src/main.rs".into(),
            min_learner_tests: None,
            judge_tests_rs: HIDDEN_TESTS.into(),
        },
        case_labels: BTreeMap::from([("adds".to_string(), "足し算".to_string())]),
        ..stdout_output(solution, starter)
    }
}

struct Fixture {
    _temp: tempfile::TempDir,
    workspace: WorkspaceDir,
    runner: RunnerDir,
}

impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let workspace = WorkspaceDir::new(temp.path().join("workspace"));
        Self {
            _temp: temp,
            workspace,
            runner: runner(),
        }
    }

    fn request<'a>(&'a self, cargo: &'a Path) -> BuildValidationRequest<'a> {
        BuildValidationRequest {
            cargo,
            workspace: &self.workspace,
            runner: &self.runner,
            crates_ready: true,
            build_time: BUILD_TIME_LIMIT,
            case_limits: CaseLimits::default(),
        }
    }

    fn judge(&self, output: &GenerationOutput) -> BuildValidation {
        judge_generation_output(output, &self.request(real_cargo()), &NoHooks).unwrap()
    }
}

/// 失敗した項目。
fn failures_of(validation: BuildValidation) -> Vec<BuildValidationFailure> {
    match validation {
        BuildValidation::Failed(failures) => failures,
        other => panic!("検証の失敗ではない: {other:?}"),
    }
}

// ---- 検証の 7・8（実物の cargo） ----

/// 模範解答がすべてのテストケースに通り、初期コードが正解にならなければ、検証に通る。判定は `validate/` と
/// `target-std-validate/` で行い、学習者の `project/`・`target-std/` を使わない。
#[test]
fn a_solution_that_passes_and_a_starter_that_does_not_pass_the_validation() {
    let fx = Fixture::new();
    let output = stdout_output(&program("a + b"), &program("a * b"));
    assert_eq!(fx.judge(&output), BuildValidation::Passed);

    let root = fx.workspace.root();
    // 最後に判定した初期コードが、validate/ に残っている。
    assert_eq!(
        fs::read_to_string(root.join("validate/src/main.rs")).unwrap(),
        program("a * b")
    );
    assert!(root.join("target-std-validate").is_dir());
    assert!(!root.join("project").exists());
    assert!(!root.join("target-std").exists());
}

/// 模範解答が通らないときは、通らなかったテストケースと、入力・期待する出力・実際の出力を挙げて、検証に通らない。
#[test]
fn a_solution_that_fails_cases_does_not_pass_with_the_failed_cases() {
    let fx = Fixture::new();
    // 負の数のテストケースだけ通らない。
    let output = stdout_output(&program("a.max(0) + b"), &program("a * b"));
    let failures = failures_of(fx.judge(&output));
    assert_eq!(failures.len(), 1, "{failures:?}");
    let BuildValidationFailure::SolutionWrong {
        passed,
        total,
        failed,
    } = &failures[0]
    else {
        panic!("{failures:?}");
    };
    assert_eq!((*passed, *total), (2, 3));
    assert_eq!(failed.len(), 1);
    assert_eq!(failed[0].name, "負の数");
    assert_eq!(failed[0].status, CaseStatus::Fail);
    assert_eq!(
        failed[0].detail,
        Some(CaseDetail::Output {
            input: "-1 1\n".into(),
            expected: "0\n".into(),
            actual: "1\n".into(),
        })
    );
    assert_eq!(failures[0].item(), 7);
    let text = failures[0].to_string();
    assert!(text.contains("模範解答（solution_files）"), "{text}");
    assert!(
        text.contains("- 負の数: 不正解（fail）\n  入力:\n    -1 1\n  期待する出力:\n    0\n  実際の出力:\n    1"),
        "{text}"
    );
}

/// 初期コードが正解になるときは、そのことを挙げて、検証に通らない。
#[test]
fn a_starter_that_passes_does_not_pass_the_validation() {
    let fx = Fixture::new();
    let output = stdout_output(&program("a + b"), &program("b + a"));
    let failures = failures_of(fx.judge(&output));
    assert_eq!(failures, [BuildValidationFailure::StarterPassed]);
    assert_eq!(failures[0].item(), 8);
    assert!(
        failures[0]
            .to_string()
            .contains("初期コード（starter_files）が、判定で正解になります")
    );
}

/// 初期コードがビルドできないときは、ビルドの出力を付けて、検証に通らない。
#[test]
fn a_starter_with_a_compile_error_does_not_pass_with_the_build_output() {
    let fx = Fixture::new();
    let output = stdout_output(&program("a + b"), &program("a + undefined_value"));
    let failures = failures_of(fx.judge(&output));
    assert_eq!(failures.len(), 1, "{failures:?}");
    let BuildValidationFailure::StarterCompileError { build_output } = &failures[0] else {
        panic!("{failures:?}");
    };
    assert!(build_output.contains("undefined_value"), "{build_output}");
    assert!(!build_output.contains('\u{1b}'), "{build_output:?}");
    let text = failures[0].to_string();
    assert!(
        text.starts_with("初期コード（starter_files）のビルドに失敗しました。"),
        "{text}"
    );
    assert!(text.contains("undefined_value"), "{text}");
}

/// 模範解答が通らなくても、初期コードも判定し、外れた項目をすべて、模範解答・初期コードの順に挙げる。
#[test]
fn both_the_solution_and_the_starter_are_judged_and_reported() {
    let fx = Fixture::new();
    let output = stdout_output(
        &program("a + missing_solution"),
        &program("a + missing_starter"),
    );
    let failures = failures_of(fx.judge(&output));
    assert_eq!(failures.len(), 2, "{failures:?}");
    assert!(
        matches!(&failures[0], BuildValidationFailure::SolutionCompileError { build_output }
            if build_output.contains("missing_solution")),
        "{failures:?}"
    );
    assert!(
        matches!(&failures[1], BuildValidationFailure::StarterCompileError { build_output }
            if build_output.contains("missing_starter")),
        "{failures:?}"
    );
}

/// `test` 方式では、隠しテストで判定する。初期コードがそれだけでビルドできても、隠しテストと合わせてビルドできなければ
/// 検証に通らず、隠しテストの側のエラーの案内が付く。
#[test]
fn test_mode_judges_with_the_hidden_tests() {
    let fx = Fixture::new();
    let solution = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n";
    let starter = "pub fn add(_a: i32, _b: i32) -> i32 {\n    todo!()\n}\n\nfn main() {}\n";
    assert_eq!(
        fx.judge(&test_output(solution, starter)),
        BuildValidation::Passed
    );

    // add が無い初期コードは、それだけならビルドできるが、隠しテストと合わせるとビルドできない。
    let failures = failures_of(fx.judge(&test_output(solution, "fn main() {}\n")));
    assert_eq!(failures.len(), 1, "{failures:?}");
    let BuildValidationFailure::StarterCompileError { build_output } = &failures[0] else {
        panic!("{failures:?}");
    };
    assert!(build_output.contains("add"), "{build_output}");
    assert!(
        build_output.contains("問題文で指定された関数名・型・シグネチャを確認してください"),
        "{build_output}"
    );

    // 模範解答が隠しテストに通らないときは、panic メッセージを付ける。表示名は case_labels に従う。
    let wrong = "pub fn add(a: i32, b: i32) -> i32 {\n    a - b\n}\n\nfn main() {}\n";
    let failures = failures_of(fx.judge(&test_output(wrong, starter)));
    let BuildValidationFailure::SolutionWrong { failed, .. } = &failures[0] else {
        panic!("{failures:?}");
    };
    let names: Vec<&str> = failed.iter().map(|case| case.name.as_str()).collect();
    assert_eq!(names, ["足し算", "adds_negative"]);
    let text = failures[0].to_string();
    assert!(text.contains("panic メッセージ:"), "{text}");
    assert!(text.contains("left: -1"), "{text}");
}

/// `test` 方式で `min_learner_tests` があるときは、模範解答は、自分で書いたテストも含めてすべてに通ること。
#[test]
fn test_mode_solutions_must_pass_the_learner_tests_too() {
    let fx = Fixture::new();
    let solution = "pub fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n";
    let starter = "pub fn add(_a: i32, _b: i32) -> i32 {\n    todo!()\n}\n\nfn main() {}\n";
    let mut output = test_output(solution, starter);
    output.judge = OutputJudge::Test {
        target: "src/main.rs".into(),
        min_learner_tests: NonZeroU32::new(1),
        judge_tests_rs: HIDDEN_TESTS.into(),
    };
    let failures = failures_of(fx.judge(&output));
    let BuildValidationFailure::SolutionWrong { failed, .. } = &failures[0] else {
        panic!("{failures:?}");
    };
    assert_eq!(failed.len(), 1, "{failed:?}");
    assert_eq!(failed[0].name, "自分で書いたテスト（1 件以上）");
}

// ---- 学習者の実行・提出との重なり（実物の cargo） ----

/// 生成問題の検証と学習者の提出が重なっても、どちらも自分のコードで判定される。ビルドは同じ作業領域の、別の
/// プロジェクトと別のビルド先で行う。
#[test]
fn validation_and_learner_submits_judge_their_own_code_when_they_overlap() {
    let fx = Fixture::new();
    let runner = runner();
    let learner_files = files(&[("src/main.rs", &program("a - b"))]);
    let learner_judge = ExerciseJudge::Stdout {
        cases: cases()
            .into_iter()
            .map(|case| StdoutCase {
                name: case.name,
                stdin: case.stdin,
                expected_stdout: case.expected_stdout,
            })
            .collect(),
    };
    let output = stdout_output(&program("a + b"), &program("a * b"));

    for round in 0..3 {
        let start = Barrier::new(2);
        let (learner, validation) = thread::scope(|scope| {
            let learner = scope.spawn(|| {
                start.wait();
                judge_submission(
                    &JudgeRequest {
                        cargo: real_cargo(),
                        workspace: &fx.workspace,
                        place: ProjectPlace::Learner,
                        runner: &runner,
                        dependencies: &[],
                        files: &learner_files,
                        judge: &learner_judge,
                        build_time: BUILD_TIME_LIMIT,
                        case_limits: CaseLimits::default(),
                    },
                    &NoHooks,
                )
                .unwrap()
            });
            let validation = scope.spawn(|| {
                start.wait();
                judge_generation_output(&output, &fx.request(real_cargo()), &NoHooks).unwrap()
            });
            (learner.join().unwrap(), validation.join().unwrap())
        });

        assert_eq!(validation, BuildValidation::Passed, "{round} 回目");
        // 学習者の提出は、学習者のコード（a - b）で判定された。
        let Judged::Done { result, .. } = learner else {
            panic!("{round} 回目: {learner:?}");
        };
        assert_eq!(result.status, JudgeStatus::Wrong, "{round} 回目");
        let actual: Vec<Option<&CaseDetail>> = result
            .cases
            .iter()
            .map(|case| case.detail.as_ref())
            .collect();
        assert_eq!(
            actual,
            [
                Some(&CaseDetail::Output {
                    input: "2 3\n".into(),
                    expected: "5\n".into(),
                    actual: "-1\n".into(),
                }),
                Some(&CaseDetail::Output {
                    input: "-1 1\n".into(),
                    expected: "0\n".into(),
                    actual: "-2\n".into(),
                }),
                Some(&CaseDetail::Output {
                    input: "4 4\n".into(),
                    expected: "8\n".into(),
                    actual: "0\n".into(),
                }),
            ],
            "{round} 回目"
        );
    }
    let root = fx.workspace.root();
    assert_eq!(
        fs::read_to_string(root.join("project/src/main.rs")).unwrap(),
        program("a - b")
    );
    assert!(root.join("target-std").is_dir());
    assert!(root.join("target-std-validate").is_dir());
}

// ---- 初回準備のやり直しが要る失敗（偽の cargo） ----

/// 許可クレートを使う問題で、検証のビルドが初回準備のやり直しが要る失敗（許可クレートのソースとレジストリの索引が
/// 失われている）になったときは、検証の失敗ではない結果になり、`prepared.json` の `status` を `failed` にする。
/// 初期コードは判定しない。
#[test]
fn lost_crates_are_not_a_validation_failure() {
    let fx = Fixture::new();
    let offline = OfflineCargo::new();
    let fake = offline.fake.cargo();
    set_behavior(fake, "fail", "fail");
    // 初回準備が済んだことにする。allcrates/ は初回準備の手順の 1 で作るもの。
    write_prepared(
        &fx.workspace,
        &PreparedRecord::ready("hash", "rustc", "2026-12-13T10:00:00+09:00"),
    )
    .unwrap();
    let allcrates = fx.workspace.allcrates();
    fs::create_dir_all(allcrates.join("src")).unwrap();
    fs::write(
        allcrates.join("Cargo.toml"),
        format!(
            "[package]\nname = \"progrust_allowed_crates\"\nversion = \"0.1.0\"\nedition = \"2024\"\n\n{}",
            fs::read_to_string(fx.runner.allowed_crates()).unwrap()
        ),
    )
    .unwrap();
    fs::write(allcrates.join("src/lib.rs"), "").unwrap();

    let mut output = stdout_output(
        "use rand::Rng;\nfn main() { let _ = rand::rng().random_range(0..1); }\n",
        "fn main() {}\n",
    );
    output.dependencies = vec!["rand".into()];
    let tools = offline.tools();
    let validation = judge_generation_output(&output, &fx.request(&tools.cargo), &NoHooks).unwrap();

    assert_eq!(validation, BuildValidation::CratesUnavailable);
    let recorded = read_prepared(&fx.workspace).unwrap().unwrap();
    assert_eq!(recorded.status, PreparedStatus::Failed);
    assert_eq!(recorded.error.as_deref(), Some(LOST_CRATES_ERROR));
    // 判定のビルドは、validate/ を target-validate/ にビルドした 1 回だけ。初回準備の cargo（偽の cargo）は呼んでいない。
    assert!(cargo_calls(fake).is_empty());
    let root = fx.workspace.root();
    assert_eq!(
        fs::read_to_string(root.join("validate/src/main.rs")).unwrap(),
        output.solution_files["src/main.rs"]
    );
    assert!(!root.join("project").exists());
}

// ---- 止める指示 ----

/// 止める指示を、呼ぶ側の `stop_requested` で渡す hooks。
#[derive(Default)]
struct StopFlag {
    stop: AtomicBool,
    /// テストケースの実行を始めたら、止める指示を出す。
    stop_when_judging: bool,
    /// テストケースの実行を始めた時刻。
    judging_started: Mutex<Option<Instant>>,
}

impl JudgeHooks for StopFlag {
    fn stop_requested(&self) -> bool {
        self.stop.load(Ordering::SeqCst)
    }

    fn judging(&self, _stopper: Stopper) {
        *self.judging_started.lock().unwrap() = Some(Instant::now());
        if self.stop_when_judging {
            self.stop.store(true, Ordering::SeqCst);
        }
    }
}

fn is_alive(pid: u32) -> bool {
    // SAFETY: シグナル 0 は、プロセスがあるかを確かめるだけで、何も送らない。
    unsafe { libc::kill(pid as libc::pid_t, 0) == 0 }
}

/// ビルド中に止める指示が出ると、動いているビルドを止めて、止めた結果を返す。
#[test]
fn a_stop_request_stops_the_validation_while_building() {
    let fx = Fixture::new();
    let fake = FakeRust::new("1.100.0");
    set_behavior(fake.cargo(), "hang", "hang");
    let hooks = Arc::new(StopFlag::default());
    let output = stdout_output(&program("a + b"), &program("a * b"));

    let (validation, elapsed, pid) = thread::scope(|scope| {
        let judging = scope.spawn(|| {
            let started = Instant::now();
            let validation =
                judge_generation_output(&output, &fx.request(fake.cargo()), hooks.as_ref())
                    .unwrap();
            (validation, started.elapsed())
        });
        let deadline = Instant::now() + Duration::from_secs(30);
        let pid = loop {
            if let Some(pid) = hanging_pid(fake.cargo()) {
                break pid;
            }
            assert!(Instant::now() < deadline, "検証のビルドが始まらない");
            thread::sleep(Duration::from_millis(20));
        };
        hooks.stop.store(true, Ordering::SeqCst);
        let (validation, elapsed) = judging.join().unwrap();
        (validation, elapsed, pid)
    });

    assert_eq!(validation, BuildValidation::Stopped);
    assert!(elapsed < Duration::from_secs(30), "{elapsed:?}");
    assert!(!is_alive(pid), "止めたビルドの cargo が残っている");
    // 模範解答のビルドを止めたので、初期コードはビルドしていない。
    assert_eq!(cargo_calls(fake.cargo()).len(), 1);
}

/// テストケースの実行中に止める指示が出ると、動いているテストケースのプロセスを止めて、止めた結果を返す
/// （実物の cargo。テストケースは、止められるまで終わらない）。
#[test]
fn a_stop_request_stops_the_validation_while_running_the_cases() {
    let fx = Fixture::new();
    let hooks = StopFlag {
        stop_when_judging: true,
        ..StopFlag::default()
    };
    let endless = "fn main() {\n    loop {\n        std::thread::sleep(std::time::Duration::from_millis(10));\n    }\n}\n";
    let output = stdout_output(endless, endless);
    let validation = judge_generation_output(&output, &fx.request(real_cargo()), &hooks).unwrap();
    let stopped_after = hooks.judging_started.lock().unwrap().unwrap().elapsed();
    assert_eq!(validation, BuildValidation::Stopped);
    // 1 テストケースの実行時間の制限（5 秒）を待たずに止まる。
    assert!(
        stopped_after < CaseLimits::default().time,
        "{stopped_after:?}"
    );
}
