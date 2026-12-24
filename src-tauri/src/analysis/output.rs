//! 分析セッションの AI の出力の検証と補正（spec/learning-record-and-analysis/ai-jobs.md「分析セッション」の
//! 「出力の検証」）と、アプリ管理フィールドと合わせた分析ファイルの組み立て（ADR 0108）。
//!
//! AI には、frontmatter のうち AI 管理のフィールド（各要素の `level`・`level_reason`、`focus_recommendation`、
//! `recommended_difficulty`）と本文だけを出力させる。アプリ管理のフィールドは、出力にあっても読まない
//! （アプリの値を使う）。
//!
//! 失敗（`invalid_output`）にするもの:
//! - frontmatter を YAML として読めない（コードフェンスで囲まれていたら除いてから読む）。
//! - `elements` の値が、要素 ID ごとの項目の組でない（無いときと `null` は、どの要素も出力しなかったとする）。
//! - `focus_recommendation` が無いか、配列でない。`recommended_difficulty` が無いか、数でない。
//! - 本文に必須のセクション（[`ANALYSIS_SECTIONS`]）が無い。
//!
//! 補正するもの（ADR 0306）:
//! - 集計結果にある要素のうち、`elements` に無い要素は、`level` を `base_level`、`level_reason` を空にする。
//!   要素の値が項目の組でないときと、`level` が整数でないときも、出力しなかったとする。
//! - `level` が spec/learning-record-and-analysis/analysis-file.md「AI によるレベル調整」の制約（`base_level ± 1`
//!   かつ 1〜4、`base_level` 0 は変えない、変えたときは `level_reason` に理由がある）を満たさないときは、`base_level`
//!   にし、`level_reason` を空にする。`level` が `base_level` と同じときは、`level_reason` を空にする。
//! - 集計結果に無い要素は除く。
//! - `focus_recommendation` のうち、要素マスタに無い要素 ID（文字列でないものを含む）と、重なった ID を除き、
//!   最大 5 件にする。廃止した要素（`deprecated`）も、要素マスタにある要素として扱う（ADR 0006）。
//! - `recommended_difficulty` は、整数に丸めてから 1〜5 に収める。
//! - 集計結果に要素が 1 つも無いとき（C のレッスンの学習記録しか無いとき。ADR 0374）は、`focus_recommendation` を空、
//!   `recommended_difficulty` を分析ファイルが無いときの難易度の初期値（[`DEFAULT_DIFFICULTY`]）にする。

use std::collections::{BTreeMap, BTreeSet};

use chrono::NaiveDate;
use serde_json::{Map, Value};

use super::aggregate::Aggregation;
use super::{AiFields, Analysis, AppFields};
use crate::content::Element;
use crate::records::frontmatter::{self, Fields};
use crate::records::known_elements;

/// 分析ファイルの本文の必須のセクション（spec/learning-record-and-analysis/analysis-file.md「本文」）。
pub const ANALYSIS_SECTIONS: [&str; 7] = [
    "総評",
    "苦手分野",
    "得意分野",
    "全体に共通する傾向",
    "時間軸の分析",
    "演習問題生成への推奨",
    "更新履歴",
];

/// `focus_recommendation` の最大の件数（spec/learning-record-and-analysis/analysis-file.md「frontmatter」）。
pub const FOCUS_LIMIT: usize = 5;

/// 習熟レベルの、AI が決められる範囲（1〜4）。
const MIN_LEVEL: u8 = 1;
const MAX_LEVEL: u8 = 4;

/// 生成問題の推奨難易度の範囲（1〜5）。
const MIN_DIFFICULTY: f64 = 1.0;
const MAX_DIFFICULTY: f64 = 5.0;

/// 難易度の判断材料になる Rust の演習の学習記録が無いとき（分析ファイルが無いか解析できないときを含む）の、生成問題の
/// 難易度の初期値（spec/exercise-generation/settings.md）。
pub const DEFAULT_DIFFICULTY: u8 = 2;

/// 検証と補正を通った AI の出力。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AnalysisOutput {
    /// 集計結果にある要素ごとの、補正した後の `level` と `level_reason`。
    pub levels: BTreeMap<String, Level>,
    pub ai: AiFields,
    /// 終わりの `---` の行の次の行から、出力の終わりまで（コードフェンスを除いた後）。
    pub body: String,
}

/// 補正した後の `level` と `level_reason`。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Level {
    pub level: u8,
    pub level_reason: String,
}

/// AI が出力した `level` と `level_reason` を、`base_level` と照らして補正する（「AI によるレベル調整」）。
/// `level` は出力した値（整数でなければ `None`）、`level_reason` は出力した文字列（文字列でなければ `None`）。
pub fn corrected_level(base_level: u8, level: Option<i64>, level_reason: Option<&str>) -> Level {
    let unchanged = Level {
        level: base_level,
        level_reason: String::new(),
    };
    if base_level == 0 {
        return unchanged;
    }
    let low = i64::from(base_level.saturating_sub(1).max(MIN_LEVEL));
    let high = i64::from((base_level + 1).min(MAX_LEVEL));
    let Some(level) = level.filter(|level| (low..=high).contains(level)) else {
        return unchanged;
    };
    if level == i64::from(base_level) {
        return unchanged;
    }
    match level_reason.filter(|reason| !reason.trim().is_empty()) {
        Some(reason) => Level {
            level: level as u8,
            level_reason: reason.to_string(),
        },
        None => unchanged,
    }
}

