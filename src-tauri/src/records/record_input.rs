//! 記録セッションで `claude -p` に標準入力で渡す入力の組み立て（spec/learning-record-and-analysis/ai-jobs.md
//! 「記録セッション」）。
//!
//! 指示文（`{app_resources}/prompts/record.md`）の `{{name}}` に、仕様の入力 2〜7 を埋め込む。
//!
//! - `record_template`: 記録テンプレート（`record.md`）の `{{...}}` に、アプリ管理フィールドの値を埋めたもの。
//! - `lesson_info`: レッスンの情報（言語、問題文、模範解答、テストケース、主要素・副要素と各要素の説明）。
//! - `existing_patterns`: このレッスンの主要素・副要素ごとの、既存の学習記録で使われた pattern ラベル。
//! - `error_candidates`: 試行ログに出たエラーコードごとの、要素マスタの `related_errors` から推定した要素。
//! - `facts`: アプリが計算した事実フィールドの値。
//! - `attempt_log`: 圧縮した試行ログ（[`compress_attempt_log`]。ADR 0110）。
//!
//! レッスンの情報は、レッスンなら教材の `content/lessons/{lesson_id}/` から、生成問題（`gen-{generation_id}`）なら
//! 学習者データの `generated/{generation_id}/` から読む（どちらも同じ形式。[`crate::content::LessonSource`]）。
//!
//! `claude` の呼び出しと、出力の保存は、記録ジョブが行う。

use std::collections::{BTreeMap, BTreeSet};
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Serialize;
use similar::TextDiff;

use super::templates::{RECORD_TEMPLATE, TemplateDir, TemplateReadError};
use super::{AppFields, Record, list_records, quoted};
use crate::attempts::output::truncate_chars;
use crate::attempts::{
    AttemptLog, Event, RunMode, RunResult, RunStatus, SubmitResult, SubmitStatus,
};
use crate::chat::template::{self, TemplateError};
use crate::chat::{PromptDir, fenced};
use crate::content::{
    ContentDir, ContentError, Element, ExerciseJudge, Language, LessonSource, lesson_source,
};
use crate::storage::{AppDataDir, StorageError};

/// 記録セッションの指示文のファイル名（spec/claude-integration/prompts.md）。
pub const RECORD_PROMPT: &str = "record.md";

/// 試行ログの `stderr` を AI に渡すときの、1 イベントあたりの文字数の上限（ai-jobs.md「試行ログの圧縮」）。
pub const STDERR_LIMIT_CHARS: usize = 2_000;

/// `run`・`submit` がこの件数を超えるときは、一部を省く（ai-jobs.md「試行ログの圧縮」）。
pub const RUN_SUBMIT_LIMIT: usize = 30;

/// 件数を超えたときに必ず残す、最初の `run`・`submit` の件数。
const KEEP_FIRST: usize = 5;

/// 件数を超えたときに必ず残す、最後の `run`・`submit` の件数。
const KEEP_LAST: usize = 10;

/// 入力を組み立てられなかった理由。
#[derive(Debug)]
pub enum RecordInputError {
    /// 教材か生成問題を読めなかった（レッスンが無い、準備中である、生成問題が無い、を含む）。
    Content(ContentError),
    /// 指示文のファイルを読めなかった。
    Prompt { path: PathBuf, source: io::Error },
    /// 記録テンプレートを読めなかった。
    Template(TemplateReadError),
    /// `records/` を読めなかった。
    Records(StorageError),
    /// 指示文か記録テンプレートの `{{name}}` を置き換えられなかった。
    Fill { file: String, error: TemplateError },
    /// 記録テンプレートに frontmatter が無い。
    TemplateShape { reason: String },
}

impl fmt::Display for RecordInputError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Content(error) => write!(f, "{error}"),
            Self::Prompt { path, source } => write!(f, "{}: {source}", path.display()),
            Self::Template(error) => write!(f, "{error}"),
            Self::Records(error) => write!(f, "{error}"),
            Self::Fill { file, error } => write!(f, "{file}: {error}"),
            Self::TemplateShape { reason } => write!(f, "{RECORD_TEMPLATE}: {reason}"),
        }
    }
}

