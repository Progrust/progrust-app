//! 解析した AI の出力（[`GenerationOutput`]）が、判定でビルドする前に確かめられる条件を満たすかを確かめる
//! （spec/exercise-generation/output-and-validation.md「検証」の 2〜6 と 9）。
//!
//! - 1（JSON として解析でき、必須フィールドがそろっている）は [`super::output`] の解析で、7・8（判定のビルド）は
//!   別の処理で確かめる。
//! - 最初の失敗で止めず、外れた条件をすべて、検証の項目の順に返す。修正の依頼で、まとめて直せるようにするためである。
//! - 失敗の `Display` の文を、修正の依頼に検証の結果として渡す。どのフィールドが、どの条件から、どう外れたかを書く。
//! - ファイルを読まない。要素マスタ、許可クレートの一覧、ch10-04 を完了しているかは、呼ぶ側が渡す。

use std::fmt;

use super::output::{GenerationOutput, JudgeMode, Layout, OutputJudge};
use crate::content::Element;
use crate::records::frontmatter;
use crate::runner::file_path::{InvalidFilePath, validate_file_path};

/// Rust の演習が必ず持つファイル。`stdout` 方式の `judge.target` でもある。
const MAIN_FILE: &str = "src/main.rs";
/// `test` 方式の `judge.target` に使えるもう 1 つのファイル。
const LIB_FILE: &str = "src/lib.rs";
/// `primary_elements` の件数の範囲（spec/content-format/lesson-json.md の `generated`）。
const PRIMARY_ELEMENTS_MIN: usize = 1;
const PRIMARY_ELEMENTS_MAX: usize = 2;
/// テストケースの件数の下限（検証の 6）。
const MIN_CASES: usize = 3;

/// 問題文の必須の見出し（spec/content-format/exercise.md「問題文（problem.md）」）。`## 入力` は、`stdout` 方式で
/// 入力のあるテストケースがあるときだけ必須なので、[`required_problem_headings`] で足す。`## 制約` は任意。
const PROBLEM_HEADINGS: [&str; 3] = ["問題", "出力", "例"];
/// `stdout` 方式で入力があるときに、問題文に要る見出し。
const INPUT_HEADING: &str = "入力";
/// 解説の必須の見出し（spec/content-format/exercise.md「解説（explanation.md）」）。
const EXPLANATION_HEADINGS: [&str; 4] = ["考え方", "模範解答", "ポイント", "よくある間違い"];

/// 検証に使う、出力のほかの入力。
#[derive(Debug, Clone, Copy)]
pub struct ValidationContext<'a> {
    /// 生成設定で選んだ要素の ID。
    pub selected_elements: &'a [String],
    /// 要素マスタ（`elements.json`）。廃止された要素（`deprecated`）も、マスタにある要素として扱う。
    pub elements: &'a [Element],
    /// 許可クレートの名前（`runner/allowed-crates.toml` の `[dependencies]` のキー）。
    pub allowed_crates: &'a [String],
    /// 学習者が ch10-04（モジュールをファイルに分ける）を完了しているか。
    pub module_files_completed: bool,
}

/// ファイルの組（初期コードか模範解答か）。説明では、出力のフィールド名で呼ぶ。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FileSet {
    /// `starter_files`。
    Starter,
    /// `solution_files`。
    Solution,
}

impl FileSet {
    fn field(self) -> &'static str {
        match self {
            Self::Starter => "starter_files",
            Self::Solution => "solution_files",
        }
    }
}

/// 見出しを確かめる文書。説明では、出力のフィールド名で呼ぶ。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Document {
    /// `problem_md`（問題文）。
    Problem,
    /// `explanation_md`（解説）。
    Explanation,
}

impl Document {
    fn field(self) -> &'static str {
        match self {
            Self::Problem => "problem_md",
            Self::Explanation => "explanation_md",
        }
    }

    fn name(self) -> &'static str {
        match self {
            Self::Problem => "問題文",
            Self::Explanation => "解説",
        }
    }
}

