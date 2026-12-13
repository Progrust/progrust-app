//! AI の出力（spec/exercise-generation/output-and-validation.md「出力形式」）の型と解析。
//!
//! 解析は「検証」の 1（JSON として解析でき、必須フィールドがそろっている）に当たる。2 以降の検証は、ここでは
//! しない。解析できないときは、理由の分かるエラー（[`OutputError`]）を返す。エラーの文は、修正の依頼に
//! 検証の結果として渡す。
//!
//! 必須フィールドの決まり（判定方式で変わる `cases`・`judge_tests_rs`、`null` の扱い、知らないフィールドを無視する
//! こと）は「出力形式」にある（ADR 0318）。必須フィールドが無いときは、ほかの誤りより先に、無いフィールドをすべて挙げる。

use std::collections::BTreeMap;
use std::fmt;
use std::num::NonZeroU32;

use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::{Map, Value};

/// `exercise.layout`。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Layout {
    /// `src/main.rs` の 1 ファイルのみ。
    Single,
    /// 複数ファイル。
    Multi,
}

/// `exercise.judge.mode`。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JudgeMode {
    Stdout,
    Test,
}

/// `stdout` 方式のテストケース 1 件（spec/content-format/exercise.md「判定方式」の `cases.json` の要素）。
/// ほかの出力のフィールドと同じく、知らないフィールドは無視する。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GeneratedCase {
    pub name: String,
    pub stdin: String,
    pub expected_stdout: String,
}

/// 出力の `judge` と、判定方式ごとに使うもの（`cases` か `judge_tests_rs`）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutputJudge {
    /// `stdout` 方式。
    Stdout {
        /// `judge.target`。
        target: String,
        /// `cases`。
        cases: Vec<GeneratedCase>,
    },
    /// `test` 方式。
    Test {
        /// `judge.target`。
        target: String,
        /// `judge.min_learner_tests`。書かれていないときは `None`。
        min_learner_tests: Option<NonZeroU32>,
        /// `judge_tests_rs`。
        judge_tests_rs: String,
    },
}

/// 解析した AI の出力。各フィールドの意味は、`lesson.json`・演習のファイルの同名の項目と同じ。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct GenerationOutput {
    pub title: String,
    pub summary: String,
    pub primary_elements: Vec<String>,
    pub secondary_elements: Vec<String>,
    pub layout: Layout,
    pub judge: OutputJudge,
    pub dependencies: Vec<String>,
    pub readonly_files: Vec<String>,
    pub case_labels: BTreeMap<String, String>,
    pub problem_md: String,
    pub explanation_md: String,
    /// 初期コード。キーは cargo パッケージのルートからの相対パス（`/` 区切り）。
    pub starter_files: BTreeMap<String, String>,
    /// 模範解答。キーは `starter_files` と同じ。
    pub solution_files: BTreeMap<String, String>,
}

/// AI の出力を解析できなかった理由。`Display` の文を、修正の依頼に検証の結果として渡す。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum OutputError {
    /// JSON として解析できない。
    NotJson { reason: String },
    /// JSON だが、オブジェクトでない。
    NotObject,
    /// 必須フィールドが無い（`null` を含む）。`judge` の中のフィールドは `judge.mode` のように書く。
    MissingFields { fields: Vec<String> },
    /// フィールドの値の形が違う。
    InvalidField { field: String, reason: String },
}

impl fmt::Display for OutputError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotJson { reason } => write!(f, "出力を JSON として解析できません: {reason}"),
            Self::NotObject => write!(f, "出力が JSON のオブジェクトではありません"),
            Self::MissingFields { fields } => {
                write!(f, "必須フィールドがありません: {}", fields.join(", "))
            }
            Self::InvalidField { field, reason } => {
                write!(f, "フィールド {field} の値の形が正しくありません: {reason}")
            }
        }
    }
}

impl std::error::Error for OutputError {}

