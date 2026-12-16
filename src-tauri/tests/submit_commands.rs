//! 提出のコマンド `submit_code` とイベント `submit_progress`・`run_output`・`run_finished`、提出を止める `stop_run`
//! （spec/architecture/commands/run.md、spec/exercise-runner/submit.md、spec/exercise-runner/attempt-log.md、
//! spec/lesson-flow/completion.md）を、モックの実行環境と、実物の `cargo`（このテストを動かしている cargo）で確かめる。

mod app_log;
mod common;
#[cfg(target_os = "macos")]
#[path = "fake_tools/cargo_behavior.rs"]
mod fake_cargo;
#[cfg(target_os = "macos")]
#[path = "fake_tools/rust.rs"]
mod fake_rust;
#[cfg(target_os = "macos")]
#[path = "fake_tools/offline_cargo.rs"]
mod offline_cargo;
mod runner_log;

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

use common::{LOCAL_URL, app, invoke};
use progrust_lib::attempts::{AttemptLog, Event, SessionKind, SubmitEvent, SubmitStatus};
use progrust_lib::commands::run::stop_runs_on_exit;
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{DetectedTools, Environment, RustTools};
use progrust_lib::progress::LessonStatus;
use progrust_lib::runner::RunnerDir;
use progrust_lib::runner::judge::CaseLimits;
use progrust_lib::runner::run::{RUN_FINISHED, RUN_OUTPUT, RUN_STARTED};
use progrust_lib::runner::runs::{RunLimits, Runs};
use progrust_lib::runner::submit::SUBMIT_PROGRESS;
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// 状態が変わるのを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(60);
/// テストでの、1 テストケースの実行時間の制限。
const CASE_TIME: Duration = Duration::from_secs(30);

/// `stdout` 方式の演習。2 つの数の和を出力する。
const STDOUT_LESSON: &str = "ch01-01";
/// `test` 方式の演習。`add` を実装する。学習者が書いたテストは判定に含めない。
const TEST_LESSON: &str = "ch01-02";
/// `test` 方式の演習。`min_learner_tests` が 1。
const LEARNER_TESTS_LESSON: &str = "ch01-03";
/// `test` 方式の演習。隠しテストの実行に時間がかかる（止める操作を確かめる）。
const SLOW_TEST_LESSON: &str = "ch01-04";
/// `test` 方式の、許可クレートを使う演習。`add` を実装する。
const CRATES_TEST_LESSON: &str = "ch01-05";

/// 2 つの数の和を出力する、正しいコード。
const SUM: &str = "use std::io::Read;\n\
     fn main() {\n\
         let mut input = String::new();\n\
         std::io::stdin().read_to_string(&mut input).unwrap();\n\
         let sum: i64 = input.split_whitespace().map(|n| n.parse::<i64>().unwrap()).sum();\n\
         println!(\"{sum}\");\n\
     }\n";

/// 3 秒待ってから、正しい答えを出力するコード。
const SLOW_SUM: &str = "use std::io::Read;\n\
     fn main() {\n\
         std::thread::sleep(std::time::Duration::from_secs(3));\n\
         let mut input = String::new();\n\
         std::io::stdin().read_to_string(&mut input).unwrap();\n\
         let sum: i64 = input.split_whitespace().map(|n| n.parse::<i64>().unwrap()).sum();\n\
         println!(\"{sum}\");\n\
     }\n";

/// コンパイルが終わらないコード（定数の評価が終わらない）。
const ENDLESS_COMPILE: &str = "#![allow(long_running_const_eval)]\n\
     const X: u64 = {\n\
         let mut i: u64 = 0;\n\
         loop {\n\
             i = i.wrapping_add(1);\n\
         }\n\
     };\n\
     fn main() {\n\
         println!(\"{X}\");\n\
     }\n";

/// `test` 方式の隠しテスト。
const ADD_JUDGE_TESTS: &str = "use super::*;\n\
     \n\
     #[test]\n\
     fn adds_positive() {\n\
         assert_eq!(add(1, 2), 3);\n\
     }\n\
     \n\
     #[test]\n\
     fn adds_negative() {\n\
         assert_eq!(add(-1, -2), -3);\n\
     }\n";

/// 時間のかかる隠しテスト。
const SLOW_JUDGE_TESTS: &str = "use super::*;\n\
     \n\
     #[test]\n\
     fn slow_a() {\n\
         std::thread::sleep(std::time::Duration::from_secs(4));\n\
         assert_eq!(add(1, 2), 3);\n\
     }\n\
     \n\
     #[test]\n\
     fn slow_b() {\n\
         std::thread::sleep(std::time::Duration::from_secs(4));\n\
         assert_eq!(add(2, 2), 4);\n\
     }\n";

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

fn lesson_json(id: &str, judge: Value, case_labels: Value) -> String {
    json!({
        "id": id,
        "kind": "lesson",
        "title": id,
        "exercise": {
            "layout": "single",
            "judge": judge,
            "dependencies": [],
            "readonly_files": [],
            "case_labels": case_labels,
        },
    })
    .to_string()
}

fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(
        root,
        "chapters.json",
        &json!([{
            "id": "ch01",
            "title": "第1章",
            "description": "",
            "lessons": [
                STDOUT_LESSON,
                TEST_LESSON,
                LEARNER_TESTS_LESSON,
                SLOW_TEST_LESSON,
                CRATES_TEST_LESSON,
            ],
        }])
        .to_string(),
    );
    write(
        root,
        &format!("lessons/{STDOUT_LESSON}/lesson.json"),
        &lesson_json(
            STDOUT_LESSON,
            json!({ "mode": "stdout", "target": "src/main.rs" }),
            json!({}),
        ),
    );
    write(
        root,
        &format!("lessons/{STDOUT_LESSON}/exercise/cases.json"),
        &json!([
            { "name": "正の数", "stdin": "1 2\n", "expected_stdout": "3\n" },
            { "name": "負の数", "stdin": "-1 -2\n", "expected_stdout": "-3\n" },
        ])
        .to_string(),
    );
    for (id, judge, judge_tests) in [
        (
            CRATES_TEST_LESSON,
            json!({ "mode": "test", "target": "src/main.rs" }),
            ADD_JUDGE_TESTS,
        ),
        (
            TEST_LESSON,
            json!({ "mode": "test", "target": "src/main.rs" }),
            ADD_JUDGE_TESTS,
        ),
        (
            LEARNER_TESTS_LESSON,
            json!({ "mode": "test", "target": "src/main.rs", "min_learner_tests": 1 }),
            ADD_JUDGE_TESTS,
        ),
        (
            SLOW_TEST_LESSON,
            json!({ "mode": "test", "target": "src/main.rs" }),
            SLOW_JUDGE_TESTS,
        ),
    ] {
        write(
            root,
            &format!("lessons/{id}/lesson.json"),
            &lesson_json(
                id,
                judge,
                json!({ "adds_positive": "正の数の足し算", "adds_negative": "負の数の足し算" }),
            ),
        );
        if id == CRATES_TEST_LESSON {
            let path = root.join(format!("lessons/{id}/lesson.json"));
            let mut lesson: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            lesson["exercise"]["dependencies"] = json!(["rand"]);
            fs::write(path, lesson.to_string()).unwrap();
        }
        write(
            root,
            &format!("lessons/{id}/exercise/judge_tests.rs"),
            judge_tests,
        );
    }
    dir
}

/// このテストを動かしている cargo。
fn real_cargo() -> RustTools {
    let cargo = PathBuf::from(env!("CARGO"));
    RustTools {
        rustc: cargo.with_file_name("rustc"),
        cargo,
        rustc_version: "1.100.0".parse().unwrap(),
    }
}

/// 受け取ったイベント。
enum Received {
    Started(Value),
    Output(Value),
    Progress(Value),
    /// `run_finished` と、それを受け取った時点の、そのレッスンの未完了のセッション。
    Finished(Value, Option<AttemptLog>),
}

struct Fixture {
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    received: mpsc::Receiver<Received>,
}

impl Fixture {
    fn new() -> Self {
        Self::with(Some(real_cargo()))
    }

    fn with(tools: Option<RustTools>) -> Self {
        Self::with_runner(
            tools,
            RunnerDir::new(concat!(env!("CARGO_MANIFEST_DIR"), "/../runner")),
        )
    }

    fn with_runner(tools: Option<RustTools>, runner: RunnerDir) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(runner);
        app.manage(Environment::detected(DetectedTools {
            cargo: tools,
            claude: None,
            // clang は見つからない状態にする。Rust の演習は clang の有無に左右されない
            // （spec/architecture/c-toolchain.md「見つからない場合」）ので、どのテストもそのまま通る。
            clang: None,
        }));
        // 新しくビルドした実行ファイルの最初の起動を OS が待たせることがあるので、1 テストケースの制限時間を
        // 長くする（仕様の 5 秒は、アプリの既定値で変えない）。
        let defaults = RunLimits::default();
        app.manage(Runs::new(RunLimits {
            rust_case: CaseLimits {
                time: CASE_TIME,
                ..defaults.rust_case
            },
            ..defaults
        }));

        let (sender, received) = mpsc::channel();
        {
            let sender = sender.clone();
            app.listen(RUN_STARTED, move |event| {
                let payload = serde_json::from_str(event.payload()).unwrap();
                let _ = sender.send(Received::Started(payload));
            });
        }
        {
            let sender = sender.clone();
            app.listen(RUN_OUTPUT, move |event| {
                let payload = serde_json::from_str(event.payload()).unwrap();
                let _ = sender.send(Received::Output(payload));
            });
        }
        {
            let sender = sender.clone();
            app.listen(SUBMIT_PROGRESS, move |event| {
                let payload = serde_json::from_str(event.payload()).unwrap();
                let _ = sender.send(Received::Progress(payload));
            });
        }
        let data_path = data.path().to_path_buf();
        let runs = app.state::<Runs>().inner().clone();
        app.listen(RUN_FINISHED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            // run_finished を送る前に、要求を外している。
            assert!(runs.current().is_none());
            let lesson_id = lesson_of(payload["request_id"].as_str().unwrap());
            let log = AppDataDir::new(&data_path)
                .unfinished_session(&lesson_id)
                .unwrap();
            let _ = sender.send(Received::Finished(payload, log));
        });
        Self {
            _content: content,
            data,
            app,
            window,
            received,
        }
    }

    fn invoke(&self, cmd: &str, args: Value) -> Result<Value, Value> {
        invoke(&self.window, LOCAL_URL, cmd, args)
    }

    /// `lesson_id` の演習に `files` を提出する。`request_id` は `{lesson_id}/{name}` にする。
    fn submit(&self, lesson_id: &str, name: &str, files: &[(&str, &str)]) -> Result<Value, Value> {
        let files: BTreeMap<&str, &str> = files.iter().copied().collect();
        self.invoke(
            "submit_code",
            json!({ "request_id": request_id(lesson_id, name), "lesson_id": lesson_id, "files": files }),
        )
    }

    /// `run_finished` を受け取るまで、イベントを受け取る。
    fn wait_finished(&self, request_id: &str) -> Finished {
        let mut finished = Finished::default();
        self.receive_until(request_id, &mut finished, |_| false);
        finished
    }

    /// `stop_when` が真になるイベントか、`run_finished` を受け取るまで、イベントを受け取る。
    /// `run_finished` を受け取ったら真を返す。
    fn receive_until(
        &self,
        request_id: &str,
        finished: &mut Finished,
        mut stop_when: impl FnMut(&Received) -> bool,
    ) -> bool {
        loop {
            let received = self
                .received
                .recv_timeout(WAIT)
                .expect("run_finished が届かない");
            let stop = stop_when(&received);
            match received {
                // 提出は標準入力を受け付けないので、run_started は送らない。
                Received::Started(payload) => panic!("提出で run_started が届いた: {payload}"),
                Received::Output(output) => {
                    assert_eq!(output["request_id"], request_id);
                    finished.outputs.push(output);
                }
                Received::Progress(progress) => {
                    assert_eq!(progress["request_id"], request_id);
                    finished.progress.push(progress);
                }
                Received::Finished(payload, log) => {
                    assert_eq!(payload["request_id"], request_id);
                    finished.payload = payload;
                    finished.log = log;
                    return true;
                }
            }
            if stop {
                return false;
            }
        }
    }

    /// 判定の段階（`phase` が `judge`）の `submit_progress` を受け取るまで待つ。
    fn wait_judging(&self, request_id: &str) -> Finished {
        let mut finished = Finished::default();
        let ended = self.receive_until(request_id, &mut finished, |received| {
            matches!(received, Received::Progress(progress) if progress["phase"] == "judge")
        });
        assert!(!ended, "判定の段階の前に終わった: {}", finished.payload);
        finished
    }

    /// `run_finished` が届かないことを確かめる。
    fn assert_no_finished_within(&self, duration: Duration) {
        let deadline = Instant::now() + duration;
        loop {
            let left = deadline.saturating_duration_since(Instant::now());
            match self.received.recv_timeout(left) {
                Ok(Received::Finished(payload, _)) => panic!("run_finished が届いた: {payload}"),
                Ok(Received::Started(payload)) => panic!("提出で run_started が届いた: {payload}"),
                Ok(_) => {}
                Err(_) => return,
            }
        }
    }

    fn runs(&self) -> Runs {
        self.app.state::<Runs>().inner().clone()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    /// 引数にこのテストの作業領域を含むプロセスの数（ビルドの rustc、判定で動かすプログラム）。
    fn process_count(&self) -> usize {
        let marker = self.data.path().file_name().unwrap().to_string_lossy();
        let output = Command::new("pgrep")
            .args(["-f", &marker])
            .output()
            .unwrap();
        String::from_utf8_lossy(&output.stdout).lines().count()
    }

    /// レッスン `lesson_id` の `submit` イベント（未完了のセッション）。
    fn submit_events(&self, lesson_id: &str) -> Vec<SubmitEvent> {
        submit_events(self.data_dir().unfinished_session(lesson_id).unwrap())
    }

    fn lesson_completed(&self, lesson_id: &str) -> bool {
        self.data_dir()
            .read_progress()
            .unwrap()
            .lessons
            .get(lesson_id)
            .is_some_and(|lesson| lesson.status == LessonStatus::Completed)
    }
}

