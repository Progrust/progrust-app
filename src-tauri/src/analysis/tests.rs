use std::fs;

use chrono::{NaiveDate, NaiveDateTime};

use super::history::{HISTORY_DIR, HISTORY_LIMIT};
use super::*;

const TEMPLATE: &str =
    include_str!("../../../documents/spec/learning-record-and-analysis/templates/analysis.md.tmpl");

/// 仕様（spec/learning-record-and-analysis/analysis-file.md「frontmatter」）の例に、本文をつなげたもの。
/// 日付・日時・記録 ID は引用符なしで、行末のコメントもある。
const SPEC_EXAMPLE: &str = "---
schema_version: 1
# --- アプリ管理 ---
updated_at: 2026-10-31T13:33:00+09:00
based_on_records: 42
last_record_id: 2026-10-31_ch04-04_01
last_job_id: job_20261031T133215_001
activity:
  total_records: 42
  total_active_minutes: 812
  last_4_weeks: [5, 7, 3, 6]      # 週ごとの記録数（古い順）
  last_studied: 2026-10-31
elements:
  ownership.move:
    level: 1                       # AI 管理（「AI によるレベル調整」 の制約あり）
    level_reason: \"\"               # AI 管理
    base_level: 1
    provisional: false
    previous_level: 2
    regressed: false
    trend: declining
    practice_count: 5
    stumble_count: 3
    last_practiced: 2026-10-31
    last_stumbled: 2026-10-31
    recurring_patterns: [use_after_move]
    review_due: false
# --- AI 管理 ---
focus_recommendation: [ownership.move, borrow.mutable]
recommended_difficulty: 2
---

# 学習分析

## 総評

所有権のムーブでよく躓いている。
借用は安定してきた。
";

fn ownership_move() -> ElementState {
    ElementState {
        level: 1,
        level_reason: String::new(),
        base_level: 1,
        provisional: false,
        previous_level: Some(2),
        regressed: false,
        trend: Trend::Declining,
        practice_count: 5,
        stumble_count: 3,
        last_practiced: "2026-10-31".into(),
        last_stumbled: Some("2026-10-31".into()),
        recurring_patterns: vec!["use_after_move".into()],
        review_due: false,
    }
}

fn example_analysis() -> Analysis {
    Analysis {
        app: AppFields {
            updated_at: Some("2026-10-31T13:33:00+09:00".into()),
            based_on_records: 42,
            last_record_id: Some("2026-10-31_ch04-04_01".into()),
            last_job_id: Some("job_20261031T133215_001".into()),
            activity: Activity {
                total_records: 42,
                total_active_minutes: 812,
                last_4_weeks: [5, 7, 3, 6],
                last_studied: Some("2026-10-31".into()),
            },
        },
        elements: BTreeMap::from([("ownership.move".to_string(), ownership_move())]),
        ai: AiFields {
            focus_recommendation: vec!["ownership.move".into(), "borrow.mutable".into()],
            recommended_difficulty: 2,
        },
        body: "\n# 学習分析\n\n## 総評\n\n所有権のムーブでよく躓いている。\n借用は安定してきた。\n"
            .into(),
    }
}

/// `from` の行を `to` に置き換えた、仕様の例。`from` が無ければテストの誤り。
fn replace_line(from: &str, to: &str) -> String {
    assert!(SPEC_EXAMPLE.contains(from), "{from:?} が例に無い");
    SPEC_EXAMPLE.replacen(from, to, 1)
}

fn reason(text: &str) -> String {
    parse_analysis(text).expect_err("解析できないはず")
}

fn at(day: u32, hour: u32, minute: u32, second: u32) -> NaiveDateTime {
    NaiveDate::from_ymd_opt(2026, 12, day)
        .unwrap()
        .and_hms_opt(hour, minute, second)
        .unwrap()
}

#[test]
fn parses_the_example_of_the_spec() {
    assert_eq!(parse_analysis(SPEC_EXAMPLE).unwrap(), example_analysis());
}

#[test]
fn rendered_analysis_reads_back_to_the_same_values() {
    let analysis = example_analysis();
    assert_eq!(
        parse_analysis(&render_analysis(&analysis)).unwrap(),
        analysis
    );
}

