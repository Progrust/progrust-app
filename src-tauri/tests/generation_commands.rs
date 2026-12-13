//! コマンド `request_generation`・`list_generated`（spec/architecture/commands/generation.md）を、モックの実行環境と、
//! 一時ディレクトリに作った教材・学習者データで確かめる。ジョブの実行の仕組みは始めないので、登録した generate
//! ジョブは `pending` のまま残り、`claude` は呼ばれない。

mod common;

use std::{fs, path::Path, sync::mpsc, time::Duration};

use chrono::DateTime;
use common::{LOCAL_URL, app, invoke};
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment};
use progrust_lib::generation::{GenerationSettings, GenerationStatus};
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::{Job, JobStatus, JobType, JobsFile, SCHEMA_VERSION};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(30);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// 要素マスタにある要素。
const ELEMENTS: [&str; 6] = [
    "ownership.move",
    "ownership.clone",
    "borrow.shared",
    "borrow.mutable",
    "lifetime.basic",
    "struct.basic",
];

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 要素マスタだけの教材。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let elements: Vec<Value> = ELEMENTS
        .iter()
        .map(|id| json!({ "id": id, "chapter": "ch04", "name": id, "description": "" }))
        .collect();
    write(
        dir.path(),
        "elements.json",
        &Value::Array(elements).to_string(),
    );
    dir
}

/// 分析ファイル。`elements` は、YAML の `elements:` の中身（要素が無いときは ` {}`）。
fn analysis_file(elements: &str) -> String {
    format!(
        "---
schema_version: 1
updated_at: \"2026-10-31T10:00:00+09:00\"
based_on_records: 1
last_record_id: \"2026-10-31_ch04-04_01\"
last_job_id:
activity:
  total_records: 1
  total_active_minutes: 18
  last_4_weeks: [0, 0, 0, 1]
  last_studied: 2026-10-31
elements:{elements}
focus_recommendation: []
recommended_difficulty: 2
---

# 学習分析
"
    )
}

const ONE_ELEMENT: &str = "
  ownership.move:
    level: 2
    level_reason: \"\"
    base_level: 2
    provisional: false
    previous_level: null
    regressed: false
    trend: stable
    practice_count: 1
    stumble_count: 1
    last_practiced: 2026-10-31
    last_stumbled: 2026-10-31
    recurring_patterns: []
    review_due: false";

struct Fixture {
    _content: TempDir,
    data: TempDir,
    _app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// `claude` が見つかった（`claude_found` が `true`）か、見つからない環境を置いたアプリ。
    fn new(claude_found: bool) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: claude_found.then(|| ClaudeTool {
                path: Path::new("/usr/local/bin/claude").to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
        let (sender, updates) = mpsc::channel();
        app.listen(JOB_UPDATED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload["job"].clone());
        });
        Self {
            _content: content,
            data,
            _app: app,
            window,
            updates,
        }
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    fn request(&self, settings: Value) -> Result<Value, Value> {
        invoke(
            &self.window,
            LOCAL_URL,
            "request_generation",
            json!({ "settings": settings }),
        )
    }

    fn list(&self) -> Vec<Value> {
        invoke(&self.window, LOCAL_URL, "list_generated", json!({})).unwrap()["items"]
            .as_array()
            .unwrap()
            .clone()
    }

    /// `generated/` の中の名前。無いときは空。
    fn generated_entries(&self) -> Vec<String> {
        match fs::read_dir(self.data.path().join("generated")) {
            Ok(entries) => entries
                .map(|entry| entry.unwrap().file_name().into_string().unwrap())
                .collect(),
            Err(_) => Vec::new(),
        }
    }

    fn jobs(&self) -> Vec<Job> {
        self.data_dir().read_jobs().unwrap().jobs
    }

    fn write_jobs(&self, jobs: Vec<Job>) {
        self.data_dir()
            .write_json(
                "jobs.json",
                &JobsFile {
                    schema_version: SCHEMA_VERSION,
                    jobs,
                },
            )
            .unwrap();
    }

    /// 生成問題も generate ジョブも作られず、`job_updated` も届かないことを確かめる。
    fn assert_nothing_created(&self) {
        assert_eq!(self.generated_entries(), Vec::<String>::new());
        assert_eq!(self.jobs(), Vec::<Job>::new());
        if let Ok(job) = self.updates.recv_timeout(QUIET) {
            panic!("job_updated が届いた: {job}");
        }
    }
}

fn settings(focus_weak: bool, elements: &[&str], difficulty: i64, message: &str) -> Value {
    json!({
        "focus_weak": focus_weak, "elements": elements, "difficulty": difficulty, "message": message,
    })
}

fn code(result: Result<Value, Value>) -> String {
    let error = result.expect_err("失敗するはず");
    error["code"].as_str().unwrap().to_string()
}