/// 検証で外れた条件 1 つ。`Display` の文を、修正の依頼に検証の結果として渡す。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ValidationFailure {
    /// 2: 要素マスタに無い要素 ID がある（`primary_elements` と `secondary_elements` の、出てきた順。重複は除く）。
    UnknownElements { ids: Vec<String> },
    /// 2: `primary_elements` が 1〜2 件でない。
    PrimaryElementCount { count: usize },
    /// 2: 選んだ要素が `primary_elements` にも `secondary_elements` にも無い。
    SelectedElementsMissing { ids: Vec<String> },
    /// 3: 許可クレートの一覧に無い `dependencies` がある。
    UnknownDependencies { names: Vec<String> },
    /// 4: 受け付けないファイルパスがある。
    InvalidFilePath {
        files: FileSet,
        error: InvalidFilePath,
    },
    /// 4: `src/main.rs` が無い。
    MissingMainFile { files: FileSet },
    /// 4: `layout` が `single` なのに、`src/main.rs` のほかのファイルがある。
    SingleLayoutExtraFiles { files: FileSet, paths: Vec<String> },
    /// 4: `layout` が `single` なのに、`readonly_files` が空でない。
    SingleLayoutReadonlyFiles { paths: Vec<String> },
    /// 4: `readonly_files` のパスが、初期コードのファイルに無い。
    ReadonlyFilesNotInStarter { paths: Vec<String> },
    /// 4: `judge.target` が判定方式に合わない（`stdout` 方式は `src/main.rs`、`test` 方式は `src/main.rs` か `src/lib.rs`）。
    InvalidJudgeTarget { mode: JudgeMode, target: String },
    /// 4: `test` 方式の `judge.target` のファイルが無い。
    MissingJudgeTarget { files: FileSet, target: String },
    /// 5: 問題文か解説に、必須の見出しが無い。
    MissingHeadings {
        document: Document,
        headings: Vec<&'static str>,
    },
    /// 6: テストケースが 3 件以上ない。`test` 方式では、`judge_tests_rs` の `#[test]` の関数の数で数える。
    TooFewCases { mode: JudgeMode, count: usize },
    /// 9: `layout` が `multi` なのに、学習者が ch10-04 を完了していない。
    MultiLayoutNotAllowed,
}

impl ValidationFailure {
    /// 外れた条件の、検証の項目の番号（output-and-validation.md「検証」の番号）。
    pub fn item(&self) -> u8 {
        match self {
            Self::UnknownElements { .. }
            | Self::PrimaryElementCount { .. }
            | Self::SelectedElementsMissing { .. } => 2,
            Self::UnknownDependencies { .. } => 3,
            Self::InvalidFilePath { .. }
            | Self::MissingMainFile { .. }
            | Self::SingleLayoutExtraFiles { .. }
            | Self::SingleLayoutReadonlyFiles { .. }
            | Self::ReadonlyFilesNotInStarter { .. }
            | Self::InvalidJudgeTarget { .. }
            | Self::MissingJudgeTarget { .. } => 4,
            Self::MissingHeadings { .. } => 5,
            Self::TooFewCases { .. } => 6,
            Self::MultiLayoutNotAllowed => 9,
        }
    }
}

impl fmt::Display for ValidationFailure {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::UnknownElements { ids } => write!(
                f,
                "要素マスタに無い要素 ID があります: {}。primary_elements と secondary_elements には、要素マスタにある要素 ID だけを書いてください。",
                ids.join(", ")
            ),
            Self::PrimaryElementCount { count } => write!(
                f,
                "primary_elements が {count} 件です。primary_elements は {PRIMARY_ELEMENTS_MIN}〜{PRIMARY_ELEMENTS_MAX} 件にしてください。"
            ),
            Self::SelectedElementsMissing { ids } => write!(
                f,
                "選択した要素が primary_elements にも secondary_elements にもありません: {}。選択した要素は、すべてどちらかに含めてください。",
                ids.join(", ")
            ),
            Self::UnknownDependencies { names } => write!(
                f,
                "dependencies に、許可クレートの一覧に無いクレートがあります: {}。dependencies には、許可クレートだけを書いてください。",
                names.join(", ")
            ),
            Self::InvalidFilePath { files, error } => write!(
                f,
                "{} のファイルパス {:?} は使えません（{}）。ファイルパスは、src/ か tests/ の下の .rs ファイルの相対パスにしてください。",
                files.field(),
                error.path,
                error.reason
            ),
            Self::MissingMainFile { files } => write!(
                f,
                "{} に {MAIN_FILE} がありません。初期コードと模範解答には、必ず {MAIN_FILE} を含めてください。",
                files.field()
            ),
            Self::SingleLayoutExtraFiles { files, paths } => write!(
                f,
                "layout が single なのに、{} に {MAIN_FILE} のほかのファイルがあります: {}。single の問題のファイルは {MAIN_FILE} だけにするか、layout を multi にしてください。",
                files.field(),
                paths.join(", ")
            ),
            Self::SingleLayoutReadonlyFiles { paths } => write!(
                f,
                "layout が single なのに、readonly_files が空ではありません: {}。readonly_files は multi の問題でだけ使えます。",
                paths.join(", ")
            ),
            Self::ReadonlyFilesNotInStarter { paths } => write!(
                f,
                "readonly_files のパスが starter_files にありません: {}。readonly_files には、初期コードにあるファイルのパスだけを書いてください。",
                paths.join(", ")
            ),
            Self::InvalidJudgeTarget {
                mode: JudgeMode::Stdout,
                target,
            } => write!(
                f,
                "judge.target が {target:?} です。stdout 方式の judge.target は {MAIN_FILE} にしてください。"
            ),
            Self::InvalidJudgeTarget {
                mode: JudgeMode::Test,
                target,
            } => write!(
                f,
                "judge.target が {target:?} です。test 方式の judge.target は {MAIN_FILE} か {LIB_FILE} にしてください。"
            ),
            Self::MissingJudgeTarget { files, target } => write!(
                f,
                "judge.target の {target} が {} にありません。test 方式では、judge.target のファイルを初期コードと模範解答の両方に含めてください（layout が single の問題では、judge.target を {MAIN_FILE} にしてください）。",
                files.field()
            ),
            Self::MissingHeadings { document, headings } => {
                let headings: Vec<String> = headings.iter().map(|h| format!("## {h}")).collect();
                write!(
                    f,
                    "{}（{}）に、必須の見出しがありません: {}。",
                    document.field(),
                    document.name(),
                    headings.join(", ")
                )
            }
            Self::TooFewCases {
                mode: JudgeMode::Stdout,
                count,
            } => write!(
                f,
                "cases のテストケースが {count} 件です。テストケースは {MIN_CASES} 件以上にしてください。"
            ),
            Self::TooFewCases {
                mode: JudgeMode::Test,
                count,
            } => write!(
                f,
                "judge_tests_rs の #[test] の関数（テストケース）が {count} 件です。テストケースは {MIN_CASES} 件以上にしてください。"
            ),
            Self::MultiLayoutNotAllowed => write!(
                f,
                "layout が multi ですが、学習者は ch10-04（モジュールをファイルに分ける）を完了していません。layout を single にし、ファイルを {MAIN_FILE} だけにしてください。"
            ),
        }
    }
}