#[test]
fn rendered_analysis_with_nulls_and_tricky_strings_reads_back_to_the_same_values() {
    let mut analysis = example_analysis();
    analysis.app.updated_at = None;
    analysis.app.last_record_id = None;
    analysis.app.last_job_id = None;
    analysis.app.activity.last_studied = None;
    let mut tricky = ownership_move();
    tricky.level = 2;
    tricky.level_reason = "直近 2 回は「解決」: #E0382 を自力で\n直せた \"true\"".into();
    tricky.previous_level = None;
    tricky.last_stumbled = None;
    tricky.trend = Trend::Unknown;
    tricky.recurring_patterns = vec!["a: b".into(), "null".into(), "# x".into()];
    tricky.provisional = true;
    tricky.review_due = true;
    tricky.regressed = true;
    analysis
        .elements
        .insert("ids: \"quoted\" #x".into(), tricky);
    for trend in [Trend::Improving, Trend::Stable] {
        let mut state = ownership_move();
        state.trend = trend;
        analysis
            .elements
            .insert(format!("e.{}", trend.as_str()), state);
    }
    analysis.ai.focus_recommendation = vec![];
    analysis.ai.recommended_difficulty = 5;
    analysis.body = "\n## 総評\n\n```yaml\n---\nkey: value\n```\n".into();
    assert_eq!(
        parse_analysis(&render_analysis(&analysis)).unwrap(),
        analysis
    );
}

/// frontmatter の、コメントの行を除いた、`字下げ:項目名` の並び。
fn keys(frontmatter: &str) -> Vec<String> {
    frontmatter
        .lines()
        .filter(|line| !line.trim_start().starts_with('#'))
        .filter_map(|line| {
            let trimmed = line.trim_start();
            let (key, _) = trimmed.split_once(':')?;
            let indent = line.len() - trimmed.len();
            Some(format!("{indent}:{key}"))
        })
        .collect()
}

/// 要素の無い分析ファイルを書き出すと、項目とコメントの行が、テンプレートの記入例を除いた部分と同じ順に並ぶ。
#[test]
fn rendered_keys_and_comments_are_in_the_order_of_the_template() {
    let mut analysis = parse_analysis(TEMPLATE).unwrap();
    analysis.elements.clear();
    let rendered = render_analysis(&analysis);
    let rendered = frontmatter::split(&rendered).unwrap().frontmatter;
    let template = frontmatter::split(TEMPLATE).unwrap().frontmatter;
    assert_eq!(keys(rendered), keys(template));
    // コメントの行。記入例（`# 記入例:` の行から、次の `# ---` の行の前まで）は除く。
    let comments = |text: &str| -> Vec<String> {
        let mut in_example = false;
        let mut found = Vec::new();
        for line in text.lines().filter(|line| line.starts_with('#')) {
            if line.starts_with("# 記入例") {
                in_example = true;
            } else if line.starts_with("# ---") {
                in_example = false;
            }
            if !in_example {
                found.push(line.to_string());
            }
        }
        found
    };
    assert_eq!(comments(rendered), comments(template));
}

/// 要素の項目は、テンプレートの記入例と同じ順に並ぶ。
#[test]
fn rendered_element_keys_are_in_the_order_of_the_template_example() {
    let template = frontmatter::split(TEMPLATE).unwrap().frontmatter;
    let example: String = template
        .lines()
        .skip_while(|line| !line.starts_with("# 記入例"))
        .skip(1)
        .take_while(|line| line.starts_with("#   "))
        // `#   ownership.move:` の `# ` を除き、書き出したものと同じ字下げにする。
        .map(|line| format!("{}\n", &line[2..]))
        .collect();
    let rendered = render_analysis(&example_analysis());
    let rendered = frontmatter::split(&rendered).unwrap().frontmatter;
    let element_keys = |text: &str| -> Vec<String> {
        keys(text)
            .into_iter()
            .filter(|key| key.starts_with("4:"))
            .collect()
    };
    assert_eq!(element_keys(rendered), element_keys(&example));
    assert_eq!(element_keys(rendered).len(), 13);
}