/// 分析ファイルが無いときと、分析ファイルに要素が無いときは、「苦手分野を中心にする」をオンにした依頼が
/// `invalid_argument` になる。オフなら依頼できる。分析ファイルに要素があれば、オンでも依頼できる。
#[test]
fn focus_weak_cannot_be_on_without_elements_in_the_analysis_file() {
    let fixture = Fixture::new(true);
    let on = settings(true, &["ownership.move"], 2, "");
    assert_eq!(code(fixture.request(on.clone())), "invalid_argument");
    fixture.assert_nothing_created();

    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &analysis_file(" {}"),
    );
    assert_eq!(code(fixture.request(on.clone())), "invalid_argument");
    fixture.assert_nothing_created();

    // 解析できない分析ファイルも、要素が無いときと同じ。
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &analysis_file(ONE_ELEMENT).replace("based_on_records: 1", "based_on_records: 1: 2"),
    );
    assert_eq!(code(fixture.request(on.clone())), "invalid_argument");
    fixture.assert_nothing_created();

    let off = settings(false, &["ownership.move"], 2, "");
    assert!(fixture.request(off).is_ok());

    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &analysis_file(ONE_ELEMENT),
    );
    assert!(fixture.request(on).is_ok());
}

/// 要素が 6 件、要素マスタに無い要素、難易度 0・6、1,001 文字のメッセージ、形の違う設定の依頼は
/// `invalid_argument` になり、生成問題もジョブも作らない。
#[test]
fn settings_outside_the_conditions_are_invalid_arguments() {
    let fixture = Fixture::new(true);
    let invalid = [
        settings(false, &ELEMENTS, 2, ""),
        settings(false, &["ownership.move", "no.such.element"], 2, ""),
        settings(false, &[], 0, ""),
        settings(false, &[], 6, ""),
        settings(false, &[], 2, &"あ".repeat(1_001)),
        settings(false, &[], -1, ""),
        json!({ "focus_weak": false, "elements": [], "difficulty": 2 }),
        json!({ "focus_weak": false, "elements": [], "difficulty": 2, "message": "", "extra": 1 }),
    ];
    for settings in invalid {
        let error = fixture.request(settings.clone()).expect_err("失敗するはず");
        assert_eq!(error["code"], "invalid_argument", "{settings}");
        assert!(!error["message"].as_str().unwrap().is_empty());
    }
    fixture.assert_nothing_created();

    // 条件の境目（要素 5 件、難易度 1・5、1,000 文字）は依頼できる。
    for settings in [
        settings(false, &ELEMENTS[..5], 1, &"あ".repeat(1_000)),
        settings(false, &[], 5, ""),
    ] {
        assert!(fixture.request(settings.clone()).is_ok(), "{settings}");
    }
}

/// 依頼すると、`meta.json` が `generating` で作られ、generate ジョブが登録されて `job_updated` が送られる。
#[test]
fn a_request_creates_a_generating_problem_and_registers_a_generate_job() {
    let fixture = Fixture::new(true);
    let requested = fixture
        .request(settings(false, &["ownership.move"], 3, "短めに"))
        .unwrap();
    let generation_id = requested["generation_id"].as_str().unwrap().to_string();
    let job_id = requested["job_id"].as_str().unwrap().to_string();
    assert_eq!(
        requested.as_object().unwrap().keys().collect::<Vec<_>>(),
        ["generation_id", "job_id"]
    );

    let meta = fixture
        .data_dir()
        .read_generation_meta(&generation_id)
        .unwrap()
        .expect("meta.json が作られていない");
    assert_eq!(meta.status, GenerationStatus::Generating);
    assert_eq!(
        meta.settings,
        GenerationSettings {
            focus_weak: false,
            elements: vec!["ownership.move".into()],
            difficulty: 3,
            message: "短めに".into(),
        }
    );
    assert!(DateTime::parse_from_rfc3339(&meta.created_at).is_ok());

    let jobs = fixture.jobs();
    assert_eq!(jobs.len(), 1);
    assert_eq!(jobs[0].job_id, job_id);
    assert_eq!(jobs[0].job_type, JobType::Generate);
    assert_eq!(
        jobs[0].generation_id.as_deref(),
        Some(generation_id.as_str())
    );
    assert_eq!(jobs[0].status, JobStatus::Pending);

    let update = fixture
        .updates
        .recv_timeout(WAIT)
        .expect("job_updated が届かない");
    assert_eq!(update["job_id"], job_id.as_str());
    assert_eq!(update["type"], "generate");
    assert_eq!(update["status"], "pending");
    assert_eq!(update["generation_id"], generation_id.as_str());

    // 続けて依頼すると、別の生成問題と別のジョブになる（同じ秒なら `-2` が付く）。
    let second = fixture.request(settings(false, &[], 2, "")).unwrap();
    assert_ne!(second["generation_id"], requested["generation_id"]);
    assert_ne!(second["job_id"], requested["job_id"]);
    assert_eq!(fixture.jobs().len(), 2);
}

