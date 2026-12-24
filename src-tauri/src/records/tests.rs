use std::fs;

use super::frontmatter;
use super::output::validate_record_output;
use super::*;
use crate::content::{Element, Language};

/// record-file.md の「frontmatter」の例と同じ値の記録（本文はテンプレートの見出しだけ）。
fn example_record() -> Record {
    Record {
        app: AppFields {
            record_id: "2026-10-31_ch04-04_01".into(),
            session_id: "20261031T130200_ch04-04".into(),
            lesson_id: "ch04-04".into(),
            kind: RecordKind::Lesson,
            title: "所有権のムーブ".into(),
            difficulty: None,
            primary_elements: vec!["ownership.move".into()],
            secondary_elements: vec!["fn.basic".into(), "string.basic".into()],
            started_at: "2026-10-31T13:02:00+09:00".into(),
            completed_at: "2026-10-31T13:25:00+09:00".into(),
            active_minutes: 18,
            run_count: 6,
            submit_count: 2,
            first_submit_passed: false,
            error_codes: vec!["E0382".into(), "E0499".into()],
            questions_asked: 1,
        },
        ai: AiFields {
            outcome: Outcome::StruggledResolved,
            stumbles: vec![Stumble {
                element: "ownership.move".into(),
                severity: Severity::Major,
                pattern: "use_after_move".into(),
                resolved: true,
            }],
            smooth_elements: vec!["fn.basic".into()],
        },
        body: sections_body(),
    }
}

fn sections_body() -> String {
    let mut body = "\n# 所有権のムーブ 学習記録\n".to_string();
    for section in RECORD_SECTIONS {
        body.push_str(&format!("\n## {section}\n\n{section}の内容\n"));
    }
    body
}

/// record-file.md の「frontmatter」の例（日時などを引用符で囲まない、手で書いた形）。
const EXAMPLE_FRONTMATTER: &str = "---
schema_version: 1
record_id: 2026-10-31_ch04-04_01
session_id: 20261031T130200_ch04-04
lesson_id: ch04-04
kind: lesson
title: 所有権のムーブ
difficulty: null
elements:
  primary: [ownership.move]
  secondary: [fn.basic, string.basic]
# --- 事実（アプリ管理） ---
started_at: 2026-10-31T13:02:00+09:00
completed_at: 2026-10-31T13:25:00+09:00
active_minutes: 18
run_count: 6
submit_count: 2
first_submit_passed: false
error_codes: [E0382, E0499]
questions_asked: 1
# --- 解釈（AI 管理） ---
outcome: struggled_resolved
stumbles:
  - element: ownership.move
    severity: major
    pattern: use_after_move
    resolved: true
smooth_elements: [fn.basic]
---
";

fn example_text() -> String {
    format!("{EXAMPLE_FRONTMATTER}{}", sections_body())
}

/// `example_text` の frontmatter の行 `from` を `to` に置き換える（`to` が空なら、その行を消す）。
fn replace_line(from: &str, to: &str) -> String {
    let text = example_text();
    let target = format!("{from}\n");
    assert!(text.contains(&target), "{from:?} の行が無い");
    let replacement = if to.is_empty() {
        String::new()
    } else {
        format!("{to}\n")
    };
    text.replacen(&target, &replacement, 1)
}

fn reason(text: &str) -> String {
    parse_record(text, &master()).expect_err("解析できないはず")
}

#[test]
fn parses_the_example_of_the_spec() {
    assert_eq!(
        parse_record(&example_text(), &master()).unwrap(),
        example_record()
    );
}

#[test]
fn rendered_record_reads_back_to_the_same_values() {
    let record = example_record();
    assert_eq!(
        parse_record(&render_record(&record), &master()).unwrap(),
        record
    );
}

