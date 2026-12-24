use super::*;
use crate::analysis::aggregate::ElementAggregate;
use crate::analysis::{Activity, Trend, parse_analysis, render_analysis};

const BODY: &str = "\n# 学習分析\n\n## 総評\n\nSUMMARY\n\n## 苦手分野\n\n### よく間違える\n\n該当なし\n\n\
### たまに間違える\n\n該当なし\n\n## 得意分野\n\n得意\n\n## 全体に共通する傾向\n\n傾向\n\n## 時間軸の分析\n\n時間\n\n\
## 演習問題生成への推奨\n\n推奨\n\n## 更新履歴\n\n- 履歴\n";

fn date(text: &str) -> NaiveDate {
    NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
}

fn element(id: &str) -> Element {
    Element {
        id: id.into(),
        chapter: "ch01".into(),
        name: format!("{id} の名前"),
        description: String::new(),
        related_errors: Vec::new(),
        deprecated: false,
    }
}

/// 要素マスタ。`old.removed` は廃止した要素。
fn master() -> Vec<Element> {
    let mut removed = element("old.removed");
    removed.deprecated = true;
    vec![
        element("own.move"),
        element("borrow.ref"),
        element("fn.basic"),
        element("struct.def"),
        element("enum.def"),
        element("trait.def"),
        removed,
    ]
}

fn aggregate_of(
    base_level: u8,
    previous_level: Option<u8>,
    last_practiced: &str,
) -> ElementAggregate {
    ElementAggregate {
        base_level,
        provisional: false,
        previous_level,
        trend: Trend::Stable,
        practice_count: 3,
        stumble_count: 1,
        last_practiced: date(last_practiced),
        last_stumbled: Some(date(last_practiced)),
        recurring_patterns: vec!["use_after_move".into()],
    }
}

/// 集計結果: `own.move`（base 2）、`borrow.ref`（base 3、更新前は 3）、`fn.basic`（base 4）。
fn aggregation() -> Aggregation {
    Aggregation {
        based_on_records: 4,
        last_record_id: Some("2026-11-20_ch01-01_01".into()),
        activity: Activity {
            total_records: 4,
            total_active_minutes: 50,
            last_4_weeks: [0, 1, 1, 2],
            last_studied: Some("2026-11-20".into()),
        },
        elements: [
            ("own.move".to_string(), aggregate_of(2, None, "2026-11-20")),
            (
                "borrow.ref".to_string(),
                aggregate_of(3, Some(3), "2026-11-10"),
            ),
            (
                "fn.basic".to_string(),
                aggregate_of(4, Some(4), "2026-11-20"),
            ),
        ]
        .into(),
    }
}

fn output(frontmatter: &str) -> String {
    format!("---\n{frontmatter}---\n{BODY}")
}

fn level(level: u8, reason: &str) -> Level {
    Level {
        level,
        level_reason: reason.into(),
    }
}

#[test]
fn levels_within_base_level_plus_minus_one_are_kept_with_their_reason() {
    assert_eq!(corrected_level(2, Some(1), Some("理由")), level(1, "理由"));
    assert_eq!(corrected_level(2, Some(3), Some("理由")), level(3, "理由"));
    assert_eq!(corrected_level(4, Some(3), Some("理由")), level(3, "理由"));
    assert_eq!(corrected_level(1, Some(2), Some("理由")), level(2, "理由"));
}

#[test]
fn levels_out_of_range_fall_back_to_base_level_without_a_reason() {
    // ±1 を超える。
    assert_eq!(corrected_level(2, Some(4), Some("理由")), level(2, ""));
    assert_eq!(corrected_level(3, Some(1), Some("理由")), level(3, ""));
    // 1〜4 の外。
    assert_eq!(corrected_level(1, Some(0), Some("理由")), level(1, ""));
    assert_eq!(corrected_level(4, Some(5), Some("理由")), level(4, ""));
    assert_eq!(corrected_level(2, Some(-1), Some("理由")), level(2, ""));
    // 整数でない（出力しなかったのと同じ）。
    assert_eq!(corrected_level(2, None, Some("理由")), level(2, ""));
}

#[test]
fn base_level_zero_is_not_adjusted() {
    assert_eq!(corrected_level(0, Some(1), Some("理由")), level(0, ""));
    assert_eq!(corrected_level(0, Some(0), None), level(0, ""));
}

