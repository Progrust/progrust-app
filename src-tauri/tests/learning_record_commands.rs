//! コマンド `get_dashboard`・`list_unreadable_records`（spec/architecture/commands/learning-record.md）を、モックの実行環境と、
//! 一時ディレクトリに作った教材・学習者データで確かめる。

mod common;

use std::fs;
use std::path::Path;

use common::{LOCAL_URL, app, invoke};
use progrust_lib::content::ContentDir;
use progrust_lib::generation::{GenerationMeta, GenerationSettings, GenerationStatus};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Manager, WebviewWindow};

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 教材: `chapter_count` 章。各章は、準備中でない c（章の番号）-1〜3 と、準備中の c（章の番号）-p。
fn make_content(chapter_count: usize) -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let mut chapters = Vec::new();
    for c in 1..=chapter_count {
        let ids: Vec<String> = ["1", "2", "3", "p"]
            .iter()
            .map(|n| format!("c{c:02}-{n}"))
            .collect();
        for id in &ids[..3] {
            write(
                root,
                &format!("lessons/{id}/lesson.json"),
                &json!({
                    "id": id, "kind": "video_only",
                    "title": format!("{id} のタイトル"), "summary": format!("{id} の概要"),
                })
                .to_string(),
            );
        }
        chapters.push(json!({
            "id": format!("ch{c:02}"), "title": format!("第{c}章"), "description": "", "lessons": ids,
        }));
    }
    write(root, "chapters.json", &Value::Array(chapters).to_string());
    dir
}

fn app_with(content: &Path, data: &Path) -> (App<MockRuntime>, WebviewWindow<MockRuntime>) {
    let (app, window) = app();
    app.manage(ContentDir::new(content));
    app.manage(AppDataDir::new(data));
    (app, window)
}

fn completed_entry(id: &str) -> (String, Value) {
    let at = "2026-10-31T10:00:00+09:00";
    (
        id.to_string(),
        json!({
            "status": "completed", "first_completed_at": at, "last_completed_at": at,
            "completion_count": 1, "last_opened_at": at, "last_sentence_id": null,
            "video_watched": true, "last_passed_session_id": null,
        }),
    )
}

fn write_completed(data: &Path, ids: &[String]) {
    let lessons: serde_json::Map<String, Value> =
        ids.iter().map(|id| completed_entry(id)).collect();
    write(
        data,
        "progress.json",
        &json!({ "schema_version": 1, "lessons": lessons }).to_string(),
    );
}

fn get_dashboard(window: &WebviewWindow<MockRuntime>) -> Value {
    invoke(window, LOCAL_URL, "get_dashboard", json!({})).unwrap()
}