#[test]
fn rendered_analysis_has_the_fixed_layout() {
    let rendered = render_analysis(&example_analysis());
    assert_eq!(
        rendered,
        "---
schema_version: 1
# --- アプリ管理（アプリが計算・上書きする。値を変更しないこと） ---
updated_at: \"2026-10-31T13:33:00+09:00\"
based_on_records: 42
last_record_id: \"2026-10-31_ch04-04_01\"
last_job_id: \"job_20261031T133215_001\"
activity:
  total_records: 42
  total_active_minutes: 812
  last_4_weeks: [5, 7, 3, 6]
  last_studied: \"2026-10-31\"
# 要素ごとの状態。level と level_reason のみAIが記入し、それ以外はアプリ管理
# level: 1〜4。base_level ± 1 の範囲でのみ変更可（base_level が 0 の場合は変更不可）
#   4: 得意 / 3: 安定 / 2: たまに間違える / 1: よく間違える / 0: 未学習
# level_reason: level を base_level から変更した場合のみ理由を記入（変更しない場合は空文字）
elements:
  \"ownership.move\":
    level: 1
    level_reason: \"\"
    base_level: 1
    provisional: false
    previous_level: 2
    regressed: false
    trend: declining
    practice_count: 5
    stumble_count: 3
    last_practiced: \"2026-10-31\"
    last_stumbled: \"2026-10-31\"
    recurring_patterns: [\"use_after_move\"]
    review_due: false
# --- AI管理 ---
# 次に重点的に演習すべき要素ID（最大5件、優先度順）
focus_recommendation: [\"ownership.move\", \"borrow.mutable\"]
# 生成問題の推奨難易度（1〜5）
recommended_difficulty: 2
---

# 学習分析

## 総評

所有権のムーブでよく躓いている。
借用は安定してきた。
"
    );
}

#[test]
fn empty_elements_are_written_as_an_empty_mapping() {
    let mut analysis = example_analysis();
    analysis.elements.clear();
    let rendered = render_analysis(&analysis);
    assert!(rendered.contains("\nelements: {}\n"), "{rendered}");
    assert_eq!(parse_analysis(&rendered).unwrap(), analysis);
}

#[test]
fn the_template_is_readable_with_no_records() {
    let analysis = parse_analysis(TEMPLATE).unwrap();
    assert_eq!(analysis.app.based_on_records, 0);
    assert_eq!(analysis.app.updated_at, None);
    assert_eq!(analysis.app.last_record_id, None);
    assert_eq!(analysis.app.last_job_id, None);
    assert_eq!(
        analysis.app.activity,
        Activity {
            total_records: 0,
            total_active_minutes: 0,
            last_4_weeks: [0, 0, 0, 0],
            last_studied: None,
        }
    );
    assert!(analysis.elements.is_empty());
    assert_eq!(
        analysis.ai,
        AiFields {
            focus_recommendation: vec![],
            recommended_difficulty: 1,
        }
    );
    assert_eq!(analysis.body, frontmatter::split(TEMPLATE).unwrap().body);
}

#[test]
fn initial_analysis_is_made_from_the_bundled_template() {
    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join(ANALYSIS_TEMPLATE), TEMPLATE).unwrap();
    let analysis = initial_analysis(&TemplateDir::new(temp.path())).unwrap();
    assert_eq!(analysis.app.based_on_records, 0);
    assert_eq!(analysis, parse_analysis(TEMPLATE).unwrap());
    // テンプレートから作った分析ファイルは、書き出して読み直しても同じ値になる。
    assert_eq!(
        parse_analysis(&render_analysis(&analysis)).unwrap(),
        analysis
    );

    let missing = initial_analysis(&TemplateDir::new(temp.path().join("none")));
    assert!(
        matches!(missing, Err(InitialAnalysisError::Read(_))),
        "{missing:?}"
    );
    fs::write(
        temp.path().join(ANALYSIS_TEMPLATE),
        "# 壊れたテンプレート\n",
    )
    .unwrap();
    let broken = initial_analysis(&TemplateDir::new(temp.path()));
    assert!(
        matches!(broken, Err(InitialAnalysisError::Unreadable(_))),
        "{broken:?}"
    );
}

#[test]
fn frontmatter_that_is_not_yaml_is_unreadable_with_the_line_number() {
    let text = replace_line("based_on_records: 42\n", "based_on_records: [42\n");
    assert_eq!(
        reason(&text),
        "6 行目: frontmatter を YAML として読めません。"
    );
}

#[test]
fn a_file_without_frontmatter_is_unreadable() {
    assert_eq!(
        reason("# 学習分析\n"),
        "1 行目が `---` ではありません（frontmatter がありません）。"
    );
}

#[test]
fn an_analysis_without_schema_version_is_unreadable() {
    let text = replace_line("schema_version: 1\n", "");
    assert_eq!(reason(&text), "`schema_version` がありません。");
}

#[test]
fn an_analysis_of_an_unknown_schema_version_is_unreadable() {
    let text = replace_line("schema_version: 1\n", "schema_version: 2\n");
    assert_eq!(
        reason(&text),
        "2 行目: `schema_version` が 2 です。このアプリが読める版は 1 です。"
    );
}

#[test]
fn an_analysis_missing_a_field_is_unreadable() {
    for (line, expected) in [
        (
            "updated_at: 2026-10-31T13:33:00+09:00\n",
            "`updated_at` がありません。",
        ),
        (
            "based_on_records: 42\n",
            "`based_on_records` がありません。",
        ),
        (
            "  total_records: 42\n",
            "8 行目: `activity` の `total_records` がありません。",
        ),
        (
            "  last_studied: 2026-10-31\n",
            "8 行目: `activity` の `last_studied` がありません。",
        ),
        (
            "    base_level: 1\n",
            "13 行目: `elements` の「ownership.move」の `base_level` がありません。",
        ),
        (
            "    review_due: false\n",
            "13 行目: `elements` の「ownership.move」の `review_due` がありません。",
        ),
        (
            "focus_recommendation: [ownership.move, borrow.mutable]\n",
            "`focus_recommendation` がありません。",
        ),
        (
            "recommended_difficulty: 2\n",
            "`recommended_difficulty` がありません。",
        ),
    ] {
        assert_eq!(reason(&replace_line(line, "")), expected, "{line:?}");
    }
}

#[test]
fn an_analysis_with_a_wrong_type_or_value_is_unreadable() {
    for (from, to, expected) in [
        (
            "updated_at: 2026-10-31T13:33:00+09:00\n",
            "updated_at: きのう\n",
            "4 行目: `updated_at` の値が日時（例: 2026-10-31T13:02:00+09:00）ではありません。",
        ),
        (
            "based_on_records: 42\n",
            "based_on_records: -1\n",
            "5 行目: `based_on_records` の値が 0 以上の整数ではありません。",
        ),
        (
            "last_record_id: 2026-10-31_ch04-04_01\n",
            "last_record_id: [a]\n",
            "6 行目: `last_record_id` の値が文字列ではありません。",
        ),
        (
            "activity:\n  total_records: 42\n  total_active_minutes: 812\n  last_4_weeks: [5, 7, 3, 6]      # 週ごとの記録数（古い順）\n  last_studied: 2026-10-31\n",
            "activity: 42\n",
            "8 行目: `activity` の値が項目の組ではありません。",
        ),
        (
            "  last_4_weeks: [5, 7, 3, 6]",
            "  last_4_weeks: [5, 7, 3]",
            "8 行目: `activity` の `last_4_weeks` の値が 0 以上の整数 4 つの配列ではありません。",
        ),
        (
            "  last_4_weeks: [5, 7, 3, 6]",
            "  last_4_weeks: [5, 7, 3, x]",
            "8 行目: `activity` の `last_4_weeks` の値が 0 以上の整数 4 つの配列ではありません。",
        ),
        (
            "  last_studied: 2026-10-31\n",
            "  last_studied: 2026-13-01\n",
            "8 行目: `activity` の `last_studied` の値が null か日付（例: 2026-10-31）ではありません。",
        ),
        (
            "elements:\n  ownership.move:\n",
            "elements:\n  - ownership.move:\n",
            "13 行目: `elements` の値が要素 ID ごとの項目の組ではありません（要素が無いときは {} と書きます）。",
        ),
        (
            "    level: 1 ",
            "    level: 5 ",
            "13 行目: `elements` の「ownership.move」の `level` の値が 0〜4 の整数ではありません。",
        ),
        (
            "    base_level: 1\n",
            "    base_level: x\n",
            "13 行目: `elements` の「ownership.move」の `base_level` の値が 0〜4 の整数ではありません。",
        ),
        (
            "    previous_level: 2\n",
            "    previous_level: -1\n",
            "13 行目: `elements` の「ownership.move」の `previous_level` の値が null か 0〜4 の整数ではありません。",
        ),
        (
            "    level_reason: \"\" ",
            "    level_reason: 3 ",
            "13 行目: `elements` の「ownership.move」の `level_reason` の値が文字列ではありません。",
        ),
        (
            "    provisional: false\n",
            "    provisional: いいえ\n",
            "13 行目: `elements` の「ownership.move」の `provisional` の値が true か false ではありません。",
        ),
        (
            "    trend: declining\n",
            "    trend: worse\n",
            "13 行目: `elements` の「ownership.move」の `trend` の値が improving・declining・stable・unknown のどれでもありません。",
        ),
        (
            "    stumble_count: 3\n",
            "    stumble_count: 1.5\n",
            "13 行目: `elements` の「ownership.move」の `stumble_count` の値が 0 以上の整数ではありません。",
        ),
        (
            "    last_practiced: 2026-10-31\n",
            "    last_practiced: null\n",
            "13 行目: `elements` の「ownership.move」の `last_practiced` の値が日付（例: 2026-10-31）ではありません。",
        ),
        (
            "    recurring_patterns: [use_after_move]\n",
            "    recurring_patterns: use_after_move\n",
            "13 行目: `elements` の「ownership.move」の `recurring_patterns` の値が文字列の配列ではありません。",
        ),
        (
            "focus_recommendation: [ownership.move, borrow.mutable]\n",
            "focus_recommendation: ownership.move\n",
            "29 行目: `focus_recommendation` の値が文字列の配列ではありません。",
        ),
        (
            "recommended_difficulty: 2\n",
            "recommended_difficulty: 0\n",
            "30 行目: `recommended_difficulty` の値が 1〜5 の整数ではありません。",
        ),
    ] {
        assert_eq!(reason(&replace_line(from, to)), expected, "{to:?}");
    }
    let element_not_a_mapping = replace_line(
        "elements:\n  ownership.move:\n    level: 1 ",
        "elements:\n  borrow.mutable: 3\n  ownership.move:\n    level: 1 ",
    );
    assert_eq!(
        reason(&element_not_a_mapping),
        "13 行目: `elements` の「borrow.mutable」の値が項目の組ではありません。"
    );
}

/// 要素 ID は要素マスタと照らさず、AI の出力の検証で直す制約（`base_level ± 1`、5 件以内）でも弾かない。
#[test]
fn constraints_of_the_ai_output_are_not_checked_when_parsing() {
    let text = replace_line("    level: 1 ", "    level: 4 ");
    let text = text.replacen(
        "focus_recommendation: [ownership.move, borrow.mutable]",
        "focus_recommendation: [a, b, c, d, e, f]",
        1,
    );
    let analysis = parse_analysis(&text).unwrap();
    assert_eq!(analysis.elements["ownership.move"].level, 4);
    assert_eq!(analysis.ai.focus_recommendation.len(), 6);
}

#[test]
fn summary_section_returns_the_markdown_of_the_summary() {
    let body = "
# 学習分析

## 総評

所有権のムーブでよく躓いている。

### 補足

```rust
## 総評ではない
let s = String::new();
```
借用は**安定**してきた。

## 苦手分野

### よく間違える
";
    assert_eq!(
        summary_section(body).as_deref(),
        Some(
            "所有権のムーブでよく躓いている。\n\n### 補足\n\n```rust\n## 総評ではない\nlet s = String::new();\n```\n借用は**安定**してきた。"
        )
    );
    assert_eq!(
        summary_section("## 総評\r\n\r\n一行だけ。\r\n").as_deref(),
        Some("一行だけ。")
    );
    assert_eq!(
        summary_section("## 総評\n\n## 苦手分野\n").as_deref(),
        Some("")
    );
    assert_eq!(summary_section("## 苦手分野\n\n総評は無い\n"), None);
    assert_eq!(
        summary_section("```\n## 総評\n本文\n```\n"),
        None,
        "コードブロックの中の見出しは見出しではない"
    );
}

#[test]
fn summary_of_the_template_is_its_comment() {
    let analysis = parse_analysis(TEMPLATE).unwrap();
    assert_eq!(
        summary_section(&analysis.body).as_deref(),
        Some(
            "<!-- 現在の学習状況を、2〜3文（120字以内）の1段落で要約する。箇条書きや見出しは使わず、レッスンごとには書かない。前の総評に書き足さず、毎回書き直す。記録がない場合は「まだ学習記録がありません」と書く -->"
        )
    );
}

#[test]
fn read_analysis_distinguishes_missing_unreadable_and_readable() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    assert_eq!(read_analysis(&dir).unwrap(), LoadedAnalysis::Missing);

    dir.write_text(ANALYSIS_FILE, SPEC_EXAMPLE).unwrap();
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Readable(Box::new(example_analysis()))
    );

    dir.write_text(ANALYSIS_FILE, &replace_line("schema_version: 1\n", ""))
        .unwrap();
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Unreadable("`schema_version` がありません。".into())
    );

    dir.write_bytes(ANALYSIS_FILE, b"---\nschema_version: 1\n\xff\n---\n")
        .unwrap();
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Unreadable("ファイルが UTF-8 ではありません。".into())
    );
}