/// 文字列に YAML で意味を持つ文字や、別の型に読める値が入っても、読み直すと同じ値になる。
#[test]
fn rendered_record_with_tricky_strings_reads_back_to_the_same_values() {
    let mut record = example_record();
    record.app.title = "「: # \"引用\" \\ 'x' - [a] {b} &c *d !e |f >g %h @i `j`".into();
    record.app.kind = RecordKind::Generated;
    record.app.difficulty = Some(3);
    record.app.lesson_id = "gen-20261031T130200".into();
    record.app.error_codes = vec![];
    record.app.secondary_elements = vec![];
    record.ai.outcome = Outcome::HeavyStruggle;
    record.ai.stumbles = vec![
        Stumble {
            element: "ownership.move".into(),
            severity: Severity::Minor,
            pattern: "true".into(),
            resolved: false,
        },
        Stumble {
            element: "null".into(),
            severity: Severity::Major,
            pattern: "123".into(),
            resolved: true,
        },
    ];
    record.ai.smooth_elements = vec!["yes".into(), "1.0".into(), "~".into()];
    record.body = "改行なしの本文".into();
    let mut elements = master();
    for id in ["null", "yes", "1.0", "~"] {
        elements.push(element(id, false));
    }
    assert_eq!(
        parse_record(&render_record(&record), &elements).unwrap(),
        record
    );

    record.ai.stumbles = vec![];
    record.ai.outcome = Outcome::Smooth;
    record.body = String::new();
    assert_eq!(
        parse_record(&render_record(&record), &elements).unwrap(),
        record
    );
}

/// 書き出した frontmatter の項目（コメントの行を除く、行の先頭の `名前:`）の順が、テンプレートと同じになる。
#[test]
fn rendered_keys_are_in_the_order_of_the_template() {
    let template = include_str!(
        "../../../documents/spec/learning-record-and-analysis/templates/record.md.tmpl"
    );
    let keys = |text: &str| -> Vec<String> {
        let document = frontmatter::split(text).unwrap();
        document
            .frontmatter
            .lines()
            .filter(|line| !line.trim_start().starts_with('#'))
            .filter_map(|line| {
                let trimmed = line.trim_start().trim_start_matches("- ");
                let (key, _) = trimmed.split_once(':')?;
                let indent = line.len() - line.trim_start().len();
                Some(format!("{indent}:{key}"))
            })
            .collect()
    };
    let rendered = render_record(&example_record());
    assert_eq!(keys(&rendered), keys(template));
}

/// 必須のセクションの一覧が、テンプレートの本文の見出しと同じである。
#[test]
fn record_sections_match_the_template() {
    let template = include_str!(
        "../../../documents/spec/learning-record-and-analysis/templates/record.md.tmpl"
    );
    let document = frontmatter::split(template).unwrap();
    assert_eq!(frontmatter::headings(document.body, 2), RECORD_SECTIONS);
}