/// 出力 `output` が、検証の 2〜6 と 9 の条件を満たすかを確かめる。外れた条件があれば、すべてを検証の項目の順に返す。
pub fn validate_generation_output(
    output: &GenerationOutput,
    context: &ValidationContext<'_>,
) -> Result<(), Vec<ValidationFailure>> {
    let mut failures = Vec::new();
    check_elements(output, context, &mut failures);
    check_dependencies(output, context, &mut failures);
    check_files(output, &mut failures);
    check_headings(output, &mut failures);
    check_cases(output, &mut failures);
    if output.layout == Layout::Multi && !context.module_files_completed {
        failures.push(ValidationFailure::MultiLayoutNotAllowed);
    }
    if failures.is_empty() {
        Ok(())
    } else {
        Err(failures)
    }
}

/// 検証の 2。
fn check_elements(
    output: &GenerationOutput,
    context: &ValidationContext<'_>,
    failures: &mut Vec<ValidationFailure>,
) {
    let used = || {
        output
            .primary_elements
            .iter()
            .chain(&output.secondary_elements)
    };
    let mut unknown: Vec<String> = Vec::new();
    for id in used() {
        if !context.elements.iter().any(|element| &element.id == id) && !unknown.contains(id) {
            unknown.push(id.clone());
        }
    }
    if !unknown.is_empty() {
        failures.push(ValidationFailure::UnknownElements { ids: unknown });
    }

    let count = output.primary_elements.len();
    if !(PRIMARY_ELEMENTS_MIN..=PRIMARY_ELEMENTS_MAX).contains(&count) {
        failures.push(ValidationFailure::PrimaryElementCount { count });
    }

    let missing: Vec<String> = context
        .selected_elements
        .iter()
        .filter(|id| !used().any(|used| used == *id))
        .cloned()
        .collect();
    if !missing.is_empty() {
        failures.push(ValidationFailure::SelectedElementsMissing { ids: missing });
    }
}

/// 検証の 3。
fn check_dependencies(
    output: &GenerationOutput,
    context: &ValidationContext<'_>,
    failures: &mut Vec<ValidationFailure>,
) {
    let unknown: Vec<String> = output
        .dependencies
        .iter()
        .filter(|name| !context.allowed_crates.contains(name))
        .cloned()
        .collect();
    if !unknown.is_empty() {
        failures.push(ValidationFailure::UnknownDependencies { names: unknown });
    }
}

/// 検証の 4（ファイルパス、`src/main.rs`、`layout`・`judge`・`readonly_files`）。
fn check_files(output: &GenerationOutput, failures: &mut Vec<ValidationFailure>) {
    let sets = [
        (FileSet::Starter, &output.starter_files),
        (FileSet::Solution, &output.solution_files),
    ];
    for (set, files) in sets {
        for path in files.keys() {
            if let Err(error) = validate_file_path(path) {
                failures.push(ValidationFailure::InvalidFilePath { files: set, error });
            }
        }
    }
    for (set, files) in sets {
        if !files.contains_key(MAIN_FILE) {
            failures.push(ValidationFailure::MissingMainFile { files: set });
        }
    }

    match output.layout {
        Layout::Single => {
            for (set, files) in sets {
                let extra: Vec<String> = files
                    .keys()
                    .filter(|path| *path != MAIN_FILE)
                    .cloned()
                    .collect();
                if !extra.is_empty() {
                    failures.push(ValidationFailure::SingleLayoutExtraFiles {
                        files: set,
                        paths: extra,
                    });
                }
            }
            if !output.readonly_files.is_empty() {
                failures.push(ValidationFailure::SingleLayoutReadonlyFiles {
                    paths: output.readonly_files.clone(),
                });
            }
        }
        Layout::Multi => {
            let missing: Vec<String> = output
                .readonly_files
                .iter()
                .filter(|path| !output.starter_files.contains_key(*path))
                .cloned()
                .collect();
            if !missing.is_empty() {
                failures.push(ValidationFailure::ReadonlyFilesNotInStarter { paths: missing });
            }
        }
    }

    let (mode, target) = judge_of(output);
    let allowed: &[&str] = match mode {
        JudgeMode::Stdout => &[MAIN_FILE],
        JudgeMode::Test => &[MAIN_FILE, LIB_FILE],
    };
    if !allowed.contains(&target) {
        failures.push(ValidationFailure::InvalidJudgeTarget {
            mode,
            target: target.to_string(),
        });
    } else if target != MAIN_FILE {
        // `src/main.rs` が無いことは、上の MissingMainFile で知らせている。
        for (set, files) in sets {
            if !files.contains_key(target) {
                failures.push(ValidationFailure::MissingJudgeTarget {
                    files: set,
                    target: target.to_string(),
                });
            }
        }
    }
}

