//! 分析の再構築（spec/learning-record-and-analysis/ai-jobs.md「分析の再構築（rebuild）」、ADR 0294）のジョブと、
//! それを登録するコマンド `rebuild_analysis`（spec/architecture/commands/learning-record.md）を、モックの実行環境と
//! 偽の `claude` で確かめる（spec/learning-record-and-analysis/acceptance.md）。分析セッションの入力の形と、出力の
//! 補正の細部は、tests/analysis_job.rs で確かめる。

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

use chrono::{DateTime, FixedOffset};
use claude::FakeClaude;
use claude_job::job_result;
use common::{LOCAL_URL, app, invoke};
use progrust_lib::analysis::job::ANALYSIS_SYSTEM_PROMPT;
use progrust_lib::analysis::{Analysis, parse_analysis};
use progrust_lib::chat::PromptDir;
use progrust_lib::claude::ENV_VAR_NAMES;
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment};
use progrust_lib::job_handlers;
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{Clock, JobExecutor, StopDisposition, start_executor};
use progrust_lib::jobs::{JobStatus, JobType};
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
const NOW: &str = "2026-11-30T21:00:00+09:00";

const TEMPLATE: &str =
    include_str!("../../documents/spec/learning-record-and-analysis/templates/analysis.md.tmpl");

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 教材: 要素マスタだけ。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        "elements.json",
        &json!([
            { "id": "own.move", "chapter": "ch01", "name": "ムーブ", "description": "所有権のムーブ" },
            { "id": "fn.basic", "chapter": "ch01", "name": "関数", "description": "関数の定義" }
        ])
        .to_string(),
    );
    dir
}

/// 学習記録の ID。`number` は `completed_at` の古い順の番号（1 から）。ファイル名の順が `completed_at` の順と
/// 逆になるように、ID の番号は逆に振る。
fn record_id(number: usize) -> String {
    format!("rec_{:02}", 100 - number)
}

/// 学習記録の本文に入れる目印。
fn record_marker(number: usize) -> String {
    format!("RECORD_MARKER_{}", record_id(number))
}