impl std::error::Error for RecordInputError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Content(error) => Some(error),
            Self::Prompt { source, .. } => Some(source),
            Self::Template(error) => Some(error),
            Self::Records(error) => Some(error),
            Self::Fill { error, .. } => Some(error),
            Self::TemplateShape { .. } => None,
        }
    }
}

impl From<ContentError> for RecordInputError {
    fn from(error: ContentError) -> Self {
        Self::Content(error)
    }
}

/// レッスンの情報のうち、レッスン（生成問題）のファイルから読むもの（ai-jobs.md「記録セッション」の入力 3）。
/// タイトルと主要素・副要素は、アプリ管理フィールド（[`AppFields`]）から取る。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LessonInfo {
    /// レッスンの言語。生成問題は `Rust`。
    pub language: Language,
    /// 問題文（`exercise/problem.md`）。
    pub problem_md: String,
    /// 模範解答（`exercise/solution/` の全ファイル）。
    pub solution_files: BTreeMap<String, String>,
    /// 判定方式と、テストケース（`cases.json`）か隠しテスト（`judge_tests.rs`）。
    pub judge: ExerciseJudge,
}

impl LessonInfo {
    /// レッスンか生成問題 `source` の情報を読む。
    pub fn read(source: &LessonSource) -> Result<Self, ContentError> {
        let answer = source.exercise_answer()?;
        Ok(Self {
            language: source.language(),
            problem_md: answer.problem_md,
            solution_files: answer.solution_files,
            judge: source.exercise_judge()?,
        })
    }
}

/// 記録セッションで AI に渡す入力（指示文に値を埋めたもの）を組み立てる。
///
/// `log` は終わった試行セッションの試行ログ、`app` はそこから計算したアプリ管理フィールド
/// （[`super::app_fields::compute_app_fields`]）。既存の pattern ラベルは、`records/` の解析できた学習記録から集める。
pub fn build_record_input(
    content: &ContentDir,
    prompts: &PromptDir,
    templates: &TemplateDir,
    data_dir: &AppDataDir,
    log: &AttemptLog,
    app: &AppFields,
) -> Result<String, RecordInputError> {
    let prompt = read_prompt(prompts.root())?;
    let record_template = templates
        .read(RECORD_TEMPLATE)
        .map_err(RecordInputError::Template)?;
    let elements = content.elements()?;
    let lesson = LessonInfo::read(&lesson_source(content, data_dir, &log.lesson_id)?)?;
    let records: Vec<Record> = list_records(data_dir, &elements)
        .map_err(RecordInputError::Records)?
        .records
        .into_iter()
        .map(|listed| listed.record)
        .collect();
    render_record_input(
        &prompt,
        &record_template,
        &lesson,
        &elements,
        &records,
        log,
        app,
    )
}

fn read_prompt(root: &Path) -> Result<String, RecordInputError> {
    let path = root.join(RECORD_PROMPT);
    fs::read_to_string(&path).map_err(|source| RecordInputError::Prompt { path, source })
}

/// 読んだものから、記録セッションの入力を組み立てる（[`build_record_input`] の、ファイルを読まない部分）。
///
/// `prompt` は指示文、`record_template` は記録テンプレート、`elements` は要素マスタ、`records` は解析できた
/// 既存の学習記録（ファイル名の順）。
pub fn render_record_input(
    prompt: &str,
    record_template: &str,
    lesson: &LessonInfo,
    elements: &[Element],
    records: &[Record],
    log: &AttemptLog,
    app: &AppFields,
) -> Result<String, RecordInputError> {
    let filled_template = fill_record_template(record_template, app)?;
    let lesson_info = render_lesson_info(lesson, app, elements);
    let lesson_elements = lesson_element_ids(app);
    let existing_patterns = render_existing_patterns(
        &existing_patterns(records, &lesson_elements),
        &lesson_elements,
        elements,
    );
    let error_candidates = render_error_candidates(&app.error_codes, elements);
    let facts = render_facts(app);
    let attempt_log = fenced(
        "json",
        &serde_json::to_string_pretty(&compress_attempt_log(log))
            .expect("圧縮した試行ログは JSON にできる"),
    );
    template::fill(
        prompt,
        &[
            ("record_template", &filled_template),
            ("lesson_info", &lesson_info),
            ("existing_patterns", &existing_patterns),
            ("error_candidates", &error_candidates),
            ("facts", &facts),
            ("attempt_log", &attempt_log),
        ],
    )
    .map_err(|error| RecordInputError::Fill {
        file: RECORD_PROMPT.to_string(),
        error,
    })
}