fn request_id(lesson_id: &str, name: &str) -> String {
    format!("{lesson_id}/{name}")
}

fn lesson_of(request_id: &str) -> String {
    request_id.split('/').next().unwrap().to_string()
}

#[derive(Default)]
struct Finished {
    payload: Value,
    outputs: Vec<Value>,
    progress: Vec<Value>,
    log: Option<AttemptLog>,
}

impl Finished {
    fn submit(&self) -> &Value {
        &self.payload["submit"]
    }

    fn text(&self, stream: &str) -> String {
        self.outputs
            .iter()
            .flat_map(|output| output["chunks"].as_array().unwrap())
            .filter(|chunk| chunk["stream"] == stream)
            .map(|chunk| chunk["text"].as_str().unwrap())
            .collect()
    }

    /// 受け取った `submit_progress` の (`phase`, `completed`, `total`)。
    fn progress_steps(&self) -> Vec<(String, u64, Option<u64>)> {
        self.progress
            .iter()
            .map(|progress| {
                (
                    progress["phase"].as_str().unwrap().to_string(),
                    progress["completed"].as_u64().unwrap(),
                    progress["total"].as_u64(),
                )
            })
            .collect()
    }
}

fn submit_events(log: Option<AttemptLog>) -> Vec<SubmitEvent> {
    log.map(|log| log.events)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|event| match event {
            Event::Submit(submit) => Some(submit),
            _ => None,
        })
        .collect()
}

fn case_names(submit: &Value) -> Vec<&str> {
    submit["cases"]
        .as_array()
        .unwrap()
        .iter()
        .map(|case| case["name"].as_str().unwrap())
        .collect()
}

fn wait_until(what: &str, mut condition: impl FnMut() -> bool) {
    let deadline = Instant::now() + WAIT;
    while !condition() {
        assert!(Instant::now() < deadline, "{what}");
        thread::sleep(Duration::from_millis(50));
    }
}

fn error_code(result: Result<Value, Value>) -> Value {
    result.unwrap_err()["code"].clone()
}

// ---- 判定結果と記録 ----

#[test]
fn a_correct_stdout_submit_passes_records_the_pass_and_completes_the_lesson() {
    let fx = Fixture::new();
    assert_eq!(
        fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SUM)]),
        Ok(Value::Null)
    );
    let finished = fx.wait_finished(&request_id(STDOUT_LESSON, "s1"));

    assert_eq!(finished.payload["kind"], "submit");
    assert_eq!(finished.payload["error"], Value::Null);
    assert_eq!(finished.payload["run"], Value::Null);
    assert_eq!(
        finished.submit(),
        &json!({
            "status": "passed",
            "passed": 2,
            "total": 2,
            "cases": [
                { "name": "正の数", "status": "pass", "detail": null },
                { "name": "負の数", "status": "pass", "detail": null },
            ],
        })
    );
    // 判定の進み具合は、段階が変わったときと、テストケースが 1 件終わるたびに届く。
    assert_eq!(
        finished.progress_steps(),
        [
            ("build".to_string(), 0, None),
            ("judge".to_string(), 0, Some(2)),
            ("judge".to_string(), 1, Some(2)),
            ("judge".to_string(), 2, Some(2)),
        ]
    );
    // 判定で動かしたプログラムの出力は送らない。
    assert_eq!(finished.text("stdout"), "");

    // run_finished の progress は、完了にした後の進捗。
    let finished_at = finished.payload["finished_at"].as_str().unwrap();
    let progress = &finished.payload["progress"];
    assert_eq!(progress["status"], "completed");
    assert_eq!(progress["completion_count"], 1);
    assert_eq!(progress["first_completed_at"], finished_at);
    assert!(fx.lesson_completed(STDOUT_LESSON));

    // run_finished を受け取った時点で、試行ログに passed_at と submit イベントが入っている。
    let log = finished.log.clone().expect("試行ログが無い");
    assert_eq!(log.passed_at.as_deref(), Some(finished_at));
    assert_eq!(
        progress["last_passed_session_id"],
        json!(log.session_id.clone())
    );
    let events = submit_events(Some(log));
    assert_eq!(events.len(), 1);
    assert_eq!(
        serde_json::to_value(&events[0]).unwrap(),
        json!({
            "at": finished_at,
            "files": { "src/main.rs": SUM },
            "result": {
                "status": "passed",
                "error_codes": [],
                "passed": 2,
                "total": 2,
                "failed_cases": [],
                "stderr": "",
            },
        })
    );
    // 提出の前に下書きを保存した。
    let draft = fx.data_dir().read_draft(STDOUT_LESSON).unwrap().unwrap();
    assert_eq!(draft.files["src/main.rs"], SUM);
}

