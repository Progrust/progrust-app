//! 問題生成の入力の組み立て（spec/exercise-generation/ai-input.md）を、一時ディレクトリに作った教材・学習者データと、
//! リポジトリの指示文（`prompts/`）と、ビルドスクリプトが写した問題生成の文書（`gen/bundled/generation-rules/`）で
//! 確かめる。

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};

use super::*;
use crate::analysis::{ElementState, Trend, parse_analysis, render_analysis};
use crate::generation::meta::{GenerationMeta, meta_file};
use crate::progress::LessonProgress;

/// 教材を作る。
///
/// - c01（C の章）: c01-01（主要素 `c1` を持たせる。C のレッスンは要素を持たないが、言語で除くことを確かめるため）
/// - ch01: ch01-01（`a1`）、ch01-02（`a2`、`gone`）、ch01-03（準備中）
/// - ch10: ch10-04（`m1`）
fn write_content(root: &Path) {
    write_json(
        &root.join("chapters.json"),
        json!([
            { "id": "c01", "title": "C", "description": "C の章", "language": "c",
              "lessons": ["c01-01"] },
            { "id": "ch01", "title": "一", "description": "一の章",
              "lessons": ["ch01-01", "ch01-02", "ch01-03"] },
            { "id": "ch10", "title": "十", "description": "十の章", "lessons": ["ch10-04"] }
        ]),
    );
    let element = |id: &str, chapter: &str| {
        json!({
            "id": id, "chapter": chapter, "name": format!("要素{id}"),
            "description": format!("要素{id}の説明"), "related_errors": []
        })
    };
    write_json(
        &root.join("elements.json"),
        json!([
            element("a1", "ch01"),
            element("a2", "ch01"),
            element("a3", "ch01"),
            element("c1", "c01"),
            element("m1", "ch10"),
        ]),
    );
    write_json(
        &root.join("terms.json"),
        json!([
            { "term": "共有参照", "code": "&T", "avoid": ["不変参照"], "note": "TERM_NOTE_MARKER" }
        ]),
    );
    write_lesson(root, "c01-01", &["c1"]);
    write_lesson(root, "ch01-01", &["a1"]);
    write_lesson(root, "ch01-02", &["a2", "gone"]);
    write_lesson(root, "ch10-04", &["m1"]);
}

/// [`write_content`] の訳語の表を、入力に入れたもの。
const TERMS_TEXT: &str =
    "- 共有参照（コード: `&T`）\n  - 使わない語: 不変参照\n  - 補足: TERM_NOTE_MARKER";

fn write_json(path: &Path, value: Value) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, serde_json::to_string_pretty(&value).unwrap()).unwrap();
}

fn write_lesson(root: &Path, id: &str, primary: &[&str]) {
    write_json(
        &root.join(format!("lessons/{id}/lesson.json")),
        json!({
            "id": id, "chapter": &id[..id.find('-').unwrap()], "kind": "lesson",
            "title": format!("レッスン{id}"), "summary": "概要", "primary_elements": primary,
            "secondary_elements": [], "estimated_minutes": 10
        }),
    );
}

fn manifest_dir() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

/// 一時ディレクトリに作った教材・学習者データと、リポジトリの指示文・許可クレートと、写した問題生成の文書。
struct Fixture {
    _temp: tempfile::TempDir,
    content: ContentDir,
    prompts: PromptDir,
    rules: GenerationRulesDir,
    runner: RunnerDir,
    data_dir: AppDataDir,
}

impl Fixture {
    fn new() -> Self {
        let temp = tempfile::tempdir().unwrap();
        let content_root = temp.path().join("content");
        write_content(&content_root);
        let data_root = temp.path().join("data");
        fs::create_dir_all(&data_root).unwrap();
        Self {
            content: ContentDir::new(content_root),
            prompts: PromptDir::new(manifest_dir().join("../prompts")),
            rules: GenerationRulesDir::new(rules_dir()),
            runner: RunnerDir::new(manifest_dir().join("../runner")),
            data_dir: AppDataDir::new(data_root),
            _temp: temp,
        }
    }

