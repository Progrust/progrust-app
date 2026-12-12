//! 分析ファイル（`analysis/analysis.md`。spec/learning-record-and-analysis/analysis-file.md）の解析・書き出し・
//! 保存。
//!
//! - 解析: frontmatter を読み、spec/learning-record-and-analysis/manual-edit.md の「解析できない」の条件に当たれば、
//!   日本語の理由を返す（[`parse_analysis`]）。`analysis.md` を読んだ結果は、無い・解析できない・解析できた、に
//!   分けて返す（[`read_analysis`]）。本文は、総評のセクションだけを取り出す（[`summary_section`]）。
//! - 書き出し: frontmatter の項目をテンプレート（`analysis.md.tmpl`）と同じ順に、決まった書き方で書き、本文を
//!   つなげる（[`render_analysis`]）。YAML の crate の整形には頼らない（ADR 0299）。
//! - 初期の分析ファイル: 同梱したテンプレートを解析したもの（[`initial_analysis`]）。
//! - 保存: 現在の `analysis.md` を `history/` に退避してから書く（[`history`]）。
//! - 集計: 学習記録から、要素ごとのアプリ管理フィールドと `activity` などを計算する（[`aggregate`]）。
//! - 入力: 分析セッションで AI に渡す入力（指示文に、テンプレート・現在の分析ファイル・新しい学習記録・集計結果・
//!   要素マスタを埋めたもの）を組み立てる（[`input`]）。
//! - 出力: 分析セッションの AI の出力を確かめて補正し、アプリ管理フィールドと合わせて分析ファイルを組み立てる
//!   （[`output`]）。
//! - 分析ジョブ: 上の部品で分析ファイルを更新する、ジョブの処理（[`job`]）。
//! - 再構築のジョブ: 全記録から分析ファイルを作り直す、ジョブの処理（[`rebuild`]）。

pub mod aggregate;
pub mod history;
pub mod input;
pub mod job;
pub mod output;
pub mod rebuild;

use std::collections::BTreeMap;
use std::fmt;

use serde_json::{Map, Value};

use crate::records::frontmatter::{self, Fields, quoted, quoted_list};
use crate::records::templates::{ANALYSIS_TEMPLATE, TemplateDir, TemplateReadError};
use crate::records::{SCHEMA_VERSION, check_schema_version};
use crate::storage::{AppDataDir, StorageError};

pub use history::{save_analysis, save_analysis_at};

/// 分析ファイル（`{app_data_dir}` からの相対パス）。
pub const ANALYSIS_FILE: &str = "analysis/analysis.md";

/// 総評のセクションの見出し（spec/learning-record-and-analysis/analysis-file.md「本文」）。
pub const SUMMARY_SECTION: &str = "総評";

/// 1 つの分析ファイル。frontmatter の `schema_version` は、いまの版（[`SCHEMA_VERSION`]）だけを読むので持たない。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Analysis {
    pub app: AppFields,
    /// 要素 ID ごとの状態（`elements`）。関連記録が 1 件以上ある要素だけを持つ。
    pub elements: BTreeMap<String, ElementState>,
    pub ai: AiFields,
    /// 終わりの `---` の行の次の行から、ファイルの終わりまで。
    pub body: String,
}

/// アプリ管理フィールドのうち、要素ごとのもの以外（spec/learning-record-and-analysis/analysis-file.md
/// 「frontmatter」）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AppFields {
    /// 日時（RFC 3339）。書かれたままの文字列。テンプレートでは `None`（空）。
    pub updated_at: Option<String>,
    pub based_on_records: u64,
    pub last_record_id: Option<String>,
    /// この分析ファイルを保存したジョブの `job_id`（ADR 0307）。項目が無いときと、テンプレートでは `None`。
    pub last_job_id: Option<String>,
    pub activity: Activity,
}

/// `activity`。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Activity {
    pub total_records: u64,
    pub total_active_minutes: u64,
    /// 週ごとの記録数（古い順）。
    pub last_4_weeks: [u64; 4],
    /// 日付（`YYYY-MM-DD`）。書かれたままの文字列。
    pub last_studied: Option<String>,
}

