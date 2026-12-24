//! 試行セッションを終えるときの記録ジョブの登録（spec/learning-record-and-analysis/attempt-log.md「試行セッションの
//! ライフサイクル」、ADR 0291）と、記録ジョブの処理（spec/learning-record-and-analysis/ai-jobs.md「記録セッション」、
//! flow.md）を、モックの実行環境と偽の `claude` で確かめる（spec/learning-record-and-analysis/acceptance.md）。

mod app_log;
#[path = "fake_tools/claude.rs"]
mod claude;
#[path = "fake_tools/claude_job.rs"]
mod claude_job;
mod common;

use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Arc, mpsc},
    thread,
    time::{Duration, Instant},
};

use claude::FakeClaude;
use claude_job::job_result;
use common::{LOCAL_URL, app, invoke};
use progrust_lib::analysis::job::ANALYSIS_SYSTEM_PROMPT;
use progrust_lib::analysis::parse_analysis;
use progrust_lib::attempts::{BuildOutput, SessionKind, SubmitRecord, SubmitStatus};
use progrust_lib::chat::PromptDir;
use progrust_lib::chat::answering::{CHAT_FINISHED, Chats};
use progrust_lib::claude::{ClaudeEnv, ENV_VAR_NAMES};
use progrust_lib::completion::backfill::backfill_c_records_of_app;
use progrust_lib::completion::end_all_passed_sessions_of_app;
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{
    CargoSearch, ClangSearch, ClaudeSearch, ClaudeTool, DetectedTools, ENVIRONMENT_UPDATED,
    Environment, ToolSearch, VERSION_TIMEOUT, start_detection,
};
use progrust_lib::job_handlers;
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{
    JobExecutor, JobHandlers, NewJob, StopDisposition, SystemClock, register_job, start_executor,
};
use progrust_lib::jobs::{FailureCategory, JobStatus, JobType};
use progrust_lib::records::job::{RECORD_SYSTEM_PROMPT, RecordJobHandler};
use progrust_lib::records::parse_record;
use progrust_lib::records::templates::TemplateDir;
use progrust_lib::runner::runs::Runs;
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, AppHandle, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(30);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// Rust の章の、演習のあるレッスン。
const RUST: &str = "ch01-01";
const RUST_TITLE: &str = "所有権のムーブ";
/// Rust の章の、動画のみのレッスン。
const VIDEO_ONLY: &str = "ch01-02";
/// C の章の、演習のあるレッスン。
const C_LESSON: &str = "c01-02";

/// Rust のレッスンの、正解したが終わっていない試行セッション。
const SESSION: &str = "20261031T130000_ch01-01";
/// その学習記録の `record_id`（`passed_at` の日付、レッスン、連番 01）。
const RECORD_ID: &str = "2026-10-31_ch01-01_01";

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

fn write_json(root: &Path, relative: &str, value: Value) {
    write(root, relative, &value.to_string());
}

/// 教材: C の章 c01 に演習のあるレッスン、Rust の章 ch01 に演習のあるレッスンと動画のみのレッスン。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write_json(
        root,
        "chapters.json",
        json!([
            { "id": "c01", "title": "C の基本", "description": "", "language": "c",
              "lessons": [C_LESSON] },
            { "id": "ch01", "title": "第1章", "description": "", "lessons": [RUST, VIDEO_ONLY] }
        ]),
    );
    write_json(
        root,
        "elements.json",
        json!([
            { "id": "own.move", "chapter": "ch01", "name": "ムーブ", "description": "所有権のムーブ",
              "related_errors": ["E0382"] },
            { "id": "fn.basic", "chapter": "ch01", "name": "関数", "description": "関数の定義",
              "related_errors": [] }
        ]),
    );
    write_json(
        root,
        &format!("lessons/{RUST}/lesson.json"),
        json!({
            "id": RUST, "chapter": "ch01", "kind": "lesson", "title": RUST_TITLE,
            "summary": "概要", "primary_elements": ["own.move"], "secondary_elements": ["fn.basic"],
            "estimated_minutes": 10, "exercise": { "judge": { "mode": "stdout" } }
        }),
    );
    let exercise = format!("lessons/{RUST}/exercise");
    write(
        root,
        &format!("{exercise}/problem.md"),
        "# 問題\n\nPROBLEM_MARKER\n",
    );
    write(root, &format!("{exercise}/explanation.md"), "# 解説\n");
    write(
        root,
        &format!("{exercise}/solution/src/main.rs"),
        "fn main() {\n    println!(\"hello\");\n}\n",
    );
    write(
        root,
        &format!("{exercise}/starter/src/main.rs"),
        "fn main() {\n}\n",
    );
    write_json(
        root,
        &format!("{exercise}/cases.json"),
        json!([{ "name": "あいさつ", "stdin": "", "expected_stdout": "hello\n" }]),
    );
    write_json(
        root,
        &format!("lessons/{RUST}/video/script.json"),
        json!({
            "code_blocks": [],
            "scenes": [{ "id": "move", "name": "ムーブ" }],
            "sentences": [{ "id": "m1", "scene": "move", "text": "ムーブの文です。", "say": "よみ" }]
        }),
    );
    write_json(root, "terms.json", json!([]));
    write_json(
        root,
        &format!("lessons/{VIDEO_ONLY}/lesson.json"),
        json!({
            "id": VIDEO_ONLY, "chapter": "ch01", "kind": "video_only", "title": "背景",
            "summary": "概要", "primary_elements": [], "secondary_elements": [],
            "estimated_minutes": 5
        }),
    );
    write_json(
        root,
        &format!("lessons/{C_LESSON}/lesson.json"),
        json!({
            "id": C_LESSON, "chapter": "c01", "kind": "lesson", "title": "C の演習",
            "summary": "概要", "primary_elements": [], "secondary_elements": [],
            "estimated_minutes": 10, "exercise": { "judge": { "mode": "stdout" } }
        }),
    );
    let c_exercise = format!("lessons/{C_LESSON}/exercise");
    write(root, &format!("{c_exercise}/problem.md"), "# 問題\n");
    write(root, &format!("{c_exercise}/explanation.md"), "# 解説\n");
    write(
        root,
        &format!("{c_exercise}/solution/main.c"),
        "int main(void) { return 0; }\n",
    );
    write(
        root,
        &format!("{c_exercise}/starter/main.c"),
        "int main(void) {\n}\n",
    );
    write_json(
        root,
        &format!("{c_exercise}/cases.json"),
        json!([{ "name": "終了", "stdin": "", "expected_stdout": "" }]),
    );
    dir
}

/// 正解したが終わっていない、Rust のレッスンの試行ログ（`SESSION`）。13:00 に始め、13:05 に E0382 で
/// コンパイルエラーの実行、13:08 に質問、13:10 に正解の提出。
fn rust_attempt(session_id: &str) -> Value {
    json!({
        "schema_version": 1,
        "session_id": session_id,
        "lesson_id": RUST,
        "kind": "lesson",
        "difficulty": null,
        "started_at": "2026-10-31T13:00:00+09:00",
        "passed_at": "2026-10-31T13:10:00+09:00",
        "ended_at": null,
        "events": [
            { "type": "run", "at": "2026-10-31T13:05:00+09:00", "mode": "main",
              "files": { "src/main.rs": "fn main() { let s = String::new(); let t = s; s; }\n" },
              "result": { "status": "compile_error", "error_codes": ["E0382"], "stdout": "",
                          "stderr": "error[E0382]: use of moved value", "exit_code": null,
                          "stdin": "" } },
            { "type": "chat", "at": "2026-10-31T13:08:00+09:00", "context": "video:m1",
              "question": "ムーブとは？", "answer_summary": null },
            { "type": "submit", "at": "2026-10-31T13:10:00+09:00",
              "files": { "src/main.rs": "fn main() { println!(\"hello\"); }\n" },
              "result": { "status": "passed", "error_codes": [], "passed": 1, "total": 1,
                          "failed_cases": [], "stderr": "" } }
        ]
    })
}

/// 正解したが終わっていない、C のレッスンの試行ログ。
fn c_attempt(session_id: &str) -> Value {
    json!({
        "schema_version": 1,
        "session_id": session_id,
        "lesson_id": C_LESSON,
        "kind": "lesson",
        "difficulty": null,
        "started_at": "2026-10-31T13:00:00+09:00",
        "passed_at": "2026-10-31T13:10:00+09:00",
        "ended_at": null,
        "events": [
            { "type": "submit", "at": "2026-10-31T13:10:00+09:00",
              "files": { "main.c": "int main(void) { return 0; }\n" },
              "result": { "status": "passed", "error_codes": [], "passed": 1, "total": 1,
                          "failed_cases": [], "stderr": "" } }
        ]
    })
}

const BODY: &str = "## 概要\n\nBODY_MARKER\n\n## 解答の流れ\n\n流れ\n\n## 躓いたポイント\n\n躓き\n\n\
## スムーズに解けた点\n\n点\n\n## 最終コードの所見\n\n所見\n\n## 質問から見える理解度\n\n理解度\n\n\
## 次の学習への示唆\n\n示唆\n";

/// AI の出力。アプリ管理フィールドには、試行ログと違う値を書く。
fn ai_output() -> String {
    format!(
        "---
schema_version: 1
record_id: \"AI_RECORD_ID\"
session_id: \"AI_SESSION\"
lesson_id: \"AI_LESSON\"
kind: generated
title: \"AI が書いたタイトル\"
difficulty: 3
elements:
  primary: [fn.basic]
  secondary: []
started_at: \"2000-01-01T00:00:00+09:00\"
completed_at: \"2000-01-01T00:00:00+09:00\"
active_minutes: 999
run_count: 99
submit_count: 99
first_submit_passed: false
error_codes: [E9999]
questions_asked: 99
outcome: struggled_resolved
stumbles:
  - element: own.move
    severity: major
    pattern: use_after_move
    resolved: true
smooth_elements: [fn.basic]
---
{BODY}"
    )
}

