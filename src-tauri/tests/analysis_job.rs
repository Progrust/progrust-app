//! 分析ジョブの処理（spec/learning-record-and-analysis/ai-jobs.md「分析セッション」、analysis-file.md、ADR 0108、
//! ADR 0297）を、モックの実行環境と偽の `claude` で確かめる（spec/learning-record-and-analysis/acceptance.md）。
//! 記録ジョブから続けて分析ジョブが実行されることは、tests/record_job.rs で確かめる。

#[path = "fake_tools/claude.rs"]
mod claude;
#[path = "fake_tools/claude_job.rs"]
mod claude_job;
mod common;

use std::{
    collections::BTreeMap,
    fs,
    path::{Path, PathBuf},
    sync::{Arc, mpsc},
    thread,
    time::{Duration, Instant},
};

use chrono::{DateTime, FixedOffset, NaiveDate};
use claude::FakeClaude;
use claude_job::job_result;
use common::{LOCAL_URL, app, invoke};
use progrust_lib::analysis::aggregate::aggregate;
use progrust_lib::analysis::job::ANALYSIS_SYSTEM_PROMPT;
use progrust_lib::analysis::{Analysis, initial_analysis, parse_analysis, render_analysis};
use progrust_lib::chat::PromptDir;
use progrust_lib::claude::ENV_VAR_NAMES;
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment};
use progrust_lib::job_handlers;
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{
    Clock, JobExecutor, NewJob, StopDisposition, register_job, start_executor,
};
use progrust_lib::jobs::{JobStatus, JobType};
use progrust_lib::records::list_records;
use progrust_lib::records::templates::TemplateDir;
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, AppHandle, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(30);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// ジョブを実行する時刻（時計はこの時刻のまま進まない）。
const NOW: &str = "2026-11-20T21:00:00+09:00";

/// 古い学習記録。`own.move` で大きく躓き、`fn.basic` は躓かなかった。
const OLDER: &str = "2026-11-10_ch01-01_01";
/// 分析ジョブの対象の学習記録。`borrow.ref` と `own.move` を躓かずに使えた。
const TARGET: &str = "2026-11-18_ch01-02_01";
const TARGET_TITLE: &str = "参照と借用";

/// 本文。テンプレートの必須のセクションがすべてある。
const BODY: &str = "\n# 学習分析\n\n## 総評\n\nAI_SUMMARY_MARKER\n\n## 苦手分野\n\n### よく間違える\n\n該当なし\n\n\
### たまに間違える\n\nムーブ\n\n## 得意分野\n\n参照\n\n## 全体に共通する傾向\n\n傾向\n\n## 時間軸の分析\n\n時間\n\n\
## 演習問題生成への推奨\n\n推奨\n\n## 更新履歴\n\n- 2026-11-20 21:00 / 2026-11-18_ch01-02_01: 更新\n";

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 教材: 要素マスタだけ。`old.removed` は廃止した要素。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        "elements.json",
        &json!([
            { "id": "own.move", "chapter": "ch01", "name": "ムーブ", "description": "所有権のムーブ",
              "related_errors": ["E0382"] },
            { "id": "fn.basic", "chapter": "ch01", "name": "関数", "description": "関数の定義" },
            { "id": "borrow.ref", "chapter": "ch01", "name": "参照", "description": "参照と借用" },
            { "id": "unrelated.elem", "chapter": "ch02", "name": "無関係", "description": "使わない" },
            { "id": "old.removed", "chapter": "ch01", "name": "廃止", "description": "廃止した要素",
              "deprecated": true }
        ])
        .to_string(),
    );
    dir
}