#[test]
fn a_test_submit_failing_one_hidden_test_is_wrong_with_its_display_name() {
    let fx = Fixture::new();
    let wrong = "fn add(a: i32, b: i32) -> i32 {\n    (a + b).abs()\n}\n\nfn main() {}\n";
    fx.submit(TEST_LESSON, "s1", &[("src/main.rs", wrong)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(TEST_LESSON, "s1"));

    let submit = finished.submit();
    assert_eq!(submit["status"], "wrong");
    assert_eq!(submit["passed"], 1);
    assert_eq!(submit["total"], 2);
    // テストケースは、隠しテストの名前を得た `--list` の出力の順（名前の順）に並ぶ。
    assert_eq!(case_names(submit), ["負の数の足し算", "正の数の足し算"]);
    assert_eq!(submit["cases"][0]["status"], "fail");
    assert_eq!(submit["cases"][1]["status"], "pass");
    let detail = submit["cases"][0]["detail"].as_str().unwrap();
    assert!(detail.contains("left: 3"), "{detail}");
    // test 方式では、隠しテストの名前を得るまで、全テストケースの数は決まらない。
    let steps = finished.progress_steps();
    assert_eq!(
        steps[..2],
        [
            ("build".to_string(), 0, None),
            ("judge".to_string(), 0, None)
        ]
    );
    assert_eq!(steps.last(), Some(&("judge".to_string(), 2, Some(2))));

    // 不正解は、レッスンを完了にしない。
    assert_eq!(finished.payload["progress"], Value::Null);
    assert!(!fx.lesson_completed(TEST_LESSON));
    let log = finished.log.clone().unwrap();
    assert_eq!(log.passed_at, None);
    let events = submit_events(Some(log));
    assert_eq!(events[0].result.status, SubmitStatus::Wrong);
    assert_eq!(events[0].result.failed_cases, ["負の数の足し算"]);
    // 記録するのは、隠しテストを組み込む前のエディタ上のファイル。
    assert_eq!(events[0].files["src/main.rs"], wrong);
}

#[test]
fn learner_tests_are_judged_as_the_last_case_when_min_learner_tests_is_set() {
    let fx = Fixture::new();
    let code = "fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n\n\
                #[cfg(test)]\nmod tests {\n    use super::*;\n\n    \
                #[test]\n    fn adds_zero() {\n        assert_eq!(add(0, 0), 0);\n    }\n}\n";
    fx.submit(LEARNER_TESTS_LESSON, "s1", &[("src/main.rs", code)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(LEARNER_TESTS_LESSON, "s1"));

    let submit = finished.submit();
    assert_eq!(submit["status"], "passed", "{submit}");
    assert_eq!(
        case_names(submit),
        [
            "負の数の足し算",
            "正の数の足し算",
            "自分で書いたテスト（1 件以上）"
        ]
    );
    assert_eq!(
        finished.progress_steps().last(),
        Some(&("judge".to_string(), 3, Some(3)))
    );
    assert!(fx.lesson_completed(LEARNER_TESTS_LESSON));
}

#[test]
fn compile_errors_send_the_build_output_and_are_recorded() {
    let fx = Fixture::new();
    let code = "fn main() {\n    let s = String::from(\"a\");\n    let t = s;\n    println!(\"{s} {t}\");\n}\n";
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", code)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(STDOUT_LESSON, "s1"));

    assert_eq!(
        finished.submit(),
        &json!({ "status": "compile_error", "passed": 0, "total": 0, "cases": [] })
    );
    let stderr = finished.text("stderr");
    assert!(stderr.contains("E0382"), "{stderr}");
    assert_eq!(finished.progress_steps(), [("build".to_string(), 0, None)]);
    assert_eq!(finished.payload["progress"], Value::Null);

    let events = submit_events(finished.log);
    assert_eq!(events[0].result.status, SubmitStatus::CompileError);
    assert_eq!(events[0].result.error_codes, ["E0382"]);
    assert_eq!(events[0].result.failed_cases, Vec::<String>::new());
    assert!(events[0].result.stderr.contains("E0382"));
    assert!(!events[0].result.stderr.contains('\u{1b}'));
}

#[test]
fn errors_on_the_hidden_test_side_also_send_the_hint_as_system() {
    let fx = Fixture::new();
    let code = "fn plus(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n";
    fx.submit(TEST_LESSON, "s1", &[("src/main.rs", code)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(TEST_LESSON, "s1"));

    assert_eq!(finished.submit()["status"], "compile_error");
    assert!(finished.text("stderr").contains("E0425"));
    assert_eq!(
        finished.text("system"),
        "問題文で指定された関数名・型・シグネチャを確認してください。"
    );
}

// ---- 初回準備のやり直しが要る失敗 ----

/// 初回準備を `ready` まで進めるので（手順の 4 の `cp -c`）、macOS のときだけ実行する。
#[cfg(target_os = "macos")]
mod lost_crates {
    use super::*;
    use crate::fake_cargo::{cargo_calls, hanging_pid, set_behavior};
    use crate::offline_cargo::OfflineCargo;
    use progrust_lib::environment::CratesState;
    use progrust_lib::environment::preparation::{
        start_crate_preparation, stop_crate_preparation_on_exit,
    };
    use progrust_lib::runner::prepared::{LOST_CRATES_ERROR, PreparedStatus, read_prepared};
    use progrust_lib::runner::workspace::WorkspaceDir;

    /// 初回準備の後に、許可クレートのソースとレジストリの索引が失われた（空の `CARGO_HOME`）ときは、許可クレートを使う
    /// 演習の提出を `crates_unavailable` にし、ビルドの出力と隠しテストの側のエラーの案内を送らず、試行ログに記録せず、
    /// レッスンを完了にせず、`prepared.json` を `failed` にして初回準備を始める。
    #[test]
    fn a_submit_with_lost_crates_is_crates_unavailable_and_starts_the_preparation_again() {
        // 演習のビルドは、実物の cargo を空の CARGO_HOME で動かす。初回準備は、偽の cargo で動かす。
        let offline = OfflineCargo::new();
        let fake = offline.fake.cargo();
        let fx = Fixture::with(Some(offline.tools()));
        let _stop = StopPreparationOnDrop(&fx);
        let environment = fx.app.state::<Environment>().inner().clone();
        set_behavior(fake, "succeed", "succeed");
        assert!(start_crate_preparation(fx.app.handle(), &offline.tools()));
        assert!(environment.wait_preparation_finished(WAIT));
        assert_eq!(environment.crates_status().status, CratesState::Ready);
        let calls_before = cargo_calls(fake).len();
        set_behavior(fake, "hang", "hang");

        let code = "fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n";
        fx.submit(CRATES_TEST_LESSON, "s1", &[("src/main.rs", code)])
            .unwrap();
        let finished = fx.wait_finished(&request_id(CRATES_TEST_LESSON, "s1"));

        assert_eq!(
            finished.submit(),
            &json!({ "status": "crates_unavailable", "passed": 0, "total": 0, "cases": [] })
        );
        assert_eq!(finished.payload["progress"], Value::Null);
        assert_eq!(finished.text("stderr"), "");
        assert_eq!(finished.text("system"), "外部クレートを準備し直しています");
        assert_eq!(finished.progress_steps(), [("build".to_string(), 0, None)]);
        assert!(submit_events(finished.log).is_empty());
        assert!(!fx.lesson_completed(CRATES_TEST_LESSON));
        // run_finished を送る前に、初回準備を始めている。
        assert_eq!(environment.crates_status().status, CratesState::Preparing);
        let recorded = read_prepared(&WorkspaceDir::in_app_data(&fx.data_dir()))
            .unwrap()
            .unwrap();
        assert_eq!(recorded.status, PreparedStatus::Failed);
        assert_eq!(recorded.error.as_deref(), Some(LOST_CRATES_ERROR));
        wait_until("初回準備の cargo が動き出さない", || {
            hanging_pid(fake).is_some()
        });
        assert_eq!(cargo_calls(fake)[calls_before..], ["build --quiet"]);
        // 初回準備が終わるまで受け付けず、自動ではやり直さない。
        assert_eq!(
            error_code(fx.submit(CRATES_TEST_LESSON, "s2", &[("src/main.rs", code)])),
            "crates_not_ready"
        );
        fx.assert_no_finished_within(Duration::from_millis(200));
    }

    /// 落としたときに、動いている初回準備を止める。
    struct StopPreparationOnDrop<'a>(&'a Fixture);

    impl Drop for StopPreparationOnDrop<'_> {
        fn drop(&mut self) {
            stop_crate_preparation_on_exit(self.0.app.handle());
        }
    }
}

// ---- 止める ----

#[test]
fn stopping_while_judging_gives_stopped_without_a_record_or_completion() {
    let fx = Fixture::new();
    let id = request_id(STDOUT_LESSON, "s1");
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SLOW_SUM)])
        .unwrap();
    fx.wait_judging(&id);

    assert_eq!(
        fx.invoke("stop_run", json!({ "request_id": id })),
        Ok(Value::Null)
    );
    let finished = fx.wait_finished(&id);
    assert_eq!(
        finished.submit(),
        &json!({ "status": "stopped", "passed": 0, "total": 0, "cases": [] })
    );
    assert_eq!(finished.payload["error"], Value::Null);
    assert_eq!(finished.payload["progress"], Value::Null);
    // 止めた提出は記録せず、レッスンを完了にしない。
    assert!(submit_events(finished.log).is_empty());
    assert!(fx.submit_events(STDOUT_LESSON).is_empty());
    assert!(!fx.lesson_completed(STDOUT_LESSON));
    wait_until("判定のプログラムが止まらない", || {
        fx.process_count() == 0
    });
    // 終わった提出の ID には、何もしない。
    assert_eq!(
        fx.invoke("stop_run", json!({ "request_id": id })),
        Ok(Value::Null)
    );
}

