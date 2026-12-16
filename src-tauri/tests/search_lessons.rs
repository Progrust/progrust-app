//! レッスン検索のコマンド `search_lessons`（spec/architecture/commands/content.md「search_lessons」、
//! spec/screens/lesson-search.md）を、モックの実行環境と、一時ディレクトリに作った教材で確かめる。

mod common;

use std::fs;
use std::path::Path;

use common::{LOCAL_URL, app, invoke};
use progrust_lib::content::ContentDir;
use progrust_lib::content::search::LessonSearch;
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Manager, WebviewWindow};

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// レッスン `id` を、`kind`・`title`・`tags` で作る。`get_lesson` で開けるように、動画と演習のファイルも置く。
fn add_lesson(root: &Path, chapter: &str, id: &str, kind: &str, title: &str, tags: &[&str]) {
    let mut lesson = json!({
        "id": id,
        "chapter": chapter,
        "kind": kind,
        "title": title,
        "summary": format!("{id} の説明"),
        "primary_elements": [],
        "secondary_elements": [],
        "estimated_minutes": 10,
    });
    // 章末復習レッスンは `tags` を持たない（spec/content-format/lesson-json.md）。
    if kind != "chapter_review" {
        lesson["tags"] = json!(tags);
    }
    write(
        root,
        &format!("lessons/{id}/lesson.json"),
        &lesson.to_string(),
    );
    if kind != "chapter_review" {
        write(
            root,
            &format!("lessons/{id}/video/script.json"),
            r#"{"scenes":[],"sentences":[]}"#,
        );
    }
    if kind != "video_only" {
        let base = format!("lessons/{id}/exercise");
        write(root, &format!("{base}/problem.md"), "P");
        write(root, &format!("{base}/explanation.md"), "E");
        write(
            root,
            &format!("{base}/starter/main.c"),
            "int main(void) {}\n",
        );
    }
}

/// C の章（c01・c02）と Rust の章（ch01・ch02）の教材。
///
/// - c01: C のレッスン（c01-01。タイトルに無い「malloc」を検索ワードに持つ）、章末復習（c01-review）
/// - c02: 準備中のレッスン（c02-01）だけ
/// - ch01: 通常のレッスン（ch01-01）、動画のみ（ch01-02）、準備中（ch01-03）、章末復習（ch01-review。タイトルに
///   「所有権」を含む）
/// - ch02: タイトルか検索ワードに「共通」を含むレッスン 22 件（ch02-01〜ch02-22）
fn make_content() -> tempfile::TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    let ch02_lessons: Vec<String> = (1..=22).map(|n| format!("ch02-{n:02}")).collect();
    write(
        root,
        "chapters.json",
        &json!([
            { "id": "c01", "title": "C の基本", "description": "", "language": "c",
              "lessons": ["c01-01", "c01-review"] },
            { "id": "c02", "title": "ポインタ", "description": "", "language": "c",
              "lessons": ["c02-01"] },
            { "id": "ch01", "title": "所有権", "description": "",
              "lessons": ["ch01-01", "ch01-02", "ch01-03", "ch01-review"] },
            { "id": "ch02", "title": "共通の章", "description": "", "language": "rust",
              "lessons": ch02_lessons },
        ])
        .to_string(),
    );
    add_lesson(
        root,
        "c01",
        "c01-01",
        "lesson",
        "ヒープの確保と解放",
        &["ヒープ", "malloc", "free"],
    );
    add_lesson(
        root,
        "c01",
        "c01-review",
        "chapter_review",
        "malloc の復習",
        &[],
    );
    add_lesson(
        root,
        "ch01",
        "ch01-01",
        "lesson",
        "所有権のムーブ",
        &["ムーブ", "ownership", "所有者"],
    );
    add_lesson(
        root,
        "ch01",
        "ch01-02",
        "video_only",
        "メモリの仕組み",
        &["スタック", "ヒープ"],
    );
    add_lesson(
        root,
        "ch01",
        "ch01-review",
        "chapter_review",
        "所有権の復習",
        &[],
    );
    // ch02 の奇数番は、検索ワードだけに「共通」を含み、偶数番は、タイトルに「共通」を含む。
    for n in 1..=22 {
        let id = format!("ch02-{n:02}");
        if n % 2 == 1 {
            add_lesson(
                root,
                "ch02",
                &id,
                "video_only",
                &format!("レッスン{n}"),
                &["共通"],
            );
        } else {
            add_lesson(
                root,
                "ch02",
                &id,
                "video_only",
                &format!("共通{n}"),
                &["別"],
            );
        }
    }
    dir
}