/// 検証の 5。
fn check_headings(output: &GenerationOutput, failures: &mut Vec<ValidationFailure>) {
    let documents: [(Document, &str, Vec<&'static str>); 2] = [
        (
            Document::Problem,
            &output.problem_md,
            required_problem_headings(output),
        ),
        (
            Document::Explanation,
            &output.explanation_md,
            EXPLANATION_HEADINGS.to_vec(),
        ),
    ];
    for (document, markdown, required) in documents {
        let found = frontmatter::headings(markdown, 2);
        let missing: Vec<&'static str> = required
            .into_iter()
            .filter(|heading| !found.iter().any(|found| found == heading))
            .collect();
        if !missing.is_empty() {
            failures.push(ValidationFailure::MissingHeadings {
                document,
                headings: missing,
            });
        }
    }
}

/// 問題文の必須の見出し。`## 入力` は、`stdout` 方式で、標準入力が空でないテストケースがあるときだけ必須にする
/// （exercise.md の表の「`stdout` 方式で入力がある場合」。教材チェックツールと同じ条件）。
fn required_problem_headings(output: &GenerationOutput) -> Vec<&'static str> {
    let mut required = PROBLEM_HEADINGS.to_vec();
    if let OutputJudge::Stdout { cases, .. } = &output.judge
        && cases.iter().any(|case| !case.stdin.is_empty())
    {
        required.insert(1, INPUT_HEADING);
    }
    required
}

/// 検証の 6。
fn check_cases(output: &GenerationOutput, failures: &mut Vec<ValidationFailure>) {
    let (mode, count) = match &output.judge {
        OutputJudge::Stdout { cases, .. } => (JudgeMode::Stdout, cases.len()),
        OutputJudge::Test { judge_tests_rs, .. } => {
            (JudgeMode::Test, count_test_functions(judge_tests_rs))
        }
    };
    if count < MIN_CASES {
        failures.push(ValidationFailure::TooFewCases { mode, count });
    }
}

/// 出力の判定方式と `judge.target`。
fn judge_of(output: &GenerationOutput) -> (JudgeMode, &str) {
    match &output.judge {
        OutputJudge::Stdout { target, .. } => (JudgeMode::Stdout, target),
        OutputJudge::Test { target, .. } => (JudgeMode::Test, target),
    }
}

/// 隠しテスト `source` の `#[test]` の関数の数。教材チェックツールの数え方（`tools/content-check/exercise-files.ts`
/// の `testFunctionNames`）に合わせる: `#[test]` の後に、ほかの属性と行コメントを挟んでよく、`fn` か `pub fn` と
/// 関数名が続くものを数える。
fn count_test_functions(source: &str) -> usize {
    const MARKER: &str = "#[test]";
    let mut count = 0;
    let mut rest = source;
    while let Some(index) = rest.find(MARKER) {
        rest = &rest[index + MARKER.len()..];
        if let Some(after) = test_function_after(rest) {
            count += 1;
            rest = after;
        }
    }
    count
}

/// `#[test]` の直後の `rest` が、属性と行コメントを挟んで `fn {名前}` か `pub fn {名前}` に続くなら、名前の後ろを返す。
fn test_function_after(mut rest: &str) -> Option<&str> {
    loop {
        rest = rest.trim_start();
        if rest.starts_with("#[") {
            rest = &rest[rest.find(']')? + 1..];
        } else if rest.starts_with("//") {
            rest = rest.find('\n').map_or("", |end| &rest[end..]);
        } else {
            break;
        }
    }
    if let Some(after) = keyword(rest, "pub") {
        rest = after;
    }
    let rest = keyword(rest, "fn")?;
    let name_len = rest
        .find(|c: char| !(c.is_ascii_alphanumeric() || c == '_'))
        .unwrap_or(rest.len());
    (name_len > 0).then(|| &rest[name_len..])
}