// --- 記録テンプレートと事実の値 ---

/// 事実フィールドの値。テンプレートで二重引用符の中に置く文字列と、そのまま置く値（数、真偽値、配列、`null`）。
enum FactValue {
    Text(String),
    Raw(String),
}

/// テンプレートの `{{...}}` に埋める、アプリ管理フィールドの名前と値（テンプレートの順）。
fn fact_values(app: &AppFields) -> Vec<(&'static str, FactValue)> {
    use FactValue::{Raw, Text};
    let list = |values: &[String]| Raw(super::list(values));
    vec![
        ("record_id", Text(app.record_id.clone())),
        ("session_id", Text(app.session_id.clone())),
        ("lesson_id", Text(app.lesson_id.clone())),
        ("kind", Text(app.kind.as_str().to_string())),
        ("title", Text(app.title.clone())),
        (
            "difficulty",
            Raw(app
                .difficulty
                .map_or_else(|| "null".to_string(), |level| level.to_string())),
        ),
        ("primary_elements", list(&app.primary_elements)),
        ("secondary_elements", list(&app.secondary_elements)),
        ("started_at", Text(app.started_at.clone())),
        ("completed_at", Text(app.completed_at.clone())),
        ("active_minutes", Raw(app.active_minutes.to_string())),
        ("run_count", Raw(app.run_count.to_string())),
        ("submit_count", Raw(app.submit_count.to_string())),
        (
            "first_submit_passed",
            Raw(app.first_submit_passed.to_string()),
        ),
        ("error_codes", list(&app.error_codes)),
        ("questions_asked", Raw(app.questions_asked.to_string())),
    ]
}

/// 記録テンプレートの `{{...}}` を、アプリ管理フィールドの値で埋める。
///
/// frontmatter では、テンプレートが二重引用符で囲んだ文字列の値を、YAML の二重引用符の文字列の中身として
/// エスケープして埋める（`title` に `"` や `\` が入っても、読むと同じ値になるように）。本文の `{{title}}` には、
/// タイトルをそのまま埋める。
pub fn fill_record_template(template: &str, app: &AppFields) -> Result<String, RecordInputError> {
    let document = super::frontmatter::split(template)
        .map_err(|reason| RecordInputError::TemplateShape { reason })?;
    let head = &template[..template.len() - document.body.len()];
    let values: Vec<(&str, String)> = fact_values(app)
        .into_iter()
        .map(|(name, value)| {
            let text = match value {
                FactValue::Text(text) => {
                    let quoted = quoted(&text);
                    quoted[1..quoted.len() - 1].to_string()
                }
                FactValue::Raw(raw) => raw,
            };
            (name, text)
        })
        .collect();
    let fill = |text: &str, values: &[(&str, &str)]| {
        template::fill(text, values).map_err(|error| RecordInputError::Fill {
            file: RECORD_TEMPLATE.to_string(),
            error,
        })
    };
    let head_values: Vec<(&str, &str)> = values
        .iter()
        .map(|(name, value)| (*name, value.as_str()))
        .collect();
    let mut filled = fill(head, &head_values)?;
    filled.push_str(&fill(document.body, &[("title", &app.title)])?);
    Ok(filled)
}

/// アプリが計算した事実フィールドの値（入力 7）を、YAML の形で書く。
fn render_facts(app: &AppFields) -> String {
    let lines: Vec<String> = fact_values(app)
        .into_iter()
        .map(|(name, value)| match value {
            FactValue::Text(text) => format!("{name}: {}", quoted(&text)),
            FactValue::Raw(raw) => format!("{name}: {raw}"),
        })
        .collect();
    fenced("yaml", &lines.join("\n"))
}

// --- レッスンの情報 ---

/// このレッスンの主要素と副要素（重複を除き、主要素、副要素の順）。
fn lesson_element_ids(app: &AppFields) -> Vec<&str> {
    let mut ids: Vec<&str> = Vec::new();
    for id in app.primary_elements.iter().chain(&app.secondary_elements) {
        if !ids.contains(&id.as_str()) {
            ids.push(id);
        }
    }
    ids
}