fn history_names(temp: &tempfile::TempDir) -> Vec<String> {
    let mut names: Vec<String> = match fs::read_dir(temp.path().join(HISTORY_DIR)) {
        Ok(entries) => entries
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect(),
        Err(_) => Vec::new(),
    };
    names.sort();
    names
}

/// `based_on_records` を `version` にした分析ファイル。保存した版を見分けるのに使う。
fn version(version: u64) -> Analysis {
    let mut analysis = example_analysis();
    analysis.app.based_on_records = version;
    analysis
}

fn history_version(temp: &tempfile::TempDir, name: &str) -> u64 {
    let text = fs::read_to_string(temp.path().join(HISTORY_DIR).join(name)).unwrap();
    parse_analysis(&text).unwrap().app.based_on_records
}

#[test]
fn the_first_save_writes_without_making_history() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    save_analysis_at(&dir, &version(1), at(1, 9, 0, 0)).unwrap();
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Readable(Box::new(version(1)))
    );
    assert!(!temp.path().join(HISTORY_DIR).exists());
    assert_eq!(
        fs::read_to_string(temp.path().join(ANALYSIS_FILE)).unwrap(),
        render_analysis(&version(1))
    );
}

#[test]
fn each_save_moves_the_previous_version_to_history() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    save_analysis_at(&dir, &version(1), at(1, 9, 0, 0)).unwrap();
    save_analysis_at(&dir, &version(2), at(2, 10, 30, 5)).unwrap();
    save_analysis_at(&dir, &version(3), at(3, 23, 59, 59)).unwrap();
    assert_eq!(
        history_names(&temp),
        ["analysis_20261202T103005.md", "analysis_20261203T235959.md"]
    );
    assert_eq!(history_version(&temp, "analysis_20261202T103005.md"), 1);
    assert_eq!(history_version(&temp, "analysis_20261203T235959.md"), 2);
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Readable(Box::new(version(3)))
    );
}