/// 判定方式によらない必須フィールド（「出力形式」の順）。
const COMMON_FIELDS: [&str; 13] = [
    "title",
    "summary",
    "primary_elements",
    "secondary_elements",
    "layout",
    "judge",
    "dependencies",
    "readonly_files",
    "case_labels",
    "problem_md",
    "explanation_md",
    "starter_files",
    "solution_files",
];

/// AI の出力 `text` を解析する。全体がコードフェンス（```` ``` ````）で囲まれていたら、フェンスを除いてから解析する。
pub fn parse_generation_output(text: &str) -> Result<GenerationOutput, OutputError> {
    let json: Value =
        serde_json::from_str(strip_code_fence(text)).map_err(|error| OutputError::NotJson {
            reason: error.to_string(),
        })?;
    let Value::Object(object) = json else {
        return Err(OutputError::NotObject);
    };

    let mut missing: Vec<String> = COMMON_FIELDS
        .iter()
        .filter(|field| is_missing(&object, field))
        .map(|field| field.to_string())
        .collect();
    let judge = object.get("judge").and_then(Value::as_object);
    if let Some(judge) = judge {
        for field in ["mode", "target"] {
            if is_missing(judge, field) {
                missing.push(format!("judge.{field}"));
            }
        }
    }
    // `judge.mode` の形が違っても、先に必須フィールドの不足を知らせる（修正の依頼で、足りないものをまとめて直せるように）。
    let mode = judge
        .and_then(|judge| judge.get("mode"))
        .filter(|mode| !mode.is_null())
        .map(|mode| field_value::<JudgeMode>("judge.mode", mode))
        .transpose();
    match mode {
        Ok(Some(JudgeMode::Stdout)) if is_missing(&object, "cases") => {
            missing.push("cases".into());
        }
        Ok(Some(JudgeMode::Test)) if is_missing(&object, "judge_tests_rs") => {
            missing.push("judge_tests_rs".into());
        }
        _ => {}
    }
    if !missing.is_empty() {
        return Err(OutputError::MissingFields { fields: missing });
    }
    let mode = mode?;

    let judge_object = object
        .get("judge")
        .and_then(Value::as_object)
        .ok_or_else(|| OutputError::InvalidField {
            field: "judge".into(),
            reason: "オブジェクトではありません".into(),
        })?;
    let target: String = field_value(
        "judge.target",
        judge_object.get("target").unwrap_or(&Value::Null),
    )?;
    let judge = match mode {
        Some(JudgeMode::Stdout) => OutputJudge::Stdout {
            target,
            cases: field_value_of(&object, "cases")?,
        },
        Some(JudgeMode::Test) => OutputJudge::Test {
            target,
            min_learner_tests: judge_object
                .get("min_learner_tests")
                .filter(|value| !value.is_null())
                .map(|value| field_value("judge.min_learner_tests", value))
                .transpose()?,
            judge_tests_rs: field_value_of(&object, "judge_tests_rs")?,
        },
        // `judge` がオブジェクトで `mode` が無ければ、上で必須フィールドの不足になっているので、ここには来ない。
        None => {
            return Err(OutputError::MissingFields {
                fields: vec!["judge.mode".into()],
            });
        }
    };

    Ok(GenerationOutput {
        title: field_value_of(&object, "title")?,
        summary: field_value_of(&object, "summary")?,
        primary_elements: field_value_of(&object, "primary_elements")?,
        secondary_elements: field_value_of(&object, "secondary_elements")?,
        layout: field_value_of(&object, "layout")?,
        judge,
        dependencies: field_value_of(&object, "dependencies")?,
        readonly_files: field_value_of(&object, "readonly_files")?,
        case_labels: field_value_of(&object, "case_labels")?,
        problem_md: field_value_of(&object, "problem_md")?,
        explanation_md: field_value_of(&object, "explanation_md")?,
        starter_files: field_value_of(&object, "starter_files")?,
        solution_files: field_value_of(&object, "solution_files")?,
    })
}