#[test]
fn rendered_record_has_the_fixed_layout() {
    let rendered = render_record(&example_record());
    let document = frontmatter::split(&rendered).unwrap();
    assert!(rendered.starts_with("---\n"));
    assert_eq!(document.body, sections_body());
    assert_eq!(
        document.frontmatter,
        "schema_version: 1
record_id: \"2026-10-31_ch04-04_01\"
session_id: \"20261031T130200_ch04-04\"
lesson_id: \"ch04-04\"
kind: \"lesson\"
title: \"所有権のムーブ\"
difficulty: null
elements:
  primary: [\"ownership.move\"]
  secondary: [\"fn.basic\", \"string.basic\"]
# --- 事実（アプリが記入・上書きする。値を変更しないこと） ---
started_at: \"2026-10-31T13:02:00+09:00\"
completed_at: \"2026-10-31T13:25:00+09:00\"
active_minutes: 18
run_count: 6
submit_count: 2
first_submit_passed: false
error_codes: [\"E0382\", \"E0499\"]
questions_asked: 1
# --- 解釈（AIが記入する） ---
outcome: struggled_resolved
stumbles:
  - element: \"ownership.move\"
    severity: major
    pattern: \"use_after_move\"
    resolved: true
smooth_elements: [\"fn.basic\"]
"
    );
}

#[test]
fn frontmatter_that_is_not_yaml_is_unreadable_with_the_line_number() {
    // ファイルの 16 行目（frontmatter の 15 行目）。
    let text = replace_line("run_count: 6", "run_count: \"6");
    let reason = reason(&text);
    assert!(
        reason == "16 行目: frontmatter を YAML として読めません。",
        "{reason}"
    );
}

#[test]
fn a_file_without_frontmatter_is_unreadable() {
    assert!(reason("# 学習記録\n").contains("frontmatter がありません"));
    assert!(reason("").contains("空"));
    let unclosed = EXAMPLE_FRONTMATTER.trim_end_matches("---\n");
    assert!(reason(unclosed).contains("終わりの `---`"));
}

#[test]
fn a_record_without_schema_version_is_unreadable() {
    let reason = reason(&replace_line("schema_version: 1", ""));
    assert_eq!(reason, "`schema_version` がありません。");
}

#[test]
fn a_record_of_an_unknown_schema_version_is_unreadable() {
    let reason = reason(&replace_line("schema_version: 1", "schema_version: 2"));
    assert_eq!(
        reason,
        "2 行目: `schema_version` が 2 です。このアプリが読める版は 1 です。"
    );
}

/// 集計と表示に使う項目が欠けた記録は、解析できない。
#[test]
fn a_record_missing_a_field_is_unreadable() {
    for line in [
        "record_id: 2026-10-31_ch04-04_01",
        "kind: lesson",
        "difficulty: null",
        "completed_at: 2026-10-31T13:25:00+09:00",
        "active_minutes: 18",
        "first_submit_passed: false",
        "error_codes: [E0382, E0499]",
        "outcome: struggled_resolved",
        "smooth_elements: [fn.basic]",
    ] {
        let key = line.split(':').next().unwrap();
        assert_eq!(
            reason(&replace_line(line, "")),
            format!("`{key}` がありません。"),
            "{line}"
        );
    }
    let text = replace_line("  secondary: [fn.basic, string.basic]", "");
    assert!(reason(&text).contains("`secondary` がありません"));
    let text = replace_line("    severity: major", "");
    assert!(reason(&text).contains("1 件目に `severity` がありません"));
}

/// 型や値が定めたものと違う記録は、解析できない。理由には、その項目の行番号を含める。
#[test]
fn a_record_with_a_wrong_type_or_value_is_unreadable() {
    let cases = [
        ("active_minutes: 18", "active_minutes: 十八"),
        ("active_minutes: 18", "active_minutes: -1"),
        ("first_submit_passed: false", "first_submit_passed: いいえ"),
        ("kind: lesson", "kind: video_only"),
        ("difficulty: null", "difficulty: 6"),
        (
            "completed_at: 2026-10-31T13:25:00+09:00",
            "completed_at: 10月31日",
        ),
        ("error_codes: [E0382, E0499]", "error_codes: E0382"),
        ("outcome: struggled_resolved", "outcome: great"),
        ("outcome: struggled_resolved", "outcome:"),
        ("smooth_elements: [fn.basic]", "smooth_elements: [1, 2]"),
        ("    severity: major", "    severity: critical"),
        ("    resolved: true", "    resolved: maybe"),
    ];
    for (from, to) in cases {
        let text = replace_line(from, to);
        let reason = reason(&text);
        let key = to.trim_start().split(':').next().unwrap();
        let top_key = if from.starts_with(' ') {
            "stumbles"
        } else {
            key
        };
        let line = text
            .lines()
            .position(|line| line.starts_with(&format!("{top_key}:")))
            .unwrap()
            + 1;
        assert!(
            reason.starts_with(&format!("{line} 行目: `{top_key}`")),
            "{to}: {reason}"
        );
    }
}

/// 要素 ID の項目の値が要素マスタにない記録（手で書き間違えたものなど）は、解析できない。廃止した要素は通す。
#[test]
fn a_record_with_an_element_id_not_in_the_master_is_unreadable() {
    let cases = [
        (
            "  primary: [ownership.move]",
            "  primary: [ownership.mvoe]",
            "9 行目: `elements` の `primary` の「ownership.mvoe」は要素マスタにありません。",
        ),
        (
            "  secondary: [fn.basic, string.basic]",
            "  secondary: [fn.basic, loop.for]",
            "9 行目: `elements` の `secondary` の「loop.for」は要素マスタにありません。",
        ),
        (
            "  - element: ownership.move",
            "  - element: ownership.borrow",
            "23 行目: `stumbles` の 1 件目の `element`「ownership.borrow」は要素マスタにありません。",
        ),
        (
            "smooth_elements: [fn.basic]",
            "smooth_elements: [fn.basik]",
            "28 行目: `smooth_elements` の「fn.basik」は要素マスタにありません。",
        ),
    ];
    for (from, to, expected) in cases {
        assert_eq!(reason(&replace_line(from, to)), expected, "{to}");
    }
    // string.basic は廃止した要素（master() で deprecated）。
    assert!(
        parse_record(
            &replace_line(
                "smooth_elements: [fn.basic]",
                "smooth_elements: [string.basic]"
            ),
            &master()
        )
        .is_ok()
    );
}

#[test]
fn listing_separates_unreadable_records_with_reasons() {
    let temp = tempfile::tempdir().unwrap();
    let data_dir = AppDataDir::new(temp.path());
    assert_eq!(
        list_records(&data_dir, &master()).unwrap(),
        RecordList::default()
    );
    assert!(!temp.path().join("records").exists());

    let records = temp.path().join("records");
    fs::create_dir_all(records.join("dir.md")).unwrap();
    write_record(&data_dir, &example_record()).unwrap();
    fs::write(records.join("b-broken.md"), "---\nrun_count: [\n---\n").unwrap();
    fs::write(
        records.join("a-no-version.md"),
        replace_line("schema_version: 1", ""),
    )
    .unwrap();
    fs::write(records.join("c-latin1.md"), [b'-', b'-', b'-', b'\n', 0xff]).unwrap();
    // 一覧に入れないファイル。
    fs::write(records.join("notes.txt"), "メモ").unwrap();
    fs::write(records.join(".hidden.md"), "---\n").unwrap();
    fs::write(records.join(".2026-10-31_ch04-04_02.md.123.tmp"), "---\n").unwrap();
    fs::write(records.join(".md"), "---\n").unwrap();

    let list = list_records(&data_dir, &master()).unwrap();
    assert_eq!(
        list.records,
        vec![ListedRecord {
            file_name: "2026-10-31_ch04-04_01.md".into(),
            record: example_record(),
        }]
    );
    let unreadable: Vec<(&str, &str)> = list
        .unreadable
        .iter()
        .map(|record| (record.file_name.as_str(), record.reason.as_str()))
        .collect();
    assert_eq!(unreadable.len(), 3, "{unreadable:?}");
    assert_eq!(
        unreadable[0],
        ("a-no-version.md", "`schema_version` がありません。")
    );
    assert_eq!(unreadable[1].0, "b-broken.md");
    assert!(unreadable[1].1.contains("YAML として読めません"));
    assert_eq!(
        unreadable[2],
        ("c-latin1.md", "ファイルが UTF-8 ではありません。")
    );
}

#[test]
fn write_record_writes_the_rendered_text_to_the_record_id_file() {
    let temp = tempfile::tempdir().unwrap();
    let data_dir = AppDataDir::new(temp.path());
    let record = example_record();
    write_record(&data_dir, &record).unwrap();
    let written = fs::read_to_string(temp.path().join("records/2026-10-31_ch04-04_01.md")).unwrap();
    assert_eq!(written, render_record(&record));
    // 一時ファイルは残らない。
    let names: Vec<_> = fs::read_dir(temp.path().join("records"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name())
        .collect();
    assert_eq!(names, ["2026-10-31_ch04-04_01.md"]);
}

#[test]
fn write_record_rejects_record_ids_that_are_not_file_names() {
    let temp = tempfile::tempdir().unwrap();
    let data_dir = AppDataDir::new(temp.path());
    for id in ["", ".hidden", "../x", "a/b", "a\\b"] {
        let mut record = example_record();
        record.app.record_id = id.into();
        assert!(
            matches!(
                write_record(&data_dir, &record),
                Err(StorageError::InvalidPath { .. })
            ),
            "{id:?}"
        );
    }
    assert!(!temp.path().join("records").exists());
}

// --- AI の出力の検証 ---

fn element(id: &str, deprecated: bool) -> Element {
    Element {
        id: id.into(),
        chapter: "ch04".into(),
        name: id.into(),
        description: String::new(),
        related_errors: Vec::new(),
        deprecated,
    }
}

fn master() -> Vec<Element> {
    vec![
        element("ownership.move", false),
        element("fn.basic", false),
        element("string.basic", true),
    ]
}

/// AI の出力の例。アプリ管理フィールドは、テンプレートに埋め込んだ値のまま。
fn ai_output() -> String {
    example_text()
}

fn output_reason(output: &str) -> String {
    validate_record_output(output, &master(), Language::Rust).expect_err("失敗するはず")
}

#[test]
fn a_valid_output_returns_the_ai_fields_and_the_body() {
    let output = validate_record_output(&ai_output(), &master(), Language::Rust).unwrap();
    assert_eq!(output.ai, example_record().ai);
    assert_eq!(output.body, sections_body());
}

#[test]
fn an_output_in_a_code_fence_is_validated_after_removing_the_fence() {
    for (open, close) in [
        ("```markdown", "```"),
        ("```", "```"),
        ("````md", "````"),
        ("~~~", "~~~"),
    ] {
        let output = format!("\n{open}\n{}{close}\n", ai_output());
        let validated = validate_record_output(&output, &master(), Language::Rust).unwrap();
        assert_eq!(validated.ai, example_record().ai, "{open}");
        assert_eq!(validated.body, sections_body(), "{open}");
    }
}

/// 本文の中のコードブロックは、外側のフェンスと間違えて除かない。
#[test]
fn code_blocks_inside_the_body_are_kept() {
    let output = format!("{}\n```rust\nlet s = String::new();\n```\n", ai_output());
    let validated = validate_record_output(&output, &master(), Language::Rust).unwrap();
    assert!(
        validated
            .body
            .ends_with("```rust\nlet s = String::new();\n```\n")
    );
}

#[test]
fn an_output_whose_frontmatter_is_not_yaml_fails() {
    let output = replace_line("outcome: struggled_resolved", "outcome: [smooth");
    assert!(output_reason(&output).contains("YAML として読めません"));
    assert!(output_reason("概要だけ書いた").contains("frontmatter がありません"));
}

#[test]
fn undefined_outcome_or_severity_fails() {
    let reason = output_reason(&replace_line(
        "outcome: struggled_resolved",
        "outcome: perfect",
    ));
    assert!(reason.contains("`outcome` の値が"), "{reason}");
    let reason = output_reason(&replace_line("    severity: major", "    severity: fatal"));
    assert!(reason.contains("`severity` が minor・major"), "{reason}");
}

#[test]
fn element_ids_not_in_the_master_fail() {
    let reason = output_reason(&replace_line(
        "  - element: ownership.move",
        "  - element: ownership.borrow",
    ));
    assert!(
        reason.contains("「ownership.borrow」は要素マスタにありません"),
        "{reason}"
    );
    // 1 行目は、AI が書いた値を引かない決まった文（アプリのログには 1 行目だけを書く。ADR 0337）。
    assert_eq!(
        reason.lines().next(),
        Some("AI 管理フィールドに、要素マスタに無い要素 ID があります。"),
        "{reason}"
    );
    let reason = output_reason(&replace_line(
        "smooth_elements: [fn.basic]",
        "smooth_elements: [fn.basic, loop.for]",
    ));
    assert!(
        reason.contains("`smooth_elements` の「loop.for」は要素マスタにありません"),
        "{reason}"
    );
}

/// 廃止した要素（`deprecated`）も、要素マスタにある要素として通す。
#[test]
fn deprecated_elements_are_in_the_master() {
    let output = replace_line(
        "smooth_elements: [fn.basic]",
        "smooth_elements: [fn.basic, string.basic]",
    );
    let validated = validate_record_output(&output, &master(), Language::Rust).unwrap();
    assert_eq!(validated.ai.smooth_elements, ["fn.basic", "string.basic"]);
}

#[test]
fn missing_required_sections_fail() {
    let output = ai_output()
        .replace("## 概要\n", "## まとめ\n")
        .replace("## 次の学習への示唆\n", "### 次の学習への示唆\n");
    assert_eq!(
        output_reason(&output),
        "本文に必須のセクション 「## 概要」・「## 次の学習への示唆」 がありません。"
    );
    // コードブロックの中の見出しは、セクションとして数えない。
    let output = ai_output().replace("## 概要\n", "```\n## 概要\n```\n");
    assert!(output_reason(&output).contains("「## 概要」"));
}

/// アプリ管理フィールドは保存するときに上書きするので、欠けていても、値が違っても、検証は通る。
#[test]
fn app_fields_are_not_validated() {
    let output = replace_line("schema_version: 1", "")
        .replace("active_minutes: 18\n", "active_minutes: たくさん\n")
        .replace("kind: lesson\n", "");
    assert!(validate_record_output(&output, &master(), Language::Rust).is_ok());
}

/// 検証を通った出力にアプリ管理フィールドを合わせて書き出すと、解析できる記録になる。
#[test]
fn a_validated_output_with_app_fields_is_a_readable_record() {
    let output = validate_record_output(
        &format!("```markdown\n{}```", ai_output()),
        &master(),
        Language::Rust,
    )
    .unwrap();
    let record = Record {
        app: example_record().app,
        ai: output.ai,
        body: output.body,
    };
    assert_eq!(
        parse_record(&render_record(&record), &master()).unwrap(),
        record
    );
}

// --- テンプレート ---

/// ビルドスクリプトが写したテンプレートのディレクトリから、`.tmpl` を取った名前で読める。
#[test]
fn template_dir_reads_the_bundled_templates() {
    let templates = templates::TemplateDir::new(
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("gen/bundled/templates"),
    );
    assert_eq!(
        templates.read(templates::RECORD_TEMPLATE).unwrap(),
        include_str!(
            "../../../documents/spec/learning-record-and-analysis/templates/record.md.tmpl"
        )
    );
    assert_eq!(
        templates.read(templates::ANALYSIS_TEMPLATE).unwrap(),
        include_str!(
            "../../../documents/spec/learning-record-and-analysis/templates/analysis.md.tmpl"
        )
    );
    let missing = templates::TemplateDir::new("/nonexistent").read(templates::RECORD_TEMPLATE);
    assert!(missing.is_err());
}

/// C のレッスンでは、`stumbles`・`smooth_elements` の値を読まずに空にする。要素マスタに無い要素 ID、決まった形で
/// ない値、項目が無いときも、失敗にしない。`outcome` と本文は、Rust のレッスンと同じく確かめる（ADR 0374）。
#[test]
fn a_c_lesson_output_never_has_elements() {
    let head = |ai: &str| format!("---\n{ai}---\n{}", example_record().body);
    for ai in [
        "outcome: heavy_struggle\nstumbles:\n  - element: c.pointer\n    severity: major\n    \
         pattern: null_deref\n    resolved: false\nsmooth_elements: [ownership.move]\n",
        "outcome: heavy_struggle\nstumbles: [ポインタ]\nsmooth_elements: なし\n",
        "outcome: heavy_struggle\n",
    ] {
        let validated = validate_record_output(&head(ai), &master(), Language::C).unwrap();
        assert_eq!(validated.ai.outcome, Outcome::HeavyStruggle);
        assert!(validated.ai.stumbles.is_empty());
        assert!(validated.ai.smooth_elements.is_empty());
        assert_eq!(validated.body, example_record().body);
    }
    let reason = |text: &str| validate_record_output(text, &master(), Language::C).unwrap_err();
    assert!(reason(&head("outcome: great\n")).contains("outcome"));
    let without_section =
        head("outcome: smooth\n").replace("## 躓いたポイント", "### 躓いたポイント");
    assert!(reason(&without_section).contains("躓いたポイント"));
}
