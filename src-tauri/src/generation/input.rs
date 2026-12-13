//! 問題生成で AI に渡す入力（spec/exercise-generation/ai-input.md）と、検証に失敗したときの修正の依頼の入力
//! （spec/exercise-generation/output-and-validation.md「検証に失敗した場合」）を組み立てる。
//!
//! - 生成の入力は、指示文 `{app_resources}/prompts/generate.md` の `{{name}}` に、ai-input.md の 2〜8 を埋めたもの
//!   である。1 は指示文そのもので、9（出力形式と検証の条件）は指示文に書いてある。
//! - 入力は、generate ジョブを実行するたびに、そのときの分析ファイルと学習の状態から作る（ADR 0316）。
//! - Tauri の実行時に頼らずに呼べるように、読むもののディレクトリ（[`GenerationSources`]）を引数で受け取る。

use std::collections::BTreeSet;
use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde::Deserialize;
use tauri::{AppHandle, Manager, Runtime};

use super::judge::BuildValidationFailure;
use super::meta::{GenerationSettings, GenerationStatus};
use super::output::OutputError;
use super::validate::ValidationFailure;
use crate::analysis::{Analysis, LoadedAnalysis, read_analysis};
use crate::chat::template::{self, TemplateError};
use crate::chat::{PromptDir, fenced, render_terms};
use crate::content::{ContentDir, ContentError, Element, Language};
use crate::progress::{LessonStatus, Progress};
use crate::records::frontmatter;
use crate::runner::RunnerDir;
use crate::runner::project::{AssemblyError, read_allowed_crates};
use crate::storage::{AppDataDir, StorageError};

/// 問題生成の指示文のファイル名（spec/claude-integration/prompts.md）。
pub const GENERATE_PROMPT: &str = "generate.md";

/// 修正の依頼の指示文のファイル名（spec/claude-integration/prompts.md）。
pub const GENERATE_FIX_PROMPT: &str = "generate-fix.md";

/// 同梱した演習の作成ルール（原本: `documents/spec/content-guidelines/exercise.md`）。
pub const EXERCISE_RULES: &str = "exercise.md";

/// 同梱した実務での書き方の決まり（原本: `documents/spec/content-guidelines/practice.md`）。
pub const PRACTICE_RULES: &str = "practice.md";

/// 同梱した判定方式から来る制約（原本: `documents/spec/curriculum/exercise-constraints.md`）。
pub const EXERCISE_CONSTRAINTS: &str = "exercise-constraints.md";

/// 入力に入れる直近の生成問題の件数の上限（ai-input.md の 5）。
pub const RECENT_GENERATED: usize = 20;

/// ファイルを分ける問題（`multi`）を出せるようになるレッスン（ch10-04 モジュールをファイルに分ける。
/// spec/exercise-generation/output-and-validation.md「検証」の 9）。
pub const MODULE_FILES_LESSON: &str = "ch10-04";

/// 分析ファイルの本文から入力に入れるセクション（ai-input.md の 4）。
const ANALYSIS_SECTIONS: [&str; 3] = ["苦手分野", "全体に共通する傾向", "演習問題生成への推奨"];

/// 難易度 1〜5 の目安（spec/exercise-generation/settings.md「難易度」）。
const DIFFICULTY_GUIDES: [&str; 5] = [
    "主要素を 1 つ使う短い問題。解答は 20 行程度",
    "主要素に既習の要素を 1〜2 個組み合わせる。通常のレッスンの演習と同程度",
    "複数の要素を組み合わせ、境界のケースへの配慮が必要。解答は 50 行程度",
    "型やトレイトの設計を伴う。複数ファイル（multi）にしてもよい",
    "章末復習レッスン以上。設計判断を含む複数ファイルの問題",
];

/// 問題生成の入力に使う文書のディレクトリ（`{app_resources}/generation-rules/`）。
#[derive(Debug, Clone)]
pub struct GenerationRulesDir {
    root: PathBuf,
}

