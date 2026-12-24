//! 学習記録ファイル（`records/*.md`。spec/learning-record-and-analysis/record-file.md）の解析・一覧・書き出しと、
//! 記録セッションの AI の出力の検証（[`output`]）と、学習記録・分析のテンプレートを読む部品（[`templates`]）。
//!
//! - 解析: frontmatter を読み、spec/learning-record-and-analysis/manual-edit.md の「解析できない」の条件に当たれば、
//!   日本語の理由を返す（[`parse_record`]）。本文は解析しない（spec/learning-record-and-analysis/design-principles.md）。
//! - 一覧: `records/` の記録を、解析できたものと、解析できないもの（ファイル名と理由）に分ける（[`list_records`]）。
//! - 計算: 試行ログとレッスンの定義から、アプリ管理フィールドと `record_id` を計算する（[`app_fields`]）。
//! - 入力: 記録セッションで AI に渡す入力（指示文に、テンプレート・レッスンの情報・既存の pattern ラベル・
//!   要素の候補・事実の値・圧縮した試行ログを埋めたもの）を組み立てる（[`record_input`]）。
//! - 書き出し: frontmatter の項目をテンプレート（`record.md.tmpl`）と同じ順に、決まった書き方で書き、本文を
//!   つなげる（[`render_record`]）。YAML の crate の整形には頼らない。
//! - 記録ジョブ: 上の部品で学習記録を作って保存し、分析ジョブを登録する、ジョブの処理（[`job`]）。

pub mod app_fields;
pub mod frontmatter;
pub mod job;
pub mod output;
pub mod record_input;
pub mod templates;

use std::collections::BTreeSet;
use std::path::PathBuf;

use serde::Serialize;
use serde_json::{Map, Value};

use crate::content::Element;
use crate::storage::{AppDataDir, StorageError};
use frontmatter::{Fields, quoted, quoted_list as list};

/// 学習記録の `schema_version` のいまの版（spec/learning-record-and-analysis/schema-version.md）。
pub const SCHEMA_VERSION: u64 = 1;

/// 学習記録のディレクトリ（`{app_data_dir}` からの相対パス）。
pub const RECORDS_DIR: &str = "records";

/// 学習記録の本文の必須のセクション（spec/learning-record-and-analysis/record-file.md「本文」）。
pub const RECORD_SECTIONS: [&str; 7] = [
    "概要",
    "解答の流れ",
    "躓いたポイント",
    "スムーズに解けた点",
    "最終コードの所見",
    "質問から見える理解度",
    "次の学習への示唆",
];

/// 1 件の学習記録。frontmatter の `schema_version` は、いまの版（[`SCHEMA_VERSION`]）だけを読むので持たない。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Record {
    pub app: AppFields,
    pub ai: AiFields,
    /// 終わりの `---` の行の次の行から、ファイルの終わりまで。
    pub body: String,
}

/// アプリ管理フィールド（spec/learning-record-and-analysis/record-file.md「アプリ管理フィールド」）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppFields {
    pub record_id: String,
    pub session_id: String,
    pub lesson_id: String,
    pub kind: RecordKind,
    pub title: String,
    /// 生成問題の難易度（1〜5）。レッスンは `None`（`null`）。
    pub difficulty: Option<u8>,
    /// `elements.primary`。
    pub primary_elements: Vec<String>,
    /// `elements.secondary`。
    pub secondary_elements: Vec<String>,
    /// 日時（RFC 3339）。書かれたままの文字列。
    pub started_at: String,
    pub completed_at: String,
    pub active_minutes: u64,
    pub run_count: u64,
    pub submit_count: u64,
    pub first_submit_passed: bool,
    pub error_codes: Vec<String>,
    pub questions_asked: u64,
}

/// AI 管理フィールド（spec/learning-record-and-analysis/record-file.md「AI 管理フィールド」）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AiFields {
    pub outcome: Outcome,
    pub stumbles: Vec<Stumble>,
    pub smooth_elements: Vec<String>,
}

/// 躓き（`stumbles` の 1 件）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Stumble {
    pub element: String,
    pub severity: Severity,
    pub pattern: String,
    pub resolved: bool,
}

