//! コマンド `get_dashboard`・`list_unreadable_records`（spec/architecture/commands/learning-record.md）を、モックの実行環境と、
//! 一時ディレクトリに作った教材・学習者データで確かめる。

mod common;

use std::fs;
use std::path::Path;

use common::{LOCAL_URL, app, invoke};
use progrust_lib::content::ContentDir;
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