    fn sources(&self) -> GenerationSources<'_> {
        GenerationSources {
            content: &self.content,
            prompts: &self.prompts,
            rules: &self.rules,
            runner: &self.runner,
            data_dir: &self.data_dir,
        }
    }

    fn build(&self, settings: &GenerationSettings) -> String {
        build_generation_input(self.sources(), settings).unwrap()
    }

    /// `completed` のレッスンを完了済み、`in_progress` のレッスンを学習中にした進捗を書く。
    fn write_progress(&self, completed: &[&str], in_progress: &[&str]) {
        let lesson = |status: LessonStatus| LessonProgress {
            status,
            first_completed_at: None,
            last_completed_at: None,
            completion_count: 0,
            last_opened_at: "2026-12-01T10:00:00+09:00".into(),
            last_sentence_id: None,
            video_watched: false,
            last_passed_session_id: None,
        };
        let mut lessons = BTreeMap::new();
        for id in completed {
            lessons.insert(id.to_string(), lesson(LessonStatus::Completed));
        }
        for id in in_progress {
            lessons.insert(id.to_string(), lesson(LessonStatus::InProgress));
        }
        self.data_dir
            .write_progress(&Progress {
                schema_version: crate::progress::SCHEMA_VERSION,
                lessons,
            })
            .unwrap();
    }

    fn write_analysis_text(&self, text: &str) {
        let path = self.data_dir.root().join("analysis/analysis.md");
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, text).unwrap();
    }

    /// 生成問題の `meta.json` を書く。`minute` は `created_at` の分。
    fn write_generated(&self, minute: u32, status: GenerationStatus, title: &str) {
        let generation_id = format!("20261201T10{minute:02}00");
        let ready = status == GenerationStatus::Ready;
        let meta = GenerationMeta {
            schema_version: crate::generation::SCHEMA_VERSION,
            generation_id: generation_id.clone(),
            status,
            settings: settings(false, &[]),
            created_at: format!("2026-12-01T10:{minute:02}:00+09:00"),
            ready_at: ready.then(|| format!("2026-12-01T10:{minute:02}:30+09:00")),
            title: ready.then(|| title.to_string()),
            summary: ready.then(|| format!("{title}の概要")),
            error: None,
            completion_count: 0,
            last_completed_at: None,
            last_passed_session_id: None,
        };
        self.data_dir
            .write_json(meta_file(&generation_id), &meta)
            .unwrap();
    }
}

/// ビルドスクリプトが写した問題生成の文書のディレクトリ（`{app_resources}/generation-rules/` に入るもの）。
fn rules_dir() -> PathBuf {
    manifest_dir().join("gen/bundled/generation-rules")
}

fn settings(focus_weak: bool, elements: &[&str]) -> GenerationSettings {
    GenerationSettings {
        focus_weak,
        elements: elements.iter().map(|id| id.to_string()).collect(),
        difficulty: 3,
        message: String::new(),
    }
}

/// `documents/spec/` の文書の、frontmatter を除いた本文。
fn spec_body(relative: &str) -> String {
    let text = fs::read_to_string(manifest_dir().join("../documents/spec").join(relative)).unwrap();
    frontmatter::split(&text)
        .unwrap()
        .body
        .trim_matches('\n')
        .to_string()
}

/// 入力の、見出し `heading`（`# ` で始まる行）の次の行から、次の `# ` の見出しの前まで。
fn section<'a>(input: &'a str, heading: &str) -> &'a str {
    let start = input
        .find(&format!("\n# {heading}\n"))
        .unwrap_or_else(|| panic!("見出し {heading} が無い"))
        + heading.len()
        + 4;
    let rest = &input[start..];
    let end = rest.find("\n# ").unwrap_or(rest.len());
    rest[..end].trim()
}

/// 分析ファイル。本文の 3 つのセクションと、ほかのセクションに目印を入れ、`a1` に習熟レベルと躓きを持たせる。
fn analysis_text() -> String {
    let template = include_str!(
        "../../../../documents/spec/learning-record-and-analysis/templates/analysis.md.tmpl"
    );
    let mut analysis = parse_analysis(template).unwrap();
    analysis.body = "\n# 学習分析\n\n## 総評\n\nSUMMARY_MARKER\n\n## 苦手分野\n\n### よく間違える\n\n\
                     WEAK_MARKER\n\n## 得意分野\n\nSTRONG_MARKER\n\n## 全体に共通する傾向\n\nTENDENCY_MARKER\n\n\
                     ## 時間軸の分析\n\nTIMELINE_MARKER\n\n## 演習問題生成への推奨\n\nRECOMMEND_MARKER\n\n\
                     ## 更新履歴\n\nHISTORY_MARKER\n"
        .to_string();
    analysis.elements.insert(
        "a1".into(),
        ElementState {
            level: 1,
            level_reason: String::new(),
            base_level: 1,
            provisional: false,
            previous_level: None,
            regressed: false,
            trend: Trend::Unknown,
            practice_count: 3,
            stumble_count: 2,
            last_practiced: "2026-12-01".into(),
            last_stumbled: Some("2026-12-01".into()),
            recurring_patterns: vec!["use_after_move".into(), "borrow_conflict".into()],
            review_due: false,
        },
    );
    render_analysis(&analysis)
}