impl GenerationRulesDir {
    /// `root` を、問題生成の入力に使う文書のディレクトリとして使う。
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    /// Tauri の `resource_dir()` の下の `generation-rules/` を使う
    /// （spec/architecture/data-locations.md「アプリ同梱データ（`{app_resources}`）」）。
    pub fn from_app<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Self> {
        Ok(Self::new(
            app.path().resource_dir()?.join("generation-rules"),
        ))
    }

    /// ディレクトリのパス。
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// 文書 `file`（例: [`EXERCISE_RULES`]）の、frontmatter を除いた本文を読む。frontmatter の無い文書は、全体を返す。
    pub fn read_body(&self, file: &str) -> Result<String, GenerationInputError> {
        let text = read_text(&self.root.join(file))?;
        let body = match frontmatter::split(&text) {
            Ok(document) => document.body,
            Err(_) => text.as_str(),
        };
        Ok(body.trim_matches('\n').to_string())
    }
}

/// 入力を作るために読むもの。
#[derive(Debug, Clone, Copy)]
pub struct GenerationSources<'a> {
    /// 同梱した教材（要素マスタ、章とレッスン、訳語の表）。
    pub content: &'a ContentDir,
    /// 指示文。
    pub prompts: &'a PromptDir,
    /// 問題生成の入力に使う文書。
    pub rules: &'a GenerationRulesDir,
    /// 許可クレートの一覧。
    pub runner: &'a RunnerDir,
    /// 学習者データ（進捗、分析ファイル、生成問題）。
    pub data_dir: &'a AppDataDir,
}

/// 入力を組み立てられなかった理由。
#[derive(Debug)]
pub enum GenerationInputError {
    /// 教材を読めなかった。
    Content(ContentError),
    /// 学習者データを読めなかった。
    Storage(StorageError),
    /// 許可クレートの一覧を読めなかった。
    AllowedCrates(AssemblyError),
    /// 指示文か、問題生成の入力に使う文書を読めなかった。
    Read { path: PathBuf, source: io::Error },
    /// 指示文の `{{name}}` を置き換えられなかった。
    Template { file: String, error: TemplateError },
    /// レッスンの `lesson.json` が期待する形でない。
    InvalidLesson { lesson_id: String, reason: String },
}

impl fmt::Display for GenerationInputError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Content(error) => write!(f, "{error}"),
            Self::Storage(error) => write!(f, "{error}"),
            Self::AllowedCrates(error) => write!(f, "{error}"),
            Self::Read { path, source } => write!(f, "{}: {source}", path.display()),
            Self::Template { file, error } => write!(f, "{file}: {error}"),
            Self::InvalidLesson { lesson_id, reason } => {
                write!(f, "レッスン {lesson_id} の lesson.json: {reason}")
            }
        }
    }
}

impl std::error::Error for GenerationInputError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Content(error) => Some(error),
            Self::Storage(error) => Some(error),
            Self::AllowedCrates(error) => Some(error),
            Self::Read { source, .. } => Some(source),
            Self::Template { error, .. } => Some(error),
            Self::InvalidLesson { .. } => None,
        }
    }
}

impl From<ContentError> for GenerationInputError {
    fn from(error: ContentError) -> Self {
        Self::Content(error)
    }
}

impl From<StorageError> for GenerationInputError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl From<AssemblyError> for GenerationInputError {
    fn from(error: AssemblyError) -> Self {
        Self::AllowedCrates(error)
    }
}

/// 学習者の学習の状態のうち、問題生成に使うもの。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LearningState {
    /// 既習の要素の ID（ai-input.md の 3）。完了済みの Rust のレッスンの `primary_elements` に含まれ、要素マスタに
    /// ある要素を、要素マスタの順に並べる。
    pub learned_elements: Vec<String>,
    /// ch10-04（[`MODULE_FILES_LESSON`]）を完了しているか（output-and-validation.md「検証」の 9）。
    pub module_files_completed: bool,
}