fn chapter_ids(dashboard: &Value) -> Vec<String> {
    dashboard["chapters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| c["id"].as_str().unwrap().to_string())
        .collect()
}

fn ids(from: usize, to: usize) -> Vec<String> {
    (from..=to).map(|i| format!("ch{i:02}")).collect()
}

#[test]
fn without_any_learning_record_the_dashboard_does_not_fail() {
    let content = make_content(3);
    let data = tempfile::tempdir().unwrap();
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    assert_eq!(
        dashboard["next_lesson"],
        json!({
            "lesson_id": "c01-1", "chapter_id": "ch01", "chapter_title": "第1章",
            "language": "rust", "chapter_number": 1,
            "title": "c01-1 のタイトル", "summary": "c01-1 の概要", "started": false,
        })
    );
    assert_eq!(
        dashboard["lesson_counts"],
        json!({ "completed": 0, "total": 9 })
    );
    assert_eq!(chapter_ids(&dashboard), ids(1, 3));
    assert_eq!(
        dashboard["analysis"],
        json!({
            "state": "none", "weak_elements": [], "review_due_elements": [],
            "regressed_elements": [], "last_4_weeks": [], "summary_md": null,
        })
    );
    // 読むだけで、ファイルは作らない。
    assert!(!data.path().join("progress.json").exists());
}

#[test]
fn when_the_next_lesson_is_in_chapter_4_chapters_2_to_10_are_shown() {
    let content = make_content(23);
    let data = tempfile::tempdir().unwrap();
    let done: Vec<String> = (1..=3)
        .flat_map(|c| (1..=3).map(move |n| format!("c{c:02}-{n}")))
        .collect();
    write_completed(data.path(), &done);
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    assert_eq!(dashboard["next_lesson"]["chapter_id"], "ch04");
    assert_eq!(chapter_ids(&dashboard), ids(2, 10));
    assert_eq!(
        dashboard["chapters"][0],
        json!({ "id": "ch02", "title": "第2章", "language": "rust", "number": 2, "completed": 3, "total": 3 })
    );
}

#[test]
fn lessons_in_preparation_are_not_counted_in_the_totals() {
    // 各章 4 レッスンのうち 1 レッスンが準備中。第1章の 3 レッスンのうち 2 つを完了した。
    let content = make_content(2);
    let data = tempfile::tempdir().unwrap();
    write_completed(data.path(), &["c01-1".to_string(), "c01-2".to_string()]);
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    assert_eq!(
        dashboard["lesson_counts"],
        json!({ "completed": 2, "total": 6 })
    );
    assert_eq!(
        dashboard["chapters"][0],
        json!({ "id": "ch01", "title": "第1章", "language": "rust", "number": 1, "completed": 2, "total": 3 })
    );
    assert_eq!(dashboard["next_lesson"]["lesson_id"], "c01-3");
}

#[test]
fn when_everything_is_completed_there_is_no_next_lesson_and_the_last_chapters_are_shown() {
    let content = make_content(12);
    let data = tempfile::tempdir().unwrap();
    let done: Vec<String> = (1..=12)
        .flat_map(|c| (1..=3).map(move |n| format!("c{c:02}-{n}")))
        .collect();
    write_completed(data.path(), &done);
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    assert_eq!(dashboard["next_lesson"], Value::Null);
    assert_eq!(
        dashboard["lesson_counts"],
        json!({ "completed": 36, "total": 36 })
    );
    assert_eq!(chapter_ids(&dashboard), ids(4, 12));
}

/// C の章 `c01`〜`c03`（`language: "c"`）と、Rust の章 `ch01`〜`ch06` を並べた教材。各章に準備中でない 1 レッスン `{章 ID}-1`。
fn make_mixed_content() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let mut chapters = Vec::new();
    for (id, language) in (1..=3)
        .map(|i| (format!("c{i:02}"), Some("c")))
        .chain((1..=6).map(|i| (format!("ch{i:02}"), None)))
    {
        let lesson_id = format!("{id}-1");
        write(
            root,
            &format!("lessons/{lesson_id}/lesson.json"),
            &json!({
                "id": lesson_id, "kind": "video_only",
                "title": format!("{lesson_id} のタイトル"), "summary": "概要",
            })
            .to_string(),
        );
        let mut chapter = json!({
            "id": id, "title": format!("{id} の章"), "description": "", "lessons": [lesson_id],
        });
        if let Some(language) = language {
            chapter["language"] = json!(language);
        }
        chapters.push(chapter);
    }
    write(root, "chapters.json", &Value::Array(chapters).to_string());
    dir
}

#[test]
fn when_the_next_lesson_is_in_c_chapter_1_the_nine_chapters_are_c_1_to_3_and_rust_1_to_6() {
    let content = make_mixed_content();
    let data = tempfile::tempdir().unwrap();
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    // 一度もレッスンを開いていないので、推奨レッスンは C 第1章の最初のレッスン。
    assert_eq!(
        dashboard["next_lesson"],
        json!({
            "lesson_id": "c01-1", "chapter_id": "c01", "chapter_title": "c01 の章",
            "language": "c", "chapter_number": 1,
            "title": "c01-1 のタイトル", "summary": "概要", "started": false,
        })
    );
    let tiles: Vec<(String, String, u64)> = dashboard["chapters"]
        .as_array()
        .unwrap()
        .iter()
        .map(|c| {
            (
                c["id"].as_str().unwrap().to_string(),
                c["language"].as_str().unwrap().to_string(),
                c["number"].as_u64().unwrap(),
            )
        })
        .collect();
    let expected: Vec<(String, String, u64)> = (1..=3)
        .map(|i| (format!("c{i:02}"), "c".to_string(), i))
        .chain((1..=6).map(|i| (format!("ch{i:02}"), "rust".to_string(), i)))
        .collect();
    assert_eq!(tiles, expected);
}