/// 試行セッションの種類（spec/learning-record-and-analysis/attempt-log.md の `kind`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RecordKind {
    Lesson,
    ChapterReview,
    Generated,
}

/// 総合評価 `outcome`。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Outcome {
    Smooth,
    MinorStruggle,
    StruggledResolved,
    HeavyStruggle,
}

/// 躓きの重さ `stumbles[].severity`。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Severity {
    Minor,
    Major,
}

/// 決まった値の中から 1 つを取る項目。
trait Choice: Sized + Copy + 'static {
    const ALL: &'static [Self];
    fn as_str(self) -> &'static str;

    fn parse(value: &str) -> Option<Self> {
        Self::ALL
            .iter()
            .copied()
            .find(|item| item.as_str() == value)
    }

    /// 定めた値の一覧（理由の文に使う）。
    fn listed() -> String {
        Self::ALL
            .iter()
            .map(|item| item.as_str())
            .collect::<Vec<_>>()
            .join("・")
    }
}

impl Choice for RecordKind {
    const ALL: &'static [Self] = &[Self::Lesson, Self::ChapterReview, Self::Generated];
    fn as_str(self) -> &'static str {
        match self {
            Self::Lesson => "lesson",
            Self::ChapterReview => "chapter_review",
            Self::Generated => "generated",
        }
    }
}

impl Choice for Outcome {
    const ALL: &'static [Self] = &[
        Self::Smooth,
        Self::MinorStruggle,
        Self::StruggledResolved,
        Self::HeavyStruggle,
    ];
    fn as_str(self) -> &'static str {
        match self {
            Self::Smooth => "smooth",
            Self::MinorStruggle => "minor_struggle",
            Self::StruggledResolved => "struggled_resolved",
            Self::HeavyStruggle => "heavy_struggle",
        }
    }
}

impl Choice for Severity {
    const ALL: &'static [Self] = &[Self::Minor, Self::Major];
    fn as_str(self) -> &'static str {
        match self {
            Self::Minor => "minor",
            Self::Major => "major",
        }
    }
}

impl RecordKind {
    pub fn as_str(self) -> &'static str {
        Choice::as_str(self)
    }
}

impl Outcome {
    pub fn as_str(self) -> &'static str {
        Choice::as_str(self)
    }
}

impl Severity {
    pub fn as_str(self) -> &'static str {
        Choice::as_str(self)
    }
}

/// 決まった値の項目 `key` を読む。
fn choice<T: Choice>(fields: &Fields<'_>, key: &str) -> Result<T, String> {
    let value = fields.get(key)?;
    value.as_str().and_then(T::parse).ok_or_else(|| {
        fields.error(
            key,
            &format!(" の値が {} のどれでもありません", T::listed()),
        )
    })
}

/// 学習記録のファイルの中身を解析する。解析できないとき（spec/learning-record-and-analysis/manual-edit.md）は、
/// 理由を返す。`elements` は要素マスタで、要素 ID の項目（`elements.primary`・`elements.secondary`・
/// `stumbles[].element`・`smooth_elements`）の値が要素マスタにないときも、値が定めたものと違うとして解析できない
/// とする（spec/learning-record-and-analysis/record-file.md「frontmatter」）。廃止した要素（`deprecated`）は、
/// 要素マスタにある要素として扱う（ADR 0006）。
pub fn parse_record(text: &str, elements: &[Element]) -> Result<Record, String> {
    let document = frontmatter::split(text)?;
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line)?;
    let fields = Fields::new(&map, &document);
    check_schema_version(&fields)?;
    let app = parse_app_fields(&fields)?;
    let ai = parse_ai_fields(&fields)?;
    let known = known_elements(elements);
    for (key, ids) in [
        ("primary", &app.primary_elements),
        ("secondary", &app.secondary_elements),
    ] {
        if let Some(unknown) = ids.iter().find(|id| !known.contains(id.as_str())) {
            return Err(fields.error(
                "elements",
                &format!(" の `{key}` の「{unknown}」は要素マスタにありません"),
            ));
        }
    }
    check_ai_elements(&fields, &ai, &known)?;
    Ok(Record {
        app,
        ai,
        body: document.body.to_string(),
    })
}