/// 生成の入力に、実務での書き方の決まりと、演習の作成ルールと、判定方式から来る制約が、同梱したものから frontmatter を
/// 除いて入り、訳語の表も入る（受け入れ条件）。
#[test]
fn input_contains_rule_documents_and_terms() {
    let fixture = Fixture::new();
    let input = fixture.build(&settings(false, &[]));

    assert_eq!(
        section(&input, "実務での書き方の決まり"),
        spec_body("content-guidelines/practice.md")
    );
    assert_eq!(
        section(&input, "演習の作成ルール"),
        spec_body("content-guidelines/exercise.md")
    );
    assert_eq!(
        section(&input, "判定方式から来る制約"),
        spec_body("curriculum/exercise-constraints.md")
    );
    assert!(!input.contains("type: Specification"), "frontmatter を除く");
    assert!(input.contains("\n# 訳語の表\n"));
    assert!(input.contains(TERMS_TEXT), "{input}");
}

/// C の章の教材の作成ルールは、生成の入力に含まれない（受け入れ条件）。同梱した問題生成の文書も 3 つだけである。
#[test]
fn input_does_not_contain_c_lesson_rules() {
    let fixture = Fixture::new();
    let input = fixture.build(&settings(false, &[]));

    let c_rules = spec_body("content-guidelines/c-lessons.md");
    assert!(!input.contains(&c_rules));
    // c-lessons.md の各段落（リンクで名前だけを書いたものではない、本文の文）が入らない。
    for paragraph in c_rules
        .split("\n\n")
        .filter(|paragraph| paragraph.chars().count() > 30)
    {
        assert!(!input.contains(paragraph), "{paragraph}");
    }

    let mut files: Vec<String> = fs::read_dir(rules_dir())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    files.sort();
    assert_eq!(
        files,
        ["exercise-constraints.md", "exercise.md", "practice.md"]
    );
}

/// 同梱した問題生成の文書を、実行時に、frontmatter を除いた本文として読める（同梱の既存のテストと同じく、ビルド
/// スクリプトが写したディレクトリから読む）。
#[test]
fn reads_bundled_generation_rules() {
    let rules = GenerationRulesDir::new(rules_dir());
    for (file, original) in [
        (EXERCISE_RULES, "content-guidelines/exercise.md"),
        (PRACTICE_RULES, "content-guidelines/practice.md"),
        (EXERCISE_CONSTRAINTS, "curriculum/exercise-constraints.md"),
    ] {
        assert_eq!(
            rules.read_body(file).unwrap(),
            spec_body(original),
            "{file}"
        );
    }
}

/// frontmatter の無い文書は、全体を渡す。
#[test]
fn reads_document_without_frontmatter_as_is() {
    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("exercise.md"), "\n## 問題\n\n本文\n").unwrap();
    let rules = GenerationRulesDir::new(temp.path());
    assert_eq!(rules.read_body("exercise.md").unwrap(), "## 問題\n\n本文");
}

/// 既習の要素は、完了済みの Rust のレッスンの `primary_elements` だけから作り、C のレッスンの完了に左右されない
/// （受け入れ条件）。学習中のレッスンと、要素マスタに無い要素 ID は入らない。
#[test]
fn learned_elements_come_from_completed_rust_lessons_only() {
    let fixture = Fixture::new();
    fixture.write_progress(&["ch01-02", "c01-01"], &["ch01-01"]);

    let state =
        learning_state(&fixture.content, &fixture.data_dir.read_progress().unwrap()).unwrap();
    assert_eq!(state.learned_elements, ["a2"]);
    assert!(!state.module_files_completed);

    let input = fixture.build(&settings(false, &[]));
    assert_eq!(
        section(&input, "既習の要素"),
        "学習者が完了したレッスンで学んだ要素です。各要素は「要素 ID（名前。その要素を学ぶ章）: 説明」の形で書いています。\n\n\
         - `a2`（要素a2。ch01）: 要素a2の説明\n\n\
         ch10-04（モジュールをファイルに分ける）: 完了していない"
    );
    assert!(!input.contains("要素c1"));

    // C のレッスンの完了を外しても、既習の要素は変わらない。
    fixture.write_progress(&["ch01-02"], &["ch01-01", "c01-01"]);
    assert_eq!(
        learning_state(&fixture.content, &fixture.data_dir.read_progress().unwrap())
            .unwrap()
            .learned_elements,
        ["a2"]
    );
}