#[test]
fn a_changed_level_needs_a_reason_and_an_unchanged_level_has_none() {
    assert_eq!(corrected_level(2, Some(3), Some("")), level(2, ""));
    assert_eq!(corrected_level(2, Some(3), Some("  ")), level(2, ""));
    assert_eq!(corrected_level(2, Some(3), None), level(2, ""));
    assert_eq!(
        corrected_level(2, Some(2), Some("書かなくてよい")),
        level(2, "")
    );
}

/// AI が出力しなかった要素は `base_level`、集計結果に無い要素は除き、範囲外の `level` は `base_level` にする。
/// 要素マスタに無い `focus_recommendation` と重なりは除いて最大 5 件にし、範囲外の `recommended_difficulty` は
/// 1〜5 に丸める。アプリ管理フィールドは読まない。
#[test]
fn the_output_is_corrected() {
    let text = output(
        "schema_version: 1
based_on_records: 999
last_record_id: \"AI\"
elements:
  own.move:
    level: 1
    level_reason: \"毎回ムーブで躓く\"
    base_level: 4
    review_due: true
  borrow.ref:
    level: 1
    level_reason: \"範囲外\"
  unknown.elem:
    level: 2
    level_reason: \"\"
focus_recommendation: [own.move, no.such, own.move, borrow.ref, 3, fn.basic, struct.def, old.removed, enum.def]
recommended_difficulty: 9
",
    );
    let validated = validate_analysis_output(&text, &aggregation(), &master()).unwrap();
    assert_eq!(
        validated.levels,
        BTreeMap::from([
            ("own.move".to_string(), level(1, "毎回ムーブで躓く")),
            ("borrow.ref".to_string(), level(3, "")),
            ("fn.basic".to_string(), level(4, "")),
        ])
    );
    assert_eq!(
        validated.ai.focus_recommendation,
        [
            "own.move",
            "borrow.ref",
            "fn.basic",
            "struct.def",
            "old.removed"
        ]
    );
    assert_eq!(validated.ai.recommended_difficulty, 5);
    assert_eq!(validated.body, BODY);

    for (written, expected) in [("0", 1), ("-3", 1), ("2.4", 2), ("4.6", 5), ("3", 3)] {
        let text = output(&format!(
            "elements: {{}}\nfocus_recommendation: []\nrecommended_difficulty: {written}\n"
        ));
        let validated = validate_analysis_output(&text, &aggregation(), &master()).unwrap();
        assert_eq!(validated.ai.recommended_difficulty, expected, "{written}");
    }
}

/// `elements` が無いときと `null` のときと、要素の値が組でないときは、出力しなかったとして `base_level` にする。
#[test]
fn missing_elements_fall_back_to_base_level() {
    for elements in [
        "",
        "elements: null\n",
        "elements:\n  own.move: 1\n  borrow.ref: [4]\n",
    ] {
        let text = output(&format!(
            "{elements}focus_recommendation: []\nrecommended_difficulty: 2\n"
        ));
        let validated = validate_analysis_output(&text, &aggregation(), &master()).unwrap();
        assert_eq!(
            validated.levels,
            BTreeMap::from([
                ("own.move".to_string(), level(2, "")),
                ("borrow.ref".to_string(), level(3, "")),
                ("fn.basic".to_string(), level(4, "")),
            ]),
            "{elements}"
        );
    }
}

#[test]
fn an_output_in_a_code_fence_is_accepted() {
    let text = format!(
        "```markdown\n{}```\n",
        output("focus_recommendation: [own.move]\nrecommended_difficulty: 2\n")
    );
    let validated = validate_analysis_output(&text, &aggregation(), &master()).unwrap();
    assert_eq!(validated.ai.focus_recommendation, ["own.move"]);
}

#[test]
fn unreadable_outputs_are_rejected() {
    let cases: [(&str, &str); 7] = [
        ("前置き\n---\nrecommended_difficulty: 2\n---\n", "1 行目"),
        ("---\nfocus_recommendation: [\n---\n", "YAML"),
        (
            &output("elements: [own.move]\nfocus_recommendation: []\nrecommended_difficulty: 2\n"),
            "elements",
        ),
        (
            &output("recommended_difficulty: 2\n"),
            "focus_recommendation",
        ),
        (
            &output("focus_recommendation: own.move\nrecommended_difficulty: 2\n"),
            "focus_recommendation",
        ),
        (
            &output("focus_recommendation: []\n"),
            "recommended_difficulty",
        ),
        (
            &output("focus_recommendation: []\nrecommended_difficulty: \"難しい\"\n"),
            "recommended_difficulty",
        ),
    ];
    for (text, expected) in cases {
        let reason = validate_analysis_output(text, &aggregation(), &master()).unwrap_err();
        assert!(reason.contains(expected), "{text}: {reason}");
    }
}