/// 21 件目を退避すると、最も古いものが消え、直近の 20 件が残る。
#[test]
fn history_keeps_the_latest_twenty() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    // 1 回目の保存は退避しないので、21 回の保存で 20 件が退避される。
    for number in 1..=21 {
        save_analysis_at(&dir, &version(number), at(1, 0, number as u32, 0)).unwrap();
    }
    let names = history_names(&temp);
    assert_eq!(names.len(), HISTORY_LIMIT);
    assert_eq!(names[0], "analysis_20261201T000200.md");
    assert_eq!(history_version(&temp, &names[0]), 1);

    // 22 回目の保存で 21 件目を退避すると、最も古いもの（版 1）が消える。
    save_analysis_at(&dir, &version(22), at(1, 0, 22, 0)).unwrap();
    let names = history_names(&temp);
    assert_eq!(names.len(), HISTORY_LIMIT);
    assert!(!names.contains(&"analysis_20261201T000200.md".to_string()));
    assert_eq!(names[0], "analysis_20261201T000300.md");
    assert_eq!(history_version(&temp, &names[0]), 2);
    assert_eq!(names[19], "analysis_20261201T002200.md");
    assert_eq!(history_version(&temp, &names[19]), 21);
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Readable(Box::new(version(22)))
    );
}

