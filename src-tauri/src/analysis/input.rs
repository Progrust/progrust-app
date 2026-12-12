//! 分析セッションで `claude -p` に標準入力で渡す入力の組み立て（spec/learning-record-and-analysis/ai-jobs.md
//! 「分析セッション」）。
//!
//! 指示文（`{app_resources}/prompts/analysis.md`）の `{{name}}` に、仕様の入力 2〜6 を埋め込む。
//!
//! - `analysis_template`: 分析テンプレート（`analysis.md`）。
//! - `current_analysis`: 現在の分析ファイル。`analysis.md` が無いときと、解析できないときは、テンプレート
//!   （ADR 0297）。
//! - `records`: 新しい学習記録の全文（[`render_records`]）。分析ジョブでは 1 件だが、再構築では、まとまりの記録を
//!   古い順に渡す（ADR 0294）。記録を渡す部分は、ここだけにまとめる。
//! - `aggregates`: アプリの集計結果（[`render_aggregates`]）。`level` が決まる前の値で、`review_due`・`regressed` は
//!   `level` を `base_level` としたときの値にする。
//! - `element_master`: 要素マスタのうち、集計結果にある要素（関連記録のある要素）と、新しい学習記録に含まれる要素
//!   （[`master_ids`]）。
//!
//! `claude` の呼び出しと、出力の検証と保存は、分析ジョブ（[`super::job`]）が行う。

use std::collections::BTreeSet;
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use chrono::NaiveDate;

use super::aggregate::Aggregation;
use crate::chat::fenced;
use crate::chat::template::{self, TemplateError};
use crate::content::Element;
use crate::records::frontmatter::{quoted, quoted_list};
use crate::records::{Record, render_record};

/// 分析セッションの指示文のファイル名（spec/claude-integration/prompts.md）。
pub const ANALYSIS_PROMPT: &str = "analysis.md";

/// 入力を組み立てられなかった理由。
#[derive(Debug)]
pub enum AnalysisInputError {
    /// 指示文のファイルを読めなかった。
    Prompt { path: PathBuf, source: io::Error },
    /// 指示文の `{{name}}` を置き換えられなかった。
    Fill(TemplateError),
}

impl fmt::Display for AnalysisInputError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Prompt { path, source } => write!(f, "{}: {source}", path.display()),
            Self::Fill(error) => write!(f, "{ANALYSIS_PROMPT}: {error}"),
        }
    }
}

impl std::error::Error for AnalysisInputError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Prompt { source, .. } => Some(source),
            Self::Fill(error) => Some(error),
        }
    }
}

/// 指示文のディレクトリ `root` から、分析セッションの指示文を読む。
pub fn read_analysis_prompt(root: &Path) -> Result<String, AnalysisInputError> {
    let path = root.join(ANALYSIS_PROMPT);
    fs::read_to_string(&path).map_err(|source| AnalysisInputError::Prompt { path, source })
}

/// 分析セッションの入力に埋めるもの。
#[derive(Debug, Clone, Copy)]
pub struct AnalysisInput<'a> {
    /// 分析テンプレート（`templates/analysis.md`）。
    pub analysis_template: &'a str,
    /// 現在の分析ファイル（無いときと、解析できないときはテンプレート）。
    pub current_analysis: &'a str,
    /// 新しい学習記録（古い順）。
    pub records: &'a [&'a Record],
    /// 新しい学習記録を含めて計算した集計結果。
    pub aggregation: &'a Aggregation,
    /// 要素マスタ（全体）。渡すのは、[`master_ids`] の要素だけ。
    pub elements: &'a [Element],
    /// 今日の日付（現地時刻）。集計結果の `review_due` の計算に使う。
    pub today: NaiveDate,
}

/// 指示文 `prompt` に、入力を埋める。
pub fn render_analysis_input(
    prompt: &str,
    input: &AnalysisInput<'_>,
) -> Result<String, AnalysisInputError> {
    let analysis_template = fenced("markdown", input.analysis_template);
    let current_analysis = fenced("markdown", input.current_analysis);
    let records = render_records(input.records);
    let aggregates = fenced("yaml", &render_aggregates(input.aggregation, input.today));
    let element_master = render_element_master(
        input.elements,
        &master_ids(input.aggregation, input.records),
    );
    template::fill(
        prompt,
        &[
            ("analysis_template", &analysis_template),
            ("current_analysis", &current_analysis),
            ("records", &records),
            ("aggregates", &aggregates),
            ("element_master", &element_master),
        ],
    )
    .map_err(AnalysisInputError::Fill)
}