/// 何も完了していないときは、既習の要素を「なし」にする。ch10-04 を完了すると、その要素が入り、完了していると書く。
#[test]
fn learned_elements_and_module_files_lesson() {
    let fixture = Fixture::new();
    let input = fixture.build(&settings(false, &[]));
    assert!(
        section(&input, "既習の要素")
            .ends_with("\n\nなし\n\nch10-04（モジュールをファイルに分ける）: 完了していない"),
        "{input}"
    );

    fixture.write_progress(&["ch01-01", "ch10-04"], &[]);
    let state =
        learning_state(&fixture.content, &fixture.data_dir.read_progress().unwrap()).unwrap();
    assert_eq!(
        state,
        LearningState {
            learned_elements: vec!["a1".into(), "m1".into()],
            module_files_completed: true,
        }
    );
    let input = fixture.build(&settings(false, &[]));
    assert!(
        section(&input, "既習の要素").ends_with(
            "- `a1`（要素a1。ch01）: 要素a1の説明\n- `m1`（要素m1。ch10）: 要素m1の説明\n\n\
             ch10-04（モジュールをファイルに分ける）: 完了している"
        ),
        "{input}"
    );
}

/// 生成設定には、選択した要素の ID・名前・説明と、難易度とその目安と、AI へのメッセージが入る。
#[test]
fn input_contains_settings() {
    let fixture = Fixture::new();
    let mut with_elements = settings(false, &["a3", "a1"]);
    with_elements.message = "  ゲームの題材にしてください\n".into();
    let input = fixture.build(&with_elements);
    assert_eq!(
        section(&input, "生成設定"),
        "## 選択した要素\n\n- `a3`（要素a3。ch01）: 要素a3の説明\n- `a1`（要素a1。ch01）: 要素a1の説明\n\n\
         ## 難易度\n\n3（目安: 複数の要素を組み合わせ、境界のケースへの配慮が必要。解答は 50 行程度）\n\n\
         ## AI へのメッセージ\n\nゲームの題材にしてください"
    );

    let mut empty = settings(false, &[]);
    empty.difficulty = 1;
    let input = fixture.build(&empty);
    assert_eq!(
        section(&input, "生成設定"),
        "## 選択した要素\n\nなし（「既習の要素」から選んでください）\n\n\
         ## 難易度\n\n1（目安: 主要素を 1 つ使う短い問題。解答は 20 行程度）\n\n\
         ## AI へのメッセージ\n\nなし"
    );
}

/// 「苦手分野を中心にする」がオンで分析ファイルを解析できるときは、本文の 3 つのセクションと、選択した要素の
/// `level`・`recurring_patterns` が入る。ほかのセクションは入らない。
#[test]
fn input_contains_weak_areas_when_focused_and_analysis_is_readable() {
    let fixture = Fixture::new();
    fixture.write_analysis_text(&analysis_text());
    let input = fixture.build(&settings(true, &["a1", "a2"]));

    let weak = section(&input, "学習者の苦手分野");
    assert!(
        weak.contains("## 苦手分野\n\n### よく間違える\n\nWEAK_MARKER\n\n"),
        "{weak}"
    );
    assert!(
        weak.contains("## 全体に共通する傾向\n\nTENDENCY_MARKER\n\n"),
        "{weak}"
    );
    assert!(
        weak.contains("## 演習問題生成への推奨\n\nRECOMMEND_MARKER\n\n"),
        "{weak}"
    );
    assert!(
        weak.ends_with(
            "- `a1`（要素a1）: level: 1、recurring_patterns: use_after_move, borrow_conflict\n\
             - `a2`（要素a2）: 分析ファイルに記録なし（未学習）"
        ),
        "{weak}"
    );
    for marker in [
        "SUMMARY_MARKER",
        "STRONG_MARKER",
        "TIMELINE_MARKER",
        "HISTORY_MARKER",
    ] {
        assert!(!input.contains(marker), "{marker}");
    }
}