/// 学習記録のファイルの中身。
fn record_file(
    record_id: &str,
    title: &str,
    completed_at: &str,
    primary: &str,
    secondary: &str,
    stumbles: &str,
    smooth: &str,
) -> String {
    format!(
        "---
schema_version: 1
record_id: \"{record_id}\"
session_id: \"session-{record_id}\"
lesson_id: \"ch01-01\"
kind: \"lesson\"
title: \"{title}\"
difficulty: null
elements:
  primary: {primary}
  secondary: {secondary}
started_at: \"{completed_at}\"
completed_at: \"{completed_at}\"
active_minutes: 12
run_count: 1
submit_count: 1
first_submit_passed: true
error_codes: []
questions_asked: 0
outcome: smooth
stumbles: {stumbles}
smooth_elements: {smooth}
---
## 概要\n\nRECORD_MARKER_{record_id}\n\n## 解答の流れ\n\n流れ\n\n## 躓いたポイント\n\n躓き\n\n\
## スムーズに解けた点\n\n点\n\n## 最終コードの所見\n\n所見\n\n## 質問から見える理解度\n\n理解度\n\n\
## 次の学習への示唆\n\n示唆\n"
    )
}

/// 更新前の分析ファイル（解析できる）。`own.move` の `level` は 3。
fn previous_analysis() -> String {
    "---
schema_version: 1
updated_at: \"2026-11-10T21:00:00+09:00\"
based_on_records: 1
last_record_id: \"2026-11-10_ch01-01_01\"
activity:
  total_records: 1
  total_active_minutes: 12
  last_4_weeks: [0, 0, 1, 0]
  last_studied: \"2026-11-10\"
elements:
  own.move:
    level: 3
    level_reason: \"\"
    base_level: 3
    provisional: true
    previous_level: null
    regressed: false
    trend: unknown
    practice_count: 1
    stumble_count: 0
    last_practiced: \"2026-11-10\"
    last_stumbled: null
    recurring_patterns: []
    review_due: false
focus_recommendation: [\"own.move\"]
recommended_difficulty: 2
---

# 学習分析

## 総評

PREVIOUS_SUMMARY_MARKER
"
    .to_string()
}

/// AI の出力。アプリ管理フィールドには、集計結果と違う値を書く。
///
/// - `own.move`（base_level 2）: 範囲外の 4。
/// - `fn.basic`（base_level 3）: 理由付きで 2 に下げる。
/// - `borrow.ref`（base_level 3）: 出力しない。
/// - `no.such`: 集計結果に無い。
fn ai_output() -> String {
    format!(
        "---
schema_version: 1
updated_at: \"2000-01-01T00:00:00+09:00\"
based_on_records: 999
last_record_id: \"AI_RECORD\"
activity:
  total_records: 999
  total_active_minutes: 999
  last_4_weeks: [9, 9, 9, 9]
  last_studied: \"2000-01-01\"
elements:
  own.move:
    level: 4
    level_reason: \"範囲外\"
    base_level: 4
    provisional: true
    previous_level: 1
    regressed: false
    trend: improving
    practice_count: 99
    stumble_count: 99
    last_practiced: \"2000-01-01\"
    last_stumbled: null
    recurring_patterns: [ai_pattern]
    review_due: true
  fn.basic:
    level: 2
    level_reason: \"関数の引数の型を取り違えた\"
  no.such:
    level: 2
    level_reason: \"\"
focus_recommendation: [no.such, fn.basic, own.move, unrelated.elem, old.removed, borrow.ref]
recommended_difficulty: 7
---
{BODY}"
    )
}

/// 進まない時計。
struct FixedClock(DateTime<FixedOffset>);

impl Clock for FixedClock {
    fn now(&self) -> DateTime<FixedOffset> {
        self.0
    }
}

fn now() -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(NOW).unwrap()
}