#[test]
fn stopping_while_hidden_tests_run_in_parallel_stops_them_all() {
    let fx = Fixture::new();
    let id = request_id(SLOW_TEST_LESSON, "s1");
    let code = "fn add(a: i32, b: i32) -> i32 {\n    a + b\n}\n\nfn main() {}\n";
    fx.submit(SLOW_TEST_LESSON, "s1", &[("src/main.rs", code)])
        .unwrap();
    fx.wait_judging(&id);
    // 隠しテストの名前を得て、テストのプロセスが動き出すまで待つ。
    thread::sleep(Duration::from_secs(1));

    let started = Instant::now();
    fx.invoke("stop_run", json!({ "request_id": id })).unwrap();
    let finished = fx.wait_finished(&id);
    assert!(
        started.elapsed() < Duration::from_secs(3),
        "{:?}",
        started.elapsed()
    );
    assert_eq!(finished.submit()["status"], "stopped");
    assert!(submit_events(finished.log).is_empty());
    assert!(!fx.lesson_completed(SLOW_TEST_LESSON));
    wait_until("隠しテストのプロセスが止まらない", || {
        fx.process_count() == 0
    });
}

#[test]
fn stopping_during_the_build_gives_stopped_without_the_build_output() {
    let fx = Fixture::new();
    let id = request_id(STDOUT_LESSON, "s1");
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", ENDLESS_COMPILE)])
        .unwrap();
    wait_until("ビルドの rustc が起動しない", || {
        fx.process_count() > 0
    });

    fx.invoke("stop_run", json!({ "request_id": id })).unwrap();
    let finished = fx.wait_finished(&id);
    assert_eq!(finished.submit()["status"], "stopped");
    assert!(finished.outputs.is_empty(), "{:?}", finished.outputs);
    assert!(submit_events(finished.log).is_empty());
    wait_until("ビルドの rustc が止まらない", || {
        fx.process_count() == 0
    });
}