#[test]
fn completing_a_c_lesson_increases_the_counts() {
    let content = make_mixed_content();
    let data = tempfile::tempdir().unwrap();
    write_completed(data.path(), &["c01-1".to_string()]);
    let (_app, window) = app_with(content.path(), data.path());
    let dashboard = get_dashboard(&window);
    assert_eq!(
        dashboard["lesson_counts"],
        json!({ "completed": 1, "total": 9 })
    );
    assert_eq!(
        dashboard["chapters"][0],
        json!({ "id": "c01", "title": "c01 の章", "language": "c", "number": 1, "completed": 1, "total": 1 })
    );
    assert_eq!(dashboard["next_lesson"]["lesson_id"], "c02-1");
}

// --- list_unreadable_records ---

/// 解析できる学習記録（record-file.md の例）。
const READABLE_RECORD: &str = "---
schema_version: 1
record_id: \"2026-10-31_ch04-04_01\"
session_id: \"20261031T130200_ch04-04\"
lesson_id: \"ch04-04\"
kind: \"lesson\"
title: \"所有権のムーブ\"
difficulty: null
elements:
  primary: [\"ownership.move\"]
  secondary: []
started_at: \"2026-10-31T13:02:00+09:00\"
completed_at: \"2026-10-31T13:25:00+09:00\"
active_minutes: 18
run_count: 6
submit_count: 2
first_submit_passed: false
error_codes: [\"E0382\"]
questions_asked: 1
outcome: smooth
stumbles: []
smooth_elements: [\"ownership.move\"]
---

# 所有権のムーブ 学習記録
";

/// 1 章の教材に、要素マスタ（`ownership.move` だけ）を足したもの。
fn make_content_with_elements() -> tempfile::TempDir {
    let content = make_content(1);
    write(
        content.path(),
        "elements.json",
        &json!([{
            "id": "ownership.move", "chapter": "ch01", "name": "所有権のムーブ",
            "description": "ムーブ", "related_errors": ["E0382"],
        }])
        .to_string(),
    );
    content
}

fn list_unreadable_records(window: &WebviewWindow<MockRuntime>) -> Value {
    invoke(window, LOCAL_URL, "list_unreadable_records", json!({})).unwrap()
}

#[test]
fn without_records_directory_no_unreadable_records_are_returned() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    let (_app, window) = app_with(content.path(), data.path());
    assert_eq!(list_unreadable_records(&window), json!({ "records": [] }));
    assert!(!data.path().join("records").exists());
}

/// YAML として読めない記録、`schema_version` が無い記録、集計に使う項目が欠けた記録、要素マスタに無い要素 ID の
/// 記録は、理由つきで、ファイル名の順に
/// 返る。解析できる記録と、`.md` で終わらないファイルと、`.` で始まる名前のファイルは返らない。
#[test]
fn unreadable_records_are_returned_with_reasons() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    write(
        data.path(),
        "records/2026-10-31_ch04-04_01.md",
        READABLE_RECORD,
    );
    write(
        data.path(),
        "records/c-not-yaml.md",
        &READABLE_RECORD.replace("run_count: 6", "run_count: 6: 7"),
    );
    write(
        data.path(),
        "records/a-no-version.md",
        &READABLE_RECORD.replace("schema_version: 1\n", ""),
    );
    write(
        data.path(),
        "records/b-no-completed-at.md",
        &READABLE_RECORD.replace("completed_at: \"2026-10-31T13:25:00+09:00\"\n", ""),
    );
    write(
        data.path(),
        "records/d-unknown-element.md",
        &READABLE_RECORD.replace(
            "smooth_elements: [\"ownership.move\"]",
            "smooth_elements: [\"ownership.mvoe\"]",
        ),
    );
    write(data.path(), "records/notes.txt", "メモ");
    write(data.path(), "records/.draft.md", "壊れた記録");
    let (_app, window) = app_with(content.path(), data.path());

    let records = list_unreadable_records(&window)["records"].clone();
    let records = records.as_array().unwrap();
    let names: Vec<&str> = records
        .iter()
        .map(|record| record["file_name"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        [
            "a-no-version.md",
            "b-no-completed-at.md",
            "c-not-yaml.md",
            "d-unknown-element.md"
        ]
    );
    assert_eq!(records[0]["reason"], "`schema_version` がありません。");
    assert_eq!(records[1]["reason"], "`completed_at` がありません。");
    assert_eq!(
        records[2]["reason"],
        "15 行目: frontmatter を YAML として読めません。"
    );
    assert_eq!(
        records[3]["reason"],
        "22 行目: `smooth_elements` の「ownership.mvoe」は要素マスタにありません。"
    );
    for record in records {
        assert_eq!(
            record.as_object().unwrap().keys().collect::<Vec<_>>(),
            ["file_name", "reason"]
        );
    }
}

// --- get_dashboard の分析に関する項目 ---

fn empty_analysis() -> Value {
    json!({
        "state": "none", "weak_elements": [], "review_due_elements": [], "regressed_elements": [],
        "last_4_weeks": [], "summary_md": null,
    })
}

/// 分析ファイル。要素は `ownership.move` だけ。`level` 2・`last_practiced` 2020-01-01 で、保存した `review_due` は
/// わざと `false` にする（トップページは保存した値を使わず、呼んだ日で計算し直す）。
fn analysis_file(based_on_records: u64, body: &str) -> String {
    format!(
        "---
schema_version: 1
updated_at: \"2020-01-02T10:00:00+09:00\"
based_on_records: {based_on_records}
last_record_id: \"2020-01-01_ch04-04_01\"
last_job_id:
activity:
  total_records: 1
  total_active_minutes: 18
  last_4_weeks: [0, 0, 0, 7]
  last_studied: 2020-01-01
elements:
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
    last_practiced: 2020-01-01
    last_stumbled: 2020-01-01
    recurring_patterns: []
    review_due: false
focus_recommendation: []
recommended_difficulty: 1
---
{body}"
    )
}

const ANALYSIS_BODY: &str = "
# 学習分析

## 総評

所有権でよく間違えます。

## 苦手分野
";

/// 2020 年の学習記録（`ownership.move` が主要素）。
fn old_record() -> String {
    READABLE_RECORD
        .replace("2026-10-31T13:02:00+09:00", "2020-01-01T13:02:00+09:00")
        .replace("2026-10-31T13:25:00+09:00", "2020-01-01T13:25:00+09:00")
}

#[test]
fn a_c_lesson_attempt_without_a_learning_record_yet_leaves_the_analysis_none() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    // C のレッスンに正解した試行ログ。学習記録（`records/`）と `analysis.md` は、まだ無い。
    write(
        data.path(),
        "attempts/20261031T130000_c01-1.json",
        &json!({
            "schema_version": 1, "session_id": "20261031T130000_c01-1", "lesson_id": "c01-1",
            "kind": "lesson", "difficulty": null,
            "started_at": "2026-10-31T13:00:00+09:00", "passed_at": "2026-10-31T13:10:00+09:00",
            "ended_at": null,
            "events": [{ "type": "submit", "at": "2026-10-31T13:10:00+09:00",
                "files": { "main.c": "int main(void) { return 0; }\n" },
                "result": { "status": "passed", "error_codes": [], "passed": 1, "total": 1,
                            "failed_cases": [], "stderr": "" } }],
        })
        .to_string(),
    );
    let (_app, window) = app_with(content.path(), data.path());
    assert_eq!(get_dashboard(&window)["analysis"], empty_analysis());
}

/// C のレッスンだけを学んでいて、分析に要素が 1 つも無いときも、総評と学習ペースを返す。要素の配列は空になる。
#[test]
fn an_analysis_of_only_c_records_has_the_summary_and_pace_without_elements() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    let now = chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false);
    let record = READABLE_RECORD
        .replace("2026-10-31T13:02:00+09:00", &now)
        .replace("2026-10-31T13:25:00+09:00", &now)
        .replace("lesson_id: \"ch04-04\"", "lesson_id: \"c01-1\"")
        .replace("[\"ownership.move\"]", "[]");
    write(data.path(), "records/2026-10-31_c01-1_01.md", &record);
    let text = analysis_file(1, ANALYSIS_BODY);
    let elements_start = text.find("elements:\n").unwrap();
    let ai_start = text.find("focus_recommendation:").unwrap();
    let ai_end = ai_start + text[ai_start..].find('\n').unwrap();
    let c_only = format!(
        "{}elements: {{}}\nfocus_recommendation: []{}",
        &text[..elements_start],
        &text[ai_end..]
    );
    write(data.path(), "analysis/analysis.md", &c_only);
    let (_app, window) = app_with(content.path(), data.path());
    assert_eq!(
        get_dashboard(&window)["analysis"],
        json!({
            "state": "ok",
            "weak_elements": [],
            "review_due_elements": [],
            "regressed_elements": [],
            "last_4_weeks": [0, 0, 0, 1],
            "summary_md": "所有権でよく間違えます。",
        })
    );
}

