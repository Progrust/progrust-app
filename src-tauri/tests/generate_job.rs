//! generate ジョブの処理（spec/exercise-generation/flow.md、spec/exercise-generation/output-and-validation.md、
//! ADR 0034）を、モックの実行環境と、アプリと同じ処理（`job_handlers`）と、偽の `claude` で確かめる
//! （spec/exercise-generation/acceptance.md）。検証の 7・8 の判定は、実物の `cargo`（このテストを動かしている cargo）で
//! 行う。判定のビルドを止めることは、止められるまで終わらない偽の `cargo` で確かめる。初回準備のやり直しが要る失敗は、
//! 演習のビルドを空の `CARGO_HOME` の実物の `cargo` で、初回準備を偽の `cargo` で動かす振り分け（`fake_tools/offline_cargo.rs`）
//! で確かめる。生成中の問題の削除（`delete_generated`。ADR 0312）で、実行中の `claude` と検証のビルドが止まることも、
//! ここで確かめる。

mod app_log;
#[path = "fake_tools/claude.rs"]
mod claude;
#[path = "fake_tools/claude_job.rs"]
mod claude_job;
mod common;
#[path = "fake_tools/cargo_behavior.rs"]
mod fake_cargo;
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
    sync::{Arc, Mutex, mpsc},
    thread,
    time::{Duration, Instant},
};

use chrono::{DateTime, FixedOffset, TimeDelta};
use claude::FakeClaude;
use claude_job::job_result;
use common::{LOCAL_URL, app, invoke};
use fake_cargo::{cargo_calls, hanging_pid, set_behavior};
use fake_rust::FakeRust;
use progrust_lib::chat::PromptDir;
use progrust_lib::claude::ENV_VAR_NAMES;
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment, RustTools};
use progrust_lib::generation::generate::{GENERATE_SYSTEM_PROMPT, GenerateJobHandler};
use progrust_lib::generation::{
    GenerationMeta, GenerationRulesDir, GenerationSettings, GenerationStatus,
};
use progrust_lib::job_handlers;
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{
    Clock, JobExecutor, JobHandlers, NewJob, StopDisposition, register_job, start_executor,
};
use progrust_lib::jobs::{Job, JobStatus, JobType, JobsFile, SCHEMA_VERSION};
use progrust_lib::runner::RunnerDir;
use progrust_lib::runner::run::RUN_FINISHED;
use progrust_lib::runner::runs::{RunLimits, Runs};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, AppHandle, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。1 つの出力の検証で、実物の cargo のビルドを 2 回行う。
const WAIT: Duration = Duration::from_secs(120);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// テストの始めの時刻。
const START: &str = "2026-12-13T10:00:00+09:00";

/// 学習を続けるレッスン（演習のある Rust のレッスン）。
const LESSON: &str = "ch01-01";

const HELLO: &str = "fn main() {\n    println!(\"hello\");\n}\n";

fn at(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).unwrap()
}

/// 進め方をテストが決める時計。
struct ManualClock(Mutex<DateTime<FixedOffset>>);

impl ManualClock {
    fn new() -> Arc<Self> {
        Arc::new(Self(Mutex::new(at(START))))
    }

    fn advance(&self, delta: TimeDelta) {
        *self.0.lock().unwrap() += delta;
    }
}

impl Clock for ManualClock {
    fn now(&self) -> DateTime<FixedOffset> {
        *self.0.lock().unwrap()
    }
}

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 教材: 要素マスタ・訳語の表と、演習のある Rust のレッスン [`LESSON`]（`stdout` 方式。`hello` を出力すると正解）。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(
        root,
        "chapters.json",
        &json!([{ "id": "ch01", "title": "第1章", "description": "", "lessons": [LESSON] }])
            .to_string(),
    );
    write(
        root,
        "elements.json",
        &json!([
            { "id": "ownership.move", "chapter": "ch01", "name": "ムーブ",
              "description": "所有権のムーブ", "related_errors": [] },
            { "id": "io.stdin", "chapter": "ch01", "name": "標準入力",
              "description": "標準入力の読み込み", "related_errors": [] }
        ])
        .to_string(),
    );
    write(
        root,
        "terms.json",
        &json!([{ "term": "共有参照", "code": "&T", "avoid": ["不変参照"] }]).to_string(),
    );
    write(
        root,
        &format!("lessons/{LESSON}/lesson.json"),
        &json!({
            "id": LESSON,
            "chapter": "ch01",
            "kind": "lesson",
            "title": "はじめての演習",
            "summary": "",
            "primary_elements": ["io.stdin"],
            "secondary_elements": [],
            "exercise": {
                "layout": "single",
                "judge": { "mode": "stdout", "target": "src/main.rs" },
                "dependencies": [],
                "readonly_files": [],
                "case_labels": {},
            },
        })
        .to_string(),
    );
    write(
        root,
        &format!("lessons/{LESSON}/exercise/cases.json"),
        &json!([{ "name": "挨拶", "stdin": "", "expected_stdout": "hello\n" }]).to_string(),
    );
    dir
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

const PROBLEM_MD: &str = "## 問題\n\n2 つの整数の和を出力してください。\n\n## 入力\n\n2 つの整数\n\n\
                          ## 出力\n\n和\n\n## 例\n\n入力 `2 3` に `5` を出力する。\n";
const EXPLANATION_MD: &str = "## 考え方\n\n足す。\n\n## 模範解答\n\n略\n\n## ポイント\n\n型\n\n\
                              ## よくある間違い\n\n掛け算\n";

/// 2 つの整数の和を出力する `stdout` 方式の問題の出力。`cases` はテストケースの件数（3 件まで）。
fn output(title: &str, solution: &str, starter: &str, cases: usize) -> String {
    let all = [
        ("基本", "2 3\n", "5\n"),
        ("負の数", "-1 1\n", "0\n"),
        ("同じ数", "4 4\n", "8\n"),
    ];
    let cases: Vec<Value> = all[..cases]
        .iter()
        .map(|(name, stdin, expected)| {
            json!({ "name": name, "stdin": stdin, "expected_stdout": expected })
        })
        .collect();
    json!({
        "title": title,
        "summary": "2 つの整数の和",
        "primary_elements": ["io.stdin"],
        "secondary_elements": ["ownership.move"],
        "layout": "single",
        "judge": { "mode": "stdout", "target": "src/main.rs" },
        "dependencies": [],
        "readonly_files": [],
        "case_labels": {},
        "problem_md": PROBLEM_MD,
        "explanation_md": EXPLANATION_MD,
        "starter_files": { "src/main.rs": starter },
        "solution_files": { "src/main.rs": solution },
        "cases": cases,
        "judge_tests_rs": null,
    })
    .to_string()
}