/// 要素マスタにある要素 ID の集まり。
pub(crate) fn known_elements(elements: &[Element]) -> BTreeSet<&str> {
    elements.iter().map(|element| element.id.as_str()).collect()
}

/// AI 管理フィールドの要素 ID（`stumbles[].element`・`smooth_elements`）が、要素マスタにあることを確かめる。
pub(crate) fn check_ai_elements(
    fields: &Fields<'_>,
    ai: &AiFields,
    known: &BTreeSet<&str>,
) -> Result<(), String> {
    for (index, stumble) in ai.stumbles.iter().enumerate() {
        if !known.contains(stumble.element.as_str()) {
            return Err(fields.error(
                "stumbles",
                &format!(
                    " の {} 件目の `element`「{}」は要素マスタにありません",
                    index + 1,
                    stumble.element
                ),
            ));
        }
    }
    if let Some(unknown) = ai
        .smooth_elements
        .iter()
        .find(|id| !known.contains(id.as_str()))
    {
        return Err(fields.error(
            "smooth_elements",
            &format!(" の「{unknown}」は要素マスタにありません"),
        ));
    }
    Ok(())
}

/// `schema_version` が、このアプリの読める版であることを確かめる。
pub(crate) fn check_schema_version(fields: &Fields<'_>) -> Result<(), String> {
    let value = fields.get("schema_version")?;
    match value.as_u64() {
        Some(SCHEMA_VERSION) => Ok(()),
        _ => Err(fields.error(
            "schema_version",
            &format!(
                " が {} です。このアプリが読める版は {SCHEMA_VERSION} です",
                display_value(value)
            ),
        )),
    }
}

fn display_value(value: &Value) -> String {
    match value {
        Value::String(text) => format!("「{text}」"),
        other => other.to_string(),
    }
}

fn parse_app_fields(fields: &Fields<'_>) -> Result<AppFields, String> {
    let difficulty = match fields.get("difficulty")? {
        Value::Null => None,
        value => Some(
            value
                .as_u64()
                .filter(|level| (1..=5).contains(level))
                .map(|level| level as u8)
                .ok_or_else(|| {
                    fields.error("difficulty", " の値が null か 1〜5 の整数ではありません")
                })?,
        ),
    };
    let elements = fields.get("elements")?.as_object().ok_or_else(|| {
        fields.error(
            "elements",
            " の値が primary と secondary の組ではありません",
        )
    })?;
    let element_list = |key: &str| -> Result<Vec<String>, String> {
        let value = elements
            .get(key)
            .ok_or_else(|| fields.error("elements", &format!(" に `{key}` がありません")))?;
        frontmatter::string_list(value).ok_or_else(|| {
            fields.error(
                "elements",
                &format!(" の `{key}` が文字列の配列ではありません"),
            )
        })
    };
    Ok(AppFields {
        record_id: fields.string("record_id")?,
        session_id: fields.string("session_id")?,
        lesson_id: fields.string("lesson_id")?,
        kind: choice(fields, "kind")?,
        title: fields.string("title")?,
        difficulty,
        primary_elements: element_list("primary")?,
        secondary_elements: element_list("secondary")?,
        started_at: fields.timestamp("started_at")?,
        completed_at: fields.timestamp("completed_at")?,
        active_minutes: fields.count("active_minutes")?,
        run_count: fields.count("run_count")?,
        submit_count: fields.count("submit_count")?,
        first_submit_passed: fields.boolean("first_submit_passed")?,
        error_codes: fields.strings("error_codes")?,
        questions_asked: fields.count("questions_asked")?,
    })
}

/// AI 管理フィールドの `outcome` を読む。
pub(crate) fn parse_outcome(fields: &Fields<'_>) -> Result<Outcome, String> {
    choice(fields, "outcome")
}