#[test]
fn an_analysis_based_on_no_records_is_none() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    write(
        data.path(),
        "analysis/analysis.md",
        &analysis_file(0, ANALYSIS_BODY),
    );
    let (_app, window) = app_with(content.path(), data.path());
    assert_eq!(get_dashboard(&window)["analysis"], empty_analysis());
}

#[test]
fn an_unreadable_analysis_file_gives_the_unreadable_state_with_empty_values() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    write(
        data.path(),
        "analysis/analysis.md",
        &analysis_file(1, ANALYSIS_BODY).replace("based_on_records: 1", "based_on_records: 1: 2"),
    );
    write(
        data.path(),
        "records/2020-01-01_ch04-04_01.md",
        &old_record(),
    );
    let (_app, window) = app_with(content.path(), data.path());
    let mut expected = empty_analysis();
    expected["state"] = json!("unreadable");
    assert_eq!(get_dashboard(&window)["analysis"], expected);
}

#[test]
fn a_readable_analysis_is_shown_with_the_review_due_and_pace_of_the_day() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    // 保存したのは 2020 年。今日までに日がたっているので、保存した `review_due: false` ではなく、`true` になる。
    // 保存した `last_4_weeks` の `[0, 0, 0, 7]` ではなく、記録から数え直した値（今日の週に記録は無い）になる。
    write(
        data.path(),
        "analysis/analysis.md",
        &analysis_file(1, ANALYSIS_BODY),
    );
    write(
        data.path(),
        "records/2020-01-01_ch04-04_01.md",
        &old_record(),
    );
    let (_app, window) = app_with(content.path(), data.path());
    let element = json!({
        "id": "ownership.move", "name": "所有権のムーブ", "chapter_id": "ch01",
        "level": 2, "provisional": false,
    });
    assert_eq!(
        get_dashboard(&window)["analysis"],
        json!({
            "state": "ok",
            "weak_elements": [element],
            "review_due_elements": [element],
            "regressed_elements": [],
            "last_4_weeks": [0, 0, 0, 0],
            "summary_md": "所有権でよく間違えます。",
        })
    );
}