/// 同じ秒に保存しても、既にある旧版を上書きせず、`-2`、`-3` を付けた名前で退避する。消すときは、番号の大きい
/// ほうを新しいものとして扱う。
#[test]
fn saves_in_the_same_second_do_not_overwrite_history() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    let now = at(5, 12, 0, 0);
    for number in 1..=4 {
        save_analysis_at(&dir, &version(number), now).unwrap();
    }
    assert_eq!(
        history_names(&temp),
        [
            "analysis_20261205T120000-2.md",
            "analysis_20261205T120000-3.md",
            "analysis_20261205T120000.md",
        ]
    );
    assert_eq!(history_version(&temp, "analysis_20261205T120000.md"), 1);
    assert_eq!(history_version(&temp, "analysis_20261205T120000-2.md"), 2);
    assert_eq!(history_version(&temp, "analysis_20261205T120000-3.md"), 3);

    // 同じ秒の旧版が 20 件を超えると、番号の小さい（古い）ものから消える。
    for number in 5..=22 {
        save_analysis_at(&dir, &version(number), now).unwrap();
    }
    let names = history_names(&temp);
    assert_eq!(names.len(), HISTORY_LIMIT);
    assert!(!names.contains(&"analysis_20261205T120000.md".to_string()));
    assert!(names.contains(&"analysis_20261205T120000-2.md".to_string()));
    assert!(names.contains(&"analysis_20261205T120000-21.md".to_string()));
}