/// 要素ごとの状態（`elements` の 1 件）。`level`・`level_reason` は AI 管理、ほかはアプリ管理。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElementState {
    /// 習熟レベル（0〜4）。AI 管理。
    pub level: u8,
    /// AI 管理。
    pub level_reason: String,
    pub base_level: u8,
    pub provisional: bool,
    pub previous_level: Option<u8>,
    pub regressed: bool,
    pub trend: Trend,
    pub practice_count: u64,
    pub stumble_count: u64,
    /// 日付（`YYYY-MM-DD`）。書かれたままの文字列。
    pub last_practiced: String,
    pub last_stumbled: Option<String>,
    pub recurring_patterns: Vec<String>,
    pub review_due: bool,
}

/// AI 管理フィールドのうち、要素ごとのもの以外。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AiFields {
    /// 次に重点的に演習すべき要素 ID（優先度順）。
    pub focus_recommendation: Vec<String>,
    /// 生成問題の推奨難易度（1〜5）。
    pub recommended_difficulty: u8,
}

/// 推移 `trend`。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Trend {
    Improving,
    Declining,
    Stable,
    Unknown,
}

impl Trend {
    const ALL: [Self; 4] = [
        Self::Improving,
        Self::Declining,
        Self::Stable,
        Self::Unknown,
    ];

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Improving => "improving",
            Self::Declining => "declining",
            Self::Stable => "stable",
            Self::Unknown => "unknown",
        }
    }

    fn parse(value: &str) -> Option<Self> {
        Self::ALL.into_iter().find(|trend| trend.as_str() == value)
    }
}

/// 分析ファイルの中身を解析する。解析できないとき（spec/learning-record-and-analysis/manual-edit.md）は、理由を
/// 返す。
///
/// 確かめるのは、項目があることと、型と、定めた値の範囲（`level` などの 0〜4、`trend` の 4 つの値、
/// `recommended_difficulty` の 1〜5、`last_4_weeks` の 4 件）である。要素 ID を要素マスタと照らすこと（学習記録
/// だけの条件）と、AI の出力の検証で直す制約（`level` が `base_level ± 1` に収まること、`focus_recommendation` が
/// 5 件以内であること）は、確かめない。
pub fn parse_analysis(text: &str) -> Result<Analysis, String> {
    let document = frontmatter::split(text)?;
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line)?;
    let fields = Fields::new(&map, &document);
    check_schema_version(&fields)?;
    let app = AppFields {
        updated_at: optional_timestamp(&fields, "updated_at")?,
        based_on_records: fields.count("based_on_records")?,
        last_record_id: optional_string(&fields, "last_record_id")?,
        last_job_id: if fields.has("last_job_id") {
            optional_string(&fields, "last_job_id")?
        } else {
            None
        },
        activity: parse_activity(&fields)?,
    };
    let elements = parse_elements(&fields)?;
    let ai = AiFields {
        focus_recommendation: fields.strings("focus_recommendation")?,
        recommended_difficulty: fields
            .get("recommended_difficulty")?
            .as_u64()
            .filter(|level| (1..=5).contains(level))
            .map(|level| level as u8)
            .ok_or_else(|| {
                fields.error(
                    "recommended_difficulty",
                    " の値が 1〜5 の整数ではありません",
                )
            })?,
    };
    Ok(Analysis {
        app,
        elements,
        ai,
        body: document.body.to_string(),
    })
}

fn optional_string(fields: &Fields<'_>, key: &str) -> Result<Option<String>, String> {
    match fields.get(key)? {
        Value::Null => Ok(None),
        _ => fields.string(key).map(Some),
    }
}

fn optional_timestamp(fields: &Fields<'_>, key: &str) -> Result<Option<String>, String> {
    match fields.get(key)? {
        Value::Null => Ok(None),
        _ => fields.timestamp(key).map(Some),
    }
}

/// 最上位の項目 `key` の値（マッピング）の中の項目を、型と値を確かめながら取り出す。理由は
/// 「N 行目: `activity` の `total_records` の値が…。」の形で書く（行は最上位の項目の行）。
struct Group<'f, 'a> {
    fields: &'f Fields<'a>,
    key: &'static str,
    /// 項目の名前の前に置く文（`activity` では空白、要素では「「ownership.move」の 」）。
    prefix: String,
    map: &'a Map<String, Value>,
}