/// 分析セッションの AI の出力 `output` を確かめ、補正する。`aggregation` は入力に渡した集計結果、`elements` は
/// 要素マスタ（全体）。失敗したときは、理由を返す。
pub fn validate_analysis_output(
    output: &str,
    aggregation: &Aggregation,
    elements: &[Element],
) -> Result<AnalysisOutput, String> {
    let text = frontmatter::strip_code_fence(output);
    let document = frontmatter::split(text)?;
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line)?;
    let fields = Fields::new(&map, &document);

    let written = written_elements(&fields)?;
    let levels = aggregation
        .elements
        .iter()
        .map(|(id, element)| {
            let item = written.and_then(|written| written.get(id));
            let level = item
                .and_then(|item| item.get("level"))
                .and_then(Value::as_i64);
            let reason = item
                .and_then(|item| item.get("level_reason"))
                .and_then(Value::as_str);
            (
                id.clone(),
                corrected_level(element.base_level, level, reason),
            )
        })
        .collect();

    let mut ai = AiFields {
        focus_recommendation: focus_recommendation(&fields, &known_elements(elements))?,
        recommended_difficulty: recommended_difficulty(&fields)?,
    };
    // Rust の演習の学習記録が 1 件も無いときは、C のレッスンの学習記録から、問題生成の推奨を決めさせない（ADR 0374）。
    if aggregation.elements.is_empty() {
        ai = AiFields {
            focus_recommendation: Vec::new(),
            recommended_difficulty: DEFAULT_DIFFICULTY,
        };
    }

    let headings = frontmatter::headings(document.body, 2);
    let missing: Vec<String> = ANALYSIS_SECTIONS
        .iter()
        .filter(|section| !headings.iter().any(|heading| heading == *section))
        .map(|section| format!("「## {section}」"))
        .collect();
    if !missing.is_empty() {
        return Err(format!(
            "本文に必須のセクション {} がありません。",
            missing.join("・")
        ));
    }

    Ok(AnalysisOutput {
        levels,
        ai,
        body: document.body.to_string(),
    })
}

/// 出力の `elements` の、要素 ID ごとの値。無いときと `null` は `None`。
fn written_elements<'a>(fields: &Fields<'a>) -> Result<Option<&'a Map<String, Value>>, String> {
    match fields.get("elements") {
        Err(_) | Ok(Value::Null) => Ok(None),
        Ok(Value::Object(map)) => Ok(Some(map)),
        Ok(_) => Err(fields.error("elements", " の値が要素 ID ごとの項目の組ではありません")),
    }
}

fn focus_recommendation(
    fields: &Fields<'_>,
    known: &BTreeSet<&str>,
) -> Result<Vec<String>, String> {
    let items = fields
        .get("focus_recommendation")?
        .as_array()
        .ok_or_else(|| fields.error("focus_recommendation", " の値が配列ではありません"))?;
    let mut ids: Vec<String> = Vec::new();
    for id in items.iter().filter_map(Value::as_str) {
        if known.contains(id) && !ids.iter().any(|seen| seen == id) {
            ids.push(id.to_string());
        }
    }
    ids.truncate(FOCUS_LIMIT);
    Ok(ids)
}

fn recommended_difficulty(fields: &Fields<'_>) -> Result<u8, String> {
    let value = fields
        .get("recommended_difficulty")?
        .as_f64()
        .filter(|value| !value.is_nan())
        .ok_or_else(|| fields.error("recommended_difficulty", " の値が数ではありません"))?;
    Ok(value.round().clamp(MIN_DIFFICULTY, MAX_DIFFICULTY) as u8)
}

/// 補正した AI の出力に、集計結果のアプリ管理フィールドを合わせて、分析ファイルを組み立てる。`aggregation` は
/// 保存する日の日付 `today` で計算した集計結果、`updated_at` は保存する時刻（RFC 3339）。`review_due`・`regressed`
/// は、補正した後の `level` で計算する。`last_job_id` は、保存するジョブの `job_id`（ADR 0307）。集計結果にある要素のうち、`output` に `level` が無い要素は、`base_level`
/// にする。
pub fn assemble_analysis(
    aggregation: &Aggregation,
    output: AnalysisOutput,
    updated_at: String,
    job_id: &str,
    today: NaiveDate,
) -> Analysis {
    let AnalysisOutput {
        mut levels,
        ai,
        body,
    } = output;
    let elements = aggregation
        .elements
        .iter()
        .map(|(id, element)| {
            let level = levels.remove(id).unwrap_or_else(|| Level {
                level: element.base_level,
                level_reason: String::new(),
            });
            (
                id.clone(),
                element.to_state(level.level, level.level_reason, today),
            )
        })
        .collect();
    Analysis {
        app: AppFields {
            updated_at: Some(updated_at),
            based_on_records: aggregation.based_on_records,
            last_record_id: aggregation.last_record_id.clone(),
            last_job_id: Some(job_id.to_string()),
            activity: aggregation.activity.clone(),
        },
        elements,
        ai,
        body,
    }
}

#[cfg(test)]
mod tests;