#[test]
fn quitting_the_app_stops_the_submit_without_run_finished_or_a_record() {
    let fx = Fixture::new();
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SLOW_SUM)])
        .unwrap();
    fx.wait_judging(&request_id(STDOUT_LESSON, "s1"));

    stop_runs_on_exit(fx.app.handle());
    wait_until("判定のプログラムが止まらない", || {
        fx.process_count() == 0
    });
    fx.assert_no_finished_within(Duration::from_secs(2));
    assert!(fx.runs().current().is_none());
    assert!(fx.submit_events(STDOUT_LESSON).is_empty());
    assert!(!fx.lesson_completed(STDOUT_LESSON));
}

// ---- 同時に 1 つだけ ----

#[test]
fn a_running_submit_makes_runs_and_submits_busy_and_takes_no_stdin() {
    let fx = Fixture::new();
    let id = request_id(STDOUT_LESSON, "s1");
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SLOW_SUM)])
        .unwrap();
    fx.wait_judging(&id);

    assert_eq!(
        error_code(fx.invoke(
            "run_code",
            json!({
                "request_id": "r1",
                "lesson_id": STDOUT_LESSON,
                "mode": "main",
                "files": { "src/main.rs": SUM },
            }),
        )),
        "busy"
    );
    assert_eq!(
        error_code(fx.submit(STDOUT_LESSON, "s2", &[("src/main.rs", SUM)])),
        "busy"
    );
    assert_eq!(
        error_code(fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SUM)])),
        "invalid_argument"
    );
    assert_eq!(
        error_code(fx.invoke("send_stdin", json!({ "request_id": id, "text": "1\n" }))),
        "invalid_state"
    );
    // busy で断った実行・提出は、下書きを書き換えない。
    let draft = fx.data_dir().read_draft(STDOUT_LESSON).unwrap().unwrap();
    assert_eq!(draft.files["src/main.rs"], SLOW_SUM);

    // 止めずに待てば、判定を終えて正解になる。
    let finished = fx.wait_finished(&id);
    assert_eq!(finished.submit()["status"], "passed");
}

// ---- アプリのログ（spec/non-functional/logging.md） ----

impl Fixture {
    /// アプリのログを始める。返すのはログのディレクトリ。
    fn start_log(&self) -> PathBuf {
        app_log::start(self.app.handle(), self.data.path())
    }
}

/// Rust の演習の提出の、`runner` の領域の開始と終了の行（かかった時間を除く）。
fn logged_submit(lesson_id: &str, name: &str, level: &str, result: &str) -> [String; 2] {
    let context = format!(
        "request_id: {}, lesson_id: {lesson_id}, 言語: rust",
        request_id(lesson_id, name)
    );
    [
        format!("INFO runner 提出を開始した（{context}）"),
        format!("{level} runner 提出が終わった（{context}, 結果: {result}）"),
    ]
}

#[test]
fn submits_are_logged_with_the_lesson_language_status_counts_and_time() {
    let fx = Fixture::new();
    let logs = fx.start_log();
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SUM)])
        .unwrap();
    let passed = fx.wait_finished(&request_id(STDOUT_LESSON, "s1"));
    assert_eq!(passed.submit()["status"], "passed");
    // run_finished を受け取った時点で、終了の行が書かれている。
    assert_eq!(
        runner_log::lines(&logs),
        logged_submit(
            STDOUT_LESSON,
            "s1",
            "INFO",
            "passed（2 件のうち 2 件が通過）"
        )
    );

    let wrong_add = "fn add(a: i32, b: i32) -> i32 {\n    a.abs() + b.abs()\n}\n\nfn main() {}\n";
    fx.submit(TEST_LESSON, "s2", &[("src/main.rs", wrong_add)])
        .unwrap();
    let wrong = fx.wait_finished(&request_id(TEST_LESSON, "s2"));
    assert_eq!(wrong.submit()["status"], "wrong");
    fx.submit(
        STDOUT_LESSON,
        "s3",
        &[("src/main.rs", "fn main() {\n    x\n}\n")],
    )
    .unwrap();
    let compile_error = fx.wait_finished(&request_id(STDOUT_LESSON, "s3"));
    assert_eq!(compile_error.submit()["status"], "compile_error");

    assert_eq!(
        runner_log::lines(&logs),
        [
            logged_submit(
                STDOUT_LESSON,
                "s1",
                "INFO",
                "passed（2 件のうち 2 件が通過）"
            ),
            logged_submit(TEST_LESSON, "s2", "INFO", "wrong（2 件のうち 1 件が通過）"),
            logged_submit(STDOUT_LESSON, "s3", "INFO", "compile_error"),
        ]
        .concat()
    );
}

#[test]
fn stopped_submits_are_logged_with_their_end() {
    let fx = Fixture::new();
    let logs = fx.start_log();
    let id = request_id(STDOUT_LESSON, "s1");
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SLOW_SUM)])
        .unwrap();
    fx.wait_judging(&id);
    fx.invoke("stop_run", json!({ "request_id": id })).unwrap();
    assert_eq!(fx.wait_finished(&id).submit()["status"], "stopped");
    assert_eq!(
        runner_log::lines(&logs),
        logged_submit(STDOUT_LESSON, "s1", "INFO", "stopped")
    );
}

#[test]
fn submits_failing_on_the_app_side_are_logged_with_the_error_code() {
    // 同梱の Cargo.lock が無いので、project/ を組み立てられない。
    let empty_runner = tempfile::tempdir().unwrap();
    let fx = Fixture::with_runner(Some(real_cargo()), RunnerDir::new(empty_runner.path()));
    let logs = fx.start_log();
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SUM)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(STDOUT_LESSON, "s1"));
    assert_eq!(finished.payload["error"]["code"], "io_error");
    assert_eq!(
        runner_log::lines(&logs),
        logged_submit(STDOUT_LESSON, "s1", "ERROR", "error（code: io_error）")
    );
}

/// ログに書かれてはいけない目印。
const MARKER: &str = "LOGMARK9b2e";