/// 試行セッション `session_id` の、解析できる学習記録のファイルの中身。
fn record_file(record_id: &str, session_id: &str) -> String {
    format!(
        "---
schema_version: 1
record_id: \"{record_id}\"
session_id: \"{session_id}\"
lesson_id: \"{RUST}\"
kind: \"lesson\"
title: \"{RUST_TITLE}\"
difficulty: null
elements:
  primary: [\"own.move\"]
  secondary: [\"fn.basic\"]
started_at: \"2026-10-31T13:00:00+09:00\"
completed_at: \"2026-10-31T13:10:00+09:00\"
active_minutes: 10
run_count: 1
submit_count: 1
first_submit_passed: true
error_codes: [\"E0382\"]
questions_asked: 1
outcome: smooth
stumbles: []
smooth_elements: [\"own.move\"]
---
{BODY}"
    )
}

/// 分析セッションの AI の出力。
const ANALYSIS_BODY: &str = "\n# 学習分析\n\n## 総評\n\nANALYSIS_MARKER\n\n## 苦手分野\n\n### よく間違える\n\n\
該当なし\n\n### たまに間違える\n\nムーブ\n\n## 得意分野\n\n関数\n\n## 全体に共通する傾向\n\n傾向\n\n\
## 時間軸の分析\n\n時間\n\n## 演習問題生成への推奨\n\n推奨\n\n## 更新履歴\n\n- 更新\n";

fn analysis_output() -> String {
    format!(
        "---
elements:
  own.move:
    level: 2
    level_reason: \"\"
  fn.basic:
    level: 3
    level_reason: \"\"
focus_recommendation: [own.move]
recommended_difficulty: 2
---
{ANALYSIS_BODY}"
    )
}

struct Fixture {
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 教材・学習者データ・指示文・テンプレートを置いたアプリ。環境（`Environment`）は置かない。
    fn bare() -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(PromptDir::new(manifest.join("../prompts")));
        app.manage(TemplateDir::new(manifest.join("gen/bundled/templates")));
        app.manage(Runs::default());
        let (sender, updates) = mpsc::channel();
        app.listen(JOB_UPDATED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload["job"].clone());
        });
        // 記録・分析は `haiku`、質疑応答は `sonnet`（既定の `opus` と違う値にする）。
        write_json(
            data.path(),
            "settings.json",
            json!({
                "schema_version": 2,
                "theme": "system",
                "editor_font_size": 14,
                "video": { "volume": 1.0, "muted": false, "playback_rate": 1.0, "captions": false },
                "models": { "chat": "sonnet", "background": "haiku" },
                "tool_paths": { "cargo": null, "claude": null, "clang": null },
                "first_launch_completed": true
            }),
        );
        Self {
            _content: content,
            data,
            app,
            window,
            updates,
        }
    }

    /// `claude` が `claude` のパスで見つかった（`None` なら見つからない）環境を置いたアプリ。
    fn with_claude(claude: Option<&Path>) -> Self {
        let fixture = Self::bare();
        fixture.app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: claude.map(|path| ClaudeTool {
                path: path.to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
        fixture
    }

    fn handle(&self) -> &AppHandle<MockRuntime> {
        self.app.handle()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    /// アプリと同じ処理で、ジョブを実行し始める。
    fn start_jobs(&self) {
        start_executor(self.handle(), job_handlers(), Arc::new(SystemClock));
    }

    /// 記録ジョブの処理だけで、ジョブを実行し始める。記録ジョブが登録した分析ジョブは、実行されずに `pending` の
    /// まま残る。記録ジョブだけを確かめるテストで使う（分析ジョブは tests/analysis_job.rs で確かめる）。
    fn start_record_jobs(&self) {
        let handlers = JobHandlers::new().with(JobType::Record, RecordJobHandler::default());
        start_executor(self.handle(), handlers, Arc::new(SystemClock));
    }

    fn write_attempt(&self, attempt: Value) {
        let session_id = attempt["session_id"].as_str().unwrap().to_string();
        write_json(
            self.data.path(),
            &format!("attempts/{session_id}.json"),
            attempt,
        );
    }

    fn attempt(&self, session_id: &str) -> Value {
        let path = self.data.path().join(format!("attempts/{session_id}.json"));
        serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
    }

    fn end_session(&self, lesson_id: &str) -> Result<Value, Value> {
        invoke(
            &self.window,
            LOCAL_URL,
            "end_session",
            json!({ "lesson_id": lesson_id }),
        )
    }

    fn jobs(&self) -> Vec<progrust_lib::jobs::Job> {
        self.data_dir().read_jobs().unwrap().jobs
    }

    /// 次の `job_updated` が、種類 `job_type` の状態 `status` のジョブであることを確かめ、その `job` を返す。
    fn expect_update(&self, job_type: &str, status: &str) -> Value {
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

    fn records_dir(&self) -> PathBuf {
        self.data.path().join("records")
    }

    /// `records/` のファイルの名前（名前の順）。`records/` が無ければ空。
    fn record_names(&self) -> Vec<String> {
        let Ok(entries) = fs::read_dir(self.records_dir()) else {
            return Vec::new();
        };
        let mut names: Vec<String> = entries
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }
}

fn is_rfc3339(value: &Value) -> bool {
    value
        .as_str()
        .is_some_and(|text| chrono::DateTime::parse_from_rfc3339(text).is_ok())
}

/// Rust のレッスンに正解して「次のレッスンへ」を押すと（`end_session`）、記録ジョブが登録され、`ended_at` が書かれる。
/// 記録ジョブは、設定の `models.background` のモデルで `claude` を呼び、学習記録を `records/` に保存して、分析ジョブを
/// 登録する。アプリ管理フィールドは、AI が違う値を出力しても、試行ログから計算した値になる。続けて分析ジョブが実行され、
/// `analysis/analysis.md` が保存される。
#[test]
fn ending_a_passed_rust_session_saves_a_record_and_runs_the_analysis_job() {
    let fake = FakeClaude::new();
    // 1 回目は記録セッション、2 回目は分析セッション。
    fake.set_stdout_for_call(1, &job_result(&ai_output()));
    fake.set_stdout_for_call(2, &job_result(&analysis_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], SESSION);
    assert_eq!(registered["target_title"], RUST_TITLE);
    assert!(is_rfc3339(&fixture.attempt(SESSION)["ended_at"]));

    fixture.expect_update("record", "running");
    let analysis = fixture.expect_update("analysis", "pending");
    assert_eq!(analysis["record_id"], RECORD_ID);
    fixture.expect_update("record", "done");
    // 続けて、分析ジョブが実行される。対象の表示名は、学習記録の title。
    let running = fixture.expect_update("analysis", "running");
    assert_eq!(running["target_title"], RUST_TITLE);
    let done = fixture.expect_update("analysis", "done");
    assert_eq!(done["attempts"], 0);

    // 学習記録が 1 つ保存される。
    assert_eq!(fixture.record_names(), [format!("{RECORD_ID}.md")]);
    let text = fs::read_to_string(fixture.records_dir().join(format!("{RECORD_ID}.md"))).unwrap();
    let elements = ContentDir::new(fixture._content.path()).elements().unwrap();
    let record = parse_record(&text, &elements).unwrap();
    // アプリ管理フィールドは、試行ログとレッスンの定義から計算した値。
    let app = &record.app;
    assert_eq!(app.record_id, RECORD_ID);
    assert_eq!(app.session_id, SESSION);
    assert_eq!(app.lesson_id, RUST);
    assert_eq!(app.kind.as_str(), "lesson");
    assert_eq!(app.title, RUST_TITLE);
    assert_eq!(app.difficulty, None);
    assert_eq!(app.primary_elements, ["own.move"]);
    assert_eq!(app.secondary_elements, ["fn.basic"]);
    assert_eq!(app.started_at, "2026-10-31T13:00:00+09:00");
    assert_eq!(app.completed_at, "2026-10-31T13:10:00+09:00");
    // 5 分 + 3 分 + 2 分。
    assert_eq!(app.active_minutes, 10);
    assert_eq!((app.run_count, app.submit_count), (1, 1));
    assert!(app.first_submit_passed);
    assert_eq!(app.error_codes, ["E0382"]);
    assert_eq!(app.questions_asked, 1);
    // AI 管理フィールドと本文は、AI の出力のまま。
    assert_eq!(record.ai.outcome.as_str(), "struggled_resolved");
    assert_eq!(record.ai.stumbles.len(), 1);
    assert_eq!(record.ai.stumbles[0].element, "own.move");
    assert_eq!(record.ai.stumbles[0].pattern, "use_after_move");
    assert_eq!(record.ai.smooth_elements, ["fn.basic"]);
    assert_eq!(record.body, BODY);

    // 分析ファイルが保存される。アプリ管理フィールドは、保存した学習記録から計算した値。
    let saved = fs::read_to_string(fixture.data.path().join("analysis/analysis.md")).unwrap();
    let analysis = parse_analysis(&saved).unwrap();
    assert_eq!(analysis.app.based_on_records, 1);
    assert_eq!(analysis.app.last_record_id.as_deref(), Some(RECORD_ID));
    assert!(is_rfc3339(&json!(analysis.app.updated_at)));
    assert_eq!(
        analysis.elements.keys().collect::<Vec<_>>(),
        ["fn.basic", "own.move"]
    );
    assert_eq!(analysis.elements["own.move"].base_level, 2);
    assert_eq!(analysis.elements["own.move"].level, 2);
    assert_eq!(analysis.ai.focus_recommendation, ["own.move"]);
    assert_eq!(analysis.body, ANALYSIS_BODY);

    // jobs.json には、done の記録ジョブと、done の分析ジョブ。
    let jobs = fixture.jobs();
    assert_eq!(jobs.len(), 2, "{jobs:?}");
    assert_eq!(
        (jobs[0].job_type, jobs[0].status, jobs[0].attempts),
        (JobType::Record, JobStatus::Done, 0)
    );
    assert_eq!(
        (
            jobs[1].job_type,
            jobs[1].status,
            jobs[1].record_id.as_deref()
        ),
        (JobType::Analysis, JobStatus::Done, Some(RECORD_ID))
    );
    fixture.assert_no_update();

    // claude は 2 回、記録・分析のモデルで呼ばれた。1 回目は記録の指示文、2 回目は分析の指示文。
    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    let analysis_call = &calls[1];
    assert!(
        analysis_call
            .args
            .windows(2)
            .any(|pair| pair == ["--model", "haiku"]),
        "{:?}",
        analysis_call.args
    );
    assert!(
        analysis_call
            .args
            .windows(2)
            .any(|pair| pair == ["--system-prompt", ANALYSIS_SYSTEM_PROMPT]),
        "{:?}",
        analysis_call.args
    );
    let analysis_stdin = analysis_call.stdin.as_deref().unwrap();
    assert!(analysis_stdin.contains("学習分析係"));
    assert!(analysis_stdin.contains(BODY.lines().nth(2).unwrap()));
    let args = &calls[0].args;
    assert!(
        args.windows(2).any(|pair| pair == ["--model", "haiku"]),
        "{args:?}"
    );
    assert!(
        args.windows(2)
            .any(|pair| pair == ["--system-prompt", RECORD_SYSTEM_PROMPT]),
        "{args:?}"
    );
    assert!(
        args.windows(3)
            .any(|w| w == ["--output-format", "stream-json", "--verbose"])
    );
    assert!(!args.iter().any(|arg| arg == "--include-partial-messages"));
    assert!(
        calls[0]
            .env
            .keys()
            .all(|name| ENV_VAR_NAMES.contains(&name.as_str())),
        "{:?}",
        calls[0].env
    );
    let stdin = calls[0].stdin.as_deref().unwrap();
    assert!(stdin.contains("学習記録係"));
    assert!(stdin.contains("PROBLEM_MARKER"));
    assert!(stdin.contains(&format!("record_id: \"{RECORD_ID}\"")));
    assert!(stdin.contains("ムーブとは？"));
}

/// Rust のレッスンの正解後にアプリが止まり、再起動したときの救済で、その試行セッションの記録ジョブが登録され、
/// `ended_at` が書かれる。
#[test]
fn restarting_after_passing_a_rust_lesson_registers_its_record_job() {
    let fixture = Fixture::bare();
    fixture.write_attempt(rust_attempt(SESSION));

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.errors.is_empty(), "{:?}", ended.errors);
    assert_eq!(ended.ended, [SESSION]);
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], SESSION);
    let jobs = fixture.jobs();
    assert_eq!(jobs.len(), 1);
    assert_eq!(
        (jobs[0].job_type, jobs[0].session_id.as_deref()),
        (JobType::Record, Some(SESSION))
    );
    assert!(is_rfc3339(&fixture.attempt(SESSION)["ended_at"]));

    // もう一度起動しても、終えたセッションには登録しない。
    let again = end_all_passed_sessions_of_app(fixture.handle());
    assert!(again.ended.is_empty() && again.errors.is_empty());
    assert_eq!(fixture.jobs(), jobs);
    fixture.assert_no_update();
}

/// 記録ジョブを登録した後、`ended_at` を書く前にアプリが止まっても、次の起動で、記録ジョブを重ねずにセッションを終える。
#[test]
fn a_record_job_registered_before_a_crash_is_not_registered_again() {
    let fixture = Fixture::bare();
    fixture.write_attempt(rust_attempt(SESSION));
    // 前の起動で、登録したところで止まった。
    let now = chrono::DateTime::parse_from_rfc3339("2026-10-31T13:11:00+09:00").unwrap();
    let before = fixture
        .data_dir()
        .register_record_job(SESSION, now)
        .unwrap();
    assert!(before.created);

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.errors.is_empty(), "{:?}", ended.errors);
    assert_eq!(ended.ended, [SESSION]);
    assert_eq!(fixture.jobs(), [before.job]);
    assert!(is_rfc3339(&fixture.attempt(SESSION)["ended_at"]));
    fixture.assert_no_update();
}

/// 記録ジョブを登録できなかったときは、`ended_at` を書かず、下書きも消さない。次の機会に、もう一度終える。
#[test]
fn a_session_is_not_ended_when_its_record_job_cannot_be_registered() {
    let fixture = Fixture::bare();
    fixture.write_attempt(rust_attempt(SESSION));
    let draft = json!({
        "schema_version": 1, "lesson_id": RUST, "updated_at": "2026-10-31T13:09:00+09:00",
        "files": { "src/main.rs": "// 下書き" }
    });
    write_json(fixture.data.path(), &format!("drafts/{RUST}.json"), draft);
    // jobs.json を読めないようにする（同じ名前のディレクトリを置く）。
    fs::create_dir(fixture.data.path().join("jobs.json")).unwrap();

    let error = fixture.end_session(RUST).unwrap_err();
    assert_eq!(error["code"], "io_error", "{error}");
    assert_eq!(fixture.attempt(SESSION)["ended_at"], Value::Null);
    assert!(
        fixture
            .data
            .path()
            .join(format!("drafts/{RUST}.json"))
            .exists()
    );
    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.ended.is_empty());
    assert_eq!(ended.errors.len(), 1);
    assert_eq!(fixture.attempt(SESSION)["ended_at"], Value::Null);

    // 読めるようになれば、次の操作で終える。
    fs::remove_dir(fixture.data.path().join("jobs.json")).unwrap();
    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    assert!(is_rfc3339(&fixture.attempt(SESSION)["ended_at"]));
    assert!(
        !fixture
            .data
            .path()
            .join(format!("drafts/{RUST}.json"))
            .exists()
    );
    assert_eq!(fixture.jobs().len(), 1);
}

