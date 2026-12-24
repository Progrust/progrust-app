//! 記録セッションの AI の出力の検証（spec/learning-record-and-analysis/ai-jobs.md「記録セッション」の
//! 「出力の検証」）。
//!
//! 出力がコードフェンスで囲まれていたら除いてから、frontmatter を YAML として読めること、`outcome`・`severity` が
//! 定めた値であること、`stumbles[].element`・`smooth_elements` が要素マスタにあること、本文に必須のセクションが
//! すべてあることを確かめ、AI 管理フィールドと本文を返す。アプリ管理フィールドは、保存するときにアプリの値で
//! 上書きするので、確かめない（spec/learning-record-and-analysis/record-file.md「アプリ管理フィールド」）。
//!
//! C のレッスンは要素を持たないので、`stumbles`・`smooth_elements` は、出力を読まずに、いつも空の配列にする
//! （ADR 0374）。

use crate::content::{Element, Language};

use super::frontmatter::{self, Fields};
use super::{
    AiFields, RECORD_SECTIONS, check_ai_elements, known_elements, parse_ai_fields, parse_outcome,
};

/// 検証を通った AI の出力。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct RecordOutput {
    pub ai: AiFields,
    /// 終わりの `---` の行の次の行から、出力の終わりまで（コードフェンスを除いた後）。
    pub body: String,
}

/// 記録セッションの AI の出力 `output` を確かめる。`elements` は要素マスタ。廃止した要素
/// （`deprecated`）も、要素マスタにある要素として扱う（ADR 0006）。`language` は、レッスンの言語（生成問題は
/// `Rust`）。失敗したときは、理由を返す。
pub fn validate_record_output(
    output: &str,
    elements: &[Element],
    language: Language,
) -> Result<RecordOutput, String> {
    let text = frontmatter::strip_code_fence(output);
    let document = frontmatter::split(text)?;
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line)?;
    let fields = Fields::new(&map, &document);
    let ai = match language {
        Language::Rust => {
            let ai = parse_ai_fields(&fields)?;
            // 要素マスタに無い要素 ID の理由は、AI が書いた値を引く。1 行目は値を含まない文にし、値を引く理由を 2 行目に
            // 回す。アプリのログには、理由の 1 行目だけを書く（JobFailure::invalid_output）。ほかの理由は、値を引かない。
            check_ai_elements(&fields, &ai, &known_elements(elements)).map_err(|reason| {
                format!("AI 管理フィールドに、要素マスタに無い要素 ID があります。\n{reason}")
            })?;
            ai
        }
        Language::C => AiFields {
            outcome: parse_outcome(&fields)?,
            stumbles: Vec::new(),
            smooth_elements: Vec::new(),
        },
    };

    let headings = frontmatter::headings(document.body, 2);
    let missing: Vec<String> = RECORD_SECTIONS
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

    Ok(RecordOutput {
        ai,
        body: document.body.to_string(),
    })
}