fn app_with_content(root: &Path, data: &Path) -> (App<MockRuntime>, WebviewWindow<MockRuntime>) {
    let (app, window) = app();
    // アプリでは起動時（`run` の `setup`）に作る教材と索引を、テストでは一時ディレクトリの教材から作る。
    let content = ContentDir::new(root);
    app.manage(LessonSearch::build(&content));
    app.manage(content);
    app.manage(AppDataDir::new(data));
    (app, window)
}

fn search(window: &WebviewWindow<MockRuntime>, query: &str) -> Result<Value, Value> {
    invoke(
        window,
        LOCAL_URL,
        "search_lessons",
        json!({ "query": query }),
    )
}

fn ids(response: &Value) -> Vec<String> {
    response["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|result| result["lesson_id"].as_str().unwrap().to_string())
        .collect()
}

fn setup() -> (
    tempfile::TempDir,
    App<MockRuntime>,
    WebviewWindow<MockRuntime>,
) {
    let content = make_content();
    let (app, window) = app_with_content(content.path(), &content.path().join("no-app-data"));
    (content, app, window)
}

#[test]
fn full_width_query_finds_a_lesson_by_its_tag() {
    let (_content, _app, window) = setup();
    let response = search(&window, "ｏｗｎｅｒｓｈｉｐ").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([{ "tag": "ownership", "highlights": [{ "start": 0, "end": 9 }] }])
    );
    assert_eq!(response["results"][0]["title_highlights"], json!([]));
}

#[test]
fn a_word_only_in_the_title_finds_the_lesson() {
    let (_content, _app, window) = setup();
    // 「仕組み」は ch01-02 の検索ワードに無く、タイトルにだけある。
    let response = search(&window, "仕組み").unwrap();
    assert_eq!(ids(&response), ["ch01-02"]);
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([{ "start": 4, "end": 7 }])
    );
    assert_eq!(response["results"][0]["matched_tags"], json!([]));
}

#[test]
fn lessons_in_preparation_are_not_searched_and_do_not_fail_the_search() {
    let (_content, _app, window) = setup();
    // ch01-03 と c02-01 は準備中（ディレクトリが無い）。
    let response = search(&window, "所有権").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    let response = search(&window, "ch01-03").unwrap();
    assert_eq!(ids(&response), Vec::<String>::new());
}

#[test]
fn c_lessons_are_found_by_their_tags_and_titles() {
    let (_content, _app, window) = setup();
    let response = search(&window, "malloc").unwrap();
    assert_eq!(ids(&response), ["c01-01"]);
    let response = search(&window, "確保").unwrap();
    assert_eq!(ids(&response), ["c01-01"]);
    // 「ヒープ」は C のレッスン（タイトルと検索ワード）と Rust のレッスン（検索ワード）にある。タイトルにも含む c01-01 が先。
    let response = search(&window, "ヒープ").unwrap();
    assert_eq!(ids(&response), ["c01-01", "ch01-02"]);
}

#[test]
fn all_words_must_be_found_in_the_title_or_any_tag() {
    let (_content, _app, window) = setup();
    // 「所有権」はタイトル、「ownership」は検索ワードにある。
    let response = search(&window, "所有権　ownership").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([{ "start": 0, "end": 3 }])
    );
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([{ "tag": "ownership", "highlights": [{ "start": 0, "end": 9 }] }])
    );
    // 「所有者」と「ムーブ」は、別々の検索ワードにある。
    let response = search(&window, "所有者 ムーブ").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([
            { "tag": "ムーブ", "highlights": [{ "start": 0, "end": 3 }] },
            { "tag": "所有者", "highlights": [{ "start": 0, "end": 3 }] },
        ])
    );
    // どこにも無い語を 1 つでも含めば、一致しない。
    let response = search(&window, "所有権 スタック").unwrap();
    assert_eq!(ids(&response), Vec::<String>::new());
}

#[test]
fn title_matches_come_first_in_learning_order_and_at_most_20() {
    let (_content, _app, window) = setup();
    let response = search(&window, "共通").unwrap();
    // タイトルに含む偶数番 11 件を学習順に、次に検索ワードだけに含む奇数番を学習順に、合わせて 20 件。
    let expected: Vec<String> = (2..=22)
        .step_by(2)
        .chain((1..=17).step_by(2))
        .map(|n| format!("ch02-{n:02}"))
        .collect();
    assert_eq!(expected.len(), 20);
    assert_eq!(ids(&response), expected);
}