/// `claude` が見つからないときは `claude_unavailable` になり、`meta.json` もジョブも作られない。
#[test]
fn without_claude_the_request_fails_and_creates_nothing() {
    let fixture = Fixture::new(false);
    let error = fixture
        .request(settings(false, &["ownership.move"], 2, ""))
        .expect_err("失敗するはず");
    assert_eq!(error["code"], "claude_unavailable");
    fixture.assert_nothing_created();
}

/// 記録ジョブ 1 件。
fn record_job(job_id: &str, session_id: &str, status: JobStatus) -> Job {
    Job {
        job_id: job_id.into(),
        job_type: JobType::Record,
        session_id: Some(session_id.into()),
        record_id: None,
        generation_id: None,
        status,
        attempts: 0,
        next_attempt_at: None,
        last_error: None,
        created_at: "2026-10-31T15:00:00+09:00".into(),
        updated_at: "2026-10-31T15:00:00+09:00".into(),
    }
}

/// `list_generated` は新しい順に並び、記録ジョブが `pending`・`running` の生成問題だけ `recording` が `true` になる。
/// `ready` の生成問題には `lesson.json` の要素が入り、それ以外は `null`。
#[test]
fn list_generated_is_newest_first_and_marks_problems_being_recorded() {
    let fixture = Fixture::new(true);
    let data_dir = fixture.data_dir();
    let settings = GenerationSettings {
        focus_weak: false,
        elements: vec![],
        difficulty: 2,
        message: String::new(),
    };
    // 依頼した順は a, b, c, d, e（e が最も新しい）。
    let ids: Vec<String> = [
        "2026-10-31T10:00:00+09:00",
        "2026-10-31T11:00:00+09:00",
        "2026-10-31T12:00:00+09:00",
        "2026-10-31T13:00:00+09:00",
        "2026-10-31T14:00:00+09:00",
    ]
    .iter()
    .map(|at| {
        data_dir
            .create_generation(settings.clone(), DateTime::parse_from_rfc3339(at).unwrap())
            .unwrap()
            .generation_id
    })
    .collect();

    // a を ready にして、lesson.json を書く。
    let mut meta = data_dir.read_generation_meta(&ids[0]).unwrap().unwrap();
    meta.status = GenerationStatus::Ready;
    data_dir
        .write_json(format!("generated/{}/meta.json", ids[0]), &meta)
        .unwrap();
    write(
        fixture.data.path(),
        &format!("generated/{}/lesson.json", ids[0]),
        &json!({
            "id": format!("gen-{}", ids[0]), "kind": "generated", "title": "題", "summary": "概要",
            "primary_elements": ["ownership.move"], "secondary_elements": ["borrow.shared"],
            "exercise": {
                "layout": "single", "judge": { "mode": "stdout", "target": "main" },
                "dependencies": [], "readonly_files": [], "case_labels": {},
            },
        })
        .to_string(),
    );

    let session = |id: &str| format!("20261031T150000_gen-{id}");
    fixture.write_jobs(vec![
        record_job("job_1", &session(&ids[0]), JobStatus::Pending),
        record_job("job_2", &session(&ids[1]), JobStatus::Running),
        record_job("job_3", &session(&ids[2]), JobStatus::Done),
        record_job("job_4", &session(&ids[3]), JobStatus::Failed),
        record_job("job_5", "20261031T150000_ch04-04", JobStatus::Pending),
        Job {
            job_type: JobType::Generate,
            session_id: None,
            generation_id: Some(ids[4].clone()),
            ..record_job("job_6", "", JobStatus::Running)
        },
    ]);

    let items = fixture.list();
    let order: Vec<&str> = items
        .iter()
        .map(|item| item["meta"]["generation_id"].as_str().unwrap())
        .collect();
    let newest_first: Vec<&str> = ids.iter().rev().map(String::as_str).collect();
    assert_eq!(order, newest_first);

    let recording: Vec<bool> = items
        .iter()
        .map(|item| item["recording"].as_bool().unwrap())
        .collect();
    // e（generate ジョブだけ）, d（failed）, c（done）, b（running）, a（pending）。
    assert_eq!(recording, [false, false, false, true, true]);

    let a = &items[4];
    assert_eq!(a["primary_elements"], json!(["ownership.move"]));
    assert_eq!(a["secondary_elements"], json!(["borrow.shared"]));
    assert_eq!(a["meta"]["status"], "ready");
    for item in &items[..4] {
        assert_eq!(item["primary_elements"], Value::Null);
        assert_eq!(item["secondary_elements"], Value::Null);
        assert_eq!(item["meta"]["status"], "generating");
    }
}

/// 生成問題が無いときは、空の一覧を返し、ファイルを作らない。
#[test]
fn without_generated_problems_the_list_is_empty() {
    let fixture = Fixture::new(true);
    assert_eq!(fixture.list(), Vec::<Value>::new());
    assert!(!fixture.data.path().join("generated").exists());
}