/// 進捗 `progress` と同梱した教材から、学習の状態を求める。
///
/// 既習の要素は、`progress.json` で `completed` のレッスンのうち、`chapters.json` の Rust の章にあり、準備中でない
/// レッスンの `primary_elements` から作る。C のレッスン（要素を持たない）の完了は、関わらない（ai-input.md の 3）。
/// 要素マスタに無い要素 ID は入れない。
pub fn learning_state(
    content: &ContentDir,
    progress: &Progress,
) -> Result<LearningState, GenerationInputError> {
    let is_completed = |lesson_id: &str| {
        progress
            .lessons
            .get(lesson_id)
            .is_some_and(|lesson| lesson.status == LessonStatus::Completed)
    };

    let mut primary = BTreeSet::new();
    for chapter in content.list_chapters()?.chapters {
        if chapter.language != Language::Rust {
            continue;
        }
        for lesson in chapter.lessons {
            if lesson.in_preparation || !is_completed(&lesson.id) {
                continue;
            }
            let definition: LessonElements = serde_json::from_value(
                content.lesson_definition(&lesson.id)?,
            )
            .map_err(|error| GenerationInputError::InvalidLesson {
                lesson_id: lesson.id.clone(),
                reason: error.to_string(),
            })?;
            primary.extend(definition.primary_elements);
        }
    }

    let learned_elements = content
        .elements()?
        .into_iter()
        .filter(|element| primary.contains(&element.id))
        .map(|element| element.id)
        .collect();
    Ok(LearningState {
        learned_elements,
        module_files_completed: is_completed(MODULE_FILES_LESSON),
    })
}

/// `lesson.json` のうち、既習の要素に使うもの。
#[derive(Deserialize)]
struct LessonElements {
    #[serde(default)]
    primary_elements: Vec<String>,
}

/// 生成設定 `settings` で問題を生成するときに、AI に渡す入力を組み立てる（ai-input.md）。
pub fn build_generation_input(
    sources: GenerationSources<'_>,
    settings: &GenerationSettings,
) -> Result<String, GenerationInputError> {
    let elements = sources.content.elements()?;
    let state = learning_state(sources.content, &sources.data_dir.read_progress()?)?;

    let settings_text = render_settings(settings, &elements);
    let learned_text = render_learned(&state, &elements);
    let weak_areas = if settings.focus_weak {
        match read_analysis(sources.data_dir)? {
            LoadedAnalysis::Readable(analysis) => {
                render_weak_areas(&analysis, &settings.elements, &elements)
            }
            // 分析ファイルが無いか解析できないときは、オンでも渡さない（ADR 0316）。
            LoadedAnalysis::Missing | LoadedAnalysis::Unreadable(_) => String::new(),
        }
    } else {
        String::new()
    };
    let recent = render_recent(sources.data_dir)?;
    let exercise_rules = sources.rules.read_body(EXERCISE_RULES)?;
    let practice_rules = sources.rules.read_body(PRACTICE_RULES)?;
    let exercise_constraints = sources.rules.read_body(EXERCISE_CONSTRAINTS)?;
    let terms = render_terms(&sources.content.terms()?);
    let allowed_crates = render_allowed_crates(sources.runner)?;

    fill_prompt(
        sources.prompts,
        GENERATE_PROMPT,
        &[
            ("settings", &settings_text),
            ("learned", &learned_text),
            ("weak_areas", &weak_areas),
            ("recent", &recent),
            ("exercise_rules", &exercise_rules),
            ("practice_rules", &practice_rules),
            ("exercise_constraints", &exercise_constraints),
            ("terms", &terms),
            ("allowed_crates", &allowed_crates),
        ],
    )
}

/// 検証で外れた項目 1 つ（output-and-validation.md「検証に失敗した場合」の 4）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ValidationResultItem {
    /// 外れた条件の、検証の項目の番号（output-and-validation.md「検証」の番号）。
    pub item: u8,
    /// 外れた内容の説明（失敗の `Display` の文）。
    pub text: String,
}

impl From<&OutputError> for ValidationResultItem {
    fn from(error: &OutputError) -> Self {
        Self {
            item: 1,
            text: error.to_string(),
        }
    }
}

