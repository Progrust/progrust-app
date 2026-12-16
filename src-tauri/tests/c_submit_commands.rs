//! C の演習の提出（`submit_code`。spec/exercise-runner/c-submit.md、spec/architecture/commands/run.md「submit_code」
//! 「イベント」、spec/exercise-runner/attempt-log.md「C の演習」、spec/lesson-flow/completion.md）を、モックの実行環境で
//! 確かめる。
//!
//! - どの OS でも実行するテスト: 受け付ける前に確かめること（ファイルパス、`clang`）と、`cargo` の有無と初回準備の
//!   状態に左右されないこと。ビルドは偽の `clang` で行う（偽の `clang` はビルドに失敗する）。
//! - macOS のときだけ実行するテスト: 実物の `clang` でビルドし、メモリの検査つきで判定する提出
//!   （spec/non-functional/testing.md「CI」）。

#[cfg(target_os = "macos")]
mod app_log;
mod common;
#[path = "fake_tools/cargo_behavior.rs"]
mod fake_cargo;
#[path = "fake_tools/rust.rs"]
mod fake_rust;
#[cfg(target_os = "macos")]
mod runner_log;

use std::{
    collections::BTreeMap,
    fs,
    os::unix::fs::symlink,
    path::{Path, PathBuf},
    sync::mpsc,
    thread,
    time::{Duration, Instant},
};

use common::{LOCAL_URL, app, invoke};
use fake_cargo::{cargo_calls, hanging_pid, set_behavior};
use fake_rust::FakeRust;
use progrust_lib::attempts::{AttemptLog, Event, SubmitEvent};
use progrust_lib::content::ContentDir;
use progrust_lib::environment::preparation::{
    start_crate_preparation, stop_crate_preparation_on_exit,
};
use progrust_lib::environment::{ClangTool, CratesState, DetectedTools, Environment, RustTools};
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

/// 状態が変わるのを待つ最長の時間。1 テストケースの 2 つの起動（検査つきの実行ファイルと、メモリリークの検査）が
/// どちらも時間切れになって 1 回ずつやり直し（c-submit.md「手順」の、5 の後の項目）、4 回とも [`CASE_TIME`] まで
/// 掛かっても、次のイベントが届くまで待つ。
const WAIT: Duration = Duration::from_secs(150);

/// 提出の 1 テストケースの実行時間の制限。どのテストも時間切れを確かめないので、仕様の値（5 秒）より長くする。
/// macOS では、ビルドしたばかりの実行ファイルを最初に起動するとき、OS が実行を始めさせるまで待たせることがあり、
/// 新しい実行ファイルをいくつも同時に起動するなどして負荷が高いと、その待ちが 5 秒を超える（プログラムは最初の
/// 命令の手前で止まったままになる）。仕様の値のままでは、最初のテストケースがまれに `timeout` になる。長くしても、
/// 負荷がもっと高いと、待ちがこの値も超えることはある（失敗を減らすためのもので、無くすものではない）。
const CASE_TIME: Duration = Duration::from_secs(30);

/// C の演習。標準入力の整数を、確保した領域に入れてから出力する。
const C_LESSON: &str = "c02-01";

/// 正しいコード。
const ECHO: &str = "#include <stdio.h>\n\
     #include <stdlib.h>\n\
     int main(void) {\n\
         int n;\n\
         if (scanf(\"%d\", &n) != 1) {\n\
             return 1;\n\
         }\n\
         int *p = malloc(sizeof(int));\n\
         *p = n;\n\
         printf(\"%d\\n\", *p);\n\
         free(p);\n\
         return 0;\n\
     }\n";

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// C の章 c02 に、C の演習 [`C_LESSON`] がある教材。テストケースは「正の数」「負の数」「ゼロ」の順。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(
        root,
        "chapters.json",
        &json!([{
            "id": "c02",
            "title": "C の第2章",
            "description": "",
            "language": "c",
            "lessons": [C_LESSON],
        }])
        .to_string(),
    );
    write(
        root,
        &format!("lessons/{C_LESSON}/lesson.json"),
        &json!({
            "id": C_LESSON,
            "kind": "lesson",
            "title": C_LESSON,
            "exercise": {
                "layout": "single",
                "judge": { "mode": "stdout", "target": "main.c" },
                "readonly_files": [],
                "case_labels": {},
            },
        })
        .to_string(),
    );
    write(
        root,
        &format!("lessons/{C_LESSON}/exercise/cases.json"),
        &json!([
            { "name": "正の数", "stdin": "5\n", "expected_stdout": "5\n" },
            { "name": "負の数", "stdin": "-1\n", "expected_stdout": "-1\n" },
            { "name": "ゼロ", "stdin": "0\n", "expected_stdout": "0\n" },
        ])
        .to_string(),
    );
    dir
}