impl<'a> Group<'_, 'a> {
    fn error(&self, name: &str, problem: &str) -> String {
        self.fields
            .error(self.key, &format!(" の{}`{name}`{problem}", self.prefix))
    }

    fn get(&self, name: &str) -> Result<&'a Value, String> {
        self.map
            .get(name)
            .ok_or_else(|| self.error(name, " がありません"))
    }

    fn count(&self, name: &str) -> Result<u64, String> {
        self.get(name)?
            .as_u64()
            .ok_or_else(|| self.error(name, " の値が 0 以上の整数ではありません"))
    }

    fn boolean(&self, name: &str) -> Result<bool, String> {
        self.get(name)?
            .as_bool()
            .ok_or_else(|| self.error(name, " の値が true か false ではありません"))
    }

    fn string(&self, name: &str) -> Result<String, String> {
        frontmatter::as_string(self.get(name)?)
            .ok_or_else(|| self.error(name, " の値が文字列ではありません"))
    }

    fn strings(&self, name: &str) -> Result<Vec<String>, String> {
        frontmatter::string_list(self.get(name)?)
            .ok_or_else(|| self.error(name, " の値が文字列の配列ではありません"))
    }

    fn level(&self, name: &str) -> Result<u8, String> {
        level_of(self.get(name)?)
            .ok_or_else(|| self.error(name, " の値が 0〜4 の整数ではありません"))
    }

    fn optional_level(&self, name: &str) -> Result<Option<u8>, String> {
        match self.get(name)? {
            Value::Null => Ok(None),
            value => level_of(value)
                .map(Some)
                .ok_or_else(|| self.error(name, " の値が null か 0〜4 の整数ではありません")),
        }
    }

    fn date(&self, name: &str) -> Result<String, String> {
        date_of(self.get(name)?)
            .ok_or_else(|| self.error(name, " の値が日付（例: 2026-10-31）ではありません"))
    }

    fn optional_date(&self, name: &str) -> Result<Option<String>, String> {
        match self.get(name)? {
            Value::Null => Ok(None),
            value => date_of(value).map(Some).ok_or_else(|| {
                self.error(name, " の値が null か日付（例: 2026-10-31）ではありません")
            }),
        }
    }
}

fn level_of(value: &Value) -> Option<u8> {
    value
        .as_u64()
        .filter(|level| *level <= 4)
        .map(|level| level as u8)
}

/// 日付（`YYYY-MM-DD`）の文字列。YAML で引用符なしに書いた日付も、文字列として読まれる。
fn date_of(value: &Value) -> Option<String> {
    let text = value.as_str()?;
    chrono::NaiveDate::parse_from_str(text, "%Y-%m-%d")
        .ok()
        .map(|_| text.to_string())
}

fn parse_activity(fields: &Fields<'_>) -> Result<Activity, String> {
    let map = fields
        .get("activity")?
        .as_object()
        .ok_or_else(|| fields.error("activity", " の値が項目の組ではありません"))?;
    let group = Group {
        fields,
        key: "activity",
        prefix: " ".into(),
        map,
    };
    let weeks: Vec<u64> = group
        .get("last_4_weeks")?
        .as_array()
        .and_then(|items| items.iter().map(Value::as_u64).collect::<Option<Vec<_>>>())
        .filter(|items| items.len() == 4)
        .ok_or_else(|| {
            group.error(
                "last_4_weeks",
                " の値が 0 以上の整数 4 つの配列ではありません",
            )
        })?;
    Ok(Activity {
        total_records: group.count("total_records")?,
        total_active_minutes: group.count("total_active_minutes")?,
        last_4_weeks: [weeks[0], weeks[1], weeks[2], weeks[3]],
        last_studied: group.optional_date("last_studied")?,
    })
}