struct Fixture {
    content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 教材・学習者データ・指示文・テンプレートと、`claude` が `claude` のパスで見つかった環境を置いたアプリ。
    /// 学習者データには、2 つの学習記録（`OLDER` と `TARGET`）がある。
    fn new(claude: &Path) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(PromptDir::new(manifest.join("../prompts")));
        app.manage(TemplateDir::new(manifest.join("gen/bundled/templates")));
        app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: Some(ClaudeTool {
                path: claude.to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
        let (sender, updates) = mpsc::channel();
        app.listen(JOB_UPDATED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload["job"].clone());
        });
        // 記録・分析は `haiku`（既定の `opus` と違う値にする）。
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
        write(
            data.path(),
            &format!("records/{OLDER}.md"),
            &record_file(
                OLDER,
                "所有権のムーブ",
                "2026-11-10T10:00:00+09:00",
                "[\"own.move\"]",
                "[\"fn.basic\"]",
                "\n  - element: \"own.move\"\n    severity: major\n    pattern: \"use_after_move\"\n    resolved: true",
                "[\"fn.basic\"]",
            ),
        );
        write(
            data.path(),
            &format!("records/{TARGET}.md"),
            &record_file(
                TARGET,
                TARGET_TITLE,
                "2026-11-18T10:00:00+09:00",
                "[\"borrow.ref\"]",
                "[\"own.move\"]",
                "[]",
                "[\"borrow.ref\", \"own.move\"]",
            ),
        );
        Self {
            content,
            data,
            app,
            window,
            updates,
        }
    }

    fn handle(&self) -> &AppHandle<MockRuntime> {
        self.app.handle()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    /// アプリと同じ処理で、進まない時計（`NOW`）で、ジョブを実行し始める。
    fn start_jobs(&self) {
        start_executor(self.handle(), job_handlers(), Arc::new(FixedClock(now())));
    }

    /// 学習記録 `record_id` の分析ジョブを登録し、登録の `job_updated` を受け取る。
    fn register_analysis(&self, record_id: &str) -> Value {
        register_job(self.handle(), NewJob::Analysis { record_id }).unwrap();
        self.expect_update("pending")
    }

    /// 次の `job_updated` が、状態 `status` の分析ジョブであることを確かめ、その `job` を返す。
    fn expect_update(&self, status: &str) -> Value {
        let job = self
            .updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない");
        assert_eq!(
            (job["type"].as_str(), job["status"].as_str()),
            (Some("analysis"), Some(status)),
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

    fn analysis_path(&self) -> PathBuf {
        self.data.path().join("analysis/analysis.md")
    }

    fn saved_analysis(&self) -> Analysis {
        parse_analysis(&fs::read_to_string(self.analysis_path()).unwrap()).unwrap()
    }

    /// `analysis/history/` のファイルの名前と中身（名前の順）。
    fn history(&self) -> Vec<(String, Vec<u8>)> {
        let Ok(entries) = fs::read_dir(self.data.path().join("analysis/history")) else {
            return Vec::new();
        };
        let mut files: Vec<(String, Vec<u8>)> = entries
            .map(|entry| {
                let entry = entry.unwrap();
                (
                    entry.file_name().into_string().unwrap(),
                    fs::read(entry.path()).unwrap(),
                )
            })
            .collect();
        files.sort();
        files
    }

    /// `records/` と `analysis/` の下のファイルの、パスと中身。
    fn learning_files(&self) -> BTreeMap<PathBuf, Vec<u8>> {
        fn walk(dir: &Path, root: &Path, files: &mut BTreeMap<PathBuf, Vec<u8>>) {
            let Ok(entries) = fs::read_dir(dir) else {
                return;
            };
            for entry in entries {
                let path = entry.unwrap().path();
                if path.is_dir() {
                    walk(&path, root, files);
                } else {
                    let relative = path.strip_prefix(root).unwrap().to_path_buf();
                    files.insert(relative, fs::read(&path).unwrap());
                }
            }
        }
        let mut files = BTreeMap::new();
        for name in ["records", "analysis"] {
            walk(&self.data.path().join(name), self.data.path(), &mut files);
        }
        files
    }
}

/// 分析ジョブは、設定の `models.background` のモデルと分析の指示文で `claude` を呼び、出力を補正して、アプリ管理
/// フィールドと合わせた分析ファイルを保存する。
///
/// - `level` は `base_level ± 1` を超えない（範囲外は `base_level` にして `level_reason` を空にする）。
/// - AI が出力しなかった要素は `base_level`、集計結果に無い要素は除く。
/// - 要素マスタに無い `focus_recommendation` は除き（廃止した要素は残す）、最大 5 件にする。範囲外の
///   `recommended_difficulty` は 1〜5 に丸める。
/// - AI がアプリ管理フィールドに違う値を出力しても、アプリの値（全記録から計算した値）が入る。`review_due`・
///   `regressed` は確定した `level` で計算し、`updated_at` は保存した時刻にする。
/// - 旧版は `history/` に退避される。
#[test]
fn the_analysis_job_saves_the_corrected_output_with_app_fields() {
    let fake = FakeClaude::new();
    fake.set_stdout_for_call(1, &job_result(&ai_output()));
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );

    let registered = fixture.register_analysis(TARGET);
    assert_eq!(registered["record_id"], TARGET);
    assert_eq!(registered["target_title"], TARGET_TITLE);
    fixture.start_jobs();
    let running = fixture.expect_update("running");
    assert_eq!(running["target_title"], TARGET_TITLE);
    let done = fixture.expect_update("done");
    assert_eq!(done["target_title"], TARGET_TITLE);
    fixture.assert_no_update();

    let analysis = fixture.saved_analysis();
    // アプリ管理フィールドは、解析できた全記録と、更新前の分析ファイルの level から、今日の日付で計算した値。
    let elements = ContentDir::new(fixture.content.path()).elements().unwrap();
    let records: Vec<_> = list_records(&fixture.data_dir(), &elements)
        .unwrap()
        .records
        .into_iter()
        .map(|listed| listed.record)
        .collect();
    let today = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
    let expected = aggregate(
        &records,
        &BTreeMap::from([("own.move".to_string(), 3)]),
        today,
    );
    assert_eq!(analysis.app.updated_at.as_deref(), Some(NOW));
    assert_eq!(analysis.app.based_on_records, 2);
    assert_eq!(analysis.app.last_record_id.as_deref(), Some(TARGET));
    // 保存したジョブの `job_id` が入る（ADR 0307）。
    assert_eq!(
        analysis.app.last_job_id.as_deref(),
        registered["job_id"].as_str()
    );
    assert_eq!(analysis.app.activity, expected.activity);
    assert_eq!(analysis.app.activity.total_active_minutes, 24);
    assert_eq!(
        analysis.app.activity.last_studied.as_deref(),
        Some("2026-11-18")
    );
    assert_eq!(
        analysis.elements.keys().collect::<Vec<_>>(),
        ["borrow.ref", "fn.basic", "own.move"]
    );
    for (id, state) in &analysis.elements {
        let expected =
            expected.elements[id].to_state(state.level, state.level_reason.clone(), today);
        assert_eq!(state, &expected, "{id}");
    }

    // own.move: base_level 2 に対する 4 は範囲外なので 2。理由は空。更新前の 3 から 2 なので定着度の低下。
    let own = &analysis.elements["own.move"];
    assert_eq!((own.level, own.level_reason.as_str()), (2, ""));
    assert_eq!((own.base_level, own.previous_level), (2, Some(3)));
    assert!(own.regressed);
    assert_eq!(own.practice_count, 2);
    assert_eq!(own.recurring_patterns, Vec::<String>::new());
    assert!(!own.review_due);
    // fn.basic: base_level 3 を、理由付きで 2 に下げた。最後の演習は 10 日前で、level 2 なので復習推奨（3 なら 21 日）。
    let basic = &analysis.elements["fn.basic"];
    assert_eq!(
        (basic.level, basic.level_reason.as_str()),
        (2, "関数の引数の型を取り違えた")
    );
    assert_eq!(basic.base_level, 3);
    assert!(basic.review_due);
    assert_eq!(basic.previous_level, None);
    // borrow.ref: 出力しなかったので base_level。
    let borrow = &analysis.elements["borrow.ref"];
    assert_eq!((borrow.level, borrow.level_reason.as_str()), (3, ""));
    assert_eq!(borrow.base_level, 3);

    assert_eq!(
        analysis.ai.focus_recommendation,
        [
            "fn.basic",
            "own.move",
            "unrelated.elem",
            "old.removed",
            "borrow.ref"
        ]
    );
    assert_eq!(analysis.ai.recommended_difficulty, 5);
    assert_eq!(analysis.body, BODY);

    // 旧版は、そのままの中身で history/ に退避された。名前は保存した時刻。
    assert_eq!(
        fixture.history(),
        [(
            "analysis_20261120T210000.md".to_string(),
            previous_analysis().into_bytes()
        )]
    );

    // jobs.json の分析ジョブは done。
    let jobs = fixture.data_dir().read_jobs().unwrap().jobs;
    assert_eq!(
        jobs.iter()
            .map(|job| (job.job_type, job.status, job.attempts))
            .collect::<Vec<_>>(),
        [(JobType::Analysis, JobStatus::Done, 0)]
    );

    // claude は 1 回、記録・分析のモデルと、分析の指示文で呼ばれた。
    let calls = fake.calls();
    assert_eq!(calls.len(), 1);
    let args = &calls[0].args;
    assert!(
        args.windows(2).any(|pair| pair == ["--model", "haiku"]),
        "{args:?}"
    );
    assert!(
        args.windows(2)
            .any(|pair| pair == ["--system-prompt", ANALYSIS_SYSTEM_PROMPT]),
        "{args:?}"
    );
    assert!(
        calls[0]
            .env
            .keys()
            .all(|name| ENV_VAR_NAMES.contains(&name.as_str())),
        "{:?}",
        calls[0].env
    );
    let stdin = calls[0].stdin.as_deref().unwrap();
    assert!(stdin.contains("学習分析係"));
    // 現在の分析ファイルは、更新前の analysis.md。テンプレートの記入例は、テンプレートとして 1 回だけ入る。
    assert!(stdin.contains("PREVIOUS_SUMMARY_MARKER"));
    assert_eq!(stdin.matches("# 記入例:").count(), 1);
    // 新しい学習記録は、対象の記録だけを全文で渡す。
    assert!(stdin.contains(&format!("RECORD_MARKER_{TARGET}")));
    assert!(!stdin.contains(&format!("RECORD_MARKER_{OLDER}")));
    // 集計結果と要素マスタ（関連する要素だけ）。
    assert!(stdin.contains("based_on_records: 2"));
    assert!(stdin.contains("- `borrow.ref`（参照）: 参照と借用"));
    assert!(!stdin.contains("unrelated.elem"));
}

/// AI の出力が検証に通らないときは、分析ジョブが `invalid_output` で失敗し（再実行を待つ）、`records/`・`analysis/`
/// のファイルは変わらない。
#[test]
fn an_invalid_output_fails_the_job_and_changes_no_files() {
    let fake = FakeClaude::new();
    // 必須のセクション「更新履歴」が無い。
    let output = ai_output().replace("## 更新履歴", "### 更新履歴");
    fake.write_beside("stdout", job_result(&output));
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );
    write(
        fixture.data.path(),
        "analysis/history/analysis_20261110T210000.md",
        "古い版\n",
    );
    let before = fixture.learning_files();

    fixture.register_analysis(TARGET);
    fixture.start_jobs();
    fixture.expect_update("running");
    let failed = fixture.expect_update("pending");
    assert_eq!(failed["attempts"], 1);
    assert_eq!(failed["next_attempt_at"], "2026-11-20T21:00:30+09:00");
    assert_eq!(failed["last_error"]["category"], "invalid_output");
    let detail = failed["last_error"]["detail"].as_str().unwrap();
    assert!(detail.contains("更新履歴"), "{detail}");
    fixture.assert_no_update();

    assert_eq!(fixture.learning_files(), before);
    assert_eq!(fake.calls().len(), 1);
}