/// C のレッスンの試行セッションと、その学習記録の `record_id`。
const C_SESSION: &str = "20261031T130000_c01-02";
const C_RECORD_ID: &str = "2026-10-31_c01-02_01";

/// 分析セッションの、C のレッスンの学習記録しか無いときの AI の出力。要素を持たない集計結果に合わない推奨を書く。
fn c_analysis_output() -> String {
    format!(
        "---\nelements: {{}}\nfocus_recommendation: [own.move]\nrecommended_difficulty: 5\n---\n{ANALYSIS_BODY}"
    )
}

/// 正解して終わっている、レッスン `lesson_id` の試行ログ。`passed_at` は 2026-10-`day` の 13:10。
fn ended_attempt(session_id: &str, lesson_id: &str, day: u32) -> Value {
    let mut attempt = c_attempt(session_id);
    attempt["lesson_id"] = json!(lesson_id);
    attempt["started_at"] = json!(format!("2026-10-{day:02}T13:00:00+09:00"));
    attempt["passed_at"] = json!(format!("2026-10-{day:02}T13:10:00+09:00"));
    attempt["ended_at"] = json!(format!("2026-10-{day:02}T13:15:00+09:00"));
    attempt
}

impl Fixture {
    fn job_sessions(&self) -> Vec<String> {
        self.jobs()
            .into_iter()
            .filter(|job| job.job_type == JobType::Record)
            .filter_map(|job| job.session_id)
            .collect()
    }

    fn backfill_mark(&self) -> PathBuf {
        self.data.path().join("c-record-backfill.json")
    }
}

/// C のレッスンに正解するとレッスンが完了になり、「次のレッスンへ」で `ended_at` が記録され、記録ジョブが登録される。
/// 記録ジョブが学習記録を保存し、続けて分析ジョブが分析ファイルを保存する。AI が要素 ID を書いても、学習記録の
/// `stumbles`・`smooth_elements` は空になり、分析の要素と問題生成の推奨には C が入らない（ADR 0374）。
#[test]
fn a_c_lesson_is_recorded_and_analyzed_without_elements() {
    let fake = FakeClaude::new();
    // 要素マスタに無い要素 ID を書いても、失敗にしない。
    let record_output = ai_output().replace("element: own.move", "element: c.pointer");
    fake.set_stdout_for_call(1, &job_result(&record_output));
    fake.set_stdout_for_call(2, &job_result(&c_analysis_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.start_jobs();

    let data_dir = fixture.data_dir();
    let session_id = data_dir
        .append_submit(
            C_LESSON,
            SessionKind::Lesson,
            SubmitRecord {
                at: "2026-11-28T10:00:00+09:00".into(),
                files: [(
                    "main.c".to_string(),
                    "int main(void) { /* C_CODE_MARKER */ return 0; }\n".to_string(),
                )]
                .into(),
                status: SubmitStatus::Passed,
                error_codes: Vec::new(),
                passed: 1,
                total: 1,
                failed_cases: Vec::new(),
                build: BuildOutput::default(),
                program_stderr: String::new(),
            },
        )
        .unwrap();
    let progress = data_dir
        .record_pass(C_LESSON, &session_id, "2026-11-28T10:00:00+09:00")
        .unwrap()
        .unwrap();
    assert_eq!(
        serde_json::to_value(&progress).unwrap()["status"],
        "completed"
    );

    assert_eq!(fixture.end_session(C_LESSON).unwrap(), Value::Null);
    assert!(is_rfc3339(&fixture.attempt(&session_id)["ended_at"]));
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], session_id);
    assert_eq!(registered["target_title"], "C の演習");
    fixture.expect_update("record", "running");
    // 記録ジョブが終わる前に、分析ジョブを登録する。
    fixture.expect_update("analysis", "pending");
    fixture.expect_update("record", "done");
    fixture.expect_update("analysis", "running");
    fixture.expect_update("analysis", "done");

    let names = fixture.record_names();
    assert_eq!(names.len(), 1, "{names:?}");
    let elements = ContentDir::new(fixture._content.path()).elements().unwrap();
    let text = fs::read_to_string(fixture.records_dir().join(&names[0])).unwrap();
    let record = parse_record(&text, &elements).unwrap();
    assert_eq!(record.app.lesson_id, C_LESSON);
    assert_eq!(record.app.session_id, session_id);
    assert!(record.app.primary_elements.is_empty());
    assert!(record.app.secondary_elements.is_empty());
    assert_eq!(record.ai.outcome.as_str(), "struggled_resolved");
    assert!(record.ai.stumbles.is_empty());
    assert!(record.ai.smooth_elements.is_empty());
    assert!(record.body.contains("BODY_MARKER"));

    let saved = fs::read_to_string(fixture.data.path().join("analysis/analysis.md")).unwrap();
    let analysis = parse_analysis(&saved).unwrap();
    assert_eq!(analysis.app.based_on_records, 1);
    assert_eq!(analysis.app.activity.total_records, 1);
    assert!(analysis.elements.is_empty());
    assert!(analysis.ai.focus_recommendation.is_empty());
    assert_eq!(analysis.ai.recommended_difficulty, 2);
    assert_eq!(analysis.body, ANALYSIS_BODY);

    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    let record_input = calls[0].stdin.as_deref().unwrap();
    assert!(record_input.contains("## 言語\n\nC\n"));
    assert!(record_input.contains("## 主要素\n\nなし"));
    assert!(record_input.contains("C_CODE_MARKER"));
    let analysis_input = calls[1].stdin.as_deref().unwrap();
    assert!(analysis_input.contains("BODY_MARKER"));
    assert!(analysis_input.contains("elements: {}"));
}