/// 新しい学習記録を、古い順に、全文で書く。1 件ずつ、記録 ID の見出しを付けてコードブロックで囲む。
pub fn render_records(records: &[&Record]) -> String {
    records
        .iter()
        .enumerate()
        .map(|(index, record)| {
            format!(
                "## {} 件目（記録 ID: {}）\n\n{}",
                index + 1,
                record.app.record_id,
                fenced("markdown", &render_record(record))
            )
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

/// 集計結果を、YAML の形で書く（コードブロックの中身）。要素は ID の順。`review_due`・`regressed` は、`level` を
/// `base_level` としたときの値。
pub fn render_aggregates(aggregation: &Aggregation, today: NaiveDate) -> String {
    let optional = |value: &Option<String>| value.as_deref().map_or_else(|| "null".into(), quoted);
    let activity = &aggregation.activity;
    let weeks: Vec<String> = activity.last_4_weeks.iter().map(u64::to_string).collect();
    let mut lines = vec![
        format!("based_on_records: {}", aggregation.based_on_records),
        format!("last_record_id: {}", optional(&aggregation.last_record_id)),
        "activity:".to_string(),
        format!("  total_records: {}", activity.total_records),
        format!("  total_active_minutes: {}", activity.total_active_minutes),
        format!("  last_4_weeks: [{}]", weeks.join(", ")),
        format!("  last_studied: {}", optional(&activity.last_studied)),
    ];
    if aggregation.elements.is_empty() {
        lines.push("elements: {}".to_string());
    } else {
        lines.push("elements:".to_string());
    }
    for (id, element) in &aggregation.elements {
        let state = element.to_state(element.base_level, String::new(), today);
        let previous = state
            .previous_level
            .map_or_else(|| "null".to_string(), |level| level.to_string());
        lines.extend([
            format!("  {}:", quoted(id)),
            format!("    base_level: {}", state.base_level),
            format!("    provisional: {}", state.provisional),
            format!("    previous_level: {previous}"),
            format!("    regressed: {}", state.regressed),
            format!("    trend: {}", state.trend.as_str()),
            format!("    practice_count: {}", state.practice_count),
            format!("    stumble_count: {}", state.stumble_count),
            format!("    last_practiced: {}", quoted(&state.last_practiced)),
            format!("    last_stumbled: {}", optional(&state.last_stumbled)),
            format!(
                "    recurring_patterns: {}",
                quoted_list(&state.recurring_patterns)
            ),
            format!("    review_due: {}", state.review_due),
        ]);
    }
    lines.join("\n")
}

/// 要素マスタのうち、AI に渡す要素 ID。集計結果にある要素（関連記録のある要素）と、新しい学習記録に含まれる要素
/// （`elements.primary`・`elements.secondary`・`stumbles[].element`・`smooth_elements`）。
pub fn master_ids<'a>(aggregation: &'a Aggregation, records: &[&'a Record]) -> BTreeSet<&'a str> {
    let mut ids: BTreeSet<&str> = aggregation.elements.keys().map(String::as_str).collect();
    for record in records {
        ids.extend(
            record
                .app
                .primary_elements
                .iter()
                .chain(&record.app.secondary_elements)
                .chain(&record.ai.smooth_elements)
                .map(String::as_str),
        );
        ids.extend(
            record
                .ai
                .stumbles
                .iter()
                .map(|stumble| stumble.element.as_str()),
        );
    }
    ids
}

/// 要素マスタのうち `ids` の要素を、要素マスタの順に、ID・名前・説明で書く。
fn render_element_master(elements: &[Element], ids: &BTreeSet<&str>) -> String {
    let lines: Vec<String> = elements
        .iter()
        .filter(|element| ids.contains(element.id.as_str()))
        .map(|element| {
            format!(
                "- `{}`（{}）: {}",
                element.id, element.name, element.description
            )
        })
        .collect();
    if lines.is_empty() {
        "（なし）".to_string()
    } else {
        lines.join("\n")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analysis::aggregate::aggregate;
    use crate::records::{AiFields, AppFields, Outcome, RecordKind, Severity, Stumble};
    use std::collections::BTreeMap;

    fn element(id: &str) -> Element {
        Element {
            id: id.into(),
            chapter: "ch01".into(),
            name: format!("{id} の名前"),
            description: format!("{id} の説明"),
            related_errors: Vec::new(),
            deprecated: false,
        }
    }

    fn record(record_id: &str, primary: &[&str], smooth: &[&str], stumble: Option<&str>) -> Record {
        let ids = |ids: &[&str]| ids.iter().map(|id| id.to_string()).collect();
        Record {
            app: AppFields {
                record_id: record_id.into(),
                session_id: format!("session-{record_id}"),
                lesson_id: "ch01-01".into(),
                kind: RecordKind::Lesson,
                title: "所有権のムーブ".into(),
                difficulty: None,
                primary_elements: ids(primary),
                secondary_elements: Vec::new(),
                started_at: "2026-11-20T10:00:00+09:00".into(),
                completed_at: "2026-11-20T10:10:00+09:00".into(),
                active_minutes: 10,
                run_count: 1,
                submit_count: 1,
                first_submit_passed: true,
                error_codes: Vec::new(),
                questions_asked: 0,
            },
            ai: AiFields {
                outcome: Outcome::Smooth,
                stumbles: stumble
                    .map(|element| Stumble {
                        element: element.into(),
                        severity: Severity::Major,
                        pattern: "use_after_move".into(),
                        resolved: true,
                    })
                    .into_iter()
                    .collect(),
                smooth_elements: ids(smooth),
            },
            body: "## 概要\n\nRECORD_BODY_MARKER\n".into(),
        }
    }

    /// 同梱する指示文の `{{name}}` に、すべての値が入る。新しい学習記録の全文・集計結果・要素マスタ（関連する要素
    /// だけ）・テンプレート・現在の分析ファイルが入る。
    #[test]
    fn the_prompt_is_filled_with_all_inputs() {
        let root = Path::new(env!("CARGO_MANIFEST_DIR")).join("../prompts");
        let prompt = read_analysis_prompt(&root).unwrap();
        let elements = vec![
            element("own.move"),
            element("fn.basic"),
            element("borrow.ref"),
            element("unrelated.elem"),
        ];
        let older = record(
            "2026-11-19_ch01-01_01",
            &["own.move"],
            &[],
            Some("own.move"),
        );
        // 新しい記録には、関連記録にならない smooth_elements の要素（borrow.ref）がある。
        let newer = record(
            "2026-11-20_ch01-01_01",
            &["own.move", "fn.basic"],
            &["borrow.ref"],
            None,
        );
        let today = NaiveDate::from_ymd_opt(2026, 11, 20).unwrap();
        let previous = BTreeMap::from([("own.move".to_string(), 3)]);
        let aggregation = aggregate([&older, &newer], &previous, today);
        let input = render_analysis_input(
            &prompt,
            &AnalysisInput {
                analysis_template: "TEMPLATE_MARKER",
                current_analysis: "CURRENT_MARKER",
                records: &[&newer],
                aggregation: &aggregation,
                elements: &elements,
                today,
            },
        )
        .unwrap();

        assert!(input.contains("学習分析係"));
        assert!(input.contains("```markdown\nTEMPLATE_MARKER\n```"));
        assert!(input.contains("```markdown\nCURRENT_MARKER\n```"));
        assert!(input.contains("## 1 件目（記録 ID: 2026-11-20_ch01-01_01）"));
        assert!(input.contains("record_id: \"2026-11-20_ch01-01_01\""));
        assert!(input.contains("RECORD_BODY_MARKER"));
        assert!(!input.contains("2026-11-19_ch01-01_01\"\nsession_id"));
        assert!(input.contains("based_on_records: 2"));
        assert!(input.contains("last_record_id: \"2026-11-20_ch01-01_01\""));
        // own.move は W に躓き度 2 が 1 件なので base_level 2。
        assert!(input.contains("  \"own.move\":\n    base_level: 2\n"));
        assert!(input.contains("    previous_level: 3\n"));
        assert!(input.contains("- `own.move`（own.move の名前）: own.move の説明"));
        assert!(input.contains("- `fn.basic`（fn.basic の名前）"));
        assert!(input.contains("- `borrow.ref`（borrow.ref の名前）"));
        assert!(!input.contains("unrelated.elem"));
        assert!(!input.contains("{{"));
    }

    /// 集計結果の `review_due`・`regressed` は、`level` を `base_level` としたときの値。要素が無ければ `{}`。
    #[test]
    fn aggregates_use_base_level_for_level_dependent_fields() {
        let mut record = record("2026-11-01_ch01-01_01", &["own.move"], &[], None);
        record.app.completed_at = "2026-11-01T10:10:00+09:00".into();
        let today = NaiveDate::from_ymd_opt(2026, 11, 30).unwrap();
        let previous = BTreeMap::from([("own.move".to_string(), 4)]);
        let aggregation = aggregate([&record], &previous, today);
        let text = render_aggregates(&aggregation, today);
        // 躓きなしの 1 件なので base_level 3。29 日前で 21 日を超え、前回 4 から 3 なので低下ではない。
        assert!(text.contains("    base_level: 3\n"), "{text}");
        assert!(text.contains("    review_due: true"), "{text}");
        assert!(text.contains("    regressed: false\n"), "{text}");
        assert!(text.contains("    last_stumbled: null\n"), "{text}");

        let empty = aggregate(std::iter::empty::<&Record>(), &BTreeMap::new(), today);
        let text = render_aggregates(&empty, today);
        assert!(text.contains("last_record_id: null"), "{text}");
        assert!(text.ends_with("elements: {}"), "{text}");
    }

    /// 複数の学習記録は、渡した順に、番号を付けて書く（再構築で使う）。
    #[test]
    fn several_records_are_written_in_order() {
        let first = record("2026-11-19_ch01-01_01", &["own.move"], &[], None);
        let second = record("2026-11-20_ch01-01_01", &["own.move"], &[], None);
        let text = render_records(&[&first, &second]);
        let first_at = text
            .find("## 1 件目（記録 ID: 2026-11-19_ch01-01_01）")
            .unwrap();
        let second_at = text
            .find("## 2 件目（記録 ID: 2026-11-20_ch01-01_01）")
            .unwrap();
        assert!(first_at < second_at);
    }
}