#[test]
fn the_pace_counts_the_records_of_this_week() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    write(
        data.path(),
        "analysis/analysis.md",
        &analysis_file(1, ANALYSIS_BODY),
    );
    let now = chrono::Local::now().to_rfc3339_opts(chrono::SecondsFormat::Secs, false);
    write(
        data.path(),
        "records/now.md",
        &READABLE_RECORD
            .replace("2026-10-31T13:02:00+09:00", &now)
            .replace("2026-10-31T13:25:00+09:00", &now),
    );
    let (_app, window) = app_with(content.path(), data.path());
    let analysis = get_dashboard(&window)["analysis"].clone();
    assert_eq!(analysis["last_4_weeks"], json!([0, 0, 0, 1]));
}

#[test]
fn an_element_missing_from_the_master_is_not_listed() {
    let content = make_content_with_elements();
    let data = tempfile::tempdir().unwrap();
    write(
        data.path(),
        "analysis/analysis.md",
        &analysis_file(1, ANALYSIS_BODY).replace("  ownership.move:", "  ownership.gone:"),
    );
    write(
        data.path(),
        "records/2020-01-01_ch04-04_01.md",
        &old_record(),
    );
    let (_app, window) = app_with(content.path(), data.path());
    let analysis = get_dashboard(&window)["analysis"].clone();
    assert_eq!(analysis["state"], "ok");
    assert_eq!(analysis["weak_elements"], json!([]));
    assert_eq!(analysis["review_due_elements"], json!([]));
}

/// `{app_data_dir}` の下のファイルの、パスと中身。
fn files_under(root: &Path, relative: &str) -> Vec<(std::path::PathBuf, Vec<u8>)> {
    fn walk(dir: &Path, root: &Path, files: &mut Vec<(std::path::PathBuf, Vec<u8>)>) {
        let Ok(entries) = fs::read_dir(dir) else {
            return;
        };
        for entry in entries {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(&path, root, files);
            } else {
                let relative = path.strip_prefix(root).unwrap().to_path_buf();
                files.push((relative, fs::read(&path).unwrap()));
            }
        }
    }
    let mut files = Vec::new();
    walk(&root.join(relative), root, &mut files);
    files.sort();
    files
}