/// AI 管理フィールドを読む。学習記録の解析と、AI の出力の検証の両方で使う。
pub(crate) fn parse_ai_fields(fields: &Fields<'_>) -> Result<AiFields, String> {
    let outcome = parse_outcome(fields)?;
    let stumbles = fields
        .get("stumbles")?
        .as_array()
        .ok_or_else(|| fields.error("stumbles", " の値が配列ではありません"))?
        .iter()
        .enumerate()
        .map(|(index, item)| parse_stumble(fields, index, item))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(AiFields {
        outcome,
        stumbles,
        smooth_elements: fields.strings("smooth_elements")?,
    })
}

fn parse_stumble(fields: &Fields<'_>, index: usize, item: &Value) -> Result<Stumble, String> {
    let number = index + 1;
    let problem = |text: String| fields.error("stumbles", &format!(" の {number} 件目{text}"));
    let item: &Map<String, Value> = item.as_object().ok_or_else(|| {
        problem("が element・severity・pattern・resolved の組ではありません".into())
    })?;
    let get = |key: &str| {
        item.get(key)
            .ok_or_else(|| problem(format!("に `{key}` がありません")))
    };
    let text = |key: &str| {
        get(key)?
            .as_str()
            .map(str::to_string)
            .ok_or_else(|| problem(format!("の `{key}` が文字列ではありません")))
    };
    let severity = get("severity")?
        .as_str()
        .and_then(Severity::parse)
        .ok_or_else(|| {
            problem(format!(
                "の `severity` が {} のどれでもありません",
                Severity::listed()
            ))
        })?;
    let resolved = get("resolved")?
        .as_bool()
        .ok_or_else(|| problem("の `resolved` が true か false ではありません".into()))?;
    Ok(Stumble {
        element: text("element")?,
        severity,
        pattern: text("pattern")?,
        resolved,
    })
}

/// 学習記録を、ファイルに書く文字列にする。frontmatter の項目は、テンプレート（`record.md.tmpl`）と同じ順に、
/// 文字列を二重引用符で囲んで書く（`title` などに `:` や `#` が入っても、読み直すと同じ値になるように）。
/// 本文（[`Record::body`]）は、そのままつなげる。
pub fn render_record(record: &Record) -> String {
    let app = &record.app;
    let ai = &record.ai;
    let mut text = String::new();
    let mut line = |line: String| {
        text.push_str(&line);
        text.push('\n');
    };
    line("---".into());
    line(format!("schema_version: {SCHEMA_VERSION}"));
    line(format!("record_id: {}", quoted(&app.record_id)));
    line(format!("session_id: {}", quoted(&app.session_id)));
    line(format!("lesson_id: {}", quoted(&app.lesson_id)));
    line(format!("kind: {}", quoted(app.kind.as_str())));
    line(format!("title: {}", quoted(&app.title)));
    line(format!(
        "difficulty: {}",
        app.difficulty
            .map_or_else(|| "null".to_string(), |level| level.to_string())
    ));
    line("elements:".into());
    line(format!("  primary: {}", list(&app.primary_elements)));
    line(format!("  secondary: {}", list(&app.secondary_elements)));
    line("# --- 事実（アプリが記入・上書きする。値を変更しないこと） ---".into());
    line(format!("started_at: {}", quoted(&app.started_at)));
    line(format!("completed_at: {}", quoted(&app.completed_at)));
    line(format!("active_minutes: {}", app.active_minutes));
    line(format!("run_count: {}", app.run_count));
    line(format!("submit_count: {}", app.submit_count));
    line(format!("first_submit_passed: {}", app.first_submit_passed));
    line(format!("error_codes: {}", list(&app.error_codes)));
    line(format!("questions_asked: {}", app.questions_asked));
    line("# --- 解釈（AIが記入する） ---".into());
    line(format!("outcome: {}", ai.outcome.as_str()));
    if ai.stumbles.is_empty() {
        line("stumbles: []".into());
    } else {
        line("stumbles:".into());
        for stumble in &ai.stumbles {
            line(format!("  - element: {}", quoted(&stumble.element)));
            line(format!("    severity: {}", stumble.severity.as_str()));
            line(format!("    pattern: {}", quoted(&stumble.pattern)));
            line(format!("    resolved: {}", stumble.resolved));
        }
    }
    line(format!("smooth_elements: {}", list(&ai.smooth_elements)));
    line("---".into());
    text.push_str(&record.body);
    text
}