fn parse_elements(fields: &Fields<'_>) -> Result<BTreeMap<String, ElementState>, String> {
    let map = fields.get("elements")?.as_object().ok_or_else(|| {
        fields.error(
            "elements",
            " の値が要素 ID ごとの項目の組ではありません（要素が無いときは {} と書きます）",
        )
    })?;
    let mut elements = BTreeMap::new();
    for (id, value) in map {
        let prefix = format!("「{id}」の ");
        let item = value.as_object().ok_or_else(|| {
            fields.error(
                "elements",
                &format!(" の「{id}」の値が項目の組ではありません"),
            )
        })?;
        let group = Group {
            fields,
            key: "elements",
            prefix,
            map: item,
        };
        let trend = group
            .get("trend")?
            .as_str()
            .and_then(Trend::parse)
            .ok_or_else(|| {
                group.error(
                    "trend",
                    " の値が improving・declining・stable・unknown のどれでもありません",
                )
            })?;
        let state = ElementState {
            level: group.level("level")?,
            level_reason: group.string("level_reason")?,
            base_level: group.level("base_level")?,
            provisional: group.boolean("provisional")?,
            previous_level: group.optional_level("previous_level")?,
            regressed: group.boolean("regressed")?,
            trend,
            practice_count: group.count("practice_count")?,
            stumble_count: group.count("stumble_count")?,
            last_practiced: group.date("last_practiced")?,
            last_stumbled: group.optional_date("last_stumbled")?,
            recurring_patterns: group.strings("recurring_patterns")?,
            review_due: group.boolean("review_due")?,
        };
        elements.insert(id.clone(), state);
    }
    Ok(elements)
}

/// 分析ファイルを、ファイルに書く文字列にする。frontmatter の項目は、テンプレート（`analysis.md.tmpl`）と同じ順に、
/// テンプレートの説明のコメントの行（記入例を除く）とともに書く。文字列と要素 ID は二重引用符で囲み、決まった値
/// から選ぶ `trend` は囲まない（ADR 0299）。値の無い項目は `null` と書く。本文（[`Analysis::body`]）は、そのまま
/// つなげる。
pub fn render_analysis(analysis: &Analysis) -> String {
    let app = &analysis.app;
    let activity = &app.activity;
    let mut text = String::new();
    let mut line = |line: String| {
        text.push_str(&line);
        text.push('\n');
    };
    let optional = |value: &Option<String>| value.as_deref().map_or_else(|| "null".into(), quoted);
    line("---".into());
    line(format!("schema_version: {SCHEMA_VERSION}"));
    line("# --- アプリ管理（アプリが計算・上書きする。値を変更しないこと） ---".into());
    line(format!("updated_at: {}", optional(&app.updated_at)));
    line(format!("based_on_records: {}", app.based_on_records));
    line(format!("last_record_id: {}", optional(&app.last_record_id)));
    line(format!("last_job_id: {}", optional(&app.last_job_id)));
    line("activity:".into());
    line(format!("  total_records: {}", activity.total_records));
    line(format!(
        "  total_active_minutes: {}",
        activity.total_active_minutes
    ));
    let weeks: Vec<String> = activity.last_4_weeks.iter().map(u64::to_string).collect();
    line(format!("  last_4_weeks: [{}]", weeks.join(", ")));
    line(format!(
        "  last_studied: {}",
        optional(&activity.last_studied)
    ));
    line("# 要素ごとの状態。level と level_reason のみAIが記入し、それ以外はアプリ管理".into());
    line(
        "# level: 1〜4。base_level ± 1 の範囲でのみ変更可（base_level が 0 の場合は変更不可）"
            .into(),
    );
    line("#   4: 得意 / 3: 安定 / 2: たまに間違える / 1: よく間違える / 0: 未学習".into());
    line(
        "# level_reason: level を base_level から変更した場合のみ理由を記入（変更しない場合は空文字）"
            .into(),
    );
    if analysis.elements.is_empty() {
        line("elements: {}".into());
    } else {
        line("elements:".into());
        for (id, state) in &analysis.elements {
            let level = |level: Option<u8>| level.map_or_else(|| "null".into(), |l| l.to_string());
            line(format!("  {}:", quoted(id)));
            line(format!("    level: {}", state.level));
            line(format!("    level_reason: {}", quoted(&state.level_reason)));
            line(format!("    base_level: {}", state.base_level));
            line(format!("    provisional: {}", state.provisional));
            line(format!(
                "    previous_level: {}",
                level(state.previous_level)
            ));
            line(format!("    regressed: {}", state.regressed));
            line(format!("    trend: {}", state.trend.as_str()));
            line(format!("    practice_count: {}", state.practice_count));
            line(format!("    stumble_count: {}", state.stumble_count));
            line(format!(
                "    last_practiced: {}",
                quoted(&state.last_practiced)
            ));
            line(format!(
                "    last_stumbled: {}",
                optional(&state.last_stumbled)
            ));
            line(format!(
                "    recurring_patterns: {}",
                quoted_list(&state.recurring_patterns)
            ));
            line(format!("    review_due: {}", state.review_due));
        }
    }
    line("# --- AI管理 ---".into());
    line("# 次に重点的に演習すべき要素ID（最大5件、優先度順）".into());
    line(format!(
        "focus_recommendation: {}",
        quoted_list(&analysis.ai.focus_recommendation)
    ));
    line("# 生成問題の推奨難易度（1〜5）".into());
    line(format!(
        "recommended_difficulty: {}",
        analysis.ai.recommended_difficulty
    ));
    line("---".into());
    text.push_str(&analysis.body);
    text
}