/// 「学習履歴をすべてリセット」（`reset_all`）の後、トップページは学習記録がない状態になり、全レッスンが未着手になる。
/// `attempts/`・`records/`・`analysis/`・`jobs.json`・`progress.json`・`drafts/` を消し、`generated/` と
/// `settings.json` と `workspace/` は消さない（spec/screens/settings-screen.md「設定項目」、ADR 0036）。
/// `meta.json` を読み込めない生成問題（ここでは、名前が `generation_id` の形でないもの）は、書き換えない。
#[test]
fn reset_all_clears_the_learning_history_and_keeps_generated_settings_and_workspace() {
    let content = make_content(3);
    let data = tempfile::tempdir().unwrap();
    let root = data.path();
    write_completed(root, &["c01-1".to_string(), "c01-2".to_string()]);
    write(root, "attempts/20261031T100000_c01-1.json", "{}");
    write(root, "records/2026-10-31_c01-1_01.md", "記録");
    write(root, "analysis/analysis.md", "解析できない分析ファイル");
    write(root, "analysis/history/analysis_20261031T100000.md", "旧版");
    write(root, "drafts/c01-1.json", "{}");
    write(
        root,
        "jobs.json",
        &json!({ "schema_version": 1, "jobs": [{
            "job_id": "job_20261031T100000_001", "type": "rebuild", "session_id": null,
            "record_id": null, "generation_id": null, "status": "failed", "attempts": 4,
            "next_attempt_at": null, "last_error": { "category": "timeout", "detail": null },
            "created_at": "2026-10-31T10:00:00+09:00", "updated_at": "2026-10-31T10:00:00+09:00",
        }] })
        .to_string(),
    );
    write(root, "settings.json", "{\"schema_version\": 2}");
    write(
        root,
        "generated/gen_001/meta.json",
        "{\"title\": \"生成問題\"}",
    );
    write(root, "generated/gen_001/src/main.rs", "fn main() {}");
    write(root, "workspace/Cargo.toml", "[workspace]");
    let generated = files_under(root, "generated");
    let workspace = files_under(root, "workspace");
    let (_app, window) = app_with(content.path(), root);

    let before = get_dashboard(&window);
    assert_eq!(before["analysis"]["state"], "unreadable");
    assert_eq!(before["lesson_counts"]["completed"], 2);

    assert_eq!(
        invoke(&window, LOCAL_URL, "reset_all", json!({})),
        Ok(Value::Null)
    );

    let after = get_dashboard(&window);
    assert_eq!(after["analysis"]["state"], "none");
    assert_eq!(after["lesson_counts"]["completed"], 0);
    assert_eq!(after["next_lesson"]["lesson_id"], "c01-1");
    assert_eq!(after["next_lesson"]["started"], false);
    assert!(
        after["chapters"]
            .as_array()
            .unwrap()
            .iter()
            .all(|chapter| chapter["completed"] == 0)
    );
    let progress = invoke(&window, LOCAL_URL, "get_progress", json!({})).unwrap();
    assert_eq!(progress["lessons"], json!({}));
    let jobs = invoke(&window, LOCAL_URL, "list_jobs", json!({})).unwrap();
    assert_eq!(jobs["jobs"], json!([]));

    for removed in [
        "attempts",
        "records",
        "analysis",
        "drafts",
        "jobs.json",
        "progress.json",
    ] {
        assert!(!root.join(removed).exists(), "{removed} が残っている");
    }
    assert_eq!(
        fs::read_to_string(root.join("settings.json")).unwrap(),
        "{\"schema_version\": 2}"
    );
    assert_eq!(files_under(root, "generated"), generated);
    assert_eq!(files_under(root, "workspace"), workspace);
}

/// 生成問題を、依頼した日時 `requested_at` で作る（`generating`）。
fn create_generation(data: &AppDataDir, requested_at: &str) -> String {
    data.create_generation(
        GenerationSettings {
            focus_weak: false,
            elements: vec!["ownership.move".into()],
            difficulty: 2,
            message: String::new(),
        },
        chrono::DateTime::parse_from_rfc3339(requested_at).unwrap(),
    )
    .unwrap()
    .generation_id
}