/// 解析できない `analysis.md`（UTF-8 でないものも）も、中身をそのまま退避する。
#[test]
fn an_unreadable_analysis_is_moved_to_history_as_it_is() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    let broken: &[u8] = b"---\nschema_version: [\n\xff\xfe\n";
    dir.write_bytes(ANALYSIS_FILE, broken).unwrap();
    assert!(matches!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Unreadable(_)
    ));

    save_analysis_at(&dir, &version(1), at(6, 8, 0, 0)).unwrap();
    assert_eq!(
        fs::read(
            temp.path()
                .join(HISTORY_DIR)
                .join("analysis_20261206T080000.md")
        )
        .unwrap(),
        broken
    );
    assert_eq!(
        read_analysis(&dir).unwrap(),
        LoadedAnalysis::Readable(Box::new(version(1)))
    );
}

/// 名前が退避の形に合わないファイルは、数えず、消さない。一時ファイルも残らない。
#[test]
fn other_files_in_history_are_left_alone() {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    dir.write_text(format!("{HISTORY_DIR}/memo.md"), "メモ")
        .unwrap();
    dir.write_text(format!("{HISTORY_DIR}/analysis_old.md"), "古い")
        .unwrap();
    for number in 1..=(HISTORY_LIMIT as u64 + 3) {
        save_analysis_at(&dir, &version(number), at(7, 1, number as u32, 0)).unwrap();
    }
    let names = history_names(&temp);
    assert_eq!(names.len(), HISTORY_LIMIT + 2);
    assert!(names.contains(&"memo.md".to_string()));
    assert!(names.contains(&"analysis_old.md".to_string()));
    assert!(names.iter().all(|name| !name.starts_with('.')), "{names:?}");
    let analysis_dir: Vec<String> = fs::read_dir(temp.path().join("analysis"))
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    assert_eq!(analysis_dir.len(), 2, "{analysis_dir:?}");
}

/// `last_job_id` が無い分析ファイル（この項目を足す前のもの）は、`null` として読む（ADR 0307）。
#[test]
fn an_analysis_without_last_job_id_reads_it_as_none() {
    let text = render_analysis(&example_analysis())
        .replace("last_job_id: \"job_20261031T133215_001\"\n", "");
    assert!(!text.contains("last_job_id"));
    assert_eq!(parse_analysis(&text).unwrap().app.last_job_id, None);
}

#[test]
fn a_last_job_id_that_is_not_a_string_is_unreadable() {
    let text = render_analysis(&example_analysis()).replace(
        "last_job_id: \"job_20261031T133215_001\"",
        "last_job_id: [a]",
    );
    let reason = parse_analysis(&text).unwrap_err();
    assert!(
        reason.contains("`last_job_id` の値が文字列ではありません"),
        "{reason}"
    );
}