/// 要素 ID と、要素マスタの名前と説明。要素マスタに無い要素 ID は、ID だけを書く。
fn element_line(id: &str, elements: &[Element]) -> String {
    match elements.iter().find(|element| element.id == id) {
        Some(element) => format!("- `{id}`（{}）: {}", element.name, element.description),
        None => format!("- `{id}`"),
    }
}

fn element_lines(ids: &[String], elements: &[Element]) -> String {
    if ids.is_empty() {
        return "なし".to_string();
    }
    ids.iter()
        .map(|id| element_line(id, elements))
        .collect::<Vec<_>>()
        .join("\n")
}

/// レッスンの言語の名前。
fn language_name(language: Language) -> &'static str {
    match language {
        Language::C => "C",
        Language::Rust => "Rust",
    }
}

/// レッスンの情報（入力 3）。
fn render_lesson_info(lesson: &LessonInfo, app: &AppFields, elements: &[Element]) -> String {
    let mut sections = vec![
        format!("## タイトル\n\n{}", app.title),
        format!("## 言語\n\n{}", language_name(lesson.language)),
        format!(
            "## 主要素\n\n{}",
            element_lines(&app.primary_elements, elements)
        ),
        format!(
            "## 副要素\n\n{}",
            element_lines(&app.secondary_elements, elements)
        ),
        format!("## 問題文\n\n{}", fenced("markdown", &lesson.problem_md)),
        format!("## 模範解答\n\n{}", render_files(&lesson.solution_files)),
    ];
    sections.push(render_judge(&lesson.judge));
    sections.join("\n\n")
}

/// テストケース。`stdout` 方式はテストケースごとの標準入力と期待する標準出力、`test` 方式は隠しテストの全文。
fn render_judge(judge: &ExerciseJudge) -> String {
    match judge {
        ExerciseJudge::Stdout { cases } => {
            let mut text = "## テストケース\n\n判定方式は stdout（テストケースごとに標準入力を与え、標準出力を\
                            期待する出力と比べる）。"
                .to_string();
            if cases.is_empty() {
                text.push_str("\n\nなし");
            }
            for case in cases {
                text.push_str(&format!(
                    "\n\n### {}\n\n標準入力:\n\n{}\n\n期待する標準出力:\n\n{}",
                    case.name,
                    fenced("text", &case.stdin),
                    fenced("text", &case.expected_stdout)
                ));
            }
            text
        }
        ExerciseJudge::Test {
            target,
            judge_tests,
            case_labels,
            ..
        } => {
            let mut text = format!(
                "## テストケース\n\n判定方式は test（隠しテストを `{target}` に組み込み、cargo test で\
                 確かめる）。\n\n### 隠しテスト\n\n{}",
                fenced("rust", judge_tests)
            );
            if !case_labels.is_empty() {
                let labels: Vec<String> = case_labels
                    .iter()
                    .map(|(name, label)| format!("- `{name}`: {label}"))
                    .collect();
                text.push_str(&format!(
                    "\n\n### テスト関数の表示名\n\n{}",
                    labels.join("\n")
                ));
            }
            text
        }
    }
}

/// ファイルを、ファイルパスを見出しにして並べる。
fn render_files(files: &BTreeMap<String, String>) -> String {
    if files.is_empty() {
        return "なし".to_string();
    }
    files
        .iter()
        .map(|(path, text)| {
            let language = match Path::new(path).extension().and_then(|ext| ext.to_str()) {
                Some("rs") => "rust",
                Some("c" | "h") => "c",
                Some("toml") => "toml",
                Some("md") => "markdown",
                _ => "",
            };
            format!("### {path}\n\n{}", fenced(language, text))
        })
        .collect::<Vec<_>>()
        .join("\n\n")
}

// --- 既存の pattern ラベル ---