/// `analysis.md` を解析できないときは、テンプレートを現在の分析ファイルとして入力に使い、`previous_level` を
/// `null` にして保存する。壊れた `analysis.md` は、そのままの中身で `history/` に退避される。
#[test]
fn an_unreadable_analysis_is_replaced_from_the_template_and_kept_in_history() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::new(fake.path());
    let broken = "---\nschema_version: 1\nBROKEN_MARKER: [\n---\n";
    write(fixture.data.path(), "analysis/analysis.md", broken);

    fixture.register_analysis(TARGET);
    fixture.start_jobs();
    fixture.expect_update("running");
    fixture.expect_update("done");

    let stdin = fake.calls()[0].stdin.clone().unwrap();
    assert!(!stdin.contains("BROKEN_MARKER"));
    // テンプレートが、分析テンプレートと現在の分析ファイルの 2 か所に入る。
    assert_eq!(stdin.matches("# 記入例:").count(), 2);

    let analysis = fixture.saved_analysis();
    assert_eq!(analysis.app.based_on_records, 2);
    assert!(
        analysis
            .elements
            .values()
            .all(|state| state.previous_level.is_none() && !state.regressed)
    );
    assert_eq!(analysis.body, BODY);
    assert_eq!(
        fixture.history(),
        [(
            "analysis_20261120T210000.md".to_string(),
            broken.as_bytes().to_vec()
        )]
    );
}