/// 本文の「総評」のセクションの本文（Markdown）。見出しの次の行から、次の `#`・`##` の見出しの前までで、前後の
/// 空の行を除く。セクションが無いときは `None`。
pub fn summary_section(body: &str) -> Option<String> {
    frontmatter::section(body, SUMMARY_SECTION)
}

/// `analysis.md` を読んだ結果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LoadedAnalysis {
    /// `analysis.md` が無い。
    Missing,
    /// `analysis.md` を解析できない。理由（spec/learning-record-and-analysis/manual-edit.md）を持つ。
    Unreadable(String),
    /// 大きいので `Box` に入れる。
    Readable(Box<Analysis>),
}

/// `analysis/analysis.md` を読んで、無い・解析できない（理由）・解析できた、に分けて返す。ファイルの読み込み
/// そのものに失敗したとき（権限が無いなど）は、失敗を返す。
pub fn read_analysis(data_dir: &AppDataDir) -> Result<LoadedAnalysis, StorageError> {
    let Some(bytes) = data_dir.read_bytes(ANALYSIS_FILE)? else {
        return Ok(LoadedAnalysis::Missing);
    };
    let parsed = match String::from_utf8(bytes) {
        Ok(text) => parse_analysis(&text),
        Err(_) => Err("ファイルが UTF-8 ではありません。".to_string()),
    };
    Ok(match parsed {
        Ok(analysis) => LoadedAnalysis::Readable(Box::new(analysis)),
        Err(reason) => LoadedAnalysis::Unreadable(reason),
    })
}

/// 同梱したテンプレート（`templates/analysis.md`）から作った、初期の分析ファイル。
pub fn initial_analysis(templates: &TemplateDir) -> Result<Analysis, InitialAnalysisError> {
    let text = templates
        .read(ANALYSIS_TEMPLATE)
        .map_err(InitialAnalysisError::Read)?;
    parse_analysis(&text).map_err(InitialAnalysisError::Unreadable)
}

/// テンプレートから初期の分析ファイルを作れなかった。
#[derive(Debug)]
pub enum InitialAnalysisError {
    /// テンプレートのファイルを読めなかった。
    Read(TemplateReadError),
    /// テンプレートを解析できなかった（同梱したテンプレートの誤り）。理由を持つ。
    Unreadable(String),
}

impl fmt::Display for InitialAnalysisError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Read(error) => write!(f, "分析のテンプレートを読めない: {error}"),
            Self::Unreadable(reason) => write!(f, "分析のテンプレートを解析できない: {reason}"),
        }
    }
}

impl std::error::Error for InitialAnalysisError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Read(error) => Some(error),
            Self::Unreadable(_) => None,
        }
    }
}

#[cfg(test)]
mod tests;