/// C のレッスンの正解後にアプリが止まり、再起動したときの救済でも、記録ジョブが登録され、`ended_at` が書かれる。
#[test]
fn restarting_after_passing_a_c_lesson_registers_its_record_job() {
    let fixture = Fixture::bare();
    fixture.write_attempt(c_attempt(C_SESSION));

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.errors.is_empty(), "{:?}", ended.errors);
    assert_eq!(ended.ended, [C_SESSION]);
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], C_SESSION);
    assert!(is_rfc3339(&fixture.attempt(C_SESSION)["ended_at"]));
    assert_eq!(fixture.job_sessions(), [C_SESSION]);
}

/// C のレッスンを対象にする前に終えた、C の試行セッションの記録ジョブを、正解した日時の古い順に登録する。Rust の
/// セッション、教材に無いレッスンのセッション、正解していないセッション、終えていないセッションには登録しない。
#[test]
fn ended_c_sessions_are_backfilled_in_the_order_they_were_passed() {
    let fixture = Fixture::bare();
    // ID の順（開始した順）と、正解した順が違う。
    let first = "20261003T130000_c01-02";
    let second = "20261002T130000_c01-02";
    fixture.write_attempt(ended_attempt(second, C_LESSON, 20));
    fixture.write_attempt(ended_attempt(first, C_LESSON, 5));
    fixture.write_attempt(ended_attempt("20261001T130000_ch01-01", RUST, 1));
    fixture.write_attempt(ended_attempt("20261001T130000_c09-09", "c09-09", 1));
    let mut unpassed = c_attempt("20261004T130000_c01-02");
    unpassed["passed_at"] = Value::Null;
    fixture.write_attempt(unpassed);
    fixture.write_attempt(c_attempt(C_SESSION));

    let backfilled = backfill_c_records_of_app(fixture.handle());
    assert!(backfilled.errors.is_empty(), "{:?}", backfilled.errors);
    assert_eq!(backfilled.registered, [first, second]);
    assert_eq!(fixture.job_sessions(), [first, second]);
    assert_eq!(
        fixture.expect_update("record", "pending")["session_id"],
        first
    );
    assert_eq!(
        fixture.expect_update("record", "pending")["session_id"],
        second
    );

    // 終えていないセッションは、続く起動時の救済が登録する。
    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert_eq!(ended.ended, [C_SESSION]);
    assert_eq!(fixture.job_sessions(), [first, second, C_SESSION]);
}

/// 補うのは 1 度だけ。`done` のジョブが消え、学習記録を手で消しても、次の起動で登録し直さない。
#[test]
fn the_backfill_runs_only_once() {
    let fixture = Fixture::bare();
    fixture.write_attempt(ended_attempt(C_SESSION, C_LESSON, 31));
    assert_eq!(
        backfill_c_records_of_app(fixture.handle()).registered,
        [C_SESSION]
    );
    let mark: Value =
        serde_json::from_str(&fs::read_to_string(fixture.backfill_mark()).unwrap()).unwrap();
    assert_eq!(mark["schema_version"], 1);
    assert!(is_rfc3339(&mark["completed_at"]));

    fs::remove_file(fixture.data.path().join("jobs.json")).unwrap();
    let again = backfill_c_records_of_app(fixture.handle());
    assert!(again.registered.is_empty() && again.errors.is_empty());
    assert!(fixture.jobs().is_empty());
}

/// 補う対象が無くても、済んだことにする（新しく使い始めた学習者の、手で消した学習記録を作り直さない）。
#[test]
fn a_backfill_without_sessions_is_also_done() {
    let fixture = Fixture::bare();
    let backfilled = backfill_c_records_of_app(fixture.handle());
    assert!(backfilled.registered.is_empty() && backfilled.errors.is_empty());
    assert!(fixture.backfill_mark().exists());
    assert!(!fixture.data.path().join("jobs.json").exists());
}

/// 記録ジョブ（`failed` を含む、状態を問わない）か学習記録（解析できないものを含む）のあるセッションには登録しない。
#[test]
fn sessions_with_a_job_or_a_record_are_not_backfilled() {
    let fixture = Fixture::bare();
    let with_job = "20261001T130000_c01-02";
    let with_unreadable_record = "20261002T130000_c01-02";
    for (session_id, day) in [(with_job, 1), (with_unreadable_record, 2), (C_SESSION, 31)] {
        fixture.write_attempt(ended_attempt(session_id, C_LESSON, day));
    }
    let now = chrono::DateTime::parse_from_rfc3339("2026-10-31T14:00:00+09:00").unwrap();
    fixture
        .data_dir()
        .register_record_job(with_job, now)
        .unwrap();
    let jobs_file = fixture.data.path().join("jobs.json");
    let failed = fs::read_to_string(&jobs_file)
        .unwrap()
        .replace("\"pending\"", "\"failed\"");
    assert!(failed.contains("\"failed\""));
    fs::write(&jobs_file, failed).unwrap();
    write(
        fixture.data.path(),
        "records/2026-10-02_c01-02_01.md",
        &format!("---\nsession_id: \"{with_unreadable_record}\"\n壊れた記録"),
    );
    write(
        fixture.data.path(),
        &format!("records/{C_RECORD_ID}.md"),
        &record_file(C_RECORD_ID, C_SESSION),
    );

    let backfilled = backfill_c_records_of_app(fixture.handle());
    assert!(backfilled.errors.is_empty(), "{:?}", backfilled.errors);
    assert!(backfilled.registered.is_empty());
    assert_eq!(fixture.job_sessions(), [with_job]);
    fixture.assert_no_update();
}

/// 登録できなかったときと、教材を読めなかったときは、済んだことにせず、次の起動でやり直す。
#[test]
fn a_failed_backfill_is_retried_on_the_next_start() {
    let fixture = Fixture::bare();
    fixture.write_attempt(ended_attempt(C_SESSION, C_LESSON, 31));
    let chapters = fixture._content.path().join("chapters.json");
    let original = fs::read_to_string(&chapters).unwrap();
    fs::write(&chapters, "壊れた JSON").unwrap();
    assert_eq!(backfill_c_records_of_app(fixture.handle()).errors.len(), 1);
    assert!(!fixture.backfill_mark().exists());
    fs::write(&chapters, original).unwrap();

    // jobs.json を読めないようにする（同じ名前のディレクトリを置く）。
    let jobs_file = fixture.data.path().join("jobs.json");
    fs::create_dir(&jobs_file).unwrap();
    let failed = backfill_c_records_of_app(fixture.handle());
    assert!(failed.registered.is_empty());
    assert_eq!(failed.errors.len(), 1, "{:?}", failed.errors);
    assert!(!fixture.backfill_mark().exists());
    fs::remove_dir(&jobs_file).unwrap();

    assert_eq!(
        backfill_c_records_of_app(fixture.handle()).registered,
        [C_SESSION]
    );
    assert!(fixture.backfill_mark().exists());
}

/// 「学習履歴をすべてリセット」の後の起動でも、「分析のみリセット」の後の起動でも、記録ジョブを登録し直さない。
#[test]
fn resets_do_not_bring_back_backfilled_records() {
    let fixture = Fixture::bare();
    fixture.write_attempt(ended_attempt(C_SESSION, C_LESSON, 31));
    backfill_c_records_of_app(fixture.handle());
    assert_eq!(fixture.job_sessions(), [C_SESSION]);

    invoke(&fixture.window, LOCAL_URL, "reset_analysis", json!({})).unwrap();
    assert!(
        backfill_c_records_of_app(fixture.handle())
            .registered
            .is_empty()
    );
    assert_eq!(fixture.job_sessions(), [C_SESSION]);

    invoke(&fixture.window, LOCAL_URL, "reset_all", json!({})).unwrap();
    assert!(fixture.backfill_mark().exists());
    assert!(
        backfill_c_records_of_app(fixture.handle())
            .registered
            .is_empty()
    );
    assert!(fixture.jobs().is_empty());
}

/// 動画のみのレッスンを開いて完了しても、試行ログと学習記録が作られず、記録ジョブも登録されない。
#[test]
fn a_video_only_lesson_leaves_no_attempt_log_record_or_job() {
    let fixture = Fixture::bare();
    let opened = invoke(
        &fixture.window,
        LOCAL_URL,
        "open_lesson",
        json!({ "lesson_id": VIDEO_ONLY }),
    )
    .unwrap();
    assert_eq!(opened["session_id"], Value::Null);
    let progress = invoke(
        &fixture.window,
        LOCAL_URL,
        "save_video_position",
        json!({ "lesson_id": VIDEO_ONLY, "last_sentence_id": "m1", "video_watched": true }),
    )
    .unwrap();
    assert_eq!(progress["status"], "completed");
    assert_eq!(fixture.end_session(VIDEO_ONLY).unwrap(), Value::Null);
    assert!(
        end_all_passed_sessions_of_app(fixture.handle())
            .ended
            .is_empty()
    );

    assert!(!fixture.data.path().join("attempts").exists());
    assert!(!fixture.records_dir().exists());
    assert!(fixture.jobs().is_empty());
    fixture.assert_no_update();
}