/// `analysis.md` が無いとき（初回）は、テンプレートを現在の分析ファイルとして使い、`history/` には何も作らない。
#[test]
fn the_first_analysis_starts_from_the_template() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::new(fake.path());

    fixture.register_analysis(TARGET);
    fixture.start_jobs();
    fixture.expect_update("running");
    fixture.expect_update("done");

    let stdin = fake.calls()[0].stdin.clone().unwrap();
    assert_eq!(stdin.matches("# 記入例:").count(), 2);
    assert_eq!(fixture.saved_analysis().app.based_on_records, 2);
    assert!(fixture.history().is_empty());
}

/// 対象の学習記録が無いときと、解析できないときは、`claude` を呼ばずに、`other` で失敗する。`analysis/` は作らない。
#[test]
fn a_missing_or_unreadable_record_fails_the_job_as_other() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "records/2026-11-19_ch01-01_01.md",
        "手で壊した記録\n",
    );

    fixture.register_analysis("2026-11-01_ch09-09_01");
    fixture.register_analysis("2026-11-19_ch01-01_01");
    fixture.start_jobs();
    for _ in 0..2 {
        let running = fixture.expect_update("running");
        let failed = fixture.expect_update("pending");
        assert_eq!(failed["job_id"], running["job_id"]);
        assert_eq!(failed["last_error"]["category"], "other");
        let detail = failed["last_error"]["detail"].as_str().unwrap();
        assert!(detail.contains("無いか、解析できません"), "{detail}");
    }
    fixture.assert_no_update();
    assert!(fake.calls().is_empty());
    assert!(!fixture.data.path().join("analysis").exists());
}