/// 全体がコードフェンスで囲まれていたら、外側のフェンス（最初の行の ```` ``` ````（`json` などが続いてもよい）と、
/// 最後の ```` ``` ````）を除く。囲まれていなければ、前後の空白を除いただけのものを返す。
/// JSON の文字列の中の改行はエスケープされているので、問題文などの中のコードフェンスは、行の先頭に現れない。
fn strip_code_fence(text: &str) -> &str {
    let trimmed = text.trim();
    let Some(rest) = trimmed.strip_prefix("```") else {
        return trimmed;
    };
    let Some((_, body)) = rest.split_once('\n') else {
        return trimmed;
    };
    let Some(body) = body.trim_end().strip_suffix("```") else {
        return trimmed;
    };
    body.trim()
}

/// フィールドが無いか、値が `null` か。
fn is_missing(object: &Map<String, Value>, field: &str) -> bool {
    object.get(field).is_none_or(Value::is_null)
}

/// `object` のフィールド `name` の値を、`T` として読む。呼ぶ前に、必須フィールドがあることを確かめておくこと。
fn field_value_of<T: DeserializeOwned>(
    object: &Map<String, Value>,
    name: &str,
) -> Result<T, OutputError> {
    field_value(name, object.get(name).unwrap_or(&Value::Null))
}