/// `claude` が見つからなくても、演習のある Rust のレッスンを終えられ、記録ジョブが登録される。ジョブは実行されずに
/// `pending` のまま残る。
#[test]
fn without_claude_the_record_job_is_registered_and_waits() {
    let fixture = Fixture::with_claude(None);
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    assert!(is_rfc3339(&fixture.attempt(SESSION)["ended_at"]));
    fixture.assert_no_update();
    let jobs = fixture.jobs();
    assert_eq!(jobs.len(), 1);
    assert_eq!((jobs[0].status, jobs[0].attempts), (JobStatus::Pending, 0));
    assert!(!fixture.records_dir().exists());
}

/// `claude` が無い間に終えた Rust のレッスンの記録ジョブは `pending` のまま残り、`claude` を導入して再検出すると
/// 実行される。
#[test]
fn the_record_job_runs_after_claude_is_installed_and_redetected() {
    let fixture = Fixture::bare();
    let path_dir = TempDir::new().unwrap();
    let home = TempDir::new().unwrap();
    let path_var = std::env::join_paths([path_dir.path()]).unwrap();
    let (sender, environment_updates) = mpsc::channel();
    fixture.app.listen(ENVIRONMENT_UPDATED, move |event| {
        let payload: Value = serde_json::from_str(event.payload()).unwrap();
        let _ = sender.send(payload);
    });
    start_detection(
        fixture.handle(),
        ToolSearch {
            cargo: CargoSearch {
                configured_cargo: None,
                path_var: Some(path_var.clone()),
                home: Some(home.path().to_path_buf()),
            },
            claude: ClaudeSearch {
                configured_claude: None,
                path_var: Some(path_var.clone()),
                home: Some(home.path().to_path_buf()),
                npm_global_dirs: Vec::new(),
                env: ClaudeEnv::from_process(),
                timeout: VERSION_TIMEOUT,
            },
            clang: ClangSearch {
                configured_clang: None,
                path_var: Some(path_var),
                system_dir: None,
                timeout: VERSION_TIMEOUT,
            },
        },
    );
    let first = environment_updates.recv_timeout(WAIT).unwrap();
    assert_eq!(first["claude"]["status"], "not_found");
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_record_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.assert_no_update();
    assert_eq!(fixture.jobs()[0].attempts, 0);

    // claude を導入して、再検出する。
    let fake = FakeClaude::place(path_dir.path());
    fake.write_beside("stdout", job_result(&ai_output()));
    let status = invoke(&fixture.window, LOCAL_URL, "redetect_tools", json!({})).unwrap();
    assert_eq!(status["claude"]["status"], "found");
    fixture.expect_update("record", "running");
    fixture.expect_update("analysis", "pending");
    let done = fixture.expect_update("record", "done");
    assert_eq!(done["attempts"], 0);
    assert_eq!(fixture.record_names(), [format!("{RECORD_ID}.md")]);
}

/// AI の出力が検証に通らないときは、記録ジョブが `invalid_output` で失敗し（再実行を待つ）、`records/`・`analysis/` の
/// ファイルは変わらず、分析ジョブも登録されない。
#[test]
fn an_invalid_output_fails_the_job_and_changes_no_files() {
    let fake = FakeClaude::new();
    // 必須のセクション「次の学習への示唆」が無い。
    let output = ai_output().replace("## 次の学習への示唆\n\n示唆\n", "");
    fake.write_beside("stdout", job_result(&output));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.write_attempt(rust_attempt(SESSION));
    let memo = "手で書いたメモ\n";
    write(
        fixture.data.path(),
        "records/2026-10-30_ch01-01_01.md",
        memo,
    );
    let analysis = "---\n分析\n---\n";
    write(fixture.data.path(), "analysis/analysis.md", analysis);
    fixture.start_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let failed = fixture.expect_update("record", "pending");
    assert_eq!(failed["attempts"], 1);
    assert!(is_rfc3339(&failed["next_attempt_at"]));
    assert_eq!(failed["last_error"]["category"], "invalid_output");
    let detail = failed["last_error"]["detail"].as_str().unwrap();
    assert!(detail.contains("次の学習への示唆"), "{detail}");
    fixture.assert_no_update();

    assert_eq!(fixture.record_names(), ["2026-10-30_ch01-01_01.md"]);
    assert_eq!(
        fs::read_to_string(fixture.records_dir().join("2026-10-30_ch01-01_01.md")).unwrap(),
        memo
    );
    let analysis_entries: Vec<_> = fs::read_dir(fixture.data.path().join("analysis"))
        .unwrap()
        .collect();
    assert_eq!(analysis_entries.len(), 1);
    assert_eq!(
        fs::read_to_string(fixture.data.path().join("analysis/analysis.md")).unwrap(),
        analysis
    );
    assert!(
        fixture
            .jobs()
            .iter()
            .all(|job| job.job_type == JobType::Record)
    );
}

/// 試行ログが無いか読めないときは、`claude` を呼ばずに、`other` で失敗する。
#[test]
fn a_missing_attempt_log_fails_the_job_as_other() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.start_jobs();
    let job = register_job(
        fixture.handle(),
        NewJob::Record {
            session_id: "20261031T120000_ch01-01",
        },
    )
    .unwrap()
    .job;
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let failed = fixture.expect_update("record", "pending");
    assert_eq!(failed["job_id"], job.job_id);
    assert_eq!(failed["last_error"]["category"], "other");
    assert!(fake.calls().is_empty());
    assert!(!fixture.records_dir().exists());
    let stored = fixture.jobs();
    assert_eq!(
        stored[0].last_error.as_ref().unwrap().category,
        FailureCategory::Other
    );
}

/// 再実行のときに、同じ試行セッションの学習記録が既にあれば（前の実行が保存した後に止まった）、`claude` を呼ばずに、
/// その学習記録を使う。分析ジョブは、その学習記録のものが無いときだけ登録する。
#[test]
fn a_rerun_uses_the_record_already_saved_for_the_session() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    // 学習記録を保存したが、分析ジョブを登録する前に止まったセッション。
    let first = "20261031T130000_ch01-01";
    let mut attempt = rust_attempt(first);
    attempt["ended_at"] = json!("2026-10-31T13:11:00+09:00");
    fixture.write_attempt(attempt);
    write(
        fixture.data.path(),
        "records/2026-10-31_ch01-01_01.md",
        &record_file("2026-10-31_ch01-01_01", first),
    );
    // 学習記録を保存し、分析ジョブも登録したが、記録ジョブを done にする前に止まったセッション。
    let second = "20261031T140000_ch01-01";
    let mut attempt = rust_attempt(second);
    attempt["ended_at"] = json!("2026-10-31T14:11:00+09:00");
    fixture.write_attempt(attempt);
    write(
        fixture.data.path(),
        "records/2026-10-31_ch01-01_02.md",
        &record_file("2026-10-31_ch01-01_02", second),
    );
    let now = chrono::DateTime::parse_from_rfc3339("2026-10-31T14:12:00+09:00").unwrap();
    let data_dir = fixture.data_dir();
    data_dir.register_record_job(first, now).unwrap();
    data_dir.register_record_job(second, now).unwrap();
    data_dir
        .register_analysis_job("2026-10-31_ch01-01_02", now)
        .unwrap();
    fixture.start_record_jobs();

    fixture.expect_update("record", "running");
    let analysis = fixture.expect_update("analysis", "pending");
    assert_eq!(analysis["record_id"], "2026-10-31_ch01-01_01");
    fixture.expect_update("record", "done");
    fixture.expect_update("record", "running");
    fixture.expect_update("record", "done");
    fixture.assert_no_update();

    assert!(fake.calls().is_empty());
    assert_eq!(
        fixture.record_names(),
        ["2026-10-31_ch01-01_01.md", "2026-10-31_ch01-01_02.md"]
    );
    let mut analysis_records: Vec<String> = fixture
        .jobs()
        .into_iter()
        .filter(|job| job.job_type == JobType::Analysis)
        .filter_map(|job| job.record_id)
        .collect();
    analysis_records.sort();
    assert_eq!(
        analysis_records,
        ["2026-10-31_ch01-01_01", "2026-10-31_ch01-01_02"]
    );
}

/// 記録ジョブの `claude` の呼び出しが終わらない間にも、質疑応答の回答が返ってくる（質疑応答はジョブキューを通さない）。
#[test]
fn a_chat_is_answered_while_the_record_job_is_running() {
    let fake = FakeClaude::new();
    // 1 回目（記録ジョブ）は、終わらない。2 回目（質疑応答）は、すぐに答える。
    fake.set_hang_for_call(1);
    fake.set_stdout_for_call(2, &job_result("ムーブは、値の持ち主が移ることです。"));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.app.manage(Chats::default());
    let (sender, finished) = mpsc::channel();
    fixture.app.listen(CHAT_FINISHED, move |event| {
        let payload: Value = serde_json::from_str(event.payload()).unwrap();
        let _ = sender.send(payload);
    });
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    // 記録ジョブの claude が、指示文を受け取るまで待つ。
    let deadline = Instant::now() + Duration::from_secs(10);
    while !fake
        .calls()
        .first()
        .is_some_and(|call| call.stdin.is_some())
    {
        assert!(
            Instant::now() < deadline,
            "記録ジョブの claude が起動しない"
        );
        thread::sleep(Duration::from_millis(20));
    }

    invoke(
        &fixture.window,
        LOCAL_URL,
        "send_chat",
        json!({
            "request_id": "r1", "lesson_id": RUST, "context": "video", "sentence_id": "m1",
            "question": "ムーブとは？", "history": [], "retry": false
        }),
    )
    .unwrap();
    let answer = finished
        .recv_timeout(WAIT)
        .expect("chat_finished が届かない");
    assert_eq!(answer["request_id"], "r1");
    assert_eq!(answer["status"], "completed", "{answer}");
    // 回答が返った時点で、記録ジョブはまだ実行中。
    assert_eq!(fixture.jobs()[0].status, JobStatus::Running);
    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    assert!(
        calls[1]
            .args
            .windows(2)
            .any(|pair| pair == ["--model", "sonnet"])
    );

    // 後始末: 記録ジョブの claude を止める。
    fixture
        .app
        .state::<JobExecutor>()
        .stop_running_job(StopDisposition::Discard);
    assert!(!fixture.records_dir().exists());
}