#[test]
fn chapter_reviews_and_generated_problems_are_not_searched() {
    let content = make_content();
    let data = tempfile::tempdir().unwrap();
    // タイトルに「所有権」を含む、開ける生成問題を置く。
    write(
        data.path(),
        "generated/20261031T140000/meta.json",
        &json!({
            "schema_version": 1,
            "generation_id": "20261031T140000",
            "status": "ready",
            "settings": { "focus_weak": false, "elements": [], "difficulty": 3, "message": "" },
            "created_at": "2026-10-31T14:00:00+09:00",
            "ready_at": "2026-10-31T14:05:00+09:00",
            "title": "所有権の練習",
            "summary": "所有権の練習",
            "error": null,
            "completion_count": 0,
            "last_completed_at": null,
            "last_passed_session_id": null,
        })
        .to_string(),
    );
    write(
        data.path(),
        "generated/20261031T140000/lesson.json",
        &json!({
            "id": "gen-20261031T140000",
            "kind": "generated",
            "title": "所有権の練習",
            "summary": "所有権の練習",
            "primary_elements": [],
            "secondary_elements": [],
        })
        .to_string(),
    );
    let (_app, window) = app_with_content(content.path(), data.path());
    // 章末復習レッスン（ch01-review「所有権の復習」、c01-review「malloc の復習」）と生成問題は出ない。
    assert_eq!(ids(&search(&window, "所有権").unwrap()), ["ch01-01"]);
    assert_eq!(ids(&search(&window, "復習").unwrap()), Vec::<String>::new());
    assert_eq!(ids(&search(&window, "練習").unwrap()), Vec::<String>::new());
    assert_eq!(ids(&search(&window, "malloc").unwrap()), ["c01-01"]);
}

#[test]
fn overlapping_and_touching_ranges_are_merged_and_sorted() {
    let (_content, _app, window) = setup();
    // 「所有」と「所有権」は重なり、「の」は「所有権」に接する。「ムーブ」は離れている。
    let response = search(&window, "ムーブ 所有 所有権 の").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([{ "start": 0, "end": 7 }])
    );
    let response = search(&window, "所有 所有権").unwrap();
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([{ "start": 0, "end": 3 }])
    );
    // 検索ワード「所有者」の中の「所有」も強調する。
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([{ "tag": "所有者", "highlights": [{ "start": 0, "end": 2 }] }])
    );
}

#[test]
fn highlights_are_utf16_positions_in_the_original_strings() {
    let content = make_content();
    // 全角の英字、サロゲートペアの絵文字、NFKC で長さが変わる文字（「㍿」は「株式会社」になる）、半角カナを含む。
    write(
        content.path(),
        "chapters.json",
        &json!([{ "id": "ch01", "title": "所有権", "description": "", "lessons": ["ch01-01"] }])
            .to_string(),
    );
    add_lesson(
        content.path(),
        "ch01",
        "ch01-01",
        "lesson",
        "🦀Ｒｕｓｔの㍿とﾑｰﾌﾞ",
        &["🦀ｍｏｖｅ", "㍿Box"],
    );
    let (_app, window) = app_with_content(content.path(), &content.path().join("no-app-data"));
    // タイトルの UTF-16 の位置: 🦀 0〜2、Ｒｕｓｔ 2〜6、の 6、㍿ 7、と 8、ﾑｰﾌﾞ 9〜13。
    let response = search(&window, "rust 会社 ムーブ").unwrap();
    assert_eq!(ids(&response), ["ch01-01"]);
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([
            { "start": 2, "end": 6 },
            { "start": 7, "end": 8 },
            { "start": 9, "end": 13 },
        ])
    );
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([{ "tag": "㍿Box", "highlights": [{ "start": 0, "end": 1 }] }])
    );
    let response = search(&window, "MOVE 🦀").unwrap();
    assert_eq!(
        response["results"][0]["title_highlights"],
        json!([{ "start": 0, "end": 2 }])
    );
    assert_eq!(
        response["results"][0]["matched_tags"],
        json!([{ "tag": "🦀ｍｏｖｅ", "highlights": [{ "start": 0, "end": 6 }] }])
    );
}