/// 受け取ったイベント。
enum Received {
    Started(Value),
    Output(Value),
    Progress(Value),
    /// `run_finished` と、それを受け取った時点の試行ログ（レッスン [`C_LESSON`] の未完了のセッション）。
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
    /// `cargo` が見つからず、`clang` が `clang` の状態。1 テストケースの実行時間の制限は [`CASE_TIME`]。
    fn new(clang: Option<ClangTool>) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(RunnerDir::new(concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../runner"
        )));
        app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: None,
            clang,
        }));
        let defaults = RunLimits::default();
        app.manage(Runs::new(RunLimits {
            c_case: CaseLimits {
                time: CASE_TIME,
                ..defaults.c_case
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
            let payload = serde_json::from_str(event.payload()).unwrap();
            // run_finished を送る前に、要求を外している。
            assert!(runs.current().is_none());
            let log = AppDataDir::new(&data_path)
                .unfinished_session(C_LESSON)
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

    fn submit(&self, request_id: &str, files: &[(&str, &str)]) -> Result<Value, Value> {
        let files: BTreeMap<&str, &str> = files.iter().copied().collect();
        self.invoke(
            "submit_code",
            json!({ "request_id": request_id, "lesson_id": C_LESSON, "files": files }),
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

    fn runs(&self) -> Runs {
        self.app.state::<Runs>().inner().clone()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    fn workspace(&self) -> PathBuf {
        self.data.path().join("workspace")
    }

    fn lesson_completed(&self) -> bool {
        self.data_dir()
            .read_progress()
            .unwrap()
            .lessons
            .get(C_LESSON)
            .is_some_and(|lesson| lesson.status == LessonStatus::Completed)
    }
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

    fn submit_events(&self) -> Vec<SubmitEvent> {
        submit_events(self.log.clone())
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

fn wait_until(what: &str, mut condition: impl FnMut() -> bool) {
    let deadline = Instant::now() + WAIT;
    while !condition() {
        assert!(Instant::now() < deadline, "{what}");
        thread::sleep(Duration::from_millis(20));
    }
}

fn error_code(result: Result<Value, Value>) -> Value {
    result.unwrap_err()["code"].clone()
}

/// 一時ディレクトリに置いた偽の `clang`（tests/fake_tools/clang を指すシンボリックリンク）。ビルドの引数には
/// 対応せず、`fake clang: 対応していない引数` を標準エラー出力に書いて、終了コード 1 で失敗する。
struct FakeClang {
    _dir: TempDir,
    path: PathBuf,
}

impl FakeClang {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        let original = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fake_tools/clang");
        let path = dir.path().join("clang");
        symlink(original, &path).unwrap();
        Self { _dir: dir, path }
    }

    /// 検出した `clang` として渡すもの。
    fn tool(&self) -> ClangTool {
        ClangTool {
            path: self.path.clone(),
            version: Some("21.0.0".into()),
        }
    }

    /// これまでの呼び出しの引数。呼び出した順に並ぶ。
    fn calls(&self) -> Vec<Vec<String>> {
        let calls_dir = self.path.with_file_name("calls");
        (1..)
            .map(|number| calls_dir.join(number.to_string()))
            .take_while(|dir| dir.is_dir())
            .map(|dir| {
                fs::read_to_string(dir.join("args"))
                    .unwrap()
                    .lines()
                    .map(String::from)
                    .collect()
            })
            .collect()
    }
}

// ---- 受け付ける前に確かめること（どの OS でも実行する） ----

#[test]
fn paths_other_than_main_c_are_invalid_even_without_clang_and_write_nothing() {
    let fake = FakeClang::new();
    let outside = tempfile::tempdir().unwrap();
    let outside_file = outside.path().join("outside.c");
    for clang in [Some(fake.tool()), None] {
        let fx = Fixture::new(clang);
        let absolute = outside_file.to_string_lossy().into_owned();
        for extra in ["../outside.c", absolute.as_str(), "src/main.rs", "main.h"] {
            assert_eq!(
                error_code(fx.submit("s1", &[("main.c", ECHO), (extra, "// 外")])),
                "invalid_argument",
                "{extra}"
            );
        }
        // main.c が無いときも拒否する。
        assert_eq!(
            error_code(fx.submit("s1", &[("src/main.rs", "fn main() {}\n")])),
            "invalid_argument"
        );
        assert!(fx.runs().current().is_none());
        assert!(fx.data_dir().read_draft(C_LESSON).unwrap().is_none());
        assert!(!fx.workspace().exists());
    }
    assert!(!outside_file.exists());
    assert!(fake.calls().is_empty());
}

#[test]
fn without_clang_a_valid_submit_is_clang_unavailable() {
    let fx = Fixture::new(None);
    assert_eq!(
        error_code(fx.submit("s1", &[("main.c", ECHO)])),
        "clang_unavailable"
    );
    assert!(fx.runs().current().is_none());
    assert!(!fx.workspace().exists());
    // 下書きは、確かめる前に保存している（Rust の演習の cargo_unavailable と同じ）。
    assert_eq!(
        fx.data_dir().read_draft(C_LESSON).unwrap().unwrap().files["main.c"],
        ECHO
    );
}

/// C の演習は、`cargo` が見つからなくても、初回準備の状態（`not_started`・`preparing`・`failed`）にかかわらず、
/// `clang` で提出できる。ここでは偽の `clang` でビルドするので、検査なしのビルドの失敗（`compile_error`）で終わる。
#[test]
fn c_exercises_are_submitted_without_cargo_in_any_preparation_state() {
    let fake = FakeClang::new();
    let fx = Fixture::new(Some(fake.tool()));
    let environment = fx.app.state::<Environment>().inner().clone();

    let submit = |request_id: &str| {
        assert_eq!(fx.submit(request_id, &[("main.c", ECHO)]), Ok(Value::Null));
        let finished = fx.wait_finished(request_id);
        assert_eq!(finished.payload["kind"], "submit");
        assert_eq!(
            finished.payload["error"],
            Value::Null,
            "{}",
            finished.payload
        );
        assert_eq!(
            finished.submit(),
            &json!({ "status": "compile_error", "passed": 0, "total": 0, "cases": [] })
        );
        assert_eq!(finished.payload["progress"], Value::Null);
        assert_eq!(finished.progress_steps(), [("build".to_string(), 0, None)]);
        // 偽の clang の出力を、ビルドの出力として送る。
        assert!(
            finished.text("stderr").contains("fake clang"),
            "{}",
            finished.text("stderr")
        );
        assert!(fx.runs().current().is_none());
        finished
    };

    // not_started。
    assert_eq!(environment.crates_status().status, CratesState::NotStarted);
    let finished = submit("s1");
    // 検査なしのビルドに失敗したので、検査つきのビルドはしていない。
    let calls = fake.calls();
    assert_eq!(calls.len(), 1);
    assert_eq!(calls[0].last().map(String::as_str), Some("main.c"));
    assert!(calls[0].windows(2).any(|pair| pair == ["-o", "main"]));
    // `c-project/` は {app_data_dir}/workspace/c-project/。Rust の演習の project/ は作らない。
    assert_eq!(
        fs::read_to_string(fx.workspace().join("c-project/main.c")).unwrap(),
        ECHO
    );
    assert!(!fx.workspace().join("project").exists());
    // 試行ログに記録した。files のキーは main.c、error_codes は空。
    let events = finished.submit_events();
    assert_eq!(events.len(), 1);
    let event = serde_json::to_value(&events[0]).unwrap();
    assert_eq!(event["at"], finished.payload["finished_at"]);
    assert_eq!(event["files"], json!({ "main.c": ECHO }));
    assert_eq!(event["result"]["status"], "compile_error");
    assert_eq!(event["result"]["error_codes"], json!([]));
    assert_eq!(event["result"]["failed_cases"], json!([]));
    let stderr = event["result"]["stderr"].as_str().unwrap();
    assert!(stderr.contains("fake clang"), "{stderr}");
    assert!(!fx.lesson_completed());

    // failed: 初回準備を、失敗する偽の cargo で動かす。
    let failing = FakeRust::new("1.100.0");
    set_behavior(failing.cargo(), "fail", "fail");
    assert!(start_crate_preparation(
        fx.app.handle(),
        &rust_tools(&failing)
    ));
    wait_until("初回準備が失敗しない", || {
        environment.crates_status().status == CratesState::Failed
    });
    submit("s2");

    // preparing: 初回準備を、止めるまで終わらない偽の cargo で動かす。
    let hanging = FakeRust::new("1.100.0");
    // 偽の cargo の一時ディレクトリを消す前に、初回準備を止める（後に宣言したものから先に drop する）。
    let _stop = StopPreparationOnDrop(&fx);
    set_behavior(hanging.cargo(), "hang", "hang");
    assert!(start_crate_preparation(
        fx.app.handle(),
        &rust_tools(&hanging)
    ));
    wait_until("初回準備の cargo が動き出さない", || {
        hanging_pid(hanging.cargo()).is_some()
    });
    assert_eq!(environment.crates_status().status, CratesState::Preparing);
    let cargo_calls_before = (cargo_calls(failing.cargo()), cargo_calls(hanging.cargo()));
    submit("s3");
    // C の演習の提出では、cargo を起動しない。
    assert_eq!(
        (cargo_calls(failing.cargo()), cargo_calls(hanging.cargo())),
        cargo_calls_before
    );
    assert_eq!(environment.crates_status().status, CratesState::Preparing);
    assert_eq!(fake.calls().len(), 3);
}

fn rust_tools(fake: &FakeRust) -> RustTools {
    RustTools {
        cargo: fake.cargo().to_path_buf(),
        rustc: fake.rustc().to_path_buf(),
        rustc_version: "1.100.0".parse().unwrap(),
    }
}

/// テストが途中で失敗しても、終わらない偽の cargo を残さない。
struct StopPreparationOnDrop<'a>(&'a Fixture);

impl Drop for StopPreparationOnDrop<'_> {
    fn drop(&mut self) {
        stop_crate_preparation_on_exit(self.0.app.handle());
    }
}

// ---- 実物の clang での提出（macOS のときだけ実行する） ----

#[cfg(target_os = "macos")]
mod macos {
    use super::*;

    use std::ops::Deref;
    use std::sync::{Mutex, MutexGuard, PoisonError};

    use progrust_lib::environment::ClangSearch;

    /// 実物の `clang` で提出するテストを、1 つずつ動かすためのロック。ビルドしたばかりの実行ファイルを同時に
    /// いくつも起動すると、OS が起動を待たせる時間が延びる（[`CASE_TIME`]）ので、このテストの中では重ねない。
    static REAL_CLANG: Mutex<()> = Mutex::new(());

    /// 実物の `clang` で提出する [`Fixture`]。持っている間、ほかの実物の `clang` のテストを待たせる。
    struct RealClangFixture {
        // 宣言した順に drop するので、Fixture を片づけてから、ロックを外す。
        fixture: Fixture,
        _serial: MutexGuard<'static, ()>,
    }

    impl Deref for RealClangFixture {
        type Target = Fixture;

        fn deref(&self) -> &Fixture {
            &self.fixture
        }
    }

    /// 色の指定（`ESC [ … m`）を除く。
    fn strip_colors(text: &str) -> String {
        let mut stripped = String::new();
        let mut chars = text.chars();
        while let Some(c) = chars.next() {
            if c == '\u{1b}' {
                for c in chars.by_ref() {
                    if c.is_ascii_alphabetic() {
                        break;
                    }
                }
            } else {
                stripped.push(c);
            }
        }
        stripped
    }

    fn fixture() -> RealClangFixture {
        // ほかのテストが途中で失敗しても、続けて動かす。
        let serial = REAL_CLANG.lock().unwrap_or_else(PoisonError::into_inner);
        let clang = ClangSearch::from_process(None)
            .detect()
            .expect("clang が見つからない（Command Line Tools を入れる）");
        RealClangFixture {
            fixture: Fixture::new(Some(clang)),
            _serial: serial,
        }
    }

    /// 正しいコード。使っていない変数の警告が 1 つ出る（4 行目）。
    const ECHO_WITH_WARNING: &str = "#include <stdio.h>\n\
         #include <stdlib.h>\n\
         int main(void) {\n\
             int unused;\n\
             int n;\n\
             if (scanf(\"%d\", &n) != 1) {\n\
                 return 1;\n\
             }\n\
             int *p = malloc(sizeof(int));\n\
             *p = n;\n\
             printf(\"%d\\n\", *p);\n\
             free(p);\n\
             return 0;\n\
         }\n";

    const WARNING: &str = "warning: unused variable 'unused'";

    /// 警告の出る正解の提出。警告は、検査なしのビルドの出力として 1 回だけ送り、試行ログにも 1 回だけ入る。
    /// 正解なので、レッスンを完了にし、`progress.json` と試行ログの `passed_at` に記録する。
    #[test]
    fn a_correct_submit_with_a_warning_shows_it_once_and_completes_the_lesson() {
        let fx = fixture();
        assert_eq!(
            fx.submit("s1", &[("main.c", ECHO_WITH_WARNING)]),
            Ok(Value::Null)
        );
        let finished = fx.wait_finished("s1");

        assert_eq!(finished.payload["kind"], "submit");
        assert_eq!(finished.payload["error"], Value::Null);
        assert_eq!(finished.payload["run"], Value::Null);
        assert_eq!(
            finished.submit(),
            &json!({
                "status": "passed",
                "passed": 3,
                "total": 3,
                "cases": [
                    { "name": "正の数", "status": "pass", "detail": null },
                    { "name": "負の数", "status": "pass", "detail": null },
                    { "name": "ゼロ", "status": "pass", "detail": null },
                ],
            })
        );
        // build は 3 つのビルドの間、judge はテストケースの実行の間。
        assert_eq!(
            finished.progress_steps(),
            [
                ("build".to_string(), 0, None),
                ("judge".to_string(), 0, Some(3)),
                ("judge".to_string(), 1, Some(3)),
                ("judge".to_string(), 2, Some(3)),
                ("judge".to_string(), 3, Some(3)),
            ]
        );
        // ビルドの出力（警告）は 1 回だけ送る。色が付いている。プログラムの出力は送らない。
        let build = finished.text("stderr");
        assert_eq!(strip_colors(&build).matches(WARNING).count(), 1, "{build}");
        assert!(build.contains('\u{1b}'), "{build}");
        assert_eq!(finished.text("stdout"), "");
        assert_eq!(finished.text("system"), "");

        // run_finished の progress は、完了にした後の進捗。
        let finished_at = finished.payload["finished_at"].as_str().unwrap();
        let progress = &finished.payload["progress"];
        assert_eq!(progress["status"], "completed");
        assert_eq!(progress["completion_count"], 1);
        assert_eq!(progress["first_completed_at"], finished_at);
        assert!(fx.lesson_completed());

        // run_finished を受け取った時点で、試行ログに passed_at と submit イベントが入っている。
        let log = finished.log.clone().expect("試行ログが無い");
        assert_eq!(log.passed_at.as_deref(), Some(finished_at));
        assert_eq!(
            progress["last_passed_session_id"],
            json!(log.session_id.clone())
        );
        let events = finished.submit_events();
        assert_eq!(events.len(), 1);
        let event = serde_json::to_value(&events[0]).unwrap();
        assert_eq!(event["at"], finished_at);
        assert_eq!(event["files"], json!({ "main.c": ECHO_WITH_WARNING }));
        assert_eq!(event["result"]["status"], "passed");
        assert_eq!(event["result"]["error_codes"], json!([]));
        assert_eq!(
            (&event["result"]["passed"], &event["result"]["total"]),
            (&json!(3), &json!(3))
        );
        assert_eq!(event["result"]["failed_cases"], json!([]));
        // stderr は、ANSI エスケープを除いた、表示したビルドの出力だけ（警告は 1 回）。
        let stderr = event["result"]["stderr"].as_str().unwrap();
        assert!(stderr.starts_with("main.c:4:"), "{stderr}");
        assert_eq!(stderr.matches(WARNING).count(), 1, "{stderr}");
        assert!(!stderr.contains('\u{1b}'), "{stderr}");

        // 提出の前に下書きを保存した。2 つの実行ファイルとメモリリークの検査のライブラリを作った。
        assert_eq!(
            fx.data_dir().read_draft(C_LESSON).unwrap().unwrap().files["main.c"],
            ECHO_WITH_WARNING
        );
        let c_project = fx.workspace().join("c-project");
        assert!(c_project.join("main").is_file());
        assert!(c_project.join("main-checked").is_file());
        assert!(
            c_project
                .join("leakcheck/libprogrust_leakcheck.dylib")
                .is_file()
        );
        assert!(fx.runs().current().is_none());
    }

    /// 警告の出ない正解の提出。ビルドの出力が無いので `run_output` を送らず、試行ログの `stderr` は空になる。
    #[test]
    fn a_correct_submit_without_warnings_sends_no_output_and_completes_the_lesson() {
        let fx = fixture();
        fx.submit("s1", &[("main.c", ECHO)]).unwrap();
        let finished = fx.wait_finished("s1");

        assert_eq!(finished.payload["error"], Value::Null);
        // 失敗したときに、どのテストケースがどうなったかを残す。
        assert_eq!(
            finished.submit()["status"],
            "passed",
            "{}",
            finished.payload
        );
        assert_eq!(
            (&finished.submit()["passed"], &finished.submit()["total"]),
            (&json!(3), &json!(3))
        );
        assert!(finished.outputs.is_empty(), "{:?}", finished.outputs);
        assert_eq!(finished.payload["progress"]["status"], "completed");
        assert!(fx.lesson_completed());

        let events = finished.submit_events();
        assert_eq!(events.len(), 1);
        let event = serde_json::to_value(&events[0]).unwrap();
        assert_eq!(event["files"], json!({ "main.c": ECHO }));
        assert_eq!(event["result"]["status"], "passed");
        assert_eq!(event["result"]["stderr"], "");
    }

    /// 標準出力が期待値と一致しても、メモリの誤りのある提出は不正解になる。負の数では解放後の使用（16 行目）、
    /// ゼロでは解放し忘れ（4 バイトの領域が 1 件）がある。
    const BUGGY: &str = "#include <stdio.h>\n\
         #include <stdlib.h>\n\
         int main(void) {\n\
             int n;\n\
             if (scanf(\"%d\", &n) != 1) {\n\
                 return 1;\n\
             }\n\
             int *p = malloc(sizeof(int));\n\
             *p = n;\n\
             if (n == 0) {\n\
                 printf(\"0\\n\");\n\
                 return 0;\n\
             }\n\
             if (n < 0) {\n\
                 free(p);\n\
                 printf(\"%d\\n\", *p);\n\
                 return 0;\n\
             }\n\
             printf(\"%d\\n\", *p);\n\
             free(p);\n\
             return 0;\n\
         }\n";

    #[test]
    fn a_submit_with_memory_errors_is_wrong_with_memory_error_cases_and_is_recorded() {
        let fx = fixture();
        fx.submit("s1", &[("main.c", BUGGY)]).unwrap();
        let finished = fx.wait_finished("s1");

        assert_eq!(finished.payload["error"], Value::Null);
        assert_eq!(finished.payload["progress"], Value::Null);
        let submit = finished.submit();
        // 失敗したときに、どのテストケースがどうなったかを残す。
        assert_eq!(submit["status"], "wrong", "{submit}");
        assert_eq!(
            (&submit["passed"], &submit["total"]),
            (&json!(1), &json!(3)),
            "{submit}"
        );
        let cases = submit["cases"].as_array().unwrap();
        assert_eq!(
            cases[0],
            json!({ "name": "正の数", "status": "pass", "detail": null })
        );
        // 解放後の使用。種類と行と、検査の報告の先頭。
        assert_eq!(cases[1]["name"], "負の数");
        assert_eq!(cases[1]["status"], "memory_error");
        let use_after_free = &cases[1]["detail"];
        assert_eq!(use_after_free["kind"], "use_after_free");
        assert_eq!(use_after_free["location"], "main.c:16");
        let report = use_after_free["report"].as_str().unwrap();
        assert!(report.contains("heap-use-after-free"), "{report}");
        // メモリリーク。行は null で、件数と合計のバイト数を伝える文。
        assert_eq!(
            cases[2],
            json!({
                "name": "ゼロ",
                "status": "memory_error",
                "detail": {
                    "kind": "leak",
                    "location": null,
                    "report": "解放されていない領域が 1 件あります（合計 4 バイト）。",
                },
            })
        );
        assert_eq!(
            finished.progress_steps(),
            [
                ("build".to_string(), 0, None),
                ("judge".to_string(), 0, Some(3)),
                ("judge".to_string(), 1, Some(3)),
                ("judge".to_string(), 2, Some(3)),
                ("judge".to_string(), 3, Some(3)),
            ]
        );
        // 判定で動かしたプログラムの出力と、検査の報告は、コンソールに送らない。
        assert_eq!(finished.text("stdout"), "");
        assert!(
            !finished.text("stderr").contains("AddressSanitizer"),
            "{}",
            finished.text("stderr")
        );

        // 不正解なので、レッスンを完了にしない。
        assert!(!fx.lesson_completed());
        let log = finished.log.clone().expect("試行ログが無い");
        assert_eq!(log.passed_at, None);
        let events = finished.submit_events();
        assert_eq!(events.len(), 1);
        let event = serde_json::to_value(&events[0]).unwrap();
        assert_eq!(event["files"], json!({ "main.c": BUGGY }));
        assert_eq!(event["result"]["status"], "wrong");
        assert_eq!(event["result"]["error_codes"], json!([]));
        // failed_cases に、memory_error のテストケースも入る。
        assert_eq!(event["result"]["failed_cases"], json!(["負の数", "ゼロ"]));
        // stderr は、memory_error の report を、テストケースの順に連結したもの（ビルドの出力は空）。
        let stderr = event["result"]["stderr"].as_str().unwrap();
        let expected_report = if report.ends_with('\n') {
            report.to_string()
        } else {
            format!("{report}\n")
        };
        assert_eq!(
            stderr,
            format!("{expected_report}解放されていない領域が 1 件あります（合計 4 バイト）。\n")
        );
    }

    /// ログに書かれてはいけない目印。
    const MARKER: &str = "LOGMARKc4d1";

    /// C の演習の提出は、言語を `c` として開始と終了が `runner` の領域に書かれる。学習者のコード、プログラムの出力、
    /// 判定結果の `detail`、メモリの検査の報告（目印の名前の配列のあふれ）は書かれない（spec/non-functional/logging.md）。
    #[test]
    fn submits_are_logged_as_c_without_code_output_details_or_memory_reports() {
        let fx = fixture();
        let logs = app_log::start(fx.app.handle(), fx.data.path());
        // ゼロのときだけ、目印の名前の配列の後ろに書く（スタックのあふれ）。検査の報告に、配列の名前が出る。
        let overflow = format!(
            "#include <stdio.h>\n\
             /* {MARKER} コメント */\n\
             int main(void) {{\n\
                 int n;\n\
                 int {MARKER}[4] = {{0}};\n\
                 if (scanf(\"%d\", &n) != 1) {{\n\
                     return 1;\n\
                 }}\n\
                 int *q = {MARKER};\n\
                 q[n == 0 ? 4 : 0] = n;\n\
                 fprintf(stderr, \"{MARKER}-stderr\\n\");\n\
                 printf(\"%d\\n\", n + {MARKER}[0] * 0);\n\
                 return 0;\n\
             }}\n"
        );
        fx.submit("s1", &[("main.c", &overflow)]).unwrap();
        let judged = fx.wait_finished("s1");
        let submit = judged.submit();
        assert_eq!(submit["status"], "wrong", "{submit}");
        let zero = &submit["cases"][2];
        assert_eq!(zero["status"], "memory_error", "{submit}");
        let report = zero["detail"]["report"].as_str().unwrap();
        assert!(report.contains(MARKER), "{report}");

        let compile_error = format!("int main(void) {{\n    return {MARKER} + \"{MARKER}\";\n}}\n");
        fx.submit("s2", &[("main.c", &compile_error)]).unwrap();
        let build = fx.wait_finished("s2");
        assert_eq!(build.submit()["status"], "compile_error");
        assert!(build.text("stderr").contains(MARKER));

        let logged = |request_id: &str, result: &str| {
            let context = format!("request_id: {request_id}, lesson_id: {C_LESSON}, 言語: c");
            [
                format!("INFO runner 提出を開始した（{context}）"),
                format!("INFO runner 提出が終わった（{context}, 結果: {result}）"),
            ]
        };
        assert_eq!(
            runner_log::lines(&logs),
            [
                logged("s1", "wrong（3 件のうち 2 件が通過）"),
                logged("s2", "compile_error"),
            ]
            .concat()
        );
        let text = app_log::text(&logs);
        assert!(!text.contains(MARKER), "目印がログにある:\n{text}");
    }

    /// 検査なしのビルドに失敗した提出は、`compile_error` になり、ビルドの出力を送って記録する。
    #[test]
    fn compile_errors_send_the_clang_output_and_are_recorded() {
        let fx = fixture();
        let code = "int main(void) {\n    return undefined_name;\n}\n";
        fx.submit("s1", &[("main.c", code)]).unwrap();
        let finished = fx.wait_finished("s1");

        assert_eq!(finished.payload["error"], Value::Null);
        assert_eq!(
            finished.submit(),
            &json!({ "status": "compile_error", "passed": 0, "total": 0, "cases": [] })
        );
        assert_eq!(finished.payload["progress"], Value::Null);
        assert_eq!(finished.progress_steps(), [("build".to_string(), 0, None)]);
        let shown = strip_colors(&finished.text("stderr"));
        assert_eq!(
            shown
                .matches("use of undeclared identifier 'undefined_name'")
                .count(),
            1,
            "{shown}"
        );
        assert!(!fx.workspace().join("c-project/main-checked").exists());

        assert!(!fx.lesson_completed());
        let events = finished.submit_events();
        assert_eq!(events.len(), 1);
        let event = serde_json::to_value(&events[0]).unwrap();
        assert_eq!(event["files"], json!({ "main.c": code }));
        assert_eq!(event["result"]["status"], "compile_error");
        assert_eq!(event["result"]["error_codes"], json!([]));
        assert_eq!(
            (&event["result"]["passed"], &event["result"]["total"]),
            (&json!(0), &json!(0))
        );
        assert_eq!(event["result"]["failed_cases"], json!([]));
        let stderr = event["result"]["stderr"].as_str().unwrap();
        assert_eq!(stderr, shown);
        assert!(stderr.contains("undefined_name"), "{stderr}");
    }

    /// 判定の途中で止める（演習画面を離れたときの `stop_run`）と、`stopped` になり、記録せず、完了にしない。
    #[test]
    fn stopping_while_judging_gives_stopped_without_a_record_or_completion() {
        let fx = fixture();
        let endless =
            "#include <unistd.h>\nint main(void) {\n    for (;;) {\n        sleep(1);\n    }\n}\n";
        fx.submit("s1", &[("main.c", endless)]).unwrap();
        let mut finished = Finished::default();
        let ended = fx.receive_until("s1", &mut finished, |received| {
            matches!(received, Received::Progress(progress) if progress["phase"] == "judge")
        });
        assert!(!ended, "判定の段階の前に終わった: {}", finished.payload);
        // 提出中は、ほかの実行・提出を受け付けない。
        assert_eq!(
            error_code(fx.invoke(
                "run_code",
                json!({ "request_id": "r2", "lesson_id": C_LESSON, "mode": "main", "files": { "main.c": ECHO } }),
            )),
            "busy"
        );
        assert_eq!(error_code(fx.submit("s2", &[("main.c", ECHO)])), "busy");
        fx.invoke("stop_run", json!({ "request_id": "s1" }))
            .unwrap();
        fx.receive_until("s1", &mut finished, |_| false);

        assert_eq!(finished.payload["error"], Value::Null);
        assert_eq!(
            finished.submit(),
            &json!({ "status": "stopped", "passed": 0, "total": 0, "cases": [] })
        );
        assert_eq!(finished.payload["progress"], Value::Null);
        assert!(finished.submit_events().is_empty());
        assert!(!fx.lesson_completed());
    }
}