/// `list_jobs` の分析ジョブの `target_title` は、学習記録の `title`。学習記録が無ければ `null`。
#[test]
fn list_jobs_shows_the_record_title_of_analysis_jobs() {
    let fake = FakeClaude::new();
    let fixture = Fixture::new(fake.path());
    let data_dir = fixture.data_dir();
    data_dir.register_analysis_job(TARGET, now()).unwrap();
    data_dir
        .register_analysis_job("2026-11-01_ch09-09_01", now())
        .unwrap();

    let listed = invoke(&fixture.window, LOCAL_URL, "list_jobs", json!({})).unwrap();
    let titles: Vec<&Value> = listed["jobs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|job| &job["target_title"])
        .collect();
    assert_eq!(titles, [&json!(TARGET_TITLE), &Value::Null]);
}

/// 分析ジョブの `claude` の呼び出し中にジョブを止めると、`claude` が止まり、`analysis/` は変わらない。止めて消した
/// ジョブは、`jobs.json` から消え、もう実行されない。
#[test]
fn stopping_the_analysis_job_changes_no_files() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    fake.set_hang_for_call(1);
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );
    let before = fixture.learning_files();

    fixture.register_analysis(TARGET);
    fixture.start_jobs();
    fixture.expect_update("running");
    // claude が、指示文を受け取るまで待つ。
    let deadline = Instant::now() + Duration::from_secs(10);
    while !fake
        .calls()
        .first()
        .is_some_and(|call| call.stdin.is_some())
    {
        assert!(
            Instant::now() < deadline,
            "分析ジョブの claude が起動しない"
        );
        thread::sleep(Duration::from_millis(20));
    }

    let stopped = fixture
        .app
        .state::<JobExecutor>()
        .stop_running_job(StopDisposition::Discard);
    assert!(stopped.is_some());
    fixture.assert_no_update();
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    assert_eq!(fake.calls().len(), 1);
    assert_eq!(fixture.learning_files(), before);
}