/// 検証に通る出力。
fn good_output(title: &str) -> String {
    output(title, &program("a + b"), &program("a * b"), 3)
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

fn settings() -> GenerationSettings {
    GenerationSettings {
        focus_weak: false,
        elements: vec!["ownership.move".into()],
        difficulty: 2,
        message: String::new(),
    }
}

/// 生成問題 `generation_id` の generate ジョブ（`pending`）。
fn generate_job(job_id: &str, generation_id: &str, created_at: &str) -> Job {
    Job {
        job_id: job_id.into(),
        job_type: JobType::Generate,
        session_id: None,
        record_id: None,
        generation_id: Some(generation_id.into()),
        status: JobStatus::Pending,
        attempts: 0,
        next_attempt_at: None,
        last_error: None,
        created_at: created_at.into(),
        updated_at: created_at.into(),
    }
}

fn is_alive(pid: u32) -> bool {
    // SAFETY: シグナル 0 は、プロセスがあるかを確かめるだけで、何も送らない。
    unsafe { libc::kill(pid as libc::pid_t, 0) == 0 }
}

struct Fixture {
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
    /// 受け取った `run_finished`。
    finished: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 教材・学習者データ・指示文・問題生成の文書・許可クレートと、`claude` が `claude` のパスで、`cargo` が
    /// `cargo` のとおりに見つかった環境を置いたアプリ。記録・分析・問題生成のモデルは `haiku`。
    fn new(claude: &Path, cargo: RustTools) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(PromptDir::new(manifest.join("../prompts")));
        app.manage(GenerationRulesDir::new(
            manifest.join("gen/bundled/generation-rules"),
        ));
        app.manage(RunnerDir::new(manifest.join("../runner")));
        app.manage(Environment::detected(DetectedTools {
            cargo: Some(cargo),
            claude: Some(ClaudeTool {
                path: claude.to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
        app.manage(Runs::new(RunLimits::default()));
        let (sender, updates) = mpsc::channel();
        app.listen(JOB_UPDATED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload["job"].clone());
        });
        let (sender, finished) = mpsc::channel();
        app.listen(RUN_FINISHED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload);
        });
        // 既定の `opus` と違う値にする。
        write(
            data.path(),
            "settings.json",
            &json!({
                "schema_version": 2,
                "theme": "system",
                "editor_font_size": 14,
                "video": { "volume": 1.0, "muted": false, "playback_rate": 1.0, "captions": false },
                "models": { "chat": "sonnet", "background": "haiku" },
                "tool_paths": { "cargo": null, "claude": null, "clang": null },
                "first_launch_completed": true
            })
            .to_string(),
        );
        Self {
            _content: content,
            data,
            app,
            window,
            updates,
            finished,
        }
    }

    fn handle(&self) -> &AppHandle<MockRuntime> {
        self.app.handle()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    /// アプリと同じ処理で、ジョブを実行し始める。
    fn start_jobs(&self, clock: Arc<ManualClock>) -> JobExecutor {
        start_executor(self.handle(), job_handlers(), clock)
    }

    /// 生成問題を、依頼した日時 `requested_at` で作る（`generating`）。
    fn create_generation(&self, requested_at: &str) -> String {
        self.data_dir()
            .create_generation(settings(), at(requested_at))
            .unwrap()
            .generation_id
    }

    /// 生成問題を作り、その generate ジョブ `job_id` を `jobs.json` に足す。
    fn add_generation(&self, job_id: &str, requested_at: &str) -> String {
        let generation_id = self.create_generation(requested_at);
        let data_dir = self.data_dir();
        let mut jobs = data_dir.read_jobs().unwrap().jobs;
        jobs.push(generate_job(job_id, &generation_id, requested_at));
        data_dir
            .write_json(
                "jobs.json",
                &JobsFile {
                    schema_version: SCHEMA_VERSION,
                    jobs,
                },
            )
            .unwrap();
        generation_id
    }

    fn meta(&self, generation_id: &str) -> GenerationMeta {
        self.data_dir()
            .read_generation_meta(generation_id)
            .unwrap()
            .unwrap()
    }

    fn problem_dir(&self, generation_id: &str) -> PathBuf {
        self.data.path().join(format!("generated/{generation_id}"))
    }

    fn job(&self, job_id: &str) -> Job {
        self.data_dir()
            .read_jobs()
            .unwrap()
            .jobs
            .into_iter()
            .find(|job| job.job_id == job_id)
            .unwrap_or_else(|| panic!("ジョブ {job_id} が無い"))
    }

    /// 次の `job_updated` が、ジョブ `job_id` の状態 `status` であることを確かめ、その `job` を返す。
    fn expect_update(&self, job_id: &str, status: &str) -> Value {
        let job = self
            .updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない");
        assert_eq!(
            (job["job_id"].as_str(), job["status"].as_str()),
            (Some(job_id), Some(status)),
            "{job}"
        );
        job
    }

    /// 次の `job_updated` が、種類 `job_type` のジョブの状態 `status` であることを確かめる。
    fn expect_update_of(&self, job_type: &str, status: &str) -> Value {
        let job = self
            .updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない");
        assert_eq!(
            (job["type"].as_str(), job["status"].as_str()),
            (Some(job_type), Some(status)),
            "{job}"
        );
        job
    }

    /// しばらく待っても、`job_updated` が届かないことを確かめる。
    fn assert_no_update(&self) {
        if let Ok(job) = self.updates.recv_timeout(QUIET) {
            panic!("job_updated が余分に届いた: {job}");
        }
    }

    /// `delete_generated` で生成問題 `generation_id` を削除する。
    fn delete(&self, generation_id: &str) -> Result<Value, Value> {
        invoke(
            &self.window,
            LOCAL_URL,
            "delete_generated",
            json!({ "generation_id": generation_id }),
        )
    }

    /// `cmd`（`run_code` か `submit_code`）で [`LESSON`] の演習に `HELLO` を渡し、`run_finished` を待って返す。
    fn run(&self, cmd: &str, request_id: &str, extra: Value) -> Value {
        let mut args = json!({
            "request_id": request_id,
            "lesson_id": LESSON,
            "files": { "src/main.rs": HELLO },
        });
        args.as_object_mut()
            .unwrap()
            .extend(extra.as_object().unwrap().clone());
        invoke(&self.window, LOCAL_URL, cmd, args).unwrap();
        let finished = self
            .finished
            .recv_timeout(WAIT)
            .expect("run_finished が届かない");
        assert_eq!(finished["request_id"], request_id);
        finished
    }
}

/// `condition` が成り立つまで待つ。
fn wait_until(what: &str, condition: impl Fn() -> bool) {
    let deadline = Instant::now() + WAIT;
    while !condition() {
        assert!(Instant::now() < deadline, "{what}まで待てなかった");
        thread::sleep(Duration::from_millis(20));
    }
}

/// 偽の `claude` の `number` 回目の `-p` の呼び出しの標準入力。
fn stdin_of(fake: &FakeClaude, number: usize) -> String {
    fake.calls()[number - 1]
        .stdin
        .clone()
        .unwrap_or_else(|| panic!("{number} 回目の呼び出しの標準入力が無い"))
}

/// 引数 `name` の値。
fn arg<'a>(args: &'a [String], name: &str) -> &'a str {
    let index = args.iter().position(|arg| arg == name).unwrap();
    &args[index + 1]
}