fn generation_meta(data: &AppDataDir, generation_id: &str) -> GenerationMeta {
    data.read_generation_meta(generation_id).unwrap().unwrap()
}

/// `reset_all` の後も、生成問題は残り（`meta.json` 以外のファイルは変わらない）、`meta.json` の完了の項目
/// （`completion_count`・`last_completed_at`・`last_passed_session_id`）が初期値に戻る。`ready`・`failed` の生成問題の
/// 状態と、ほかの項目は変わらない。generate ジョブの無い生成中の問題も、「学習履歴のリセットで生成を止めました」の
/// `failed` になる（spec/screens/settings-screen.md「設定項目」、ADR 0036、ADR 0311）。
#[test]
fn reset_all_keeps_generated_problems_and_resets_their_completion() {
    let content = make_content(1);
    let data = tempfile::tempdir().unwrap();
    let root = data.path();
    let data_dir = AppDataDir::new(root);
    let ready = create_generation(&data_dir, "2026-10-31T14:00:00+09:00");
    let failed = create_generation(&data_dir, "2026-10-31T15:00:00+09:00");
    let generating = create_generation(&data_dir, "2026-10-31T16:00:00+09:00");
    // ready の生成問題は、lesson.json と exercise/ を持つ。
    let mut meta = generation_meta(&data_dir, &ready);
    meta.status = GenerationStatus::Ready;
    meta.ready_at = Some("2026-10-31T14:02:10+09:00".into());
    meta.title = Some("在庫リストの集計".into());
    meta.summary = Some("ベクタを集計する".into());
    data_dir
        .write_json(format!("generated/{ready}/meta.json"), &meta)
        .unwrap();
    write(
        root,
        &format!("generated/{ready}/lesson.json"),
        &json!({ "id": format!("gen-{ready}"), "kind": "generated" }).to_string(),
    );
    write(
        root,
        &format!("generated/{ready}/exercise/problem.md"),
        "## 問題",
    );
    write(
        root,
        &format!("generated/{ready}/exercise/starter/src/main.rs"),
        "fn main() {}",
    );
    data_dir
        .mark_generation_failed(&failed, "生成した問題が検証に通りませんでした")
        .unwrap();
    for (id, count) in [(&ready, 3), (&failed, 1), (&generating, 0)] {
        for n in 0..count {
            data_dir
                .record_generated_pass(
                    id,
                    &format!("20261031T17000{n}_gen-{id}"),
                    &format!("2026-10-31T17:00:0{n}+09:00"),
                )
                .unwrap();
        }
    }
    let ready_before = generation_meta(&data_dir, &ready);
    let failed_before = generation_meta(&data_dir, &failed);
    assert_eq!(ready_before.completion_count, 3);
    let other_files = |id: &str| -> Vec<_> {
        files_under(root, &format!("generated/{id}"))
            .into_iter()
            .filter(|(path, _)| !path.ends_with("meta.json"))
            .collect()
    };
    let ready_files = other_files(&ready);
    assert_eq!(ready_files.len(), 3);
    let (_app, window) = app_with(content.path(), root);

    assert_eq!(
        invoke(&window, LOCAL_URL, "reset_all", json!({})),
        Ok(Value::Null)
    );

    for (id, before) in [(&ready, ready_before), (&failed, failed_before)] {
        let after = generation_meta(&data_dir, id);
        assert_eq!(after.completion_count, 0, "{id}");
        assert_eq!(after.last_completed_at, None, "{id}");
        assert_eq!(after.last_passed_session_id, None, "{id}");
        assert_eq!(
            GenerationMeta {
                completion_count: 0,
                last_completed_at: None,
                last_passed_session_id: None,
                ..before
            },
            after
        );
    }
    assert_eq!(other_files(&ready), ready_files);
    let after = generation_meta(&data_dir, &generating);
    assert_eq!(after.status, GenerationStatus::Failed);
    assert_eq!(
        after.error.as_deref(),
        Some("学習履歴のリセットで生成を止めました")
    );
    let listed: Vec<String> = data_dir
        .list_generated()
        .unwrap()
        .into_iter()
        .map(|problem| problem.meta.generation_id)
        .collect();
    assert_eq!(listed, [generating, failed, ready]);
}