/// 「苦手分野を中心にする」がオフのときは、分析ファイルを解析できても、分析の項目が入らない。
#[test]
fn input_has_no_weak_areas_when_not_focused() {
    let fixture = Fixture::new();
    fixture.write_analysis_text(&analysis_text());
    let input = fixture.build(&settings(false, &["a1"]));
    assert_no_weak_areas(&input);
}

/// 「苦手分野を中心にする」がオンでも、分析ファイルが無いときは、分析の項目が入らない（受け入れ条件）。
#[test]
fn input_has_no_weak_areas_when_analysis_is_missing() {
    let fixture = Fixture::new();
    let input = fixture.build(&settings(true, &["a1"]));
    assert_no_weak_areas(&input);
}

/// 「苦手分野を中心にする」がオンでも、分析ファイルを解析できないときは、分析の項目が入らない（受け入れ条件）。
#[test]
fn input_has_no_weak_areas_when_analysis_is_unreadable() {
    let fixture = Fixture::new();
    // 本文はあるが、frontmatter の `recommended_difficulty` が範囲の外で、解析できない。
    let broken = analysis_text().replace("recommended_difficulty: 1", "recommended_difficulty: 9");
    assert_ne!(broken, analysis_text());
    fixture.write_analysis_text(&broken);
    let input = fixture.build(&settings(true, &["a1"]));
    assert_no_weak_areas(&input);
}

fn assert_no_weak_areas(input: &str) {
    assert!(!input.contains("# 学習者の苦手分野"), "{input}");
    for marker in [
        "WEAK_MARKER",
        "TENDENCY_MARKER",
        "RECOMMEND_MARKER",
        "use_after_move",
        "level: 1",
    ] {
        assert!(!input.contains(marker), "{marker}");
    }
}

/// 直近の生成問題は、`ready` のものだけから、`created_at` の新しい順に 20 件まで入る（受け入れ条件）。
#[test]
fn recent_generated_are_latest_twenty_ready_problems() {
    let fixture = Fixture::new();
    for minute in 0..22 {
        fixture.write_generated(minute, GenerationStatus::Ready, &format!("問題{minute:02}"));
    }
    // ready の問題より新しい、生成中と失敗の問題。
    fixture.write_generated(30, GenerationStatus::Generating, "");
    fixture.write_generated(31, GenerationStatus::Failed, "");

    let input = fixture.build(&settings(false, &[]));
    let expected: Vec<String> = (2..22)
        .rev()
        .map(|minute| format!("- 問題{minute:02}: 問題{minute:02}の概要"))
        .collect();
    assert_eq!(
        section(&input, "直近の生成問題"),
        format!(
            "学習者に最近出した生成問題のタイトルと概要です（新しい順）。\n\n{}",
            expected.join("\n")
        )
    );
}

/// 生成問題が無いときは「なし」にする。
#[test]
fn recent_generated_is_none_when_there_are_no_ready_problems() {
    let fixture = Fixture::new();
    fixture.write_generated(0, GenerationStatus::Failed, "");
    let input = fixture.build(&settings(false, &[]));
    assert!(
        section(&input, "直近の生成問題").ends_with("\n\nなし"),
        "{input}"
    );
}

/// 許可クレートの一覧は、同梱の `allowed-crates.toml` の `[dependencies]` から作る。
#[test]
fn input_contains_allowed_crates() {
    let fixture = Fixture::new();
    let input = fixture.build(&settings(false, &[]));
    let toml_text =
        fs::read_to_string(manifest_dir().join("../runner/allowed-crates.toml")).unwrap();
    let mut table: toml::Table = toml_text.parse().unwrap();
    let toml::Value::Table(dependencies) = table.remove("dependencies").unwrap() else {
        panic!("[dependencies] が無い");
    };
    let crates = section(&input, "許可クレート");
    assert!(!dependencies.is_empty());
    for (name, spec) in dependencies {
        assert!(crates.contains(&format!("\n{name} = {spec}\n")), "{crates}");
    }
}