/// `records` の `stumbles` から、`lesson_elements` の要素ごとに、使われた pattern ラベルを集める
/// （spec/learning-record-and-analysis/record-file.md「pattern ラベルの一貫性」）。ラベルは重複を除き、
/// `records` の順（ファイル名の順で、日付の古い順）に最初に出た順に並べる。
pub fn existing_patterns(
    records: &[Record],
    lesson_elements: &[&str],
) -> BTreeMap<String, Vec<String>> {
    let mut patterns: BTreeMap<String, Vec<String>> = BTreeMap::new();
    for stumble in records.iter().flat_map(|record| &record.ai.stumbles) {
        if !lesson_elements.contains(&stumble.element.as_str()) {
            continue;
        }
        let labels = patterns.entry(stumble.element.clone()).or_default();
        if !labels.contains(&stumble.pattern) {
            labels.push(stumble.pattern.clone());
        }
    }
    patterns
}

/// 既存の pattern ラベル（入力 4）。このレッスンの主要素・副要素の順に、要素ごとに書く。
fn render_existing_patterns(
    patterns: &BTreeMap<String, Vec<String>>,
    lesson_elements: &[&str],
    elements: &[Element],
) -> String {
    if lesson_elements.is_empty() {
        return "なし".to_string();
    }
    lesson_elements
        .iter()
        .map(|id| {
            let labels = match patterns.get(*id) {
                Some(labels) if !labels.is_empty() => labels
                    .iter()
                    .map(|label| format!("`{label}`"))
                    .collect::<Vec<_>>()
                    .join(", "),
                _ => "なし".to_string(),
            };
            let name = elements
                .iter()
                .find(|element| element.id == *id)
                .map(|element| format!("（{}）", element.name))
                .unwrap_or_default();
            format!("- `{id}`{name}: {labels}")
        })
        .collect::<Vec<_>>()
        .join("\n")
}

// --- エラーコードからの要素の候補 ---

/// エラーコードごとに、`related_errors` にそのコードを持つ要素（要素マスタの順。廃止した要素を除く）を返す
/// （入力 5）。コードの順は `error_codes` の順。
pub fn error_candidates<'a>(
    error_codes: &[String],
    elements: &'a [Element],
) -> Vec<(String, Vec<&'a Element>)> {
    error_codes
        .iter()
        .map(|code| {
            let candidates = elements
                .iter()
                .filter(|element| !element.deprecated && element.related_errors.contains(code))
                .collect();
            (code.clone(), candidates)
        })
        .collect()
}

fn render_error_candidates(error_codes: &[String], elements: &[Element]) -> String {
    if error_codes.is_empty() {
        return "なし（試行ログにエラーコードが無い）".to_string();
    }
    error_candidates(error_codes, elements)
        .into_iter()
        .map(|(code, candidates)| {
            if candidates.is_empty() {
                return format!("- {code}: 該当する要素なし");
            }
            let lines: Vec<String> = candidates
                .iter()
                .map(|element| format!("  {}", element_line(&element.id, elements)))
                .collect();
            format!("- {code}\n{}", lines.join("\n"))
        })
        .collect::<Vec<_>>()
        .join("\n")
}

// --- 試行ログの圧縮 ---

/// 圧縮した試行ログ（ai-jobs.md「試行ログの圧縮」、ADR 0110）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CompressedLog {
    pub session_id: String,
    pub lesson_id: String,
    pub started_at: String,
    pub passed_at: Option<String>,
    /// 試行ログの `run`・`submit` の件数（省いたものを含む）。
    pub run_submit_events: usize,
    /// 省いた `run`・`submit` の件数。
    pub omitted_run_submit_events: usize,
    pub events: Vec<CompressedEvent>,
}

/// 圧縮した試行ログのイベント。`chat` は省かない。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(tag = "type", rename_all = "snake_case")]
pub enum CompressedEvent {
    Chat {
        at: String,
        context: String,
        question: String,
    },
    Run {
        /// 試行ログの中で何件目の `run`・`submit` か（1 から数える）。
        attempt: usize,
        at: String,
        mode: RunMode,
        #[serde(flatten)]
        code: Code,
        result: CompressedRunResult,
    },
    Submit {
        /// 試行ログの中で何件目の `run`・`submit` か（1 から数える）。
        attempt: usize,
        at: String,
        #[serde(flatten)]
        code: Code,
        result: CompressedSubmitResult,
    },
}