/// 教材に無いレッスン（教材の更新で消えたレッスン）の、正解したが終わっていない試行セッションは、記録ジョブを登録せずに
/// 終える（ADR 0304）。
#[test]
fn a_session_of_a_lesson_not_in_the_content_ends_without_a_record_job() {
    let fixture = Fixture::bare();
    let mut attempt = rust_attempt("20261031T130000_ch09-09");
    attempt["lesson_id"] = json!("ch09-09");
    fixture.write_attempt(attempt);

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.errors.is_empty(), "{:?}", ended.errors);
    assert_eq!(ended.ended, ["20261031T130000_ch09-09"]);
    assert!(is_rfc3339(
        &fixture.attempt("20261031T130000_ch09-09")["ended_at"]
    ));
    assert!(fixture.jobs().is_empty());
    fixture.assert_no_update();
}

/// 教材を読めず、レッスンが教材にあるかを決められないときは、セッションを終えずに残す（次の機会にやり直す）。
#[test]
fn a_session_is_not_ended_when_the_content_cannot_be_read() {
    let fixture = Fixture::bare();
    fixture.write_attempt(rust_attempt(SESSION));
    write(fixture._content.path(), "chapters.json", "壊れた JSON");

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.ended.is_empty());
    assert_eq!(ended.errors.len(), 1, "{:?}", ended.errors);
    assert_eq!(fixture.attempt(SESSION)["ended_at"], Value::Null);
    assert!(fixture.jobs().is_empty());
    fixture.assert_no_update();
}

// ---- 生成問題の試行セッション（spec/exercise-generation/list-and-exercise.md、ADR 0313） ----

/// 生成問題の `generation_id` と、そのレッスン ID・タイトル。
const GENERATION_ID: &str = "20261101T090000";
const GENERATED_LESSON: &str = "gen-20261101T090000";
const GENERATED_TITLE: &str = "生成した在庫の集計";
/// 生成問題の、正解したが終わっていない試行セッション。
const GENERATED_SESSION: &str = "20261101T100000_gen-20261101T090000";
/// その学習記録の `record_id`。
const GENERATED_RECORD_ID: &str = "2026-11-01_gen-20261101T090000_01";

/// 学習者データに、`ready` の生成問題 `generation_id`（難易度 `difficulty`、主要素 `own.move`、副要素 `fn.basic`）を書く
/// （spec/exercise-generation/storage.md）。
fn add_generated(data: &Path, generation_id: &str, difficulty: u64) {
    let dir = format!("generated/{generation_id}");
    write_json(
        data,
        &format!("{dir}/meta.json"),
        json!({
            "schema_version": 1,
            "generation_id": generation_id,
            "status": "ready",
            "settings": { "focus_weak": false, "elements": ["own.move"], "difficulty": difficulty, "message": "" },
            "created_at": "2026-11-01T09:00:00+09:00",
            "ready_at": "2026-11-01T09:02:00+09:00",
            "title": GENERATED_TITLE,
            "summary": "概要",
            "error": null,
            "completion_count": 1,
            "last_completed_at": "2026-11-01T10:10:00+09:00",
            "last_passed_session_id": format!("20261101T100000_gen-{generation_id}"),
        }),
    );
    write_json(
        data,
        &format!("{dir}/lesson.json"),
        json!({
            "id": format!("gen-{generation_id}"), "kind": "generated", "title": GENERATED_TITLE,
            "summary": "概要", "primary_elements": ["own.move"], "secondary_elements": ["fn.basic"],
            "exercise": {
                "layout": "bin", "judge": { "mode": "stdout", "target": "src/main.rs" },
                "dependencies": [], "readonly_files": [], "case_labels": {}
            }
        }),
    );
    let exercise = format!("{dir}/exercise");
    write(
        data,
        &format!("{exercise}/problem.md"),
        "# 問題\n\nGENERATED_PROBLEM_MARKER\n",
    );
    write(data, &format!("{exercise}/explanation.md"), "# 解説\n");
    write(
        data,
        &format!("{exercise}/solution/src/main.rs"),
        "fn main() {\n    GENERATED_SOLUTION_MARKER();\n}\n",
    );
    write(
        data,
        &format!("{exercise}/starter/src/main.rs"),
        "fn main() {\n}\n",
    );
    write_json(
        data,
        &format!("{exercise}/cases.json"),
        json!([{ "name": "GENERATED_CASE_MARKER", "stdin": "", "expected_stdout": "3\n" }]),
    );
}

/// 生成問題 `generation_id` の、正解したが終わっていない試行セッション（難易度 `difficulty`）。11/1 の 10:00 に始め、
/// 10:10 に正解の提出。
fn generated_attempt(generation_id: &str, difficulty: u64) -> Value {
    let lesson_id = format!("gen-{generation_id}");
    json!({
        "schema_version": 1,
        "session_id": format!("20261101T100000_{lesson_id}"),
        "lesson_id": lesson_id,
        "kind": "generated",
        "difficulty": difficulty,
        "started_at": "2026-11-01T10:00:00+09:00",
        "passed_at": "2026-11-01T10:10:00+09:00",
        "ended_at": null,
        "events": [
            { "type": "submit", "at": "2026-11-01T10:10:00+09:00",
              "files": { "src/main.rs": "fn main() { println!(\"3\"); }\n" },
              "result": { "status": "passed", "error_codes": [], "passed": 1, "total": 1,
                          "failed_cases": [], "stderr": "" } }
        ]
    })
}

/// 生成問題の記録セッションの AI の出力。躓きは無い。アプリ管理フィールドには、試行ログと違う値（`kind: lesson`、
/// 難易度 1）を書く。
fn generated_ai_output() -> String {
    format!(
        "---
schema_version: 1
record_id: \"AI_RECORD_ID\"
session_id: \"AI_SESSION\"
lesson_id: \"AI_LESSON\"
kind: lesson
title: \"AI が書いたタイトル\"
difficulty: 1
elements:
  primary: [fn.basic]
  secondary: []
started_at: \"2000-01-01T00:00:00+09:00\"
completed_at: \"2000-01-01T00:00:00+09:00\"
active_minutes: 999
run_count: 99
submit_count: 99
first_submit_passed: false
error_codes: [E9999]
questions_asked: 99
outcome: smooth
stumbles: []
smooth_elements: [own.move, fn.basic]
---
{BODY}"
    )
}

/// 生成問題（難易度 `difficulty`）に正解して「生成問題一覧へ」を押す（`end_session`）。その前に、`own.move` を主要素に
/// 躓きなく解いたレッスンの学習記録を 2 件置いておく。記録ジョブと分析ジョブが終わるまで待ち、保存した学習記録と、
/// 分析ファイルの `own.move` の `base_level` を返す。記録ジョブの `target_title` と、記録セッションの入力も確かめる。
fn end_a_generated_session(difficulty: u64) -> (progrust_lib::records::Record, u8) {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&generated_ai_output()));
    fake.set_stdout_for_call(2, &job_result(&analysis_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    // 学習記録の難易度は、試行ログの難易度にする（meta.json の生成設定の難易度ではない）。見分けられるように、
    // meta.json には違う値を書く。
    add_generated(fixture.data.path(), GENERATION_ID, 1);
    fixture.write_attempt(generated_attempt(GENERATION_ID, difficulty));
    for (record_id, session_id) in [
        ("2026-10-30_ch01-01_01", "20261030T130000_ch01-01"),
        ("2026-10-31_ch01-01_01", SESSION),
    ] {
        write(
            fixture.data.path(),
            &format!("records/{record_id}.md"),
            &record_file(record_id, session_id),
        );
    }
    write_json(
        fixture.data.path(),
        &format!("drafts/{GENERATED_LESSON}.json"),
        json!({
            "schema_version": 1, "lesson_id": GENERATED_LESSON,
            "updated_at": "2026-11-01T10:09:00+09:00",
            "files": { "src/main.rs": "// 下書き" }
        }),
    );
    fixture.start_jobs();

    assert_eq!(fixture.end_session(GENERATED_LESSON).unwrap(), Value::Null);
    // 記録ジョブが登録され、対象の表示名は生成問題のタイトル。
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], GENERATED_SESSION);
    assert_eq!(registered["target_title"], GENERATED_TITLE);
    assert!(is_rfc3339(&fixture.attempt(GENERATED_SESSION)["ended_at"]));
    // 下書きは消える。
    assert!(
        !fixture
            .data
            .path()
            .join(format!("drafts/{GENERATED_LESSON}.json"))
            .exists()
    );

    let running = fixture.expect_update("record", "running");
    assert_eq!(running["target_title"], GENERATED_TITLE);
    let analysis = fixture.expect_update("analysis", "pending");
    assert_eq!(analysis["record_id"], GENERATED_RECORD_ID);
    fixture.expect_update("record", "done");
    let analysis_running = fixture.expect_update("analysis", "running");
    assert_eq!(analysis_running["target_title"], GENERATED_TITLE);
    fixture.expect_update("analysis", "done");

    // 記録セッションの入力には、生成問題の問題文・模範解答・テストケースが入る。
    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    let stdin = calls[0].stdin.as_deref().unwrap();
    let difficulty_line = format!("difficulty: {difficulty}");
    for part in [
        "GENERATED_PROBLEM_MARKER",
        "GENERATED_SOLUTION_MARKER",
        "GENERATED_CASE_MARKER",
        "kind: \"generated\"",
        difficulty_line.as_str(),
    ] {
        assert!(stdin.contains(part), "記録セッションの入力に {part} が無い");
    }

    let text = fs::read_to_string(
        fixture
            .records_dir()
            .join(format!("{GENERATED_RECORD_ID}.md")),
    )
    .unwrap();
    let elements = ContentDir::new(fixture._content.path()).elements().unwrap();
    let record = parse_record(&text, &elements).unwrap();
    let saved = fs::read_to_string(fixture.data.path().join("analysis/analysis.md")).unwrap();
    let analysis = parse_analysis(&saved).unwrap();
    assert_eq!(analysis.app.based_on_records, 3);
    assert_eq!(
        analysis.app.last_record_id.as_deref(),
        Some(GENERATED_RECORD_ID)
    );
    (record, analysis.elements["own.move"].base_level)
}