#[test]
fn the_log_has_no_code_build_output_program_output_or_case_details_of_submits() {
    let fx = Fixture::new();
    let logs = fx.start_log();

    // 1. stdout 方式で不正解: コメント・文字列リテラル・プログラムの出力（標準出力と標準エラー出力）に目印がある。
    //    判定結果の detail（実際の出力）に、目印が入る。
    let wrong = format!(
        "// {MARKER} コメント\n\
         fn main() {{\n\
             eprintln!(\"{MARKER}-stderr\");\n\
             println!(\"{MARKER}-stdout\");\n\
         }}\n"
    );
    fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", &wrong)])
        .unwrap();
    let judged = fx.wait_finished(&request_id(STDOUT_LESSON, "s1"));
    assert_eq!(judged.submit()["status"], "wrong");
    assert!(
        judged.submit().to_string().contains(MARKER),
        "{}",
        judged.payload
    );

    // 2. 実行時エラー: panic のメッセージ（標準エラー出力の先頭が detail に入る）に目印がある。
    let panics = format!("fn main() {{\n    panic!(\"{MARKER}-panic\");\n}}\n");
    fx.submit(STDOUT_LESSON, "s2", &[("src/main.rs", &panics)])
        .unwrap();
    let panicked = fx.wait_finished(&request_id(STDOUT_LESSON, "s2"));
    assert_eq!(panicked.submit()["status"], "wrong");
    assert!(
        panicked
            .submit()
            .to_string()
            .contains(&format!("{MARKER}-panic")),
        "{}",
        panicked.payload
    );

    // 3. コンパイルエラー: 診断が、目印のある行を引く。
    let compile_error = format!("fn main() {{\n    let {MARKER}: i32 = \"{MARKER}\";\n}}\n");
    fx.submit(STDOUT_LESSON, "s3", &[("src/main.rs", &compile_error)])
        .unwrap();
    let build = fx.wait_finished(&request_id(STDOUT_LESSON, "s3"));
    assert_eq!(build.submit()["status"], "compile_error");
    assert!(build.text("stderr").contains(MARKER));

    // 4. 学習者が書いたテストが、目印のある assert のメッセージで失敗する（判定結果には、失敗したテストの名前が入る）。
    let failing_learner_test = format!(
        "fn add(a: i32, b: i32) -> i32 {{\n    a + b\n}}\n\nfn main() {{}}\n\n\
         #[cfg(test)]\n\
         mod tests {{\n\
             use super::*;\n\
             #[test]\n\
             fn mine() {{\n\
                 assert_eq!(add(1, 1), 3, \"{MARKER}-assert\");\n\
             }}\n\
         }}\n"
    );
    fx.submit(
        LEARNER_TESTS_LESSON,
        "s4",
        &[("src/main.rs", &failing_learner_test)],
    )
    .unwrap();
    let learner = fx.wait_finished(&request_id(LEARNER_TESTS_LESSON, "s4"));
    assert_eq!(learner.submit()["status"], "wrong");
    assert!(
        learner.submit().to_string().contains("tests::mine"),
        "{}",
        learner.payload
    );

    // 4 回の提出の開始と終了は書かれ、目印はどこにも無い。
    assert_eq!(runner_log::lines(&logs).len(), 8);
    let text = app_log::text(&logs);
    assert!(!text.contains(MARKER), "目印がログにある:\n{text}");
}

// ---- 受け付ける前に断るもの ----

#[test]
fn without_cargo_the_draft_is_saved_and_cargo_unavailable_is_returned() {
    let fx = Fixture::with(None);
    assert_eq!(
        error_code(fx.submit(STDOUT_LESSON, "s1", &[("src/main.rs", SUM)])),
        "cargo_unavailable"
    );
    let draft = fx.data_dir().read_draft(STDOUT_LESSON).unwrap().unwrap();
    assert_eq!(draft.files["src/main.rs"], SUM);
    assert!(fx.runs().current().is_none());
    fx.assert_no_finished_within(Duration::from_millis(200));
}

// ---- 生成問題（spec/architecture/commands/run.md「submit_code」） ----

/// 生成問題の `generation_id`。
const GENERATION_ID: &str = "20261214T100000";
/// 生成問題のレッスン ID。
const GENERATED_LESSON: &str = "gen-20261214T100000";

/// 学習者データに、生成問題 `generation_id` を `status`・難易度 `difficulty` で作る（spec/exercise-generation/storage.md）。
/// `ready` のときは、`judge` の判定方式の `lesson.json` と `exercise/` も書く。判定に使うファイルは、`stdout` 方式なら
/// 2 つの数の和の `cases.json`、`test` 方式なら [`ADD_JUDGE_TESTS`] の `judge_tests.rs`。
fn add_generated(data: &Path, generation_id: &str, status: &str, difficulty: u64, judge: Value) {
    let ready = status == "ready";
    let dir = format!("generated/{generation_id}");
    write(
        data,
        &format!("{dir}/meta.json"),
        &json!({
            "schema_version": 1,
            "generation_id": generation_id,
            "status": status,
            "settings": {
                "focus_weak": false,
                "elements": ["ownership.move"],
                "difficulty": difficulty,
                "message": "",
            },
            "created_at": "2026-12-14T10:00:00+09:00",
            "ready_at": if ready { json!("2026-12-14T10:02:00+09:00") } else { Value::Null },
            "title": if ready { json!("合計を出す") } else { Value::Null },
            "summary": if ready { json!("2 つの数を足す") } else { Value::Null },
            "error": null,
            "completion_count": 0,
            "last_completed_at": null,
            "last_passed_session_id": null,
        })
        .to_string(),
    );
    if !ready {
        return;
    }
    let mut lesson: Value = serde_json::from_str(&lesson_json(
        &format!("gen-{generation_id}"),
        judge.clone(),
        json!({ "adds_positive": "正の数の足し算", "adds_negative": "負の数の足し算" }),
    ))
    .unwrap();
    lesson["kind"] = json!("generated");
    write(data, &format!("{dir}/lesson.json"), &lesson.to_string());
    if judge["mode"] == "stdout" {
        write(
            data,
            &format!("{dir}/exercise/cases.json"),
            &json!([
                { "name": "正の数", "stdin": "1 2\n", "expected_stdout": "3\n" },
                { "name": "負の数", "stdin": "-1 -2\n", "expected_stdout": "-3\n" },
            ])
            .to_string(),
        );
    } else {
        write(
            data,
            &format!("{dir}/exercise/judge_tests.rs"),
            ADD_JUDGE_TESTS,
        );
    }
}