/// `records/` の学習記録を、解析できたものと、解析できないものに分けたもの。どちらもファイル名の順。
#[derive(Debug, Clone, PartialEq, Eq, Default)]
pub struct RecordList {
    pub records: Vec<ListedRecord>,
    pub unreadable: Vec<UnreadableRecord>,
}

/// 解析できた学習記録。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ListedRecord {
    /// `records/` の中のファイル名。
    pub file_name: String,
    pub record: Record,
}

/// 解析できない学習記録（spec/architecture/commands/learning-record.md「list_unreadable_records」の `records[]`）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct UnreadableRecord {
    /// `records/` の中のファイル名。
    pub file_name: String,
    /// 解析できなかった理由。
    pub reason: String,
}

/// `records/` の直下の学習記録を読んで、解析できたものと、解析できないものに分ける。`elements` は要素マスタ
/// （[`parse_record`]）。
///
/// `.md` で終わらないファイルと、`.` で始まる名前（書き込み中の一時ファイルなど）と、ディレクトリは無視する。
/// `records/` が無いときは、空を返す（ディレクトリは作らない）。ファイルの読み込みそのものに失敗したとき
/// （権限が無いなど）は、失敗を返す（spec/architecture/data-locations.md「書き込みの規則」と同じ扱い）。
pub fn list_records(
    data_dir: &AppDataDir,
    elements: &[Element],
) -> Result<RecordList, StorageError> {
    let mut list = RecordList::default();
    for file_name in data_dir.list_file_names(RECORDS_DIR, ".md")? {
        // 一覧を作ってから読むまでの間に消えたファイルは、飛ばす。
        let Some(bytes) = data_dir.read_bytes(format!("{RECORDS_DIR}/{file_name}"))? else {
            continue;
        };
        let parsed = match String::from_utf8(bytes) {
            Ok(text) => parse_record(&text, elements),
            Err(_) => Err("ファイルが UTF-8 ではありません。".to_string()),
        };
        match parsed {
            Ok(record) => list.records.push(ListedRecord { file_name, record }),
            Err(reason) => list.unreadable.push(UnreadableRecord { file_name, reason }),
        }
    }
    Ok(list)
}

/// `record_id` が、学習記録のファイル名（`{record_id}.md`）にできるか（空でなく、`.` で始まらず、パスの区切りを
/// 含まない）。
fn is_file_name_id(record_id: &str) -> bool {
    !(record_id.is_empty() || record_id.starts_with('.') || record_id.contains(['/', '\\']))
}

/// `records/{record_id}.md` の frontmatter の `title`。ジョブの対象の表示名（spec/architecture/commands/jobs.md
/// 「ジョブの形」）に使う。ファイルが無いとき、読めないとき、frontmatter を YAML として読めないとき、`title` が
/// 文字列でないときは `None`。表示名だけを読むので、ほかの項目は確かめない。
pub fn read_record_title(data_dir: &AppDataDir, record_id: &str) -> Option<String> {
    if !is_file_name_id(record_id) {
        return None;
    }
    let bytes = data_dir
        .read_bytes(format!("{RECORDS_DIR}/{record_id}.md"))
        .ok()??;
    let text = String::from_utf8(bytes).ok()?;
    let document = frontmatter::split(&text).ok()?;
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line).ok()?;
    map.get("title")?.as_str().map(str::to_string)
}

/// 学習記録を `records/{record_id}.md` に書く。書き込みの規則（一時ファイルからのリネーム）に従う。
/// `record_id` がファイル名にできない（空、`.` で始まる、パスの区切りを含む）ときは、書かずに失敗を返す。
pub fn write_record(data_dir: &AppDataDir, record: &Record) -> Result<(), StorageError> {
    let record_id = &record.app.record_id;
    if !is_file_name_id(record_id) {
        return Err(StorageError::InvalidPath {
            path: PathBuf::from(RECORDS_DIR).join(format!("{record_id}.md")),
        });
    }
    data_dir.write_text(
        format!("{RECORDS_DIR}/{record_id}.md"),
        &render_record(record),
    )
}

#[cfg(test)]
mod tests;