/// 生成問題に正解して「生成問題一覧へ」を押すと、記録ジョブが登録され（対象の表示名は生成問題のタイトル）、記録ジョブが
/// `kind: generated` と試行ログの難易度を持つ学習記録を作る。レッスンの情報は `generated/{generation_id}/` から読む。
/// 難易度 4 の生成問題の主要素の記録は、分析で高負荷の記録として扱われる（直近 3 件が躓きなしで `base_level` が 4）。
#[test]
fn ending_a_passed_generated_session_saves_a_generated_record_that_counts_as_high_load() {
    let (record, own_move_base_level) = end_a_generated_session(4);

    // アプリ管理フィールドは、AI が違う値を出力しても、試行ログと生成問題の lesson.json から計算した値。
    let app = &record.app;
    assert_eq!(app.record_id, GENERATED_RECORD_ID);
    assert_eq!(app.session_id, GENERATED_SESSION);
    assert_eq!(app.lesson_id, GENERATED_LESSON);
    assert_eq!(app.kind.as_str(), "generated");
    assert_eq!(app.difficulty, Some(4));
    assert_eq!(app.title, GENERATED_TITLE);
    assert_eq!(app.primary_elements, ["own.move"]);
    assert_eq!(app.secondary_elements, ["fn.basic"]);
    assert_eq!(app.started_at, "2026-11-01T10:00:00+09:00");
    assert_eq!(app.completed_at, "2026-11-01T10:10:00+09:00");
    assert_eq!((app.run_count, app.submit_count), (0, 1));
    assert!(app.first_submit_passed);
    assert_eq!(record.ai.outcome.as_str(), "smooth");
    assert_eq!(record.body, BODY);

    assert_eq!(own_move_base_level, 4);
}

/// 難易度 3 の生成問題の記録は、高負荷の記録にならない（直近 3 件が躓きなしでも `base_level` は 3）。
#[test]
fn a_generated_record_below_difficulty_4_is_not_high_load() {
    let (record, own_move_base_level) = end_a_generated_session(3);
    assert_eq!(record.app.kind.as_str(), "generated");
    assert_eq!(record.app.difficulty, Some(3));
    assert_eq!(own_move_base_level, 3);
}

/// 起動時の救済で、生成問題の正解したが終わっていない試行セッションには記録ジョブを登録して終える。削除した生成問題
/// （`generated/{generation_id}/` が無い）の試行セッションは、教材に無いレッスンと同じく、記録ジョブを登録せずに
/// 終える（ADR 0313）。
#[test]
fn a_passed_session_of_a_deleted_generated_problem_ends_without_a_record_job() {
    let fixture = Fixture::bare();
    add_generated(fixture.data.path(), GENERATION_ID, 2);
    fixture.write_attempt(generated_attempt(GENERATION_ID, 2));
    let deleted_session = "20261101T100000_gen-20261101T080000";
    fixture.write_attempt(generated_attempt("20261101T080000", 2));

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.errors.is_empty(), "{:?}", ended.errors);
    let mut ended_ids = ended.ended.clone();
    ended_ids.sort();
    assert_eq!(ended_ids, [deleted_session, GENERATED_SESSION]);
    assert!(is_rfc3339(&fixture.attempt(deleted_session)["ended_at"]));
    assert!(is_rfc3339(&fixture.attempt(GENERATED_SESSION)["ended_at"]));

    // 記録ジョブは、削除していない生成問題の試行セッションの 1 件だけ。
    let registered = fixture.expect_update("record", "pending");
    assert_eq!(registered["session_id"], GENERATED_SESSION);
    assert_eq!(registered["target_title"], GENERATED_TITLE);
    let jobs = fixture.jobs();
    assert_eq!(jobs.len(), 1, "{jobs:?}");
    assert_eq!(
        (jobs[0].job_type, jobs[0].session_id.as_deref()),
        (JobType::Record, Some(GENERATED_SESSION))
    );
    fixture.assert_no_update();
}

/// 生成問題の `meta.json` をファイルとして読めないときは、記録ジョブを登録するかを決められないので、セッションを終えずに
/// 残す（次の機会にやり直す）。
#[test]
fn a_generated_session_is_not_ended_when_its_meta_cannot_be_read() {
    let fixture = Fixture::bare();
    fixture.write_attempt(generated_attempt(GENERATION_ID, 2));
    // meta.json を読めないようにする（同じ名前のディレクトリを置く）。
    fs::create_dir_all(
        fixture
            .data
            .path()
            .join(format!("generated/{GENERATION_ID}/meta.json")),
    )
    .unwrap();

    let ended = end_all_passed_sessions_of_app(fixture.handle());
    assert!(ended.ended.is_empty());
    assert_eq!(ended.errors.len(), 1, "{:?}", ended.errors);
    assert_eq!(fixture.attempt(GENERATED_SESSION)["ended_at"], Value::Null);
    assert!(fixture.jobs().is_empty());
    fixture.assert_no_update();
}

fn is_alive(pid: i32) -> bool {
    // SAFETY: シグナル 0 は送らずに、プロセスがあるかだけを調べる。
    unsafe { libc::kill(pid, 0) == 0 }
}

/// 偽の `claude` の `number` 回目の呼び出しの pid。指示文を受け取るまで待つ。
fn wait_for_claude(fake: &FakeClaude, number: usize) -> i32 {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !fake
        .calls()
        .get(number - 1)
        .is_some_and(|call| call.stdin.is_some())
    {
        assert!(Instant::now() < deadline, "claude が起動しない");
        thread::sleep(Duration::from_millis(20));
    }
    fs::read_to_string(fake.call_dir(number).join("pid"))
        .unwrap()
        .parse()
        .unwrap()
}

/// 記録ジョブの実行中に `reset_analysis` しても、記録ジョブは止めない（spec/screens/settings-screen.md
/// 「リセット操作」）。分析ファイルは、テンプレートに戻る。
#[test]
fn reset_analysis_does_not_stop_a_running_record_job() {
    let fake = FakeClaude::new();
    fake.set_hang_for_call(1);
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_record_jobs();
    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let pid = wait_for_claude(&fake, 1);

    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_analysis", json!({})),
        Ok(Value::Null)
    );
    assert!(is_alive(pid), "記録ジョブの claude は止めない");
    assert_eq!(fixture.jobs()[0].status, JobStatus::Running);
    fixture.assert_no_update();
    let analysis = fs::read_to_string(fixture.data.path().join("analysis/analysis.md")).unwrap();
    assert_eq!(parse_analysis(&analysis).unwrap().app.based_on_records, 0);
    assert_eq!(fake.calls().len(), 1);

    // 後始末: 記録ジョブの claude を止める。
    fixture
        .app
        .state::<JobExecutor>()
        .stop_running_job(StopDisposition::Discard);
}

/// 記録ジョブの実行中に `reset_all` すると、`claude` が止まってから戻り、そのジョブの出力（学習記録）は保存されない。
/// ジョブは、待っていたジョブとともに捨てられ、`job_updated` も届かない。その後も、ジョブを実行する仕組みは、ジョブの無い `jobs.json` から
/// 続ける（同じ試行セッションの記録ジョブを、また登録して実行できる）。
#[test]
fn reset_all_stops_the_running_job_and_saves_nothing() {
    let fake = FakeClaude::new();
    fake.set_hang_for_call(1);
    fake.set_stdout_for_call(2, &job_result(&ai_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.write_attempt(rust_attempt(SESSION));
    fixture.start_record_jobs();
    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let pid = wait_for_claude(&fake, 1);
    // 待っているジョブ。リセットの最中に始まれば、running の job_updated が届く。
    register_job(
        fixture.handle(),
        NewJob::Record {
            session_id: "20261031T140000_ch01-01",
        },
    )
    .unwrap();
    fixture.expect_update("record", "pending");

    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_all", json!({})),
        Ok(Value::Null)
    );
    assert!(!is_alive(pid), "claude が終わってから戻る");
    // 実行中のジョブも、待っていたジョブも、捨てられて始まらない。
    fixture.assert_no_update();
    assert_eq!(fake.calls().len(), 1);
    assert!(!fixture.data.path().join("jobs.json").exists());
    assert!(!fixture.records_dir().exists());
    assert!(!fixture.data.path().join("attempts").exists());

    // リセットの後も、ジョブを実行する仕組みは動き続け、空の jobs.json から続ける。
    fixture.write_attempt(rust_attempt(SESSION));
    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    // 同じ試行セッションの記録ジョブは、jobs.json にあれば登録されない（pending が届くのは、無くなったから）。
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let deadline = Instant::now() + WAIT;
    loop {
        let job = fixture
            .updates
            .recv_timeout(deadline.saturating_duration_since(Instant::now()))
            .expect("記録ジョブが終わらない");
        if job["type"] == "record" {
            assert_eq!(job["status"], "done", "{job}");
            break;
        }
    }
    assert_eq!(fixture.record_names(), [format!("{RECORD_ID}.md")]);
    assert_eq!(fake.calls().len(), 2);
}

// ---- アプリのログ（spec/non-functional/logging.md） ----

/// 目印を入れた、正解したが終わっていない Rust のレッスンの試行ログ。学習者のコード（実行・提出のファイル）、
/// 標準入力、コンパイラの出力、質問に目印を入れる。
fn marked_attempt(session_id: &str) -> Value {
    let mut attempt = rust_attempt(session_id);
    let events = &mut attempt["events"];
    events[0]["files"]["src/main.rs"] = json!("fn main() { let s = LEARNER_CODE_MARKER; }\n");
    events[0]["result"]["stdin"] = json!("STDIN_MARKER");
    events[0]["result"]["stderr"] = json!("error[E0382]: DIAGNOSTIC_MARKER");
    events[1]["question"] = json!("QUESTION_MARKER とは？");
    events[2]["files"]["src/main.rs"] = json!("fn main() { println!(\"SUBMIT_CODE_MARKER\"); }\n");
    attempt
}

/// 学習者のコード・質問・AI の出力の目印が、ログのファイルに無いことを確かめる。
fn assert_no_markers(logs: &Path) {
    let text = app_log::text(logs);
    for marker in [
        "LEARNER_CODE_MARKER",
        "STDIN_MARKER",
        "DIAGNOSTIC_MARKER",
        "QUESTION_MARKER",
        "SUBMIT_CODE_MARKER",
        "BODY_MARKER",
        "PROBLEM_MARKER",
    ] {
        assert!(!text.contains(marker), "{marker} がログにある:\n{text}");
    }
}

/// `assistant` の行の `error` が `error` の、エラーで終わるジョブの呼び出しの出力（spec/claude-integration/errors.md）。
/// `message` は `result` の文。分類コードにない `error` では、分類は「その他」になり、`message` が詳細になる。
fn job_error(error: &str, message: &str) -> String {
    [
        json!({ "type": "system", "subtype": "init" }),
        json!({ "type": "assistant", "error": error, "message": { "content": [] } }),
        json!({ "type": "result", "subtype": "success", "is_error": true, "result": message }),
    ]
    .iter()
    .map(|line| format!("{line}\n"))
    .collect()
}

/// 記録ジョブを実行すると、開始と終了の行が、ジョブの種類・ID・対象とともに `jobs` の領域に書かれる。学習者のコード、
/// 質問、AI の出力（学習記録の本文）は書かれない。
#[test]
fn a_record_job_logs_its_start_and_end_without_code_questions_or_ai_output() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&ai_output()));
    let fixture = Fixture::with_claude(Some(fake.path()));
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    fixture.write_attempt(marked_attempt(SESSION));
    fixture.start_record_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    let job_id = fixture.expect_update("record", "pending")["job_id"]
        .as_str()
        .unwrap()
        .to_string();
    fixture.expect_update("record", "running");
    fixture.expect_update("analysis", "pending");
    fixture.expect_update("record", "done");

    let target = format!("job_id: {job_id}, session_id: {SESSION}, lesson_id: {RUST}");
    assert_eq!(
        app_log::lines_of(&logs, "jobs"),
        [
            format!("INFO jobs record ジョブを開始した（{target}）"),
            format!("INFO jobs record ジョブが終わった（結果: done, {target}）"),
        ]
    );
    assert_eq!(app_log::lines_of(&logs, "claude"), Vec::<String>::new());
    assert_no_markers(&logs);
}