impl From<&ValidationFailure> for ValidationResultItem {
    fn from(failure: &ValidationFailure) -> Self {
        Self {
            item: failure.item(),
            text: failure.to_string(),
        }
    }
}

impl From<&BuildValidationFailure> for ValidationResultItem {
    fn from(failure: &BuildValidationFailure) -> Self {
        Self {
            item: failure.item(),
            text: failure.to_string(),
        }
    }
}

/// 検証に失敗した出力の修正を依頼するときに、AI に渡す入力を組み立てる（output-and-validation.md
/// 「検証に失敗した場合」）。
///
/// `original_input` は最初の生成で渡した入力（[`build_generation_input`] の結果）、`previous_output` は前回の
/// AI の出力（解析できなかったものも、そのまま渡す）、`failures` は検証で外れた項目である。
pub fn build_fix_input(
    prompts: &PromptDir,
    original_input: &str,
    previous_output: &str,
    failures: &[ValidationResultItem],
) -> Result<String, GenerationInputError> {
    let validation_result = render_validation_result(failures);
    fill_prompt(
        prompts,
        GENERATE_FIX_PROMPT,
        &[
            ("original_input", original_input.trim_end_matches('\n')),
            ("previous_output", previous_output.trim_end_matches('\n')),
            ("validation_result", &validation_result),
        ],
    )
}

fn fill_prompt(
    prompts: &PromptDir,
    file: &str,
    values: &[(&str, &str)],
) -> Result<String, GenerationInputError> {
    let text = read_text(&prompts.root().join(file))?;
    template::fill(&text, values).map_err(|error| GenerationInputError::Template {
        file: file.to_string(),
        error,
    })
}

fn read_text(path: &Path) -> Result<String, GenerationInputError> {
    fs::read_to_string(path).map_err(|source| GenerationInputError::Read {
        path: path.to_path_buf(),
        source,
    })
}

/// 生成設定（ai-input.md の 2）。選択した要素の ID・名前・説明、難易度とその目安、AI へのメッセージ。
fn render_settings(settings: &GenerationSettings, elements: &[Element]) -> String {
    let selected = if settings.elements.is_empty() {
        "なし（「既習の要素」から選んでください）".to_string()
    } else {
        settings
            .elements
            .iter()
            .map(|id| match find_element(elements, id) {
                Some(element) => element_line(element),
                None => format!("- `{id}`"),
            })
            .collect::<Vec<_>>()
            .join("\n")
    };
    let difficulty = match settings
        .difficulty
        .checked_sub(1)
        .and_then(|index| DIFFICULTY_GUIDES.get(index as usize))
    {
        Some(guide) => format!("{}（目安: {guide}）", settings.difficulty),
        None => settings.difficulty.to_string(),
    };
    let message = match settings.message.trim() {
        "" => "なし",
        message => message,
    };
    format!(
        "## 選択した要素\n\n{selected}\n\n## 難易度\n\n{difficulty}\n\n## AI へのメッセージ\n\n{message}"
    )
}

/// 既習の要素の一覧と、ch10-04 を完了しているか（ai-input.md の 3）。
fn render_learned(state: &LearningState, elements: &[Element]) -> String {
    let list = if state.learned_elements.is_empty() {
        "なし".to_string()
    } else {
        state
            .learned_elements
            .iter()
            .filter_map(|id| find_element(elements, id))
            .map(element_line)
            .collect::<Vec<_>>()
            .join("\n")
    };
    let module_files = if state.module_files_completed {
        "完了している"
    } else {
        "完了していない"
    };
    format!("{list}\n\n{MODULE_FILES_LESSON}（モジュールをファイルに分ける）: {module_files}")
}