/// フィールド `name` の値 `value` を、`T` として読む。
fn field_value<T: DeserializeOwned>(name: &str, value: &Value) -> Result<T, OutputError> {
    T::deserialize(value).map_err(|error| OutputError::InvalidField {
        field: name.to_string(),
        reason: error.to_string(),
    })
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    fn stdout_output() -> Value {
        json!({
            "title": "在庫リストの集計",
            "summary": "所有権を意識しながらベクタを集計する",
            "primary_elements": ["ownership.move"],
            "secondary_elements": ["vec.basic"],
            "layout": "single",
            "judge": { "mode": "stdout", "target": "src/main.rs" },
            "dependencies": [],
            "readonly_files": [],
            "case_labels": {},
            "problem_md": "## 問題\n在庫を集計する。\n",
            "explanation_md": "## 考え方\n...\n## 模範解答\n```rust\nfn main() {}\n```\n",
            "starter_files": { "src/main.rs": "fn main() {\n    todo!()\n}\n" },
            "solution_files": { "src/main.rs": "fn main() {}\n" },
            "cases": [ { "name": "基本の例", "stdin": "3\n", "expected_stdout": "6\n" } ],
            "judge_tests_rs": null
        })
    }

    fn without(mut value: Value, fields: &[&str]) -> Value {
        for field in fields {
            value.as_object_mut().unwrap().remove(*field);
        }
        value
    }

    #[test]
    fn a_stdout_output_is_parsed() {
        let output = parse_generation_output(&stdout_output().to_string()).unwrap();
        assert_eq!(output.title, "在庫リストの集計");
        assert_eq!(output.layout, Layout::Single);
        assert_eq!(output.primary_elements, vec!["ownership.move"]);
        assert_eq!(
            output.judge,
            OutputJudge::Stdout {
                target: "src/main.rs".into(),
                cases: vec![GeneratedCase {
                    name: "基本の例".into(),
                    stdin: "3\n".into(),
                    expected_stdout: "6\n".into(),
                }],
            }
        );
        assert_eq!(
            output.explanation_md,
            "## 考え方\n...\n## 模範解答\n```rust\nfn main() {}\n```\n"
        );
    }

    #[test]
    fn an_output_in_a_code_fence_is_parsed() {
        let json = serde_json::to_string_pretty(&stdout_output()).unwrap();
        let expected = parse_generation_output(&json).unwrap();
        for fenced in [
            format!("```json\n{json}\n```"),
            format!("```\n{json}\n```\n"),
            format!("\n  ```json\n{json}\n```  \n"),
        ] {
            assert_eq!(parse_generation_output(&fenced), Ok(expected.clone()));
        }
    }

    #[test]
    fn a_test_output_needs_judge_tests_rs_but_not_cases() {
        let mut value = without(stdout_output(), &["cases", "judge_tests_rs"]);
        value["judge"] = json!({ "mode": "test", "target": "src/lib.rs", "min_learner_tests": 2 });
        value["judge_tests_rs"] = json!("use super::*;\n");
        let output = parse_generation_output(&value.to_string()).unwrap();
        assert_eq!(
            output.judge,
            OutputJudge::Test {
                target: "src/lib.rs".into(),
                min_learner_tests: NonZeroU32::new(2),
                judge_tests_rs: "use super::*;\n".into(),
            }
        );

        value["cases"] = Value::Null;
        value["judge"] = json!({ "mode": "test", "target": "src/main.rs" });
        let output = parse_generation_output(&value.to_string()).unwrap();
        assert!(matches!(
            output.judge,
            OutputJudge::Test {
                min_learner_tests: None,
                ..
            }
        ));

        value["judge_tests_rs"] = Value::Null;
        assert_eq!(
            parse_generation_output(&value.to_string()),
            Err(OutputError::MissingFields {
                fields: vec!["judge_tests_rs".into()]
            })
        );
    }

    #[test]
    fn missing_fields_are_all_named_in_the_error() {
        let mut value = without(stdout_output(), &["title", "solution_files", "cases"]);
        value["summary"] = Value::Null;
        let error = parse_generation_output(&value.to_string()).unwrap_err();
        assert_eq!(
            error,
            OutputError::MissingFields {
                fields: vec![
                    "title".into(),
                    "summary".into(),
                    "solution_files".into(),
                    "cases".into(),
                ]
            }
        );
        assert_eq!(
            error.to_string(),
            "必須フィールドがありません: title, summary, solution_files, cases"
        );

        let mut value = stdout_output();
        value["judge"] = json!({});
        assert_eq!(
            parse_generation_output(&value.to_string()),
            Err(OutputError::MissingFields {
                fields: vec!["judge.mode".into(), "judge.target".into()]
            })
        );

        let value = without(stdout_output(), &["judge"]);
        assert_eq!(
            parse_generation_output(&value.to_string()),
            Err(OutputError::MissingFields {
                fields: vec!["judge".into()]
            })
        );

        // judge.mode の形が違っても、欠けたフィールドを先に知らせる。
        let mut value = without(stdout_output(), &["title"]);
        value["judge"] = json!({ "mode": "unit", "target": "src/main.rs" });
        assert_eq!(
            parse_generation_output(&value.to_string()),
            Err(OutputError::MissingFields {
                fields: vec!["title".into()]
            })
        );
    }

    #[test]
    fn values_of_the_wrong_shape_name_the_field() {
        let cases: [(&str, Value, &str); 6] = [
            (
                "primary_elements",
                json!("ownership.move"),
                "primary_elements",
            ),
            ("layout", json!("double"), "layout"),
            (
                "judge",
                json!({ "mode": "unit", "target": "src/main.rs" }),
                "judge.mode",
            ),
            (
                "judge",
                json!({ "mode": "stdout", "target": 1 }),
                "judge.target",
            ),
            ("judge", json!("stdout"), "judge"),
            ("cases", json!([{ "name": "a", "stdin": "" }]), "cases"),
        ];
        for (field, value, named) in cases {
            let mut output = stdout_output();
            output[field] = value;
            let error = parse_generation_output(&output.to_string()).unwrap_err();
            let OutputError::InvalidField { field, .. } = &error else {
                panic!("{named}: {error:?}");
            };
            assert_eq!(field, named);
            assert!(error.to_string().contains(named), "{error}");
        }
    }

    #[test]
    fn text_that_is_not_a_json_object_is_rejected() {
        assert!(matches!(
            parse_generation_output("問題を作りました。"),
            Err(OutputError::NotJson { .. })
        ));
        assert!(matches!(
            parse_generation_output("```json\n{\"title\": \n```"),
            Err(OutputError::NotJson { .. })
        ));
        assert_eq!(
            parse_generation_output("[1, 2]"),
            Err(OutputError::NotObject)
        );
        assert!(
            parse_generation_output("oops")
                .unwrap_err()
                .to_string()
                .starts_with("出力を JSON として解析できません: ")
        );
    }
}