#[test]
fn a_missing_section_is_rejected() {
    let text = output("focus_recommendation: []\nrecommended_difficulty: 2\n")
        .replace("## 時間軸の分析\n\n時間\n\n", "")
        .replace("## 更新履歴", "### 更新履歴");
    let reason = validate_analysis_output(&text, &aggregation(), &master()).unwrap_err();
    assert!(reason.contains("「## 時間軸の分析」"), "{reason}");
    assert!(reason.contains("「## 更新履歴」"), "{reason}");
    assert!(!reason.contains("総評"), "{reason}");
}

/// 組み立てた分析ファイルは、集計結果のアプリ管理フィールドと、補正した AI の出力を持ち、`review_due`・`regressed` は
/// 確定した `level` で計算する。書き出すと、解析できる。
#[test]
fn the_analysis_is_assembled_with_app_fields_and_final_levels() {
    // borrow.ref を base 3 から 2 に下げる。最後に演習したのは 10 日前。
    let text = output(
        "elements:
  borrow.ref:
    level: 2
    level_reason: \"直近で借用を誤った\"
focus_recommendation: [borrow.ref]
recommended_difficulty: 2
",
    );
    let aggregation = aggregation();
    let validated = validate_analysis_output(&text, &aggregation, &master()).unwrap();
    let today = date("2026-11-20");
    let analysis = assemble_analysis(
        &aggregation,
        validated,
        "2026-11-20T21:00:00+09:00".into(),
        "job_20261120T210000_001",
        today,
    );

    assert_eq!(
        analysis.app,
        AppFields {
            updated_at: Some("2026-11-20T21:00:00+09:00".into()),
            based_on_records: 4,
            last_record_id: Some("2026-11-20_ch01-01_01".into()),
            last_job_id: Some("job_20261120T210000_001".into()),
            activity: aggregation.activity.clone(),
        }
    );
    assert_eq!(analysis.elements.len(), 3);
    let borrow = &analysis.elements["borrow.ref"];
    assert_eq!(
        (borrow.level, borrow.level_reason.as_str()),
        (2, "直近で借用を誤った")
    );
    assert_eq!(borrow.base_level, 3);
    // level 2 は 7 日で復習推奨（base_level の 3 なら 21 日なので false）。前回 3 から 2 で定着度の低下。
    assert!(borrow.review_due);
    assert!(borrow.regressed);
    assert!(
        !aggregation.elements["borrow.ref"]
            .to_state(3, String::new(), today)
            .review_due
    );
    let own = &analysis.elements["own.move"];
    assert_eq!(
        (own.level, own.previous_level, own.regressed),
        (2, None, false)
    );
    assert_eq!(analysis.ai.focus_recommendation, ["borrow.ref"]);
    assert_eq!(analysis.ai.recommended_difficulty, 2);
    assert_eq!(analysis.body, BODY);

    let reparsed = parse_analysis(&render_analysis(&analysis)).unwrap();
    assert_eq!(reparsed, analysis);
}

/// 集計結果に要素が 1 つも無いとき（C のレッスンの学習記録しか無いとき）は、AI の推奨を使わず、
/// `focus_recommendation` を空、`recommended_difficulty` を 2 にする（ADR 0374）。組み立てた分析ファイルは解析できる。
#[test]
fn without_elements_the_recommendations_are_not_taken_from_the_output() {
    let mut aggregation = aggregation();
    aggregation.elements.clear();
    for elements in [
        "elements: {}\n",
        "elements:\n  own.move:\n    level: 1\n    level_reason: \"\"\n",
        "",
    ] {
        let text = output(&format!(
            "{elements}focus_recommendation: [own.move]\nrecommended_difficulty: 5\n"
        ));
        let validated = validate_analysis_output(&text, &aggregation, &master()).unwrap();
        assert!(validated.levels.is_empty());
        assert!(validated.ai.focus_recommendation.is_empty());
        assert_eq!(validated.ai.recommended_difficulty, DEFAULT_DIFFICULTY);

        let analysis = assemble_analysis(
            &aggregation,
            validated,
            "2026-11-20T21:00:00+09:00".into(),
            "job_20261120T210000_001",
            date("2026-11-20"),
        );
        assert_eq!(
            parse_analysis(&render_analysis(&analysis)).unwrap(),
            analysis
        );
    }
}