#[test]
fn chapter_fields_are_the_same_as_get_lesson() {
    let (_content, _app, window) = setup();
    let chapters = invoke(&window, LOCAL_URL, "list_chapters", json!({})).unwrap();
    let chapter_title = |chapter_id: &str| {
        chapters["chapters"]
            .as_array()
            .unwrap()
            .iter()
            .find(|chapter| chapter["id"] == chapter_id)
            .unwrap()["title"]
            .clone()
    };
    for (query, lesson_id) in [
        ("malloc", "c01-01"),
        ("ownership", "ch01-01"),
        ("共通2", "ch02-02"),
    ] {
        let response = search(&window, query).unwrap();
        let result = &response["results"][0];
        assert_eq!(result["lesson_id"], lesson_id);
        let lesson = invoke(
            &window,
            LOCAL_URL,
            "get_lesson",
            json!({ "lesson_id": lesson_id }),
        )
        .unwrap();
        assert_eq!(
            result["chapter_id"], lesson["lesson"]["chapter"],
            "{lesson_id}"
        );
        assert_eq!(
            result["chapter_title"],
            chapter_title(result["chapter_id"].as_str().unwrap()),
            "{lesson_id}"
        );
        assert_eq!(result["language"], lesson["language"], "{lesson_id}");
        assert_eq!(
            result["chapter_number"], lesson["chapter_number"],
            "{lesson_id}"
        );
        assert_eq!(result["title"], lesson["lesson"]["title"], "{lesson_id}");
    }
    // C のレッスンは、言語が c で、章の番号が C の章の中での番号。Rust の ch02 は、C の章の後でも第2章。
    let c = &search(&window, "malloc").unwrap()["results"][0];
    assert_eq!(
        (c["language"].clone(), c["chapter_number"].clone()),
        (json!("c"), json!(1))
    );
    let rust = &search(&window, "共通2").unwrap()["results"][0];
    assert_eq!(
        (rust["language"].clone(), rust["chapter_number"].clone()),
        (json!("rust"), json!(2))
    );
}

#[test]
fn no_words_returns_no_results() {
    let (_content, _app, window) = setup();
    for query in ["", " ", "\u{3000}", " \u{3000} \t"] {
        let response = search(&window, query).unwrap();
        assert_eq!(response, json!({ "results": [] }), "{query:?}");
    }
}

#[test]
fn an_unreadable_lesson_json_fails_the_search_but_not_the_build() {
    let content = make_content();
    // ディレクトリがあり、`lesson.json` が無いレッスンは、準備中ではなく、読めない教材である（list_chapters と同じ）。
    fs::create_dir_all(content.path().join("lessons/ch01-03")).unwrap();
    let (_app, window) = app_with_content(content.path(), &content.path().join("no-app-data"));
    let error = search(&window, "所有権").unwrap_err();
    assert_eq!(error["code"], "io_error");
}

#[test]
fn a_searched_lesson_without_tags_fails_the_search() {
    let content = make_content();
    // `kind` が `lesson` のレッスンの `tags` は必須（spec/content-format/lesson-json.md）。
    write(
        content.path(),
        "lessons/ch01-01/lesson.json",
        &json!({
            "id": "ch01-01",
            "chapter": "ch01",
            "kind": "lesson",
            "title": "所有権のムーブ",
            "summary": "",
            "primary_elements": [],
            "secondary_elements": [],
            "estimated_minutes": 10,
        })
        .to_string(),
    );
    let (_app, window) = app_with_content(content.path(), &content.path().join("no-app-data"));
    let error = search(&window, "所有権").unwrap_err();
    assert_eq!(error["code"], "internal");
}

#[test]
fn lessons_with_every_word_in_the_title_come_before_earlier_lessons_matched_partly_by_tags() {
    let content = make_content();
    write(
        content.path(),
        "chapters.json",
        &json!([{ "id": "ch01", "title": "所有権", "description": "",
                  "lessons": ["ch01-01", "ch01-02", "ch01-03"] }])
        .to_string(),
    );
    // ch01-01: 2 つの語とも検索ワードにだけある。ch01-02: 「所有権」はタイトル、「ムーブ」は検索ワードにある。
    // ch01-03: 2 つの語ともタイトルにある。
    add_lesson(
        content.path(),
        "ch01",
        "ch01-01",
        "video_only",
        "基本",
        &["所有権", "ムーブ"],
    );
    add_lesson(
        content.path(),
        "ch01",
        "ch01-02",
        "video_only",
        "所有権の基本",
        &["ムーブ"],
    );
    add_lesson(
        content.path(),
        "ch01",
        "ch01-03",
        "video_only",
        "所有権のムーブ",
        &["move"],
    );
    let (_app, window) = app_with_content(content.path(), &content.path().join("no-app-data"));
    // すべての語がタイトルにある ch01-03 が先で、残りは学習順。
    let response = search(&window, "所有権 ムーブ").unwrap();
    assert_eq!(ids(&response), ["ch01-03", "ch01-01", "ch01-02"]);
}

#[test]
fn bundled_sample_c_lesson_is_found() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../content");
    let (_app, window) = app_with_content(&root, &root.join("no-app-data"));
    let response = search(&window, "Use After Free").unwrap();
    let result = response["results"]
        .as_array()
        .unwrap()
        .iter()
        .find(|result| result["lesson_id"] == "c03-03")
        .expect("c03-03 が見つかる");
    assert_eq!(result["language"], "c");
    assert_eq!(result["chapter_number"], 3);
    assert_eq!(result["chapter_id"], "c03");
}