/// 分析ファイルを保存した後、ジョブを終える前に止まった分析ジョブが再実行されたとき（分析ファイルの `last_job_id`
/// が、実行中のジョブの `job_id` と同じ）は、`claude` を呼ばず、`records/`・`analysis/`（`history/` を含む）を変えずに、
/// ジョブを `done` にする（ADR 0307）。
#[test]
fn a_rerun_after_the_analysis_was_saved_calls_no_claude_and_changes_no_files() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    let fixture = Fixture::new(fake.path());
    let registered = fixture.register_analysis(TARGET);
    let job_id = registered["job_id"].as_str().unwrap();
    let saved = previous_analysis().replace(
        "last_record_id: \"2026-11-10_ch01-01_01\"\n",
        &format!("last_record_id: \"2026-11-10_ch01-01_01\"\nlast_job_id: \"{job_id}\"\n"),
    );
    assert!(saved.contains(job_id));
    write(fixture.data.path(), "analysis/analysis.md", &saved);
    let before = fixture.learning_files();

    fixture.start_jobs();
    fixture.expect_update("running");
    fixture.expect_update("done");
    fixture.assert_no_update();

    assert_eq!(fixture.learning_files(), before);
    assert!(fixture.history().is_empty());
    assert!(fake.calls().is_empty());
}