/// `run`・`submit` のコード。全文か、直前に残したスナップショットからの unified diff。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum Code {
    Files(BTreeMap<String, String>),
    DiffFromPrevious(String),
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CompressedRunResult {
    pub status: RunStatus,
    pub error_codes: Vec<String>,
    pub stdout: String,
    pub stderr: String,
    /// `stderr` を [`STDERR_LIMIT_CHARS`] 文字で切り詰めたか。切り詰めていないときは書かない。
    #[serde(skip_serializing_if = "is_false")]
    pub stderr_truncated: bool,
    pub exit_code: Option<i32>,
    pub stdin: String,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct CompressedSubmitResult {
    pub status: SubmitStatus,
    pub error_codes: Vec<String>,
    pub passed: u32,
    pub total: u32,
    pub failed_cases: Vec<String>,
    pub stderr: String,
    /// `stderr` を [`STDERR_LIMIT_CHARS`] 文字で切り詰めたか。切り詰めていないときは書かない。
    #[serde(skip_serializing_if = "is_false")]
    pub stderr_truncated: bool,
}

fn is_false(value: &bool) -> bool {
    !*value
}

/// `run`・`submit` のイベントの、比べるための部分。
struct Attempt {
    /// 結果の `status`（`run` と `submit` で同じ書き方のものは、同じ状態とみなす）。
    status: &'static str,
    is_submit: bool,
}

fn attempt_of(event: &Event) -> Option<Attempt> {
    match event {
        Event::Chat(_) => None,
        Event::Run(run) => Some(Attempt {
            status: run_status_name(run.result.status),
            is_submit: false,
        }),
        Event::Submit(submit) => Some(Attempt {
            status: submit_status_name(submit.result.status),
            is_submit: true,
        }),
    }
}

fn run_status_name(status: RunStatus) -> &'static str {
    match status {
        RunStatus::Success => "success",
        RunStatus::CompileError => "compile_error",
        RunStatus::RuntimeError => "runtime_error",
        RunStatus::Timeout => "timeout",
        RunStatus::Stopped => "stopped",
    }
}

fn submit_status_name(status: SubmitStatus) -> &'static str {
    match status {
        SubmitStatus::CompileError => "compile_error",
        SubmitStatus::Wrong => "wrong",
        SubmitStatus::Passed => "passed",
    }
}

/// 残す `run`・`submit` を決める（`attempts` は試行ログの順の `run`・`submit`）。
///
/// [`RUN_SUBMIT_LIMIT`] 件以下なら、すべて残す。超えるときは、最初の [`KEEP_FIRST`] 件、最後の [`KEEP_LAST`] 件、
/// 結果の `status` が直前の `run`・`submit`（省くものを含めて、試行ログの中で直前のもの）から変わったものを残し、
/// ほかは省く。最後の提出は、全文を渡すために、ほかの決まりに当たらなくても残す（ADR 0302）。
fn kept_attempts(attempts: &[Attempt]) -> Vec<bool> {
    let count = attempts.len();
    if count <= RUN_SUBMIT_LIMIT {
        return vec![true; count];
    }
    let last_submit = attempts.iter().rposition(|attempt| attempt.is_submit);
    (0..count)
        .map(|index| {
            index < KEEP_FIRST
                || index >= count - KEEP_LAST
                || (index > 0 && attempts[index].status != attempts[index - 1].status)
                || Some(index) == last_submit
        })
        .collect()
}