#[test]
fn a_generated_problem_is_judged_and_completed_in_its_meta_instead_of_progress() {
    let fx = Fixture::new();
    add_generated(
        fx.data.path(),
        GENERATION_ID,
        "ready",
        3,
        json!({ "mode": "stdout", "target": "src/main.rs" }),
    );
    let opened = fx
        .invoke("open_lesson", json!({ "lesson_id": GENERATED_LESSON }))
        .unwrap();
    let meta_path = fx
        .data
        .path()
        .join(format!("generated/{GENERATION_ID}/meta.json"));
    let meta_before: Value = serde_json::from_slice(&fs::read(&meta_path).unwrap()).unwrap();

    fx.submit(GENERATED_LESSON, "s1", &[("src/main.rs", SUM)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(GENERATED_LESSON, "s1"));

    // テストケースは、生成問題の `exercise/cases.json` から読む。
    assert_eq!(finished.submit()["status"], "passed");
    assert_eq!(case_names(finished.submit()), ["正の数", "負の数"]);
    // 生成問題では、run_finished の progress は null。
    assert_eq!(finished.payload["progress"], Value::Null);

    // 試行ログの、open_lesson で始めた生成問題のセッションに、submit イベントと passed_at が入る。
    let finished_at = finished.payload["finished_at"].as_str().unwrap();
    let log = finished.log.clone().expect("試行ログが無い");
    assert_eq!(json!(log.session_id), opened["session_id"]);
    assert_eq!(log.passed_at.as_deref(), Some(finished_at));
    let events = submit_events(Some(log));
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].result.status, SubmitStatus::Passed);
    assert_eq!(events[0].files["src/main.rs"], SUM);

    // 生成問題の進捗は progress.json に書かず、meta.json の完了の項目を、progress.json と同じ決まりで更新する
    // （spec/exercise-generation/storage.md）。ほかの項目は変えない。
    assert!(!fx.data.path().join("progress.json").exists());
    let meta: Value = serde_json::from_slice(&fs::read(&meta_path).unwrap()).unwrap();
    let mut expected = meta_before.clone();
    expected["completion_count"] = json!(1);
    expected["last_completed_at"] = json!(finished_at);
    expected["last_passed_session_id"] = opened["session_id"].clone();
    assert_eq!(meta, expected);
    // 前回の正解コードは、meta.json の last_passed_session_id の試行ログから引ける。
    let passed = fx
        .invoke("get_passed_code", json!({ "lesson_id": GENERATED_LESSON }))
        .unwrap();
    assert_eq!(passed["session_id"], opened["session_id"]);
    assert_eq!(passed["submitted_at"], json!(finished_at));
    assert_eq!(passed["files"], json!({ "src/main.rs": SUM }));
    // 提出の前に、下書きを drafts/gen-{generation_id}.json に保存した。
    let draft = fx.data_dir().read_draft(GENERATED_LESSON).unwrap().unwrap();
    assert_eq!(draft.lesson_id, GENERATED_LESSON);
    assert_eq!(draft.files["src/main.rs"], SUM);
    assert!(
        fx.data
            .path()
            .join(format!("drafts/{GENERATED_LESSON}.json"))
            .is_file()
    );
}

#[test]
fn a_generated_test_problem_uses_its_hidden_tests_and_starts_a_session_with_its_difficulty() {
    let fx = Fixture::new();
    add_generated(
        fx.data.path(),
        GENERATION_ID,
        "ready",
        4,
        json!({ "mode": "test", "target": "src/main.rs" }),
    );
    // open_lesson を呼ばずに提出しても（試行ログが壊れて退避された後など）、生成問題のセッションを始めて記録する。
    let wrong = "fn add(a: i32, b: i32) -> i32 {\n    (a + b).abs()\n}\n\nfn main() {}\n";
    fx.submit(GENERATED_LESSON, "s1", &[("src/main.rs", wrong)])
        .unwrap();
    let finished = fx.wait_finished(&request_id(GENERATED_LESSON, "s1"));

    // 隠しテストと表示名は、生成問題の `exercise/judge_tests.rs` と `lesson.json` から読む。
    let submit = finished.submit();
    assert_eq!(submit["status"], "wrong");
    assert_eq!(case_names(submit), ["負の数の足し算", "正の数の足し算"]);
    assert_eq!(finished.payload["progress"], Value::Null);

    let log = finished.log.clone().expect("試行ログが無い");
    assert_eq!(log.lesson_id, GENERATED_LESSON);
    assert_eq!(log.kind, SessionKind::Generated);
    assert_eq!(log.difficulty, Some(4));
    assert_eq!(log.passed_at, None);
    let events = submit_events(Some(log));
    assert_eq!(events.len(), 1);
    assert_eq!(events[0].result.failed_cases, ["負の数の足し算"]);
}

#[test]
fn generated_problems_that_cannot_be_opened_are_not_found_without_a_draft() {
    let fx = Fixture::new();
    let judge = json!({ "mode": "stdout", "target": "src/main.rs" });
    add_generated(
        fx.data.path(),
        "20261214T100001",
        "generating",
        2,
        judge.clone(),
    );
    add_generated(fx.data.path(), "20261214T100002", "failed", 2, judge);
    for lesson_id in [
        "gen-20261214T100001",
        "gen-20261214T100002",
        "gen-20261214T109999",
    ] {
        assert_eq!(
            error_code(fx.submit(lesson_id, "s1", &[("src/main.rs", SUM)])),
            "not_found",
            "{lesson_id}"
        );
        assert_eq!(fx.data_dir().read_draft(lesson_id).unwrap(), None);
    }
    assert!(fx.runs().current().is_none());
    assert!(!fx.data.path().join("attempts").exists());
    fx.assert_no_finished_within(Duration::from_millis(200));
}