/// `last_job_id` が、ほかのジョブの `job_id` のとき、と、項目が無いときは、これまでどおり分析する。
#[test]
fn a_last_job_id_of_another_job_or_none_does_not_skip_the_analysis() {
    for previous in [
        previous_analysis().replace(
            "last_record_id: \"2026-11-10_ch01-01_01\"\n",
            "last_record_id: \"2026-11-10_ch01-01_01\"\nlast_job_id: \"job_20261110T210000_001\"\n",
        ),
        previous_analysis(),
    ] {
        let fake = FakeClaude::new();
        fake.write_beside("stdout", job_result(&ai_output()));
        let fixture = Fixture::new(fake.path());
        write(fixture.data.path(), "analysis/analysis.md", &previous);

        let registered = fixture.register_analysis(TARGET);
        fixture.start_jobs();
        fixture.expect_update("running");
        fixture.expect_update("done");

        assert_eq!(fake.calls().len(), 1);
        assert_eq!(
            fixture.saved_analysis().app.last_job_id.as_deref(),
            registered["job_id"].as_str()
        );
    }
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

/// テンプレートから作った初期の分析ファイルを、保存する形にしたもの。
fn template_analysis() -> String {
    let manifest = Path::new(env!("CARGO_MANIFEST_DIR"));
    let templates = TemplateDir::new(manifest.join("gen/bundled/templates"));
    render_analysis(&initial_analysis(&templates).unwrap())
}

/// `reset_analysis` は、`analysis.md` をテンプレートの内容にし、旧版を `history/` に退避する。`records/` は残す
/// （spec/screens/settings-screen.md「設定項目」）。
#[test]
fn reset_analysis_writes_the_template_and_keeps_records() {
    let fake = FakeClaude::new();
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );
    let records_before: BTreeMap<PathBuf, Vec<u8>> = fixture
        .learning_files()
        .into_iter()
        .filter(|(path, _)| path.starts_with("records"))
        .collect();

    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_analysis", json!({})),
        Ok(Value::Null)
    );

    assert_eq!(
        fs::read_to_string(fixture.analysis_path()).unwrap(),
        template_analysis()
    );
    assert_eq!(fixture.saved_analysis().app.based_on_records, 0);
    let history = fixture.history();
    assert_eq!(history.len(), 1);
    assert_eq!(history[0].1, previous_analysis().into_bytes());
    let records_after: BTreeMap<PathBuf, Vec<u8>> = fixture
        .learning_files()
        .into_iter()
        .filter(|(path, _)| path.starts_with("records"))
        .collect();
    assert_eq!(records_after, records_before);
    assert!(fake.calls().is_empty());
}

/// 分析ジョブの `claude` の呼び出し中に `reset_analysis` すると、`claude` が止まってから戻り、止めた出力は保存
/// されない。ジョブは `attempts` を増やさずに `pending` に戻り、リセットの後に、テンプレートに戻した分析ファイルの上で
/// 実行される（ADR 0295）。
#[test]
fn reset_analysis_stops_the_running_analysis_job_and_reruns_it_on_the_template() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", job_result(&ai_output()));
    fake.set_hang_for_call(1);
    let fixture = Fixture::new(fake.path());
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );

    let registered = fixture.register_analysis(TARGET);
    fixture.start_jobs();
    fixture.expect_update("running");
    let pid = wait_for_claude(&fake, 1);
    assert!(
        fake.calls()[0]
            .stdin
            .as_deref()
            .unwrap()
            .contains("PREVIOUS_SUMMARY_MARKER")
    );

    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_analysis", json!({})),
        Ok(Value::Null)
    );
    assert!(!is_alive(pid), "claude が終わってから戻る");

    let requeued = fixture.expect_update("pending");
    assert_eq!(requeued["job_id"], registered["job_id"]);
    assert_eq!(requeued["attempts"], 0);
    assert_eq!(requeued["last_error"], Value::Null);
    fixture.expect_update("running");
    let done = fixture.expect_update("done");
    assert_eq!(done["job_id"], registered["job_id"]);

    // 2 回目の呼び出しは、テンプレートに戻した分析ファイルを、現在の分析ファイルとして受け取った。
    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    assert!(
        !calls[1]
            .stdin
            .as_deref()
            .unwrap()
            .contains("PREVIOUS_SUMMARY_MARKER")
    );
    // 旧版は、リセットの前のものと、リセットで書いたテンプレートの 2 つ。止めた 1 回目の出力は保存していない。
    // （時計が進まないので、2 つの名前は日時が同じで、番号で見分ける。中身だけを、順を問わずに比べる）
    let mut history: Vec<Vec<u8>> = fixture
        .history()
        .into_iter()
        .map(|(_, bytes)| bytes)
        .collect();
    history.sort();
    let mut expected = vec![
        previous_analysis().into_bytes(),
        template_analysis().into_bytes(),
    ];
    expected.sort();
    assert_eq!(history, expected);
    let saved = fixture.saved_analysis();
    assert_eq!(
        saved.app.last_job_id.as_deref(),
        registered["job_id"].as_str()
    );
}