/// AI 呼び出しがエラーになると、`claude` の領域に呼び出しの種類（ジョブの種類）と分類・詳細（`result` の文と標準
/// エラー出力の先頭）が、`jobs` の領域に再実行を待つことと分類・詳細が書かれる。
#[test]
fn a_failed_ai_call_of_a_record_job_is_logged_with_the_category_and_detail() {
    let fake = FakeClaude::new();
    fake.write_beside(
        "stdout",
        job_error("server_error", "API Error: 500 SERVER_DOWN"),
    );
    fake.write_beside("stderr", "STDERR_HEAD\n");
    fake.write_beside("exit-code", "1");
    let fixture = Fixture::with_claude(Some(fake.path()));
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    fixture.write_attempt(marked_attempt(SESSION));
    fixture.start_record_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    let job_id = fixture.expect_update("record", "pending")["job_id"]
        .as_str()
        .unwrap()
        .to_string();
    fixture.expect_update("record", "running");
    let waiting = fixture.expect_update("record", "pending");
    assert_eq!(waiting["attempts"], 1);
    assert_eq!(waiting["last_error"]["category"], "other");

    let target = format!("job_id: {job_id}, session_id: {SESSION}, lesson_id: {RUST}");
    let error = "分類: other, 詳細: API Error: 500 SERVER_DOWN\\n\\n標準エラー出力:\\nSTDERR_HEAD";
    assert_eq!(
        app_log::lines_of(&logs, "claude"),
        [format!(
            "ERROR claude record ジョブの AI 呼び出しがエラーになった（{target}）: {error}"
        )]
    );
    assert_eq!(
        app_log::lines_of(&logs, "jobs"),
        [
            format!("INFO jobs record ジョブを開始した（{target}）"),
            format!(
                "WARN jobs record ジョブが失敗した。再実行を待つ（{target}, attempts: 1, next_attempt_at: {}）: {error}",
                waiting["next_attempt_at"].as_str().unwrap()
            ),
        ]
    );
    assert_no_markers(&logs);
}

/// 再実行を使い切ったジョブが失敗すると、`failed` になったことが、分類・詳細とともに `jobs` の領域に `ERROR` で
/// 書かれる。
#[test]
fn a_record_job_that_becomes_failed_is_logged_as_failed() {
    let fake = FakeClaude::new();
    fake.write_beside(
        "stdout",
        job_error("authentication_failed", "Not logged in"),
    );
    fake.write_beside("exit-code", "1");
    let fixture = Fixture::with_claude(Some(fake.path()));
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    fixture.write_attempt(marked_attempt(SESSION));
    let job_id = "job_20261031T131000_001";
    // 3 回目の再実行を待つ記録ジョブ（これが失敗すると failed になる）。
    write_json(
        fixture.data.path(),
        "jobs.json",
        json!({
            "schema_version": 1,
            "jobs": [{
                "job_id": job_id, "type": "record", "session_id": SESSION, "record_id": null,
                "generation_id": null, "status": "pending", "attempts": 3, "next_attempt_at": null,
                "last_error": { "category": "other", "detail": "前の失敗" },
                "created_at": "2026-10-31T13:10:00+09:00", "updated_at": "2026-10-31T13:20:00+09:00"
            }]
        }),
    );
    fixture.start_record_jobs();

    fixture.expect_update("record", "running");
    let failed = fixture.expect_update("record", "failed");
    assert_eq!(failed["attempts"], 4);

    let target = format!("job_id: {job_id}, session_id: {SESSION}, lesson_id: {RUST}");
    assert_eq!(
        app_log::lines_of(&logs, "jobs"),
        [
            format!("INFO jobs record ジョブを開始した（{target}）"),
            format!(
                "ERROR jobs record ジョブが失敗し、failed になった（{target}, attempts: 4）: 分類: not_logged_in"
            ),
        ]
    );
    assert_eq!(
        app_log::lines_of(&logs, "claude"),
        [format!(
            "ERROR claude record ジョブの AI 呼び出しがエラーになった（{target}）: 分類: not_logged_in"
        )]
    );
    assert_no_markers(&logs);
}

/// AI の出力が検証に通らないと、検証に通らなかった理由が `claude` と `jobs` の領域に書かれ、AI の出力の本文
/// （目印を入れた学習記録の本文）は書かれない。
#[test]
fn an_invalid_output_logs_only_the_reason() {
    let fake = FakeClaude::new();
    // 必須のセクション「次の学習への示唆」が無い。本文には、目印（BODY_MARKER と AI_OUTPUT_MARKER）がある。
    let output = ai_output()
        .replace("## 次の学習への示唆\n\n示唆\n", "")
        .replace("\n\n躓き\n", "\n\nAI_OUTPUT_MARKER\n");
    fake.write_beside("stdout", job_result(&output));
    let fixture = Fixture::with_claude(Some(fake.path()));
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    fixture.write_attempt(marked_attempt(SESSION));
    fixture.start_record_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    let job_id = fixture.expect_update("record", "pending")["job_id"]
        .as_str()
        .unwrap()
        .to_string();
    fixture.expect_update("record", "running");
    let waiting = fixture.expect_update("record", "pending");
    let reason = "本文に必須のセクション 「## 次の学習への示唆」 がありません。";
    assert_eq!(waiting["last_error"]["detail"], reason);

    let target = format!("job_id: {job_id}, session_id: {SESSION}, lesson_id: {RUST}");
    let error = format!("分類: invalid_output, 詳細: {reason}");
    assert_eq!(
        app_log::lines_of(&logs, "claude"),
        [format!(
            "ERROR claude record ジョブの AI の出力が検証に通らなかった（{target}）: {error}"
        )]
    );
    assert_eq!(
        app_log::lines_of(&logs, "jobs")[1],
        format!(
            "WARN jobs record ジョブが失敗した。再実行を待つ（{target}, attempts: 1, next_attempt_at: {}）: {error}",
            waiting["next_attempt_at"].as_str().unwrap()
        )
    );
    assert!(!app_log::text(&logs).contains("AI_OUTPUT_MARKER"));
    assert_no_markers(&logs);
}

/// AI が要素マスタに無い要素 ID を書いたときも、ログに書く理由は 1 行目（どの検証で外れたか）だけで、AI が書いた値
/// （目印を入れた `stumbles[].element`）は書かれない。値は `last_error` の詳細の 2 行目からに入る。
#[test]
fn an_unknown_element_written_by_the_ai_is_not_logged() {
    let fake = FakeClaude::new();
    let output = ai_output().replace(
        "  - element: own.move",
        "  - element: \"ELEMENT_MARKER fn main() {}\"",
    );
    fake.write_beside("stdout", job_result(&output));
    let fixture = Fixture::with_claude(Some(fake.path()));
    let logs = app_log::start(fixture.handle(), fixture.data.path());
    fixture.write_attempt(marked_attempt(SESSION));
    fixture.start_record_jobs();

    assert_eq!(fixture.end_session(RUST).unwrap(), Value::Null);
    fixture.expect_update("record", "pending");
    fixture.expect_update("record", "running");
    let waiting = fixture.expect_update("record", "pending");
    assert_eq!(waiting["last_error"]["category"], "invalid_output");
    let detail = waiting["last_error"]["detail"].as_str().unwrap();
    assert!(detail.contains("ELEMENT_MARKER"), "{detail}");

    let claude = app_log::lines_of(&logs, "claude");
    assert_eq!(claude.len(), 1, "{claude:?}");
    assert!(
        claude[0].contains("AI の出力が検証に通らなかった"),
        "{claude:?}"
    );
    let text = app_log::text(&logs);
    assert!(!text.contains("ELEMENT_MARKER"), "{text}");
    assert_no_markers(&logs);
}