/// `text` が語 `word` と 1 つ以上の空白で始まるなら、その後ろ（空白を除く）を返す。
fn keyword<'a>(text: &'a str, word: &str) -> Option<&'a str> {
    let after = text.strip_prefix(word)?;
    after
        .starts_with(char::is_whitespace)
        .then(|| after.trim_start())
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::generation::output::GeneratedCase;

    fn strings(values: &[&str]) -> Vec<String> {
        values.iter().map(|value| value.to_string()).collect()
    }

    fn files(entries: &[(&str, &str)]) -> BTreeMap<String, String> {
        entries
            .iter()
            .map(|(path, contents)| (path.to_string(), contents.to_string()))
            .collect()
    }

    fn element(id: &str) -> Element {
        Element {
            id: id.into(),
            chapter: "ch04".into(),
            name: id.into(),
            description: String::new(),
            related_errors: Vec::new(),
            deprecated: false,
        }
    }

    struct Inputs {
        selected: Vec<String>,
        elements: Vec<Element>,
        allowed_crates: Vec<String>,
        module_files_completed: bool,
    }

    impl Inputs {
        fn new() -> Self {
            Self {
                selected: strings(&["ownership.move"]),
                elements: ["ownership.move", "vec.basic", "module.file", "trait.basic"]
                    .into_iter()
                    .map(element)
                    .collect(),
                allowed_crates: strings(&["rand"]),
                module_files_completed: true,
            }
        }

        fn context(&self) -> ValidationContext<'_> {
            ValidationContext {
                selected_elements: &self.selected,
                elements: &self.elements,
                allowed_crates: &self.allowed_crates,
                module_files_completed: self.module_files_completed,
            }
        }

        fn validate(&self, output: &GenerationOutput) -> Result<(), Vec<ValidationFailure>> {
            validate_generation_output(output, &self.context())
        }
    }

    fn case(name: &str, stdin: &str, expected_stdout: &str) -> GeneratedCase {
        GeneratedCase {
            name: name.into(),
            stdin: stdin.into(),
            expected_stdout: expected_stdout.into(),
        }
    }

    const PROBLEM_MD: &str = "## 問題\n合計を出す。\n\n## 入力\n1 行目に件数。\n\n## 出力\n合計。\n\n## 例\n```\n3\n1 2 3\n```\n";
    const EXPLANATION_MD: &str = "## 考え方\n足す。\n\n## 模範解答\n```rust\nfn main() {}\n```\n\n## ポイント\nムーブ。\n\n## よくある間違い\nE0382。\n";

    /// 検証に通る、`single`・`stdout` 方式の出力。
    fn stdout_single() -> GenerationOutput {
        GenerationOutput {
            title: "在庫リストの集計".into(),
            summary: "所有権を意識しながらベクタを集計する".into(),
            primary_elements: strings(&["ownership.move"]),
            secondary_elements: strings(&["vec.basic"]),
            layout: Layout::Single,
            judge: OutputJudge::Stdout {
                target: MAIN_FILE.into(),
                cases: vec![
                    case("基本の例", "3\n1 2 3\n", "6\n"),
                    case("1 件", "1\n5\n", "5\n"),
                    case("空の入力", "0\n\n", "0\n"),
                ],
            },
            dependencies: Vec::new(),
            readonly_files: Vec::new(),
            case_labels: BTreeMap::new(),
            problem_md: PROBLEM_MD.into(),
            explanation_md: EXPLANATION_MD.into(),
            starter_files: files(&[(MAIN_FILE, "fn main() {\n    todo!()\n}\n")]),
            solution_files: files(&[(MAIN_FILE, "fn main() {\n    println!(\"6\");\n}\n")]),
        }
    }

    const JUDGE_TESTS_RS: &str = "use super::*;\n\n#[test]\nfn unit_square() {\n    assert_eq!(area(1), 1);\n}\n\n#[test]\n#[should_panic]\n// 0 は受け付けない\nfn zero() {\n    area(0);\n}\n\n#[test]\npub fn two() {\n    assert_eq!(area(2), 4);\n}\n";

    /// 検証に通る、`multi`・`test` 方式の出力。
    fn test_multi() -> GenerationOutput {
        let lib = "pub mod shapes;\npub fn area(n: u32) -> u32 { todo!() }\n";
        GenerationOutput {
            title: "図形の面積".into(),
            summary: "モジュールに分けた図形の面積を求める".into(),
            primary_elements: strings(&["module.file", "trait.basic"]),
            secondary_elements: strings(&["ownership.move"]),
            layout: Layout::Multi,
            judge: OutputJudge::Test {
                target: LIB_FILE.into(),
                min_learner_tests: None,
                judge_tests_rs: JUDGE_TESTS_RS.into(),
            },
            dependencies: strings(&["rand"]),
            readonly_files: strings(&["src/shapes.rs"]),
            case_labels: BTreeMap::new(),
            problem_md: "## 問題\n面積を求める。\n\n## 出力\n`fn area(n: u32) -> u32`\n\n## 例\n`area(2)` は 4。\n".into(),
            explanation_md: EXPLANATION_MD.into(),
            starter_files: files(&[
                (MAIN_FILE, "fn main() {}\n"),
                (LIB_FILE, lib),
                ("src/shapes.rs", "pub struct Square;\n"),
            ]),
            solution_files: files(&[
                (MAIN_FILE, "fn main() {}\n"),
                (LIB_FILE, "pub mod shapes;\npub fn area(n: u32) -> u32 { n * n }\n"),
                ("src/shapes.rs", "pub struct Square;\n"),
            ]),
        }
    }

    /// 検証に通らず、外れた条件が `expected` のとおりであることを確かめ、説明の文を返す。
    fn failures_of(
        inputs: &Inputs,
        output: &GenerationOutput,
        expected: &[ValidationFailure],
    ) -> Vec<String> {
        let failures = inputs.validate(output).unwrap_err();
        assert_eq!(failures, expected);
        failures.iter().map(ToString::to_string).collect()
    }

    fn set_test_target(output: &mut GenerationOutput, new_target: &str) {
        let OutputJudge::Test { target, .. } = &mut output.judge else {
            unreachable!()
        };
        *target = new_target.into();
    }

    #[test]
    fn valid_outputs_pass() {
        let inputs = Inputs::new();
        assert_eq!(inputs.validate(&stdout_single()), Ok(()));
        assert_eq!(inputs.validate(&test_multi()), Ok(()));

        // 選んだ要素は、副要素に含まれていてもよい。要素を選ばずに生成したときも通る。
        let mut inputs = Inputs::new();
        inputs.selected = strings(&["vec.basic", "ownership.move"]);
        assert_eq!(inputs.validate(&stdout_single()), Ok(()));
        inputs.selected = Vec::new();
        assert_eq!(inputs.validate(&stdout_single()), Ok(()));

        // test 方式で、judge.target が src/main.rs の single の出力。
        let mut output = stdout_single();
        output.judge = OutputJudge::Test {
            target: MAIN_FILE.into(),
            min_learner_tests: None,
            judge_tests_rs: JUDGE_TESTS_RS.into(),
        };
        output.problem_md = "## 問題\n\n## 出力\n\n## 例\n\n## 制約\n".into();
        assert_eq!(Inputs::new().validate(&output), Ok(()));
    }

    #[test]
    fn a_selected_element_missing_from_the_output_fails() {
        let mut inputs = Inputs::new();
        inputs.selected = strings(&["ownership.move", "module.file", "trait.basic"]);
        let messages = failures_of(
            &inputs,
            &stdout_single(),
            &[ValidationFailure::SelectedElementsMissing {
                ids: strings(&["module.file", "trait.basic"]),
            }],
        );
        assert!(
            messages[0].contains("module.file, trait.basic"),
            "{messages:?}"
        );
    }

    #[test]
    fn primary_elements_must_be_one_or_two() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        output.primary_elements = Vec::new();
        output.secondary_elements = strings(&["ownership.move", "vec.basic"]);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::PrimaryElementCount { count: 0 }],
        );
        assert!(messages[0].contains("0 件"), "{messages:?}");

        output.primary_elements = strings(&["ownership.move", "vec.basic", "trait.basic"]);
        output.secondary_elements = Vec::new();
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::PrimaryElementCount { count: 3 }],
        );
        assert!(messages[0].contains("3 件"), "{messages:?}");

        output.primary_elements = strings(&["ownership.move", "vec.basic"]);
        assert_eq!(inputs.validate(&output), Ok(()));
    }

    #[test]
    fn element_ids_not_in_the_master_fail() {
        let mut inputs = Inputs::new();
        inputs.elements.push(Element {
            deprecated: true,
            ..element("old.element")
        });
        let mut output = stdout_single();
        output.primary_elements = strings(&["ownership.move", "ownership.borrow"]);
        output.secondary_elements = strings(&["vec.basic", "ownership.borrow", "old.element", "x"]);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::UnknownElements {
                ids: strings(&["ownership.borrow", "x"]),
            }],
        );
        assert!(messages[0].contains("ownership.borrow, x"), "{messages:?}");
    }

    #[test]
    fn dependencies_not_in_the_allowed_crates_fail() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        output.dependencies = strings(&["rand", "serde", "tokio"]);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::UnknownDependencies {
                names: strings(&["serde", "tokio"]),
            }],
        );
        assert!(messages[0].contains("serde, tokio"), "{messages:?}");
    }

    #[test]
    fn an_output_without_src_main_rs_fails() {
        let inputs = Inputs::new();
        let mut output = test_multi();
        output.starter_files.remove(MAIN_FILE);
        output.solution_files.remove(MAIN_FILE);
        let messages = failures_of(
            &inputs,
            &output,
            &[
                ValidationFailure::MissingMainFile {
                    files: FileSet::Starter,
                },
                ValidationFailure::MissingMainFile {
                    files: FileSet::Solution,
                },
            ],
        );
        assert!(messages[0].contains("starter_files に src/main.rs がありません"));
        assert!(messages[1].contains("solution_files に src/main.rs がありません"));

        // single で、src/main.rs の代わりに src/lib.rs だけがある出力。
        let mut output = stdout_single();
        output.solution_files = files(&[(LIB_FILE, "pub fn f() {}\n")]);
        failures_of(
            &inputs,
            &output,
            &[
                ValidationFailure::MissingMainFile {
                    files: FileSet::Solution,
                },
                ValidationFailure::SingleLayoutExtraFiles {
                    files: FileSet::Solution,
                    paths: strings(&[LIB_FILE]),
                },
            ],
        );
    }

    #[test]
    fn unaccepted_file_paths_fail() {
        let inputs = Inputs::new();
        for path in [
            "../escape.rs",
            "/src/a.rs",
            "Cargo.toml",
            "src/data.txt",
            "src//a.rs",
        ] {
            let mut output = test_multi();
            output.starter_files.insert(path.into(), String::new());
            let failures = inputs.validate(&output).unwrap_err();
            assert_eq!(failures.len(), 1, "{path:?}: {failures:?}");
            let ValidationFailure::InvalidFilePath { files, error } = &failures[0] else {
                panic!("{path:?}: {failures:?}");
            };
            assert_eq!(*files, FileSet::Starter);
            assert_eq!(error.path, path);
            let message = failures[0].to_string();
            assert!(
                message.contains("starter_files") && message.contains(&format!("{path:?}")),
                "{message}"
            );
        }

        let mut output = test_multi();
        output
            .solution_files
            .insert("build.rs".into(), String::new());
        let failures = inputs.validate(&output).unwrap_err();
        assert!(matches!(
            failures.as_slice(),
            [ValidationFailure::InvalidFilePath {
                files: FileSet::Solution,
                ..
            }]
        ));
    }

    #[test]
    fn missing_headings_in_the_problem_and_the_explanation_fail() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        // コードブロックの中の見出しは数えない。
        output.problem_md = "## 問題\n合計を出す。\n\n```\n## 入力\n```\n\n## 例\n".into();
        output.explanation_md = "## 考え方\n足す。\n\n### 模範解答\n\n## ポイント\n".into();
        let messages = failures_of(
            &inputs,
            &output,
            &[
                ValidationFailure::MissingHeadings {
                    document: Document::Problem,
                    headings: vec!["入力", "出力"],
                },
                ValidationFailure::MissingHeadings {
                    document: Document::Explanation,
                    headings: vec!["模範解答", "よくある間違い"],
                },
            ],
        );
        assert!(messages[0].contains("problem_md（問題文）"), "{messages:?}");
        assert!(messages[0].contains("## 入力, ## 出力"), "{messages:?}");
        assert!(
            messages[1].contains("explanation_md（解説）"),
            "{messages:?}"
        );
        assert!(
            messages[1].contains("## 模範解答, ## よくある間違い"),
            "{messages:?}"
        );
    }

    #[test]
    fn the_input_heading_is_required_only_for_stdout_cases_with_input() {
        let inputs = Inputs::new();
        let without_input = "## 問題\n\n## 出力\n\n## 例\n";
        let mut output = stdout_single();
        output.problem_md = without_input.into();
        output.judge = OutputJudge::Stdout {
            target: MAIN_FILE.into(),
            cases: vec![
                case("a", "", "1\n"),
                case("b", "", "1\n"),
                case("c", "", "1\n"),
            ],
        };
        assert_eq!(inputs.validate(&output), Ok(()));

        let mut output = test_multi();
        output.problem_md = without_input.into();
        assert_eq!(inputs.validate(&output), Ok(()));
    }

    #[test]
    fn two_or_fewer_test_cases_fail() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        let OutputJudge::Stdout { cases, .. } = &mut output.judge else {
            unreachable!()
        };
        cases.truncate(2);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::TooFewCases {
                mode: JudgeMode::Stdout,
                count: 2,
            }],
        );
        assert!(messages[0].contains("2 件"), "{messages:?}");

        let mut output = test_multi();
        output.judge = OutputJudge::Test {
            target: LIB_FILE.into(),
            min_learner_tests: None,
            // テストでない関数と、コメントの中の #[test] の後に fn が続かないものは数えない。
            judge_tests_rs: "use super::*;\n\n#[test]\nfn a() {}\n\n// #[test] は 3 件以上\nfn helper() {}\n\n#[test]\n#[ignore]\nfn b() {}\n".into(),
        };
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::TooFewCases {
                mode: JudgeMode::Test,
                count: 2,
            }],
        );
        assert!(messages[0].contains("judge_tests_rs"), "{messages:?}");
        assert!(messages[0].contains("2 件"), "{messages:?}");
    }

    #[test]
    fn test_functions_are_counted_like_the_content_check_tool() {
        assert_eq!(count_test_functions(JUDGE_TESTS_RS), 3);
        assert_eq!(count_test_functions(""), 0);
        assert_eq!(
            count_test_functions(
                "#[test]\n#[should_panic]\n// c\nfn a() {}\n#[test]\npub fn b() {}\nfn helper() {}\n"
            ),
            2
        );
        // #[test] の後に fn が続かないもの（関数名が無い、pub(crate) など）は数えない。
        assert_eq!(count_test_functions("#[test]\nfn () {}\n"), 0);
        assert_eq!(count_test_functions("#[test]\npub(crate) fn a() {}\n"), 0);
        assert_eq!(count_test_functions("#[test]\nfnx() {}\n"), 0);
        assert_eq!(
            count_test_functions("#[test] fn a() {} #[test] fn b() {}"),
            2
        );
    }

    #[test]
    fn a_judge_target_outside_main_and_lib_fails() {
        let inputs = Inputs::new();
        let mut output = test_multi();
        set_test_target(&mut output, "src/bin/x.rs");
        output
            .starter_files
            .insert("src/bin/x.rs".into(), String::new());
        output
            .solution_files
            .insert("src/bin/x.rs".into(), String::new());
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::InvalidJudgeTarget {
                mode: JudgeMode::Test,
                target: "src/bin/x.rs".into(),
            }],
        );
        assert!(messages[0].contains("\"src/bin/x.rs\""), "{messages:?}");
        assert!(
            messages[0].contains("src/main.rs か src/lib.rs"),
            "{messages:?}"
        );
    }

    #[test]
    fn a_stdout_judge_target_other_than_main_fails() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        output.judge = OutputJudge::Stdout {
            target: LIB_FILE.into(),
            cases: vec![case("a", "", ""), case("b", "", ""), case("c", "", "")],
        };
        output.problem_md = "## 問題\n\n## 出力\n\n## 例\n".into();
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::InvalidJudgeTarget {
                mode: JudgeMode::Stdout,
                target: LIB_FILE.into(),
            }],
        );
        assert!(messages[0].contains("stdout 方式"), "{messages:?}");
    }

    #[test]
    fn a_test_judge_target_file_must_exist() {
        let inputs = Inputs::new();
        let mut output = test_multi();
        output.solution_files.remove(LIB_FILE);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::MissingJudgeTarget {
                files: FileSet::Solution,
                target: LIB_FILE.into(),
            }],
        );
        assert!(
            messages[0].contains("src/lib.rs が solution_files にありません"),
            "{messages:?}"
        );
    }

    #[test]
    fn a_single_output_with_two_files_fails() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        output
            .starter_files
            .insert("src/helper.rs".into(), "pub fn f() {}\n".into());
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::SingleLayoutExtraFiles {
                files: FileSet::Starter,
                paths: strings(&["src/helper.rs"]),
            }],
        );
        assert!(messages[0].contains("layout が single"), "{messages:?}");
        assert!(messages[0].contains("src/helper.rs"), "{messages:?}");

        // test 方式で judge.target が src/lib.rs の single も、src/lib.rs が余分なファイルになる。
        let mut output = test_multi();
        output.layout = Layout::Single;
        output.readonly_files = Vec::new();
        output.starter_files.remove("src/shapes.rs");
        output.solution_files.remove("src/shapes.rs");
        failures_of(
            &inputs,
            &output,
            &[
                ValidationFailure::SingleLayoutExtraFiles {
                    files: FileSet::Starter,
                    paths: strings(&[LIB_FILE]),
                },
                ValidationFailure::SingleLayoutExtraFiles {
                    files: FileSet::Solution,
                    paths: strings(&[LIB_FILE]),
                },
            ],
        );
    }

    #[test]
    fn a_single_output_with_readonly_files_fails() {
        let inputs = Inputs::new();
        let mut output = stdout_single();
        output.readonly_files = strings(&[MAIN_FILE]);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::SingleLayoutReadonlyFiles {
                paths: strings(&[MAIN_FILE]),
            }],
        );
        assert!(messages[0].contains("readonly_files"), "{messages:?}");
    }

    #[test]
    fn multi_readonly_files_must_be_in_the_starter() {
        let inputs = Inputs::new();
        let mut output = test_multi();
        output.readonly_files = strings(&["src/shapes.rs", "src/missing.rs"]);
        let messages = failures_of(
            &inputs,
            &output,
            &[ValidationFailure::ReadonlyFilesNotInStarter {
                paths: strings(&["src/missing.rs"]),
            }],
        );
        assert!(messages[0].contains("src/missing.rs"), "{messages:?}");
    }

    #[test]
    fn multi_needs_ch10_04_to_be_completed() {
        let mut inputs = Inputs::new();
        inputs.module_files_completed = false;
        let messages = failures_of(
            &inputs,
            &test_multi(),
            &[ValidationFailure::MultiLayoutNotAllowed],
        );
        assert!(messages[0].contains("ch10-04"), "{messages:?}");
        assert_eq!(inputs.validate(&stdout_single()), Ok(()));

        inputs.module_files_completed = true;
        assert_eq!(inputs.validate(&test_multi()), Ok(()));
    }

    #[test]
    fn all_failures_are_returned_in_the_order_of_the_items() {
        let mut inputs = Inputs::new();
        inputs.module_files_completed = false;
        let mut output = test_multi();
        output.primary_elements = strings(&["unknown.element"]);
        output.secondary_elements = Vec::new();
        output.dependencies = strings(&["serde"]);
        output.problem_md = String::new();
        output.judge = OutputJudge::Test {
            target: "src/bin/x.rs".into(),
            min_learner_tests: None,
            judge_tests_rs: String::new(),
        };
        let failures = inputs.validate(&output).unwrap_err();
        let items: Vec<u8> = failures.iter().map(ValidationFailure::item).collect();
        assert_eq!(items, [2, 2, 3, 4, 5, 6, 9], "{failures:?}");
    }
}