/// `completed_at` の古い順で `number` 番目の学習記録。2026-11-01 から 1 時間ずつ後に終えた。`own.move` を使い、
/// 3 の倍数の番号の記録では、`own.move` で大きく躓いた。
fn record_file(number: usize) -> String {
    let id = record_id(number);
    let completed_at = format!(
        "2026-11-{:02}T{:02}:00:00+09:00",
        1 + number / 24,
        number % 24
    );
    let stumbles = if number.is_multiple_of(3) {
        "\n  - element: \"own.move\"\n    severity: major\n    pattern: \"use_after_move\"\n    resolved: true"
    } else {
        "[]"
    };
    format!(
        "---
schema_version: 1
record_id: \"{id}\"
session_id: \"session-{id}\"
lesson_id: \"ch01-01\"
kind: \"lesson\"
title: \"所有権のムーブ\"
difficulty: null
elements:
  primary: [\"own.move\"]
  secondary: [\"fn.basic\"]
started_at: \"{completed_at}\"
completed_at: \"{completed_at}\"
active_minutes: 10
run_count: 1
submit_count: 1
first_submit_passed: true
error_codes: []
questions_asked: 0
outcome: smooth
stumbles: {stumbles}
smooth_elements: [\"fn.basic\"]
---
## 概要\n\n{}\n\n## 解答の流れ\n\n流れ\n\n## 躓いたポイント\n\n躓き\n\n\
## スムーズに解けた点\n\n点\n\n## 最終コードの所見\n\n所見\n\n## 質問から見える理解度\n\n理解度\n\n\
## 次の学習への示唆\n\n示唆\n",
        record_marker(number)
    )
}

/// 本文。テンプレートの必須のセクションがすべてあり、総評に `marker` が入る。
fn body(marker: &str) -> String {
    format!(
        "\n# 学習分析\n\n## 総評\n\n{marker}\n\n## 苦手分野\n\n### よく間違える\n\n該当なし\n\n\
### たまに間違える\n\n該当なし\n\n## 得意分野\n\n関数\n\n## 全体に共通する傾向\n\n傾向\n\n## 時間軸の分析\n\n時間\n\n\
## 演習問題生成への推奨\n\n推奨\n\n## 更新履歴\n\n- 2026-11-30 21:00 / 再構築\n"
    )
}

/// AI の出力。本文の総評に `marker` が入る。
fn ai_output(marker: &str) -> String {
    format!(
        "---
elements:
  fn.basic:
    level: 3
    level_reason: \"\"
focus_recommendation: [\"own.move\"]
recommended_difficulty: 2
---
{}",
        body(marker)
    )
}

/// `n` 回目の呼び出しの AI の出力の目印。
fn output_marker(n: usize) -> String {
    format!("AI_OUTPUT_MARKER_{n}")
}

/// 再構築する前の分析ファイル（解析できる）。`own.move` の `level` は 3。
fn previous_analysis() -> String {
    "---
schema_version: 1
updated_at: \"2026-11-10T21:00:00+09:00\"
based_on_records: 1
last_record_id: \"rec_99\"
last_job_id: \"job_20261110T210000_001\"
activity:
  total_records: 1
  total_active_minutes: 10
  last_4_weeks: [0, 0, 1, 0]
  last_studied: \"2026-11-01\"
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
    last_practiced: \"2026-11-01\"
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
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 教材・学習者データ・指示文・テンプレートと、`claude` が `claude` のパスで見つかった環境を置いたアプリ。
    /// 学習者データには、`completed_at` の古い順で 1〜`records` 番目の学習記録がある。
    fn new(claude: &Path, records: usize) -> Self {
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
        for number in 1..=records {
            write(
                data.path(),
                &format!("records/{}.md", record_id(number)),
                &record_file(number),
            );
        }
        Self {
            _content: content,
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

    /// コマンド `rebuild_analysis` を呼び、返った `job_id` を返す。
    fn rebuild_analysis(&self) -> String {
        let returned = invoke(&self.window, LOCAL_URL, "rebuild_analysis", json!({})).unwrap();
        returned["job_id"].as_str().unwrap().to_string()
    }

    /// 次の `job_updated` が、状態 `status` の再構築のジョブであることを確かめ、その `job` を返す。
    fn expect_update(&self, status: &str) -> Value {
        let job = self
            .updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない");
        assert_eq!(
            (job["type"].as_str(), job["status"].as_str()),
            (Some("rebuild"), Some(status)),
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

    /// 再構築のジョブを登録して実行し、`done` になるまで待つ。登録したジョブの `job_id` を返す。
    fn rebuild_until_done(&self) -> String {
        let job_id = self.rebuild_analysis();
        self.expect_update("pending");
        self.start_jobs();
        self.expect_update("running");
        let done = self.expect_update("done");
        assert_eq!(done["job_id"], job_id.as_str());
        self.assert_no_update();
        job_id
    }

    fn saved_analysis(&self) -> Analysis {
        let path = self.data.path().join("analysis/analysis.md");
        parse_analysis(&fs::read_to_string(path).unwrap()).unwrap()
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

/// 偽の `claude` を置き、`calls` 回目までの呼び出しの出力を、それぞれの目印の入った AI の出力にする。
fn fake_claude(calls: usize) -> FakeClaude {
    let fake = FakeClaude::new();
    for n in 1..=calls {
        fake.set_stdout_for_call(n, &job_result(&ai_output(&output_marker(n))));
    }
    fake
}

/// 記録が 25 件なら、`claude` が 3 回呼ばれ、それぞれの入力に、そのまとまり（10 件・10 件・5 件）の記録が古い順に
/// 入る。集計結果は、まとまりの最後の記録までで計算する。2 回目からは、前の呼び出しの出力（作業用の分析ファイル）が
/// 現在の分析ファイルとして入る。
///
/// `analysis.md` を手で壊した後でも、全記録から分析ファイルが作り直される。壊れた `analysis.md` は入力に入らず、
/// そのままの中身で `history/` に退避され、`previous_level` は `null` になる。
#[test]
fn a_broken_analysis_is_rebuilt_from_all_records_in_chunks_of_ten() {
    let fake = fake_claude(3);
    let fixture = Fixture::new(fake.path(), 25);
    let broken = "---\nschema_version: 1\nBROKEN_MARKER: [\n---\n";
    write(fixture.data.path(), "analysis/analysis.md", broken);

    let job_id = fixture.rebuild_until_done();

    let calls = fake.calls();
    assert_eq!(calls.len(), 3);
    // どの呼び出しも、分析セッションと同じく、記録・分析のモデルとシステムプロンプトで、決めた環境変数だけで呼ぶ。
    for call in &calls {
        let args = &call.args;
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
            call.env
                .keys()
                .all(|name| ENV_VAR_NAMES.contains(&name.as_str())),
            "{:?}",
            call.env
        );
    }
    let chunks = [(1, 10), (11, 20), (21, 25)];
    for (index, (first, last)) in chunks.into_iter().enumerate() {
        let stdin = calls[index].stdin.as_deref().unwrap();
        // まとまりの記録だけが、古い順に、全文で入る。
        let positions: Vec<usize> = (first..=last)
            .map(|number| {
                stdin
                    .find(&record_marker(number))
                    .unwrap_or_else(|| panic!("{index}: {number} 番目の記録が無い"))
            })
            .collect();
        assert!(
            positions.windows(2).all(|pair| pair[0] < pair[1]),
            "{index}"
        );
        for number in (1..=25).filter(|number| !(first..=last).contains(number)) {
            assert!(!stdin.contains(&record_marker(number)), "{index}: {number}");
        }
        assert!(stdin.contains(&format!(
            "## {} 件目（記録 ID: {}）",
            last - first + 1,
            record_id(last)
        )));
        // 集計結果は、まとまりの最後の記録まで。
        assert!(
            stdin.contains(&format!("based_on_records: {last}\n")),
            "{index}"
        );
        assert!(stdin.contains(&format!("last_record_id: \"{}\"", record_id(last))));
        assert!(!stdin.contains("BROKEN_MARKER"));
    }
    // 1 回目の現在の分析ファイルはテンプレート（分析テンプレートと合わせて 2 か所）。2 回目からは、前の呼び出しの
    // 出力から組み立てた作業用の分析ファイル。
    let stdin = |index: usize| calls[index].stdin.clone().unwrap();
    assert_eq!(stdin(0).matches("# 記入例:").count(), 2);
    assert_eq!(stdin(1).matches("# 記入例:").count(), 1);
    assert!(stdin(1).contains(&output_marker(1)));
    assert!(!stdin(1).contains(&output_marker(2)));
    assert!(stdin(2).contains(&output_marker(2)));
    assert!(!stdin(2).contains(&output_marker(1)));

    let analysis = fixture.saved_analysis();
    assert_eq!(analysis.app.based_on_records, 25);
    assert_eq!(analysis.app.activity.total_records, 25);
    assert_eq!(analysis.app.activity.total_active_minutes, 250);
    assert_eq!(analysis.app.last_record_id, Some(record_id(25)));
    assert_eq!(analysis.app.last_job_id.as_deref(), Some(job_id.as_str()));
    assert_eq!(analysis.app.updated_at.as_deref(), Some(NOW));
    assert_eq!(analysis.body, body(&output_marker(3)));
    assert_eq!(analysis.ai.focus_recommendation, ["own.move"]);
    assert_eq!(analysis.ai.recommended_difficulty, 2);
    assert_eq!(
        analysis.elements.keys().collect::<Vec<_>>(),
        ["fn.basic", "own.move"]
    );
    let own = &analysis.elements["own.move"];
    assert_eq!(own.practice_count, 25);
    assert_eq!(own.stumble_count, 8);
    assert!(
        analysis
            .elements
            .values()
            .all(|state| state.previous_level.is_none() && !state.regressed)
    );
    assert_eq!(
        fixture.history(),
        [(
            "analysis_20261130T210000.md".to_string(),
            broken.as_bytes().to_vec()
        )]
    );
    let jobs = fixture.data_dir().read_jobs().unwrap().jobs;
    assert_eq!(
        jobs.iter()
            .map(|job| (job.job_type, job.status, job.attempts))
            .collect::<Vec<_>>(),
        [(JobType::Rebuild, JobStatus::Done, 0)]
    );
}

/// 再構築した分析ファイルの `previous_level` は、再構築する前の `analysis.md` の `level`。再構築する前の
/// `analysis.md` は、入力に入らない（最初のまとまりの現在の分析ファイルはテンプレート）。
#[test]
fn the_previous_level_is_the_level_before_the_rebuild() {
    let fake = fake_claude(2);
    let fixture = Fixture::new(fake.path(), 12);
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );

    fixture.rebuild_until_done();

    let calls = fake.calls();
    assert_eq!(calls.len(), 2);
    for call in &calls {
        assert!(
            !call
                .stdin
                .as_deref()
                .unwrap()
                .contains("PREVIOUS_SUMMARY_MARKER")
        );
    }
    // まとまりごとの集計結果の previous_level は、作業用の分析ファイルの level（ADR 0308）。1 回目は、どの要素も
    // null。1 回目の own.move は、直近 3 件（8〜10 番目）のうち 9 番目で大きく躓いたので base_level 2 で、出力しな
    // かったので level 2。2 回目の集計結果の previous_level は、その 2。
    let first = calls[0].stdin.as_deref().unwrap();
    assert!(first.contains(
        "  \"own.move\":\n    base_level: 2\n    provisional: false\n    previous_level: null\n"
    ));
    assert!(!first.contains("previous_level: 3"));
    let second = calls[1].stdin.as_deref().unwrap();
    assert!(second.contains(
        "  \"own.move\":\n    base_level: 2\n    provisional: false\n    previous_level: 2\n"
    ));
    assert!(second.contains(
        "  \"fn.basic\":\n    base_level: 3\n    provisional: false\n    previous_level: 3\n"
    ));

    let analysis = fixture.saved_analysis();
    assert_eq!(analysis.app.based_on_records, 12);
    // own.move は、直近 3 件（10〜12 番目）のうち 12 番目で大きく躓いたので base_level 2。出力しなかったので level 2。
    // 再構築する前の level 3 から 2 なので、定着度の低下。
    let own = &analysis.elements["own.move"];
    assert_eq!((own.level, own.base_level), (2, 2));
    assert_eq!(own.previous_level, Some(3));
    assert!(own.regressed);
    // fn.basic は、再構築する前の分析ファイルに無い。
    assert_eq!(analysis.elements["fn.basic"].previous_level, None);
    assert_eq!(
        fixture.history(),
        [(
            "analysis_20261130T210000.md".to_string(),
            previous_analysis().into_bytes()
        )]
    );
}

/// 解析できない学習記録は、再構築に入らない。試行ログだけがあって学習記録の無いセッション
/// （C のレッスン）も、分析に入らない。
#[test]
fn unreadable_records_and_c_attempt_logs_are_not_rebuilt() {
    let fake = fake_claude(1);
    let fixture = Fixture::new(fake.path(), 3);
    write(
        fixture.data.path(),
        "records/rec_00.md",
        "---\nschema_version: 1\nrecord_id: \"rec_00\"\n---\nUNREADABLE_RECORD_MARKER\n",
    );
    write(
        fixture.data.path(),
        "attempts/20261101T100000_c01-02.json",
        &json!({
            "schema_version": 1,
            "session_id": "20261101T100000_c01-02",
            "lesson_id": "c01-02",
            "kind": "lesson",
            "difficulty": null,
            "started_at": "2026-11-01T10:00:00+09:00",
            "passed_at": "2026-11-01T10:10:00+09:00",
            "ended_at": "2026-11-01T10:11:00+09:00",
            "events": [
                { "type": "submit", "at": "2026-11-01T10:10:00+09:00",
                  "files": { "main.c": "int main(void) { /* C_ATTEMPT_MARKER */ return 0; }\n" },
                  "result": { "status": "passed", "error_codes": [], "passed": 1, "total": 1,
                              "failed_cases": [], "stderr": "" } }
            ]
        })
        .to_string(),
    );

    fixture.rebuild_until_done();

    let calls = fake.calls();
    assert_eq!(calls.len(), 1);
    let stdin = calls[0].stdin.as_deref().unwrap();
    assert!(!stdin.contains("UNREADABLE_RECORD_MARKER"));
    assert!(!stdin.contains("rec_00"));
    assert!(!stdin.contains("C_ATTEMPT_MARKER"));
    assert!(!stdin.contains("c01-02"));
    assert!(stdin.contains("based_on_records: 3\n"));
    for number in 1..=3 {
        assert!(stdin.contains(&record_marker(number)));
    }
    let analysis = fixture.saved_analysis();
    assert_eq!(analysis.app.based_on_records, 3);
    assert_eq!(
        analysis.elements.keys().collect::<Vec<_>>(),
        ["fn.basic", "own.move"]
    );
    // 再構築する前の analysis.md が無いので、previous_level は null で、history/ には何も作らない。
    assert!(
        analysis
            .elements
            .values()
            .all(|state| state.previous_level.is_none())
    );
    assert!(fixture.history().is_empty());
}

/// どのまとまりで AI の出力が検証に失敗しても、ジョブは `invalid_output` で失敗し（再実行を待つ）、`records/`・
/// `analysis/` のファイルは変わらない。失敗したまとまりより後のまとまりは、呼ばない。
#[test]
fn an_invalid_output_in_any_chunk_fails_the_job_and_changes_no_files() {
    for failing in 1..=3 {
        let fake = fake_claude(3);
        // 必須のセクション「更新履歴」が無い。
        let invalid = ai_output(&output_marker(failing)).replace("## 更新履歴", "### 更新履歴");
        fake.set_stdout_for_call(failing, &job_result(&invalid));
        let fixture = Fixture::new(fake.path(), 25);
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

        fixture.rebuild_analysis();
        fixture.expect_update("pending");
        fixture.start_jobs();
        fixture.expect_update("running");
        let failed = fixture.expect_update("pending");
        assert_eq!(failed["attempts"], 1, "{failing}");
        assert_eq!(failed["next_attempt_at"], "2026-11-30T21:00:30+09:00");
        assert_eq!(failed["last_error"]["category"], "invalid_output");
        let detail = failed["last_error"]["detail"].as_str().unwrap();
        assert!(detail.contains("更新履歴"), "{detail}");
        fixture.assert_no_update();

        assert_eq!(fixture.learning_files(), before, "{failing}");
        assert_eq!(fake.calls().len(), failing);
    }
}

/// 2 つ目のまとまりの `claude` の呼び出し中にジョブを止めると、`claude` が止まり、`analysis/` は変わらない。止めて
/// 消したジョブは、`jobs.json` から消える。
#[test]
fn stopping_the_rebuild_job_changes_no_files() {
    let fake = fake_claude(3);
    fake.set_hang_for_call(2);
    let fixture = Fixture::new(fake.path(), 25);
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );
    let before = fixture.learning_files();

    fixture.rebuild_analysis();
    fixture.expect_update("pending");
    fixture.start_jobs();
    fixture.expect_update("running");
    // 2 回目の claude が、指示文を受け取るまで待つ。偽の claude は、呼び出しの記録のディレクトリを作ってから、
    // 引数・環境変数・標準入力の順に書くので、書き終える前の記録を読まないように、最後に書く標準入力の記録が
    // できるのを待つ。
    let deadline = Instant::now() + Duration::from_secs(10);
    while !fake.call_dir(2).join("stdin").exists() {
        assert!(Instant::now() < deadline, "2 回目の claude が起動しない");
        thread::sleep(Duration::from_millis(20));
    }

    let stopped = fixture
        .app
        .state::<JobExecutor>()
        .stop_running_job(StopDisposition::Discard);
    assert!(stopped.is_some());
    fixture.assert_no_update();
    assert!(fixture.data_dir().read_jobs().unwrap().jobs.is_empty());
    assert_eq!(fake.calls().len(), 2);
    assert_eq!(fixture.learning_files(), before);
}

/// 分析ファイルを保存した後、ジョブを終える前に止まった rebuild ジョブが再実行されたとき（分析ファイルの
/// `last_job_id` が、実行中のジョブの `job_id` と同じ）は、`claude` を呼ばず、`records/`・`analysis/` を変えずに、
/// ジョブを `done` にする（ADR 0308）。ほかのジョブの `job_id` のときは、作り直す。
#[test]
fn a_rerun_after_the_rebuild_was_saved_calls_no_claude_and_changes_no_files() {
    let fake = fake_claude(1);
    let fixture = Fixture::new(fake.path(), 3);
    let job_id = fixture.rebuild_analysis();
    fixture.expect_update("pending");
    let saved = previous_analysis().replace(
        "last_job_id: \"job_20261110T210000_001\"",
        &format!("last_job_id: \"{job_id}\""),
    );
    assert!(saved.contains(&job_id));
    write(fixture.data.path(), "analysis/analysis.md", &saved);
    let before = fixture.learning_files();

    fixture.start_jobs();
    fixture.expect_update("running");
    fixture.expect_update("done");
    fixture.assert_no_update();

    assert!(fake.calls().is_empty());
    assert_eq!(fixture.learning_files(), before);
    assert!(fixture.history().is_empty());

    // ほかのジョブの job_id（previous_analysis のまま）なら、作り直す。
    let fake = fake_claude(1);
    let fixture = Fixture::new(fake.path(), 3);
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );
    let job_id = fixture.rebuild_until_done();
    assert_eq!(fake.calls().len(), 1);
    assert_eq!(
        fixture.saved_analysis().app.last_job_id.as_deref(),
        Some(job_id.as_str())
    );
}

/// 記録が 1 件も無いときは、`claude` を呼ばずに、テンプレートにアプリ管理フィールドを合わせた分析ファイルを保存する。
#[test]
fn without_records_the_template_is_saved_without_calling_claude() {
    let fake = FakeClaude::new();
    let fixture = Fixture::new(fake.path(), 0);
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );

    let job_id = fixture.rebuild_until_done();

    assert!(fake.calls().is_empty());
    let analysis = fixture.saved_analysis();
    let template = parse_analysis(TEMPLATE).unwrap();
    assert_eq!(analysis.app.updated_at.as_deref(), Some(NOW));
    assert_eq!(analysis.app.based_on_records, 0);
    assert_eq!(analysis.app.last_record_id, None);
    assert_eq!(analysis.app.last_job_id.as_deref(), Some(job_id.as_str()));
    assert_eq!(analysis.app.activity, template.app.activity);
    assert!(analysis.elements.is_empty());
    assert_eq!(analysis.ai, template.ai);
    assert_eq!(analysis.body, template.body);
    assert_eq!(
        fixture.history(),
        [(
            "analysis_20261130T210000.md".to_string(),
            previous_analysis().into_bytes()
        )]
    );
}

/// `pending` の rebuild ジョブがあるときに `rebuild_analysis` を呼ぶと、同じ `job_id` が返り、ジョブは増えない。
/// 新しく登録したときだけ、`job_updated` が届く。
#[test]
fn rebuild_analysis_returns_the_pending_rebuild_job() {
    let fake = FakeClaude::new();
    let fixture = Fixture::new(fake.path(), 0);

    let first = fixture.rebuild_analysis();
    let registered = fixture.expect_update("pending");
    assert_eq!(registered["job_id"], first.as_str());
    assert_eq!(registered["target_title"], Value::Null);
    let second = fixture.rebuild_analysis();
    assert_eq!(second, first);
    fixture.assert_no_update();

    let jobs = fixture.data_dir().read_jobs().unwrap().jobs;
    assert_eq!(
        jobs.iter()
            .map(|job| (job.job_id.as_str(), job.job_type, job.status))
            .collect::<Vec<_>>(),
        [(first.as_str(), JobType::Rebuild, JobStatus::Pending)]
    );
}

fn is_alive(pid: i32) -> bool {
    // SAFETY: シグナル 0 は送らずに、プロセスがあるかだけを調べる。
    unsafe { libc::kill(pid, 0) == 0 }
}

/// rebuild ジョブの `claude` の呼び出し中に `reset_analysis` すると、`claude` が止まってから戻り、止めた出力は保存
/// されない。ジョブは `attempts` を増やさずに `pending` に戻り、リセットの後に、テンプレートに戻した分析ファイルから
/// 作り直す（`previous_level` は、リセットの前の `level` ではなく `null`。ADR 0295）。
#[test]
fn reset_analysis_stops_the_running_rebuild_job_and_reruns_it_after_the_reset() {
    let fake = fake_claude(4);
    fake.set_hang_for_call(1);
    let fixture = Fixture::new(fake.path(), 25);
    write(
        fixture.data.path(),
        "analysis/analysis.md",
        &previous_analysis(),
    );

    let job_id = fixture.rebuild_analysis();
    fixture.expect_update("pending");
    fixture.start_jobs();
    fixture.expect_update("running");
    let deadline = Instant::now() + Duration::from_secs(10);
    while !fake.call_dir(1).join("stdin").exists() {
        assert!(Instant::now() < deadline, "1 回目の claude が起動しない");
        thread::sleep(Duration::from_millis(20));
    }
    let pid: i32 = fs::read_to_string(fake.call_dir(1).join("pid"))
        .unwrap()
        .parse()
        .unwrap();

    assert_eq!(
        invoke(&fixture.window, LOCAL_URL, "reset_analysis", json!({})),
        Ok(Value::Null)
    );
    assert!(!is_alive(pid), "claude が終わってから戻る");

    let requeued = fixture.expect_update("pending");
    assert_eq!(requeued["job_id"], job_id.as_str());
    assert_eq!(requeued["attempts"], 0);
    fixture.expect_update("running");
    fixture.expect_update("done");
    // 止めた 1 回と、作り直した 3 回（10 件・10 件・5 件）。
    assert_eq!(fake.calls().len(), 4);

    let analysis = fixture.saved_analysis();
    assert_eq!(analysis.app.last_job_id.as_deref(), Some(job_id.as_str()));
    assert_eq!(analysis.elements["own.move"].previous_level, None);
    // 旧版は、リセットの前のものと、リセットで書いたテンプレートの 2 つ（中身だけを、順を問わずに比べる）。
    let mut history: Vec<Vec<u8>> = fixture
        .history()
        .into_iter()
        .map(|(_, bytes)| bytes)
        .collect();
    history.sort();
    assert_eq!(history.len(), 2);
    assert!(history.contains(&previous_analysis().into_bytes()));
    let template = history
        .iter()
        .find(|bytes| **bytes != previous_analysis().into_bytes())
        .unwrap();
    let template = parse_analysis(std::str::from_utf8(template).unwrap()).unwrap();
    assert_eq!(template.app.based_on_records, 0);
    assert!(template.elements.is_empty());
}