/// 試行ログを、記録セッションに渡す形に圧縮する（ai-jobs.md「試行ログの圧縮」、ADR 0110）。
///
/// - 最初の `run`・`submit` と、最後の提出のコードは全文（`files`）にする。ほかの残した `run`・`submit` のコードは、
///   残したもののうち直前のもののスナップショットとの unified diff（`diff_from_previous`）にする。
/// - `stderr` は 1 イベントあたり [`STDERR_LIMIT_CHARS`] 文字で切り詰める。
/// - `run`・`submit` が [`RUN_SUBMIT_LIMIT`] 件を超えるときは、一部を省く（[`kept_attempts`]）。`chat` は省かない。
pub fn compress_attempt_log(log: &AttemptLog) -> CompressedLog {
    let attempts: Vec<Attempt> = log.events.iter().filter_map(attempt_of).collect();
    let kept = kept_attempts(&attempts);
    let last_submit = attempts.iter().rposition(|attempt| attempt.is_submit);

    let mut events = Vec::new();
    let mut index = 0;
    let mut previous: Option<&BTreeMap<String, String>> = None;
    for event in &log.events {
        let (files, at) = match event {
            Event::Chat(chat) => {
                events.push(CompressedEvent::Chat {
                    at: chat.at.clone(),
                    context: chat.context.clone(),
                    question: chat.question.clone(),
                });
                continue;
            }
            Event::Run(run) => (&run.files, &run.at),
            Event::Submit(submit) => (&submit.files, &submit.at),
        };
        let position = index;
        index += 1;
        if !kept[position] {
            continue;
        }
        let code = match previous {
            Some(before) if Some(position) != last_submit => {
                Code::DiffFromPrevious(files_diff(before, files))
            }
            _ => Code::Files(files.clone()),
        };
        previous = Some(files);
        let attempt = position + 1;
        events.push(match event {
            Event::Run(run) => CompressedEvent::Run {
                attempt,
                at: at.clone(),
                mode: run.mode,
                code,
                result: compress_run_result(&run.result),
            },
            Event::Submit(submit) => CompressedEvent::Submit {
                attempt,
                at: at.clone(),
                code,
                result: compress_submit_result(&submit.result),
            },
            Event::Chat(_) => unreachable!("chat は上で扱った"),
        });
    }

    CompressedLog {
        session_id: log.session_id.clone(),
        lesson_id: log.lesson_id.clone(),
        started_at: log.started_at.clone(),
        passed_at: log.passed_at.clone(),
        run_submit_events: attempts.len(),
        omitted_run_submit_events: kept.iter().filter(|keep| !**keep).count(),
        events,
    }
}

/// `stderr` を [`STDERR_LIMIT_CHARS`] 文字で切り詰める。切り詰めたかどうかも返す。
fn truncate_stderr(stderr: &str) -> (String, bool) {
    let truncated = truncate_chars(stderr.to_string(), STDERR_LIMIT_CHARS);
    let was_truncated = truncated.len() < stderr.len();
    (truncated, was_truncated)
}

fn compress_run_result(result: &RunResult) -> CompressedRunResult {
    let (stderr, stderr_truncated) = truncate_stderr(&result.stderr);
    CompressedRunResult {
        status: result.status,
        error_codes: result.error_codes.clone(),
        stdout: result.stdout.clone(),
        stderr,
        stderr_truncated,
        exit_code: result.exit_code,
        stdin: result.stdin.clone(),
    }
}

fn compress_submit_result(result: &SubmitResult) -> CompressedSubmitResult {
    let (stderr, stderr_truncated) = truncate_stderr(&result.stderr);
    CompressedSubmitResult {
        status: result.status,
        error_codes: result.error_codes.clone(),
        passed: result.passed,
        total: result.total,
        failed_cases: result.failed_cases.clone(),
        stderr,
        stderr_truncated,
    }
}

/// `before` から `after` への、ファイルごとの unified diff をつなげたもの（ファイルパスの順）。見出しは
/// `--- a/{パス}`・`+++ b/{パス}` で、増えたファイルの前と、消えたファイルの後は `/dev/null` にする。
/// 変わらないファイルは書かない。どのファイルも変わらないときは、空の文字列。
pub fn files_diff(before: &BTreeMap<String, String>, after: &BTreeMap<String, String>) -> String {
    let paths: BTreeSet<&String> = before.keys().chain(after.keys()).collect();
    let mut diff = String::new();
    for path in paths {
        let old = before.get(path);
        let new = after.get(path);
        if old == new {
            continue;
        }
        let old_name = old.map_or_else(|| "/dev/null".to_string(), |_| format!("a/{path}"));
        let new_name = new.map_or_else(|| "/dev/null".to_string(), |_| format!("b/{path}"));
        let text_diff = TextDiff::from_lines(
            old.map_or("", String::as_str),
            new.map_or("", String::as_str),
        );
        diff.push_str(
            &text_diff
                .unified_diff()
                .header(&old_name, &new_name)
                .to_string(),
        );
    }
    diff
}

#[cfg(test)]
mod tests;