/// 「苦手分野を中心にする」がオンで、分析ファイルを解析できたときに渡す、分析の項目（ai-input.md の 4）。
/// 見出しを含めた、入力の 1 つのセクションにする。
fn render_weak_areas(analysis: &Analysis, selected: &[String], elements: &[Element]) -> String {
    let mut text = "# 学習者の苦手分野\n\n苦手分野を中心にした問題にします。学習者の分析ファイルから取り出した内容です。"
        .to_string();
    for name in ANALYSIS_SECTIONS {
        let section = frontmatter::section(&analysis.body, name)
            .filter(|section| !section.trim().is_empty())
            .unwrap_or_else(|| "なし".to_string());
        text.push_str(&format!("\n\n## {name}\n\n{section}"));
    }

    text.push_str("\n\n## 選択した要素の習熟レベルと繰り返している躓き\n\n");
    if selected.is_empty() {
        text.push_str("なし");
        return text;
    }
    text.push_str(
        "習熟レベル（level）は 4: 得意 / 3: 安定 / 2: たまに間違える / 1: よく間違える / 0: 未学習 である。\n",
    );
    for id in selected {
        let name = match find_element(elements, id) {
            Some(element) => format!("`{id}`（{}）", element.name),
            None => format!("`{id}`"),
        };
        let state = match analysis.elements.get(id) {
            Some(state) => {
                let patterns = if state.recurring_patterns.is_empty() {
                    "なし".to_string()
                } else {
                    state.recurring_patterns.join(", ")
                };
                format!("level: {}、recurring_patterns: {patterns}", state.level)
            }
            None => "分析ファイルに記録なし（未学習）".to_string(),
        };
        text.push_str(&format!("\n- {name}: {state}"));
    }
    text
}

/// 直近の生成問題のタイトルと概要（ai-input.md の 5）。`ready` の生成問題を、`created_at` の新しい順に
/// [`RECENT_GENERATED`] 件まで選ぶ。
fn render_recent(data_dir: &AppDataDir) -> Result<String, GenerationInputError> {
    let lines: Vec<String> = data_dir
        .list_generated()?
        .into_iter()
        .filter(|problem| problem.meta.status == GenerationStatus::Ready)
        .take(RECENT_GENERATED)
        .map(|problem| {
            let meta = problem.meta;
            let title = meta.title.unwrap_or(meta.generation_id);
            match meta.summary.filter(|summary| !summary.is_empty()) {
                Some(summary) => format!("- {title}: {summary}"),
                None => format!("- {title}"),
            }
        })
        .collect();
    Ok(if lines.is_empty() {
        "なし".to_string()
    } else {
        lines.join("\n")
    })
}

/// 許可クレートの一覧（ai-input.md の 8）。`allowed-crates.toml` の `[dependencies]` の行の形で並べる。
fn render_allowed_crates(runner: &RunnerDir) -> Result<String, GenerationInputError> {
    let crates = read_allowed_crates(runner)?;
    if crates.is_empty() {
        return Ok("なし".to_string());
    }
    let lines = crates
        .iter()
        .map(|(name, spec)| format!("{name} = {spec}"))
        .collect::<Vec<_>>()
        .join("\n");
    Ok(fenced("toml", &lines))
}

/// 検証の結果。外れた項目を、検証の項目の番号を付けて並べる。説明が複数行のときは、2 行目から字下げする。
pub(crate) fn render_validation_result(failures: &[ValidationResultItem]) -> String {
    if failures.is_empty() {
        return "なし".to_string();
    }
    failures
        .iter()
        .map(|failure| {
            let text = failure
                .text
                .trim_end()
                .split('\n')
                .collect::<Vec<_>>()
                .join("\n  ");
            format!("- 検証の {}: {text}", failure.item)
        })
        .collect::<Vec<_>>()
        .join("\n")
}

fn find_element<'a>(elements: &'a [Element], id: &str) -> Option<&'a Element> {
    elements.iter().find(|element| element.id == id)
}

/// 要素 1 件の行。AI が出力に要素 ID を書けるように、ID を付ける。
fn element_line(element: &Element) -> String {
    format!(
        "- `{}`（{}。{}）: {}",
        element.id, element.name, element.chapter, element.description
    )
}

#[cfg(test)]
mod tests;