/// 入力は、指示文の後に、ai-input.md の 2〜9 の順に並ぶ。指示文には、9 の出力形式と検証の条件がある。
#[test]
fn input_follows_prompt_in_order() {
    let fixture = Fixture::new();
    fixture.write_analysis_text(&analysis_text());
    let input = fixture.build(&settings(true, &["a1"]));
    let prompt = fs::read_to_string(manifest_dir().join("../prompts/generate.md")).unwrap();
    let before_settings = prompt.split("{{settings}}").next().unwrap();
    assert!(input.starts_with(before_settings));

    let headings = [
        "\n# 生成設定\n",
        "\n# 既習の要素\n",
        "\n# 学習者の苦手分野\n",
        "\n# 直近の生成問題\n",
        "\n# 演習の作成ルール\n",
        "\n# 実務での書き方の決まり\n",
        "\n# 判定方式から来る制約\n",
        "\n# 訳語の表\n",
        "\n# 許可クレート\n",
        "\n# 出力形式\n",
        "\n## アプリが行う検証\n",
    ];
    let positions: Vec<usize> = headings
        .iter()
        .map(|heading| {
            input
                .rfind(heading)
                .unwrap_or_else(|| panic!("{heading} が無い"))
        })
        .collect();
    assert!(
        positions.windows(2).all(|pair| pair[0] < pair[1]),
        "{positions:?}"
    );
}

/// 修正の依頼の入力には、修正の依頼の指示文、最初の生成の入力、前回の出力、検証の結果（項目の番号付き）が入る。
#[test]
fn fix_input_contains_original_input_previous_output_and_failures() {
    let fixture = Fixture::new();
    let original = fixture.build(&settings(false, &["a1"]));
    let previous = "{\"title\": \"前回\"}\n";
    let failures = [
        ValidationResultItem::from(&OutputError::MissingFields {
            fields: vec!["summary".into()],
        }),
        ValidationResultItem::from(&ValidationFailure::PrimaryElementCount { count: 3 }),
        ValidationResultItem::from(&BuildValidationFailure::StarterCompileError {
            build_output: "error[E0425]: cannot find value `x`\n --> src/main.rs:2:5\n".into(),
        }),
    ];

    let input = build_fix_input(&fixture.prompts, &original, previous, &failures).unwrap();

    let prompt = fs::read_to_string(manifest_dir().join("../prompts/generate-fix.md")).unwrap();
    assert!(input.starts_with(prompt.split("{{original_input}}").next().unwrap()));
    assert!(
        input.contains(&format!(
            "<original_request>\n{}\n</original_request>",
            original.trim_end()
        )),
        "{input}"
    );
    assert!(input.contains("<previous_output>\n{\"title\": \"前回\"}\n</previous_output>"));
    let expected = format!(
        "<validation_result>\n- 検証の 1: {}\n- 検証の 2: {}\n- 検証の 8: {}\n</validation_result>",
        failures[0].text,
        failures[1].text,
        failures[2].text.trim_end().replace('\n', "\n  ")
    );
    assert!(input.contains(&expected), "{input}");
    assert!(input.contains(
        "\n  ビルドの出力:\n  error[E0425]: cannot find value `x`\n   --> src/main.rs:2:5\n"
    ));
}

/// 前回の出力が JSON でなくても、そのまま渡す。値の中の `{{…}}` は置き換えない。
#[test]
fn fix_input_keeps_unparsable_previous_output() {
    let fixture = Fixture::new();
    let previous = "すみません、{{title}} を作れませんでした";
    let failures = [ValidationResultItem::from(&OutputError::NotJson {
        reason: "expected value".into(),
    })];
    let input = build_fix_input(&fixture.prompts, "最初の入力", previous, &failures).unwrap();
    assert!(input.contains(&format!(
        "<previous_output>\n{previous}\n</previous_output>"
    )));
    assert!(input.contains("<original_request>\n最初の入力\n</original_request>"));
}

/// 指示文を読めないときは、読めなかったファイルを返す。
#[test]
fn fails_when_prompt_is_missing() {
    let fixture = Fixture::new();
    let temp = tempfile::tempdir().unwrap();
    let mut sources = fixture.sources();
    let prompts = PromptDir::new(temp.path());
    sources.prompts = &prompts;
    let error = build_generation_input(sources, &settings(false, &[])).unwrap_err();
    assert!(
        matches!(&error, GenerationInputError::Read { path, .. } if path.ends_with(GENERATE_PROMPT)),
        "{error}"
    );
}