/// 生成問題 `generation_id` の検証の判定の、`runner` の領域の開始と終了の行（かかった時間を除く）。
fn logged_validation(generation_id: &str, result: &str) -> [String; 2] {
    let context = format!("lesson_id: gen-{generation_id}, 言語: rust");
    [
        format!("INFO runner 生成問題の検証の判定を開始した（{context}）"),
        format!("INFO runner 生成問題の検証の判定が終わった（{context}, 結果: {result}）"),
    ]
}

/// 1 回目の出力が検証に通らず（初期コードが判定で正解になる。検証の 8）、修正の依頼の 1 回目で通ると、生成問題が
/// `ready` になり、`lesson.json`・`exercise/` が書かれ、generate ジョブが `done` の `job_updated` を送る。
///
/// - `claude` は、設定の `models.background` のモデルと、問題生成のシステムプロンプトで呼ぶ。
/// - 修正の依頼の入力には、修正の指示文、最初の生成で渡した入力、前回の出力、検証の結果が入る。
/// - 検証の判定（ビルドと実行）の開始と終了が、出力ごとにアプリのログに書かれる。
#[test]
fn a_problem_fixed_once_becomes_ready() {
    let fake = FakeClaude::new();
    // 初期コードが模範解答と同じなので、初期コードが判定で正解になる。
    let first = output("足し算", &program("a + b"), &program("a + b"), 3);
    fake.set_stdout_for_call(1, &job_result(&first));
    fake.set_stdout_for_call(2, &job_result(&good_output("整数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    fixture.start_jobs(ManualClock::new());

    fixture.expect_update(job_id, "running");
    let done = fixture.expect_update(job_id, "done");
    assert_eq!(done["target_title"], "整数の和");
    assert_eq!(done["last_error"], json!(null));
    fixture.assert_no_update();

    // 検証の判定（ビルドと実行）の開始と終了が、生成問題のレッスン ID と一緒に、出力ごとに書かれる。
    assert_eq!(
        runner_log::lines(&logs),
        [
            logged_validation(
                &generation_id,
                "failed, 模範解答: passed, 初期コード: passed"
            ),
            logged_validation(
                &generation_id,
                "passed, 模範解答: passed, 初期コード: wrong"
            ),
        ]
        .concat()
    );

    let meta = fixture.meta(&generation_id);
    assert_eq!(meta.status, GenerationStatus::Ready);
    assert_eq!(meta.title.as_deref(), Some("整数の和"));
    assert_eq!(meta.summary.as_deref(), Some("2 つの整数の和"));
    assert_eq!(meta.ready_at.as_deref(), Some(START));
    assert_eq!(meta.error, None);
    let dir = fixture.problem_dir(&generation_id);
    let lesson: Value =
        serde_json::from_str(&fs::read_to_string(dir.join("lesson.json")).unwrap()).unwrap();
    assert_eq!(lesson["id"], format!("gen-{generation_id}"));
    assert_eq!(lesson["kind"], "generated");
    assert_eq!(lesson["primary_elements"], json!(["io.stdin"]));
    assert_eq!(
        fs::read_to_string(dir.join("exercise/problem.md")).unwrap(),
        PROBLEM_MD
    );
    assert_eq!(
        fs::read_to_string(dir.join("exercise/solution/src/main.rs")).unwrap(),
        program("a + b")
    );
    assert_eq!(
        fs::read_to_string(dir.join("exercise/starter/src/main.rs")).unwrap(),
        program("a * b")
    );
    let cases: Value =
        serde_json::from_str(&fs::read_to_string(dir.join("exercise/cases.json")).unwrap())
            .unwrap();
    assert_eq!(cases.as_array().unwrap().len(), 3);

    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    for call in &calls {
        assert!(
            call.env
                .keys()
                .all(|name| ENV_VAR_NAMES.contains(&name.as_str())),
            "{:?}",
            call.env
        );
        assert_eq!(arg(&call.args, "--model"), "haiku");
        assert_eq!(arg(&call.args, "--system-prompt"), GENERATE_SYSTEM_PROMPT);
    }
    let original = stdin_of(&fake, 1);
    assert!(original.contains("演習問題の作成係"), "{original}");
    let fix = stdin_of(&fake, 2);
    let fix_prompt = fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../prompts/generate-fix.md"),
    )
    .unwrap();
    let fix_head = fix_prompt.lines().next().unwrap();
    assert!(fix.starts_with(fix_head), "{fix}");
    assert!(fix.contains(original.trim_end()), "最初の入力が無い");
    assert!(fix.contains(&first), "前回の出力が無い: {fix}");
    assert!(
        fix.contains("- 検証の 8: 初期コード（starter_files）が、判定で正解になります"),
        "{fix}"
    );
}

/// 修正を 2 回しても検証に通らないと、`claude` を 3 回だけ呼び、再実行を待たずにジョブが `failed` になる。
/// `last_error` は `invalid_output` で、`detail` と `meta.json` の `error` に、最後の検証の結果が入る。
/// 検証に通らない出力は `ready` にならず、`lesson.json`・`exercise/` も書かれない。
///
/// - 1 回目: JSON でない（検証の 1）。
/// - 2 回目: テストケースが 2 件（検証の 6）。
/// - 3 回目: 模範解答が判定で通らない（検証の 7。実物の cargo で判定する）。
#[test]
fn a_problem_that_fails_after_two_fixes_fails_without_retry() {
    let fake = FakeClaude::new();
    let first = "問題を作りました。";
    let second = output("足し算", &program("a + b"), &program("a * b"), 2);
    let third = output("足し算", &program("a - b"), &program("a * b"), 3);
    fake.set_stdout_for_call(1, &job_result(first));
    fake.set_stdout_for_call(2, &job_result(&second));
    fake.set_stdout_for_call(3, &job_result(&third));
    // 4 回目を呼んだら、検証に通る出力を返す（呼ばないことを確かめる）。
    fake.set_stdout_for_call(4, &job_result(&good_output("整数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    let clock = ManualClock::new();
    let executor = fixture.start_jobs(Arc::clone(&clock));

    fixture.expect_update(job_id, "running");
    let failed = fixture.expect_update(job_id, "failed");
    assert_eq!(failed["attempts"], 1);
    assert_eq!(failed["next_attempt_at"], json!(null));
    assert_eq!(failed["last_error"]["category"], "invalid_output");
    let detail = failed["last_error"]["detail"].as_str().unwrap().to_string();
    assert!(
        detail.starts_with(
            "修正を 2 回依頼しても、生成した問題が検証に通りませんでした。\n- 検証の 7: "
        ),
        "{detail}"
    );
    assert!(detail.contains("負の数"), "{detail}");

    // アプリのログには、`failed` になったことと、検証に通らなかった理由の 1 行目だけが書かれる。2 行目からの検証の
    // 結果（AI が書いたテストケースの名前、判定の詳細）と、AI の出力は書かれない（spec/non-functional/logging.md）。
    let target = format!("job_id: {job_id}, generation_id: {generation_id}");
    let error =
        "分類: invalid_output, 詳細: 修正を 2 回依頼しても、生成した問題が検証に通りませんでした。";
    assert_eq!(
        app_log::lines_of(&logs, "jobs"),
        [
            format!("INFO jobs generate ジョブを開始した（{target}）"),
            format!(
                "ERROR jobs generate ジョブが失敗し、failed になった（{target}, attempts: 1）: {error}"
            ),
        ]
    );
    assert_eq!(
        app_log::lines_of(&logs, "claude"),
        [format!(
            "ERROR claude generate ジョブの AI の出力が検証に通らなかった（{target}）: {error}"
        )]
    );
    // 検証の判定（ビルドと実行）は、検証の 1〜6 に通った 3 回目の出力でだけ行う。
    assert_eq!(
        runner_log::lines(&logs),
        logged_validation(
            &generation_id,
            "failed, 模範解答: wrong（3 件のうち 0 件が通過）, 初期コード: wrong"
        )
    );
    let text = app_log::text(&logs);
    for marker in ["負の数", "検証の 7", "問題を作りました。", "a - b"] {
        assert!(!text.contains(marker), "{marker} がログにある:\n{text}");
    }

    let meta = fixture.meta(&generation_id);
    assert_eq!(meta.status, GenerationStatus::Failed);
    assert_eq!(meta.error.as_deref(), Some(detail.as_str()));
    assert_eq!(meta.title, None);
    let dir = fixture.problem_dir(&generation_id);
    assert!(!dir.join("lesson.json").exists());
    assert!(!dir.join("exercise").exists());

    // 修正の依頼には、前回の出力と検証の結果が入る。
    assert_eq!(fake.calls().len(), 3);
    let fix1 = stdin_of(&fake, 2);
    assert!(fix1.contains(first), "{fix1}");
    assert!(fix1.contains("- 検証の 1: "), "{fix1}");
    let fix2 = stdin_of(&fake, 3);
    assert!(fix2.contains(&second), "{fix2}");
    assert!(fix2.contains("- 検証の 6: "), "{fix2}");
    assert!(!fix2.contains("- 検証の 1: "), "{fix2}");

    // 再実行の時刻を過ぎても、もう実行しない。
    clock.advance(TimeDelta::hours(1));
    executor.wake();
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 3);
    assert_eq!(fixture.job(job_id).status, JobStatus::Failed);
}

/// `claude` の呼び出しが失敗する（ここでは、制限時間を超える）と、ジョブは通常のリトライに従い、再実行を待つ間、
/// `meta.json` は `generating` のまま。再実行で検証に通る出力が返ると、`ready` になる。制限時間を短くした generate の
/// 処理で確かめる。
#[test]
fn a_failed_claude_call_waits_for_a_retry_while_generating() {
    let fake = FakeClaude::new();
    fake.set_hang_for_call(1);
    fake.set_stdout_for_call(2, &job_result(&good_output("整数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    let clock = ManualClock::new();
    let work = tempfile::tempdir().unwrap();
    let handlers = JobHandlers::new().with(
        JobType::Generate,
        GenerateJobHandler::new(Duration::from_secs(2), work.path().to_path_buf()),
    );
    let executor = start_executor(
        fixture.handle(),
        handlers,
        Arc::clone(&clock) as Arc<dyn Clock>,
    );

    fixture.expect_update(job_id, "running");
    let waiting = fixture.expect_update(job_id, "pending");
    assert_eq!(waiting["attempts"], 1);
    assert_ne!(waiting["next_attempt_at"], json!(null));
    assert_eq!(waiting["last_error"]["category"], "timeout");
    let meta = fixture.meta(&generation_id);
    assert_eq!(meta.status, GenerationStatus::Generating);
    assert_eq!(meta.error, None);
    assert!(
        !fixture
            .problem_dir(&generation_id)
            .join("lesson.json")
            .exists()
    );
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);

    clock.advance(TimeDelta::seconds(30));
    executor.wake();
    fixture.expect_update(job_id, "running");
    fixture.expect_update(job_id, "done");
    assert_eq!(fixture.meta(&generation_id).status, GenerationStatus::Ready);
    assert_eq!(fake.calls().len(), 2);
}

/// 生成は、ジョブとして別のスレッドで行われ、その間も、ほかのレッスンの演習を実行・提出できる。生成が終わると、
/// generate ジョブが `done` の `job_updated` を送る。
#[test]
fn code_can_be_run_and_submitted_while_generating() {
    let fake = FakeClaude::new();
    // 1 回目の呼び出しは、`go` を置くまで結果を返さない。
    fake.write_beside("stdout-rest.1", job_result(&good_output("整数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    fixture.start_jobs(ManualClock::new());
    fixture.expect_update(job_id, "running");
    wait_until("claude が呼ばれる", || fake.calls().len() == 1);

    let ran = fixture.run("run_code", "run-1", json!({ "mode": "main" }));
    assert_eq!(ran["run"]["status"], "success", "{ran}");
    let submitted = fixture.run("submit_code", "submit-1", json!({}));
    assert_eq!(submitted["submit"]["status"], "passed", "{submitted}");
    // 生成は、まだ終わっていない。
    assert_eq!(fixture.job(job_id).status, JobStatus::Running);
    assert_eq!(
        fixture.meta(&generation_id).status,
        GenerationStatus::Generating
    );

    fake.write_beside("go", "");
    fixture.expect_update(job_id, "done");
    assert_eq!(fixture.meta(&generation_id).status, GenerationStatus::Ready);
}

/// generate の処理を差し込んだ状態で、generate ジョブは、先に登録された記録・分析のジョブより先に実行される。
/// 実行中のジョブ（ここでは、先の generate ジョブ）の完了は待つ。
#[test]
fn a_generate_job_runs_before_earlier_record_and_analysis_jobs() {
    let fake = FakeClaude::new();
    // 1 回目の呼び出し（先の generate ジョブ）は、`go` を置くまで結果を返さない。
    fake.write_beside("stdout-rest.1", job_result(&good_output("整数の和")));
    fake.set_stdout_for_call(2, &job_result(&good_output("整数の差")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let first = "job_20261213T095900_001";
    let first_id = fixture.add_generation(first, "2026-12-13T09:59:00+09:00");
    let executor = fixture.start_jobs(ManualClock::new());
    fixture.expect_update(first, "running");
    wait_until("claude が呼ばれる", || fake.calls().len() == 1);

    // 実行中に、記録・分析のジョブを登録し、その後に generate ジョブを足す。
    register_job(
        fixture.handle(),
        NewJob::Record {
            session_id: "20261213T090000_ch01-01",
        },
    )
    .unwrap();
    fixture.expect_update_of("record", "pending");
    register_job(
        fixture.handle(),
        NewJob::Analysis {
            record_id: "2026-12-13_ch01-01_01",
        },
    )
    .unwrap();
    fixture.expect_update_of("analysis", "pending");
    // 登録したジョブ（時計の時刻の連番 001・002）と重ならない ID にする。
    let second = "job_20261213T100000_099";
    let second_id = fixture.add_generation(second, "2026-12-13T10:00:00+09:00");
    executor.wake();
    // 実行中のジョブが終わるまで、次のジョブは始まらない。
    fixture.assert_no_update();

    fake.write_beside("go", "");
    fixture.expect_update(first, "done");
    fixture.expect_update(second, "running");
    fixture.expect_update(second, "done");
    // 記録・分析のジョブは、その後に実行される（対象が無いので、再実行を待つ）。
    fixture.expect_update_of("record", "running");
    fixture.expect_update_of("record", "pending");
    fixture.expect_update_of("analysis", "running");
    fixture.expect_update_of("analysis", "pending");
    assert_eq!(fixture.meta(&first_id).status, GenerationStatus::Ready);
    assert_eq!(fixture.meta(&second_id).status, GenerationStatus::Ready);
    assert_eq!(fake.calls().len(), 2);
}

/// 検証のビルドの最中に、ジョブを止める指示が出ると、動いているビルドを止め、出力を保存せずにジョブが終わる
/// （生成問題の削除で止めるとき。ADR 0312）。
#[test]
fn a_stop_request_stops_the_validation_build() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
    let rust = FakeRust::new("1.100.0");
    set_behavior(rust.cargo(), "hang", "hang");
    let tools = RustTools {
        cargo: rust.cargo().to_path_buf(),
        rustc: rust.rustc().to_path_buf(),
        rustc_version: "1.100.0".parse().unwrap(),
    };
    let fixture = Fixture::new(fake.path(), tools);
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    let executor = fixture.start_jobs(ManualClock::new());
    fixture.expect_update(job_id, "running");
    wait_until("検証のビルドが始まる", || {
        hanging_pid(rust.cargo()).is_some()
    });
    let pid = hanging_pid(rust.cargo()).unwrap();
    // 判定の間は、開始の行だけがある。
    assert_eq!(
        runner_log::lines(&logs),
        logged_validation(&generation_id, "stopped")[..1]
    );

    let started = Instant::now();
    assert_eq!(
        executor
            .stop_running_job(StopDisposition::Discard)
            .as_deref(),
        Some(job_id)
    );
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!is_alive(pid), "止めたビルドの cargo が残っている");
    // 模範解答のビルドを止めたので、初期コードはビルドしていない。
    assert_eq!(cargo_calls(rust.cargo()).len(), 1);
    // 止めた判定も、終了の行が書かれる。
    assert_eq!(
        runner_log::lines(&logs),
        logged_validation(&generation_id, "stopped")
    );
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    let meta = fixture.meta(&generation_id);
    assert_eq!(meta.status, GenerationStatus::Generating);
    assert!(
        !fixture
            .problem_dir(&generation_id)
            .join("lesson.json")
            .exists()
    );
    assert!(
        !fixture
            .problem_dir(&generation_id)
            .join("exercise")
            .exists()
    );
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
}

/// 生成中の問題を `delete_generated` で削除すると、実行中の `claude` が止まり（出力を保存しない）、generate ジョブが
/// `jobs.json` から消え（`job_updated` は送らない）、生成問題のディレクトリが消えてから、コマンドが戻る（ADR 0312）。
/// 削除の後は、ジョブの実行が再開し、後から登録した generate ジョブが実行される。
#[test]
fn deleting_a_generating_problem_stops_claude_and_removes_the_job_and_the_problem() {
    let fake = FakeClaude::new();
    // 1 回目の呼び出しは、検証に通る出力を書いた後、終了せずに止まる（止められるまで終わらない）。
    fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
    fake.set_hang_for_call(1);
    fake.set_stdout_for_call(2, &job_result(&good_output("整数の差")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    write(
        fixture.data.path(),
        &format!("drafts/gen-{generation_id}.json"),
        "{}",
    );
    let executor = fixture.start_jobs(ManualClock::new());
    fixture.expect_update(job_id, "running");
    let pid_file = fake.call_dir(1).join("pid");
    wait_until("claude が起動する", || pid_file.exists());
    let pid: u32 = fs::read_to_string(&pid_file)
        .unwrap()
        .trim()
        .parse()
        .unwrap();

    let started = Instant::now();
    assert_eq!(fixture.delete(&generation_id), Ok(Value::Null));
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!is_alive(pid), "止めた claude が残っている");
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    assert!(!fixture.problem_dir(&generation_id).exists());
    assert!(
        !fixture
            .data
            .path()
            .join(format!("drafts/gen-{generation_id}.json"))
            .exists()
    );
    fixture.assert_no_update();
    // 止めた出力の検証も、修正の依頼もしていない。
    assert_eq!(fake.calls().len(), 1);
    assert!(!fixture.data.path().join("workspace/validate").exists());

    let second = "job_20261213T100000_001";
    let second_id = fixture.add_generation(second, "2026-12-13T10:00:00+09:00");
    executor.wake();
    fixture.expect_update(second, "running");
    fixture.expect_update(second, "done");
    assert_eq!(fixture.meta(&second_id).status, GenerationStatus::Ready);
    assert_eq!(fake.calls().len(), 2);
}

/// 検証のビルドの最中に、生成中の問題を `delete_generated` で削除すると、動いているビルドが止まってから、generate
/// ジョブと生成問題のディレクトリが消える（ADR 0312）。
#[test]
fn deleting_during_the_validation_build_stops_the_build_before_removing() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
    let rust = FakeRust::new("1.100.0");
    set_behavior(rust.cargo(), "hang", "hang");
    let tools = RustTools {
        cargo: rust.cargo().to_path_buf(),
        rustc: rust.rustc().to_path_buf(),
        rustc_version: "1.100.0".parse().unwrap(),
    };
    let fixture = Fixture::new(fake.path(), tools);
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    fixture.start_jobs(ManualClock::new());
    fixture.expect_update(job_id, "running");
    wait_until("検証のビルドが始まる", || {
        hanging_pid(rust.cargo()).is_some()
    });
    let pid = hanging_pid(rust.cargo()).unwrap();

    let started = Instant::now();
    assert_eq!(fixture.delete(&generation_id), Ok(Value::Null));
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!is_alive(pid), "止めたビルドの cargo が残っている");
    // 模範解答のビルドを止めたので、初期コードはビルドしていない。
    assert_eq!(cargo_calls(rust.cargo()).len(), 1);
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    assert!(!fixture.problem_dir(&generation_id).exists());
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
}

/// 別の生成問題の generate ジョブが実行中のときに、待っている generate ジョブの生成問題を削除しても、実行中のジョブは
/// 止まらない。削除した問題の generate ジョブは `jobs.json` から消え、実行されない。
#[test]
fn deleting_another_problem_does_not_stop_the_running_generate_job() {
    let fake = FakeClaude::new();
    // 1 回目の呼び出しは、`go` を置くまで結果を返さない。
    fake.write_beside("stdout-rest.1", job_result(&good_output("整数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let first = "job_20261213T095900_001";
    let first_id = fixture.add_generation(first, "2026-12-13T09:59:00+09:00");
    let second = "job_20261213T100000_001";
    let second_id = fixture.add_generation(second, "2026-12-13T10:00:00+09:00");
    fixture.start_jobs(ManualClock::new());
    fixture.expect_update(first, "running");
    wait_until("claude が呼ばれる", || fake.calls().len() == 1);

    assert_eq!(fixture.delete(&second_id), Ok(Value::Null));
    assert!(!fixture.problem_dir(&second_id).exists());
    let remaining: Vec<String> = fixture
        .data_dir()
        .read_jobs()
        .unwrap()
        .jobs
        .into_iter()
        .map(|job| job.job_id)
        .collect();
    assert_eq!(remaining, [first]);
    assert_eq!(fixture.job(first).status, JobStatus::Running);
    fixture.assert_no_update();

    fake.write_beside("go", "");
    fixture.expect_update(first, "done");
    assert_eq!(fixture.meta(&first_id).status, GenerationStatus::Ready);
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
}

/// 学習履歴をすべてリセットしたときに、生成中の問題の `error` に書く理由（spec/screens/settings-screen.md「設定項目」）。
const STOPPED_BY_RESET: &str = "学習履歴のリセットで生成を止めました";

/// 生成問題 `generation_id` が「学習履歴のリセットで生成を止めました」の `failed` で、`lesson.json` と `exercise/` が
/// 書かれていないことを確かめる。
fn assert_stopped_by_reset(fixture: &Fixture, generation_id: &str) {
    let meta = fixture.meta(generation_id);
    assert_eq!(meta.status, GenerationStatus::Failed, "{generation_id}");
    assert_eq!(
        meta.error.as_deref(),
        Some(STOPPED_BY_RESET),
        "{generation_id}"
    );
    assert_eq!(meta.ready_at, None, "{generation_id}");
    let dir = fixture.problem_dir(generation_id);
    assert!(!dir.join("lesson.json").exists(), "{generation_id}");
    assert!(!dir.join("exercise").exists(), "{generation_id}");
}

/// 生成中に `reset_all` すると、実行中の `claude` が止まってから戻り（出力を保存しない）、その生成問題は
/// 「学習履歴のリセットで生成を止めました」の `failed` になり、`lesson.json` は書かれない。待っていた generate ジョブの
/// 生成問題も同じく `failed` になり、そのジョブは実行されない。どのジョブも `jobs.json` ごと消え、`job_updated` は
/// 届かない（ADR 0295、ADR 0311）。リセットの後も、ジョブの実行は続き、後から依頼した生成は `ready` になる。
#[test]
fn reset_all_while_generating_stops_claude_and_fails_the_running_and_waiting_problems() {
    let fake = FakeClaude::new();
    // 1 回目の呼び出しは、検証に通る出力を書いた後、終了せずに止まる（止められるまで終わらない）。止め方が誤って
    // いて、出力を使うと、生成問題が ready になる。
    fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
    fake.set_hang_for_call(1);
    fake.set_stdout_for_call(2, &job_result(&good_output("整数の差")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let running = "job_20261213T095800_001";
    let running_id = fixture.add_generation(running, "2026-12-13T09:58:00+09:00");
    let waiting = "job_20261213T095900_001";
    let waiting_id = fixture.add_generation(waiting, "2026-12-13T09:59:00+09:00");
    let executor = fixture.start_jobs(ManualClock::new());
    fixture.expect_update(running, "running");
    let pid_file = fake.call_dir(1).join("pid");
    wait_until("claude が起動する", || pid_file.exists());
    let pid: u32 = fs::read_to_string(&pid_file)
        .unwrap()
        .trim()
        .parse()
        .unwrap();

    let started = Instant::now();
    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_all", json!({})),
        Ok(Value::Null)
    );
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!is_alive(pid), "止めた claude が残っている");
    assert!(!fixture.data.path().join("jobs.json").exists());
    assert_stopped_by_reset(&fixture, &running_id);
    assert_stopped_by_reset(&fixture, &waiting_id);
    // 止めた出力の検証も、待っていたジョブの生成もしていない。リセットの後に、ready に書き換わることもない。
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
    assert!(!fixture.data.path().join("workspace/validate").exists());
    assert_stopped_by_reset(&fixture, &running_id);
    assert_stopped_by_reset(&fixture, &waiting_id);

    let next = "job_20261213T100000_001";
    let next_id = fixture.add_generation(next, "2026-12-13T10:00:00+09:00");
    executor.wake();
    fixture.expect_update(next, "running");
    fixture.expect_update(next, "done");
    assert_eq!(fixture.meta(&next_id).status, GenerationStatus::Ready);
    assert_eq!(fake.calls().len(), 2);
    assert_stopped_by_reset(&fixture, &running_id);
    assert_stopped_by_reset(&fixture, &waiting_id);
}

/// 検証のビルドの最中（生成した問題を保存する直前の段階）に `reset_all` すると、動いているビルドが止まってから戻り、
/// その生成問題は「学習履歴のリセットで生成を止めました」の `failed` になり、`lesson.json` は書かれない。
#[test]
fn reset_all_during_the_validation_build_stops_the_build_and_fails_the_problem() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
    let rust = FakeRust::new("1.100.0");
    set_behavior(rust.cargo(), "hang", "hang");
    let tools = RustTools {
        cargo: rust.cargo().to_path_buf(),
        rustc: rust.rustc().to_path_buf(),
        rustc_version: "1.100.0".parse().unwrap(),
    };
    let fixture = Fixture::new(fake.path(), tools);
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    fixture.start_jobs(ManualClock::new());
    fixture.expect_update(job_id, "running");
    wait_until("検証のビルドが始まる", || {
        hanging_pid(rust.cargo()).is_some()
    });
    let pid = hanging_pid(rust.cargo()).unwrap();

    let started = Instant::now();
    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_all", json!({})),
        Ok(Value::Null)
    );
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(!is_alive(pid), "止めたビルドの cargo が残っている");
    // 模範解答のビルドを止めたので、初期コードはビルドしていない。
    assert_eq!(cargo_calls(rust.cargo()).len(), 1);
    assert!(!fixture.data.path().join("jobs.json").exists());
    assert_stopped_by_reset(&fixture, &generation_id);
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
    assert_stopped_by_reset(&fixture, &generation_id);
}

/// 許可クレート `rand` を使う、検証に通る出力（`rand` は使わないが、依存に入れる）。
fn output_with_crates(title: &str) -> String {
    let mut output: Value = serde_json::from_str(&good_output(title)).unwrap();
    output["dependencies"] = json!(["rand"]);
    output.to_string()
}

/// 許可クレートを使う問題は、初回準備が済んでいない（このテストの環境では `not_started`）間は検証を始めず、修正を依頼
/// せずに、ジョブが `running` のまま待つ（spec/exercise-runner/crates-and-workspace.md「準備中・失敗時の動作」）。待つ間も、
/// 止める指示で止まる。
#[test]
fn a_problem_with_allowed_crates_waits_for_the_preparation_and_can_be_stopped() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&output_with_crates("乱数の和")));
    let fixture = Fixture::new(fake.path(), real_cargo());
    let job_id = "job_20261213T095900_001";
    let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
    let executor = fixture.start_jobs(ManualClock::new());

    fixture.expect_update(job_id, "running");
    wait_until("claude を呼ぶ", || fake.calls().len() == 1);
    fixture.assert_no_update();
    assert_eq!(fixture.job(job_id).status, JobStatus::Running);
    assert_eq!(fixture.job(job_id).attempts, 0);
    assert_eq!(
        fixture.meta(&generation_id).status,
        GenerationStatus::Generating
    );
    // 判定のビルドをしていない。修正も依頼していない。
    assert!(!fixture.data.path().join("workspace/validate").exists());
    assert_eq!(fake.calls().len(), 1);

    let started = Instant::now();
    assert_eq!(
        executor
            .stop_running_job(StopDisposition::Discard)
            .as_deref(),
        Some(job_id)
    );
    assert!(started.elapsed() < Duration::from_secs(30));
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    assert_eq!(
        fixture.meta(&generation_id).status,
        GenerationStatus::Generating
    );
    assert!(
        !fixture
            .problem_dir(&generation_id)
            .join("lesson.json")
            .exists()
    );
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
}

/// 初回準備のやり直しが要る失敗になったときの検証のやり直し。初回準備を `ready` まで進めるので（手順の 4 の `cp -c`）、
/// macOS のときだけ実行する。
#[cfg(target_os = "macos")]
mod lost_crates {
    use super::*;
    use crate::offline_cargo::OfflineCargo;
    use progrust_lib::environment::CratesState;
    use progrust_lib::environment::preparation::start_crate_preparation;
    use progrust_lib::runner::prepared::{PreparedStatus, read_prepared};
    use progrust_lib::runner::workspace::WorkspaceDir;

    /// 振り分けの cargo（`offline`）の、この後の `--offline` の呼び出しのうち、はじめの `count` 回を、実物の `cargo` を
    /// 動かさずに、初回準備のやり直しが要る失敗（レジストリの索引が無いときの文と、終了コード 101）にする（原本の
    /// `offline-cargo` の説明）。
    fn lose_offline_builds(offline: &OfflineCargo, count: u32) {
        let path = offline.tools().cargo.with_file_name("lost-offline-builds");
        fs::write(path, format!("{count}\n")).unwrap();
    }

    /// アプリの状態に置いた、検出結果と初回準備の状態。
    fn environment(fixture: &Fixture) -> Environment {
        fixture.handle().state::<Environment>().inner().clone()
    }

    /// 検証のビルドが初回準備のやり直しが要る失敗になると、修正を依頼せず（`claude` を呼ばず）、初回準備を始めて、終わる
    /// まで `running` のまま待つ。初回準備が失敗しても、成功するまで待ち、成功したら、同じ出力の検証をやり直して `ready` に
    /// なる（spec/exercise-generation/output-and-validation.md「初回準備のやり直しが要る失敗になった場合」）。
    ///
    /// 1 回目の検証のビルド（模範解答）だけを、振り分けの cargo で、初回準備のやり直しが要る失敗にする。初回準備は偽の
    /// `cargo` で動かし、やり直した検証のビルドは、実物の `cargo` で行う。
    #[test]
    fn after_lost_crates_the_same_output_is_validated_again_after_the_preparation() {
        let fake = FakeClaude::new();
        fake.set_stdout_for_call(1, &job_result(&good_output("整数の和")));
        let offline = OfflineCargo::new();
        let fake_cargo = offline.fake.cargo();
        set_behavior(fake_cargo, "fail", "fail");
        lose_offline_builds(&offline, 1);
        let fixture = Fixture::new(fake.path(), offline.tools());
        let environment = environment(&fixture);
        let job_id = "job_20261213T095900_001";
        let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
        fixture.start_jobs(ManualClock::new());

        fixture.expect_update(job_id, "running");
        // 検証のビルドの失敗から、初回準備を始め、その初回準備が失敗した。
        wait_until("初回準備が失敗する", || {
            environment.crates_status().status == CratesState::Failed
        });
        assert!(environment.wait_preparation_finished(WAIT));
        assert_eq!(cargo_calls(fake_cargo).len(), 1);
        // 初回準備が成功するまで、ジョブは running のまま待つ。修正を依頼しない。
        fixture.assert_no_update();
        assert_eq!(fixture.job(job_id).status, JobStatus::Running);
        assert_eq!(
            fixture.meta(&generation_id).status,
            GenerationStatus::Generating
        );
        assert_eq!(fake.calls().len(), 1);

        // 初回準備をやり直して成功すると、同じ出力の検証をやり直す。
        set_behavior(fake_cargo, "succeed", "succeed");
        assert!(start_crate_preparation(fixture.handle(), &offline.tools()));
        let done = fixture.expect_update(job_id, "done");
        assert_eq!(done["target_title"], "整数の和");
        assert_eq!(done["last_error"], json!(null));
        fixture.assert_no_update();
        assert_eq!(environment.crates_status().status, CratesState::Ready);
        let workspace = WorkspaceDir::in_app_data(&fixture.data_dir());
        assert_eq!(
            read_prepared(&workspace).unwrap().unwrap().status,
            PreparedStatus::Ready
        );

        let meta = fixture.meta(&generation_id);
        assert_eq!(meta.status, GenerationStatus::Ready);
        assert_eq!(meta.title.as_deref(), Some("整数の和"));
        assert!(
            fixture
                .problem_dir(&generation_id)
                .join("lesson.json")
                .exists()
        );
        // 修正を依頼していない。
        assert_eq!(fake.calls().len(), 1);
    }

    /// やり直した検証のビルドが、もう一度、初回準備のやり直しが要る失敗になると、修正を依頼せず（`claude` を呼ばず）、
    /// 再実行を待たずにジョブが `failed` になる（spec/exercise-generation/output-and-validation.md「初回準備のやり直しが要る
    /// 失敗になった場合」）。
    ///
    /// 許可クレート `rand` を使う問題を、空の `CARGO_HOME` の実物の `cargo` で判定する（振り分けの cargo）ので、検証の
    /// ビルドは、初回準備をやり直しても、いつも初回準備のやり直しが要る失敗になる。初回準備は偽の `cargo` で動かす。
    #[test]
    fn lost_crates_again_after_the_preparation_fails_without_retry() {
        let fake = FakeClaude::new();
        fake.set_stdout_for_call(1, &job_result(&output_with_crates("乱数の和")));
        let offline = OfflineCargo::new();
        let fake_cargo = offline.fake.cargo();
        set_behavior(fake_cargo, "succeed", "succeed");
        let fixture = Fixture::new(fake.path(), offline.tools());
        let environment = environment(&fixture);
        assert!(start_crate_preparation(fixture.handle(), &offline.tools()));
        assert!(environment.wait_preparation_finished(WAIT));
        assert_eq!(environment.crates_status().status, CratesState::Ready);
        let job_id = "job_20261213T095900_001";
        let generation_id = fixture.add_generation(job_id, "2026-12-13T09:59:00+09:00");
        fixture.start_jobs(ManualClock::new());

        fixture.expect_update(job_id, "running");
        let failed = fixture.expect_update(job_id, "failed");
        assert_eq!(failed["attempts"], 1);
        assert_eq!(failed["next_attempt_at"], json!(null));
        assert_eq!(failed["last_error"]["category"], "other");
        fixture.assert_no_update();
        let meta = fixture.meta(&generation_id);
        assert_eq!(meta.status, GenerationStatus::Failed);
        assert!(
            meta.error.as_deref().unwrap().contains("初回準備"),
            "{:?}",
            meta.error
        );
        assert!(
            !fixture
                .problem_dir(&generation_id)
                .join("lesson.json")
                .exists()
        );
        // 修正を依頼していない。
        assert_eq!(fake.calls().len(), 1);
        // 初回準備は、テストで始めた 1 回と、検証のビルドの失敗ごとの 2 回（どれも cargo build と cargo test --no-run）。
        assert!(environment.wait_preparation_finished(WAIT));
        assert_eq!(cargo_calls(fake_cargo).len(), 6);
    }
}

/// `cargo` が見つからないときは、`claude` を呼ばずに、通常のリトライに従う（生成した問題を検証できないため）。
#[test]
fn without_cargo_claude_is_not_called_and_the_job_waits_for_a_retry() {
    let fake = FakeClaude::new();
    let content = make_content();
    let data = tempfile::tempdir().unwrap();
    let (app, _window) = app();
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    app.manage(ContentDir::new(content.path()));
    app.manage(AppDataDir::new(data.path()));
    app.manage(PromptDir::new(manifest.join("../prompts")));
    app.manage(GenerationRulesDir::new(
        manifest.join("gen/bundled/generation-rules"),
    ));
    app.manage(RunnerDir::new(manifest.join("../runner")));
    app.manage(Environment::detected(DetectedTools {
        cargo: None,
        claude: Some(ClaudeTool {
            path: fake.path().to_path_buf(),
            version: "2.1.329".into(),
        }),
        clang: None,
    }));
    let (sender, updates) = mpsc::channel::<Value>();
    app.listen(JOB_UPDATED, move |event| {
        let payload: Value = serde_json::from_str(event.payload()).unwrap();
        let _ = sender.send(payload["job"].clone());
    });
    let data_dir = AppDataDir::new(data.path());
    let generation_id = data_dir
        .create_generation(settings(), at("2026-12-13T09:59:00+09:00"))
        .unwrap()
        .generation_id;
    let job_id = "job_20261213T095900_001";
    data_dir
        .write_json(
            "jobs.json",
            &JobsFile {
                schema_version: SCHEMA_VERSION,
                jobs: vec![generate_job(
                    job_id,
                    &generation_id,
                    "2026-12-13T09:59:00+09:00",
                )],
            },
        )
        .unwrap();
    start_executor(app.handle(), job_handlers(), ManualClock::new());

    let mut received = BTreeMap::new();
    for _ in 0..2 {
        let job = updates.recv_timeout(WAIT).expect("job_updated が届かない");
        received.insert(job["status"].as_str().unwrap().to_string(), job);
    }
    let waiting = &received["pending"];
    assert_eq!(waiting["attempts"], 1);
    assert_eq!(waiting["last_error"]["category"], "other");
    assert!(
        waiting["last_error"]["detail"]
            .as_str()
            .unwrap()
            .contains("cargo"),
        "{waiting}"
    );
    assert!(fake.calls().is_empty());
    let meta = data_dir
        .read_generation_meta(&generation_id)
        .unwrap()
        .unwrap();
    assert_eq!(meta.status, GenerationStatus::Generating);
}
