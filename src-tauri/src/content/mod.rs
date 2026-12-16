//! アプリ同梱の教材（`{app_resources}/content/`）の読み込み（spec/architecture/commands/content.md）。
//!
//! 教材のディレクトリは [`ContentDir::new`] に渡す。アプリでは [`ContentDir::from_app`] で
//! Tauri の `resource_dir()` の下の `content/` にし、テストでは一時ディレクトリに作った教材を渡す。
//! 教材の内容の検査は、教材チェックツールが行う。ここでは、読めないファイルを失敗として返すだけにする。
//!
//! 生成問題（レッスン ID `gen-{generation_id}`。spec/exercise-generation/storage.md）は教材に無く、学習者データの
//! `generated/{generation_id}/` にある。[`ContentDir`] のメソッドは、生成問題を無いレッスンと同じに扱う
//! （レッスン一覧・学習順・推奨レッスンに入れない）。生成問題を開くときは、[`get_generated_lesson`] と
//! [`ready_generated_meta`] で読む。
//!
//! レッスン検索の索引と検索の処理は、[`search`] にある。

pub mod search;

use std::collections::BTreeMap;
use std::fmt;
use std::fs;
use std::io;
use std::num::NonZeroU32;
use std::path::{Path, PathBuf};

use serde::{Deserialize, Serialize};
use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime};

use crate::commands::error::{CommandError, ErrorCode};
use crate::generation::id::LESSON_ID_PREFIX as GENERATED_PREFIX;
use crate::generation::{GenerationMeta, GenerationStatus, generation_id_of};
use crate::runner::judge::{StdoutCase, parse_cases};
use crate::storage::{AppDataDir, StorageError};

/// 教材のディレクトリ。
#[derive(Debug, Clone)]
pub struct ContentDir {
    root: PathBuf,
}

/// `list_chapters` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ChapterList {
    pub chapters: Vec<Chapter>,
}

/// 章（とレッスン）が教えるプログラミング言語（spec/content-format/chapters-json.md）。
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Language {
    C,
    /// `chapters.json` で `language` を省略した章は、`Rust` として扱う。
    #[default]
    Rust,
}

/// 章。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Chapter {
    pub id: String,
    pub title: String,
    pub description: String,
    pub language: Language,
    /// 同じ言語の章の中での位置（最初の章を 1 とする）。
    pub number: u32,
    pub lessons: Vec<LessonSummary>,
}

/// 章の中のレッスン 1 件。準備中のレッスンは `lesson.json` が無いので、`in_preparation` 以外の項目が `None` になる。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct LessonSummary {
    pub id: String,
    pub kind: Option<String>,
    pub title: Option<String>,
    pub summary: Option<String>,
    pub estimated_minutes: Option<u64>,
    pub in_preparation: bool,
}

/// `get_lesson` の戻り値。
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct LessonDetail {
    /// `lesson.json` の内容。
    pub lesson: Value,
    /// レッスンの言語（属する章の言語）。生成問題では `Rust`。
    pub language: Language,
    /// レッスンが属する章の番号（`list_chapters` の `chapters[].number`）。生成問題では `None`。
    pub chapter_number: Option<u32>,
    /// `script.json` の内容。動画の無いレッスン（章末復習レッスン・生成問題）では `None`。
    pub script: Option<Value>,
    /// 音声のディレクトリの絶対パス。動画の無いレッスンでは `None`。
    pub voice_dir: Option<String>,
    /// 演習の内容。演習の無いレッスンでは `None`。
    pub exercise: Option<Exercise>,
}

/// 演習の内容。判定に使うファイル（`cases.json`・`judge_tests.rs`）と `solution/` は含めない。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Exercise {
    pub problem_md: String,
    pub explanation_md: String,
    /// 初期コード。キーは cargo パッケージのルートからの相対パス（`/` 区切り）。
    pub starter_files: BTreeMap<String, String>,
}

/// 演習の判定方式と、判定に使うもの（[`ContentDir::exercise_judge`]）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ExerciseJudge {
    /// `stdout` 方式。
    Stdout {
        /// `cases.json` のテストケース。
        cases: Vec<StdoutCase>,
    },
    /// `test` 方式。
    Test {
        /// `exercise.judge.target`。隠しテストを組み込むファイル（`src/main.rs` か `src/lib.rs`）。
        target: String,
        /// `judge_tests.rs` の内容。
        judge_tests: String,
        /// `exercise.case_labels`。テスト関数名から表示名への対応。
        case_labels: BTreeMap<String, String>,
        /// `exercise.judge.min_learner_tests`。無いときは、学習者が書いたテストを判定に含めない。
        min_learner_tests: Option<NonZeroU32>,
    },
}

/// 学習順の中の 1 レッスン（[`ContentDir::learning_order`]）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LessonPosition {
    /// レッスンが属する章の ID。
    pub chapter_id: String,
    pub lesson_id: String,
}

/// 演習の問題文・解説・模範解答（[`ContentDir::exercise_answer`]）。質疑応答の解説表示中の入力に使う。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ExerciseAnswer {
    pub problem_md: String,
    pub explanation_md: String,
    /// 模範解答（`exercise/solution/` の全ファイル）。キーは cargo パッケージのルートからの相対パス（`/` 区切り）。
    pub solution_files: BTreeMap<String, String>,
}

/// 要素マスタ（`elements.json`）の 1 件（spec/content-format/elements-json.md）。
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Element {
    pub id: String,
    /// 学習順で最初にその要素を主要素とするレッスンが属する章の ID。
    pub chapter: String,
    pub name: String,
    pub description: String,
    /// その要素の誤解で発生しやすいコンパイルエラーコード。書かれていないときは空。
    #[serde(default)]
    pub related_errors: Vec<String>,
    #[serde(default)]
    pub deprecated: bool,
}

/// 訳語の表（`terms.json`）の 1 件（spec/content-format/terms-json.md）。
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct Term {
    /// 教材で使う語。
    pub term: String,
    /// その語が指すコードの書き方。
    #[serde(default)]
    pub code: Option<String>,
    /// 使わない語。
    #[serde(default)]
    pub avoid: Vec<String>,
    /// 使い方の補足。
    #[serde(default)]
    pub note: Option<String>,
}

/// `lesson.json` の `exercise` のうち、判定に使うもの。
#[derive(Deserialize)]
struct RawExerciseJudge {
    judge: RawJudge,
    #[serde(default)]
    case_labels: BTreeMap<String, String>,
}

/// `lesson.json` の `exercise.judge`。
#[derive(Deserialize)]
#[serde(tag = "mode", rename_all = "snake_case")]
enum RawJudge {
    /// `target` は `src/main.rs` 固定なので、読まない。
    Stdout {},
    Test {
        target: String,
        #[serde(default)]
        min_learner_tests: Option<NonZeroU32>,
    },
}

/// 教材を読めなかった理由。コマンドでは `CommandError` に変えて返す（`?` で変わる）。
#[derive(Debug)]
pub enum ContentError {
    /// レッスンが無い、または準備中である。
    LessonNotFound { lesson_id: String },
    /// ファイルやディレクトリを読めなかった。
    Io { path: PathBuf, source: io::Error },
    /// JSON として読めない、または期待する形でない。教材の誤りなので、`internal` になる。
    Invalid { path: PathBuf, reason: String },
    /// 生成問題の `meta.json` を読めなかった（読み込みの権限が無いなど）。
    Storage(StorageError),
}

impl From<StorageError> for ContentError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl fmt::Display for ContentError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::LessonNotFound { lesson_id } => write!(f, "レッスン {lesson_id} が無い"),
            Self::Io { path, source } => write!(f, "{}: {source}", path.display()),
            Self::Invalid { path, reason } => write!(f, "{}: {reason}", path.display()),
            Self::Storage(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for ContentError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Io { source, .. } => Some(source),
            Self::Storage(error) => Some(error),
            Self::LessonNotFound { .. } | Self::Invalid { .. } => None,
        }
    }
}

impl From<ContentError> for CommandError {
    fn from(error: ContentError) -> Self {
        // 学習者データの読み込みの失敗は、ほかのコマンドと同じエラーにする。
        if let ContentError::Storage(error) = error {
            return error.into();
        }
        let (code, message) = match &error {
            ContentError::LessonNotFound { .. } => {
                (ErrorCode::NotFound, "レッスンが見つかりません。")
            }
            ContentError::Io { .. } => (ErrorCode::IoError, "教材の読み込みに失敗しました。"),
            ContentError::Invalid { .. } => (ErrorCode::Internal, "想定外のエラーが起きました。"),
            ContentError::Storage(_) => unreachable!("上で返した"),
        };
        CommandError {
            code,
            message: message.into(),
            detail: Some(error.to_string()),
        }
    }
}

/// `chapters.json` の 1 章。
#[derive(Deserialize)]
struct RawChapter {
    id: String,
    title: String,
    description: String,
    /// 省略したときは `rust`。`"c"`・`"rust"` 以外は、読めない教材として扱う。
    #[serde(default)]
    language: Language,
    /// 同じ言語の章の中での位置。`chapters.json` には無く、読み込むときに決める。
    #[serde(skip)]
    number: u32,
    lessons: Vec<String>,
}

impl ContentDir {
    /// `root` を教材のディレクトリ（`content/`）として使う。
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    /// Tauri の `resource_dir()` の下の `content/` を教材のディレクトリとして使う。
    pub fn from_app<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Self> {
        Ok(Self::new(app.path().resource_dir()?.join("content")))
    }

    /// 教材のディレクトリのパス。
    pub fn root(&self) -> &Path {
        &self.root
    }

    fn lesson_dir(&self, lesson_id: &str) -> PathBuf {
        self.root.join("lessons").join(lesson_id)
    }

    /// 章とレッスンの並びを読む。
    pub fn list_chapters(&self) -> Result<ChapterList, ContentError> {
        let chapters = self
            .read_chapters_json()?
            .into_iter()
            .map(|raw| {
                let lessons = raw
                    .lessons
                    .iter()
                    .map(|lesson_id| self.lesson_summary(lesson_id))
                    .collect::<Result<_, _>>()?;
                Ok(Chapter {
                    id: raw.id,
                    title: raw.title,
                    description: raw.description,
                    language: raw.language,
                    number: raw.number,
                    lessons,
                })
            })
            .collect::<Result<_, ContentError>>()?;
        Ok(ChapterList { chapters })
    }

    /// レッスンの `kind`（`lesson`・`video_only`・`chapter_review` など）を返す。
    /// レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn lesson_kind(&self, lesson_id: &str) -> Result<String, ContentError> {
        read_lesson_kind(&self.existing_lesson_dir(lesson_id)?)
    }

    /// 学習順（spec/content-format/chapters-json.md）に並べた全レッスン。準備中のレッスンも含む。
    pub fn learning_order(&self) -> Result<Vec<LessonPosition>, ContentError> {
        Ok(self
            .read_chapters_json()?
            .into_iter()
            .flat_map(|chapter| {
                let chapter_id = chapter.id;
                chapter
                    .lessons
                    .into_iter()
                    .map(move |lesson_id| LessonPosition {
                        chapter_id: chapter_id.clone(),
                        lesson_id,
                    })
            })
            .collect())
    }

    /// レッスンが準備中でない（レッスンのディレクトリがある）かどうか。`chapters.json` にあるかどうかは見ない。
    pub fn is_prepared(&self, lesson_id: &str) -> bool {
        !lesson_id.starts_with(GENERATED_PREFIX) && self.lesson_dir(lesson_id).is_dir()
    }

    /// `lesson.json` の内容を読む。レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn lesson_definition(&self, lesson_id: &str) -> Result<Value, ContentError> {
        read_json(&self.existing_lesson_dir(lesson_id)?.join("lesson.json"))
    }

    /// 動画の台本（`video/script.json`）の内容を読む。レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn script(&self, lesson_id: &str) -> Result<Value, ContentError> {
        read_json(
            &self
                .existing_lesson_dir(lesson_id)?
                .join("video")
                .join("script.json"),
        )
    }

    /// 演習の問題文・解説・模範解答を読む。レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn exercise_answer(&self, lesson_id: &str) -> Result<ExerciseAnswer, ContentError> {
        self.lesson_source(lesson_id)?.exercise_answer()
    }

    /// 教材のレッスン `lesson_id` を読む先（[`LessonSource`]）。レッスンが無いときの扱いは `get_lesson` と同じで、
    /// 生成問題（`gen-` で始まる ID）も `LessonNotFound` にする。生成問題も読むときは [`lesson_source`] を使う。
    pub fn lesson_source(&self, lesson_id: &str) -> Result<LessonSource, ContentError> {
        let dir = self.existing_lesson_dir(lesson_id)?;
        Ok(LessonSource {
            lesson_id: lesson_id.to_string(),
            dir,
            language: self.lesson_language(lesson_id)?,
        })
    }

    /// 要素マスタ（`elements.json`）を読む。
    pub fn elements(&self) -> Result<Vec<Element>, ContentError> {
        let path = self.root.join("elements.json");
        let value = read_json(&path)?;
        serde_json::from_value(value).map_err(|error| ContentError::Invalid {
            path,
            reason: error.to_string(),
        })
    }

    /// 訳語の表（`terms.json`）を読む。
    pub fn terms(&self) -> Result<Vec<Term>, ContentError> {
        let path = self.root.join("terms.json");
        let value = read_json(&path)?;
        serde_json::from_value(value).map_err(|error| ContentError::Invalid {
            path,
            reason: error.to_string(),
        })
    }

    /// `chapters.json` にあり、準備中でないレッスンのディレクトリ。それ以外は `LessonNotFound` にする。
    fn existing_lesson_dir(&self, lesson_id: &str) -> Result<PathBuf, ContentError> {
        // ID を `chapters.json` の中から探すので、パスの区切りや `..` を含む ID でディレクトリの外を読むことは無い。
        if lesson_id.starts_with(GENERATED_PREFIX) || !self.is_listed(lesson_id)? {
            return Err(ContentError::LessonNotFound {
                lesson_id: lesson_id.to_string(),
            });
        }
        let dir = self.lesson_dir(lesson_id);
        if !dir.is_dir() {
            return Err(ContentError::LessonNotFound {
                lesson_id: lesson_id.to_string(),
            });
        }
        Ok(dir)
    }

    /// レッスンの言語（属する章の `language`。spec/content-format/chapters-json.md）を返す。
    /// レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn lesson_language(&self, lesson_id: &str) -> Result<Language, ContentError> {
        self.existing_lesson_dir(lesson_id)?;
        self.read_chapters_json()?
            .into_iter()
            .find(|chapter| chapter.lessons.iter().any(|id| id == lesson_id))
            .map(|chapter| chapter.language)
            .ok_or_else(|| ContentError::LessonNotFound {
                lesson_id: lesson_id.to_string(),
            })
    }

    /// 演習が使う許可クレートの名前（`lesson.json` の `exercise.dependencies`）を読む。書かれていないときは空。
    /// レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn exercise_dependencies(&self, lesson_id: &str) -> Result<Vec<String>, ContentError> {
        self.lesson_source(lesson_id)?.exercise_dependencies()
    }

    /// 演習の判定方式と、判定に使うもの（`lesson.json` の `exercise.judge`・`exercise.case_labels` と、
    /// `exercise/cases.json`・`exercise/judge_tests.rs`）を読む（spec/content-format/lesson-json.md、
    /// spec/content-format/exercise.md「判定方式」）。レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn exercise_judge(&self, lesson_id: &str) -> Result<ExerciseJudge, ContentError> {
        self.lesson_source(lesson_id)?.exercise_judge()
    }

    /// 演習の初期コード（`exercise/starter/` の全ファイル）を読む。キーは cargo パッケージのルートからの相対パス
    /// （`/` 区切り）。演習の無いレッスン（動画のみのレッスン）では `None`。
    /// レッスンが無いときの扱いは `get_lesson` と同じ。
    pub fn starter_files(
        &self,
        lesson_id: &str,
    ) -> Result<Option<BTreeMap<String, String>>, ContentError> {
        self.lesson_source(lesson_id)?.starter_files()
    }

    /// レッスンの定義・台本・音声のディレクトリ・演習の内容を読む。
    /// 準備中のレッスン、`chapters.json` に無いレッスン、生成問題（`gen-` で始まる ID）は `LessonNotFound` にする。
    /// 生成問題は [`get_generated_lesson`] で読む。
    pub fn get_lesson(&self, lesson_id: &str) -> Result<LessonDetail, ContentError> {
        let not_found = || ContentError::LessonNotFound {
            lesson_id: lesson_id.to_string(),
        };
        // ID を `chapters.json` の中から探すので、パスの区切りや `..` を含む ID でディレクトリの外を読むことは無い。
        if lesson_id.starts_with(GENERATED_PREFIX) {
            return Err(not_found());
        }
        let (language, chapter_number) = self
            .read_chapters_json()?
            .into_iter()
            .find(|chapter| chapter.lessons.iter().any(|id| id == lesson_id))
            .map(|chapter| (chapter.language, chapter.number))
            .ok_or_else(not_found)?;
        let dir = self.lesson_dir(lesson_id);
        if !dir.is_dir() {
            return Err(not_found());
        }

        let lesson = read_json(&dir.join("lesson.json"))?;
        let kind = lesson.get("kind").and_then(Value::as_str).unwrap_or("");

        let has_video = kind != "chapter_review";
        let has_exercise = has_exercise(kind);

        let script = if has_video {
            Some(read_json(&dir.join("video").join("script.json"))?)
        } else {
            None
        };
        let voice_dir = has_video.then(|| {
            dir.join("video")
                .join("voice")
                .to_string_lossy()
                .into_owned()
        });
        let exercise = if has_exercise {
            Some(read_exercise(&dir.join("exercise"))?)
        } else {
            None
        };

        Ok(LessonDetail {
            lesson,
            language,
            chapter_number: Some(chapter_number),
            script,
            voice_dir,
            exercise,
        })
    }

    fn read_chapters_json(&self) -> Result<Vec<RawChapter>, ContentError> {
        let path = self.root.join("chapters.json");
        let value = read_json(&path)?;
        let mut chapters: Vec<RawChapter> =
            serde_json::from_value(value).map_err(|error| ContentError::Invalid {
                path,
                reason: error.to_string(),
            })?;
        let (mut c_count, mut rust_count) = (0, 0);
        for chapter in &mut chapters {
            let count = match chapter.language {
                Language::C => &mut c_count,
                Language::Rust => &mut rust_count,
            };
            *count += 1;
            chapter.number = *count;
        }
        Ok(chapters)
    }

    fn is_listed(&self, lesson_id: &str) -> Result<bool, ContentError> {
        Ok(self
            .read_chapters_json()?
            .iter()
            .any(|chapter| chapter.lessons.iter().any(|id| id == lesson_id)))
    }

    fn lesson_summary(&self, lesson_id: &str) -> Result<LessonSummary, ContentError> {
        let dir = self.lesson_dir(lesson_id);
        if !dir.is_dir() {
            return Ok(LessonSummary {
                id: lesson_id.to_string(),
                kind: None,
                title: None,
                summary: None,
                estimated_minutes: None,
                in_preparation: true,
            });
        }
        let path = dir.join("lesson.json");
        let lesson = read_json(&path)?;
        let text = |key: &str| lesson.get(key).and_then(Value::as_str).map(str::to_string);
        let field = |name: &str, value: Option<String>| {
            value.ok_or_else(|| ContentError::Invalid {
                path: path.clone(),
                reason: format!("{name} が文字列でない"),
            })
        };
        Ok(LessonSummary {
            id: lesson_id.to_string(),
            kind: Some(field("kind", text("kind"))?),
            title: Some(field("title", text("title"))?),
            summary: text("summary"),
            estimated_minutes: lesson.get("estimated_minutes").and_then(Value::as_u64),
            in_preparation: false,
        })
    }
}

/// `kind`（`lesson.json` の `kind`）のレッスンに演習があるかどうか。演習が無いのは、動画のみのレッスンだけ。
pub fn has_exercise(kind: &str) -> bool {
    kind != "video_only"
}

/// レッスン ID が、生成問題のもの（`gen-` で始まる）かどうか。`gen-` の後ろが `generation_id` の形でないものも含む
/// （開こうとすると、無い生成問題と同じに `LessonNotFound` になる）。
pub fn is_generated_lesson_id(lesson_id: &str) -> bool {
    lesson_id.starts_with(GENERATED_PREFIX)
}

/// 生成問題 `lesson_id`（`gen-{generation_id}`）の `meta.json` を読む。開ける生成問題（`status` が `ready`）のとき
/// だけ返す。`generating`・`failed` の生成問題、無い生成問題、`meta.json` を読み込めない生成問題、`gen-` の後ろが
/// `generation_id` の形でない ID は `LessonNotFound` にする（spec/architecture/commands/content.md「get_lesson」、
/// spec/exercise-generation/storage.md）。`meta.json` をファイルとして読めない（読み込みの権限が無いなど）ときは
/// `Storage`。
pub fn ready_generated_meta(
    data_dir: &AppDataDir,
    lesson_id: &str,
) -> Result<GenerationMeta, ContentError> {
    ready_generated(data_dir, lesson_id).map(|(_, meta)| meta)
}

/// 生成問題 `lesson_id`（`gen-{generation_id}`）を表示するのに要るもの（`get_lesson` の戻り値）を読む。
/// `lesson` は `generated/{generation_id}/lesson.json`、演習の内容は `exercise/` から読む。言語は Rust で、章の番号・
/// 台本・音声のディレクトリは無い。開けない生成問題の扱いは [`ready_generated_meta`] と同じ。
pub fn get_generated_lesson(
    data_dir: &AppDataDir,
    lesson_id: &str,
) -> Result<LessonDetail, ContentError> {
    let (generation_id, _) = ready_generated(data_dir, lesson_id)?;
    let dir = data_dir.generated_problem_path(generation_id)?;
    Ok(LessonDetail {
        lesson: read_json(&dir.join("lesson.json"))?,
        language: Language::Rust,
        chapter_number: None,
        script: None,
        voice_dir: None,
        exercise: Some(read_exercise(&dir.join("exercise"))?),
    })
}

/// レッスン `lesson_id` を読む先（[`LessonSource`]）。生成問題（`gen-{generation_id}`）は学習者データの
/// `generated/{generation_id}/` で、開けない生成問題の扱いは [`ready_generated_meta`] と同じ。それ以外は教材の
/// レッスンで、無いときの扱いは `get_lesson` と同じ（[`ContentDir::lesson_source`]）。
pub fn lesson_source(
    content: &ContentDir,
    data_dir: &AppDataDir,
    lesson_id: &str,
) -> Result<LessonSource, ContentError> {
    if !is_generated_lesson_id(lesson_id) {
        return content.lesson_source(lesson_id);
    }
    let (generation_id, _) = ready_generated(data_dir, lesson_id)?;
    Ok(LessonSource {
        lesson_id: lesson_id.to_string(),
        dir: data_dir.generated_problem_path(generation_id)?,
        // 生成問題は Rust の演習である（spec/exercise-generation/storage.md）。
        language: Language::Rust,
    })
}

/// レッスン（教材の `content/lessons/{lesson_id}/`）か生成問題（学習者データの `generated/{generation_id}/`）の、
/// `lesson.json` と `exercise/` を読む先。どちらも同じ形式なので、実行・提出・下書き・質疑応答は、これを通して
/// レッスンと生成問題を同じに読む。作るのは [`lesson_source`] と [`ContentDir::lesson_source`]。
#[derive(Debug, Clone)]
pub struct LessonSource {
    lesson_id: String,
    dir: PathBuf,
    language: Language,
}

impl LessonSource {
    /// レッスン ID（生成問題は `gen-{generation_id}`）。
    pub fn lesson_id(&self) -> &str {
        &self.lesson_id
    }

    /// レッスンの言語。生成問題は Rust。
    pub fn language(&self) -> Language {
        self.language
    }

    /// `lesson.json` の内容を読む。
    pub fn definition(&self) -> Result<Value, ContentError> {
        read_json(&self.dir.join("lesson.json"))
    }

    /// `lesson.json` の `kind`（生成問題は `generated`）を読む。`kind` が無いときは空文字列。
    pub fn kind(&self) -> Result<String, ContentError> {
        read_lesson_kind(&self.dir)
    }

    /// 演習が使う許可クレートの名前（[`ContentDir::exercise_dependencies`]）を読む。
    pub fn exercise_dependencies(&self) -> Result<Vec<String>, ContentError> {
        read_exercise_dependencies(&self.dir)
    }

    /// 演習の判定方式と、判定に使うもの（[`ContentDir::exercise_judge`]）を読む。
    pub fn exercise_judge(&self) -> Result<ExerciseJudge, ContentError> {
        read_exercise_judge(&self.dir)
    }

    /// 演習の初期コード（[`ContentDir::starter_files`]）を読む。演習の無いレッスン（動画のみのレッスン）では `None`。
    pub fn starter_files(&self) -> Result<Option<BTreeMap<String, String>>, ContentError> {
        if !has_exercise(&self.kind()?) {
            return Ok(None);
        }
        read_exercise_files(&self.dir.join("exercise").join("starter")).map(Some)
    }

    /// 演習の問題文・解説・模範解答（[`ContentDir::exercise_answer`]）を読む。
    pub fn exercise_answer(&self) -> Result<ExerciseAnswer, ContentError> {
        let dir = self.dir.join("exercise");
        Ok(ExerciseAnswer {
            problem_md: read_text(&dir.join("problem.md"))?,
            explanation_md: read_text(&dir.join("explanation.md"))?,
            solution_files: read_exercise_files(&dir.join("solution"))?,
        })
    }
}

/// [`ready_generated_meta`] の、`generation_id` も返すもの。
fn ready_generated<'a>(
    data_dir: &AppDataDir,
    lesson_id: &'a str,
) -> Result<(&'a str, GenerationMeta), ContentError> {
    let not_found = || ContentError::LessonNotFound {
        lesson_id: lesson_id.to_string(),
    };
    // `generation_id` の形を確かめるので、パスの区切りや `..` を含む ID で `generated/` の外を読むことは無い。
    let generation_id = generation_id_of(lesson_id).ok_or_else(not_found)?;
    match data_dir.read_generation_meta(generation_id)? {
        Some(meta) if meta.status == GenerationStatus::Ready => Ok((generation_id, meta)),
        _ => Err(not_found()),
    }
}

/// レッスンのディレクトリ（`content/lessons/{lesson_id}/`）の `lesson.json` から、レッスンの `kind` を読む。
/// `kind` が無いときは空文字列。
pub fn read_lesson_kind(lesson_dir: &Path) -> Result<String, ContentError> {
    let lesson = read_json(&lesson_dir.join("lesson.json"))?;
    Ok(lesson
        .get("kind")
        .and_then(Value::as_str)
        .unwrap_or("")
        .to_string())
}

/// レッスンのディレクトリから、演習が使う許可クレートの名前（`lesson.json` の `exercise.dependencies`）を読む。
/// 書かれていないときは空。
pub fn read_exercise_dependencies(lesson_dir: &Path) -> Result<Vec<String>, ContentError> {
    let path = lesson_dir.join("lesson.json");
    let lesson = read_json(&path)?;
    let Some(dependencies) = lesson.pointer("/exercise/dependencies") else {
        return Ok(Vec::new());
    };
    serde_json::from_value(dependencies.clone()).map_err(|error| ContentError::Invalid {
        path,
        reason: format!("exercise.dependencies が文字列の配列でない: {error}"),
    })
}

/// レッスンのディレクトリから、演習の判定方式と、判定に使うものを読む（[`ContentDir::exercise_judge`]）。
pub fn read_exercise_judge(lesson_dir: &Path) -> Result<ExerciseJudge, ContentError> {
    let path = lesson_dir.join("lesson.json");
    let lesson = read_json(&path)?;
    let exercise: RawExerciseJudge = serde_json::from_value(
        lesson.get("exercise").cloned().unwrap_or(Value::Null),
    )
    .map_err(|error| ContentError::Invalid {
        path: path.clone(),
        reason: format!("exercise.judge・exercise.case_labels を読めない: {error}"),
    })?;
    let exercise_dir = lesson_dir.join("exercise");
    Ok(match exercise.judge {
        RawJudge::Stdout {} => {
            let cases_path = exercise_dir.join("cases.json");
            let cases =
                parse_cases(&read_text(&cases_path)?).map_err(|error| ContentError::Invalid {
                    path: cases_path,
                    reason: format!("テストケースの配列として読めない: {error}"),
                })?;
            ExerciseJudge::Stdout { cases }
        }
        RawJudge::Test {
            target,
            min_learner_tests,
        } => ExerciseJudge::Test {
            judge_tests: read_text(&exercise_dir.join("judge_tests.rs"))?,
            target,
            case_labels: exercise.case_labels,
            min_learner_tests,
        },
    })
}

/// 演習のディレクトリ（`exercise/`）の下の `starter/` か `solution/` の全ファイルを読む。キーは cargo パッケージの
/// ルートからの相対パス（`/` 区切り）。
pub fn read_exercise_files(files_dir: &Path) -> Result<BTreeMap<String, String>, ContentError> {
    let mut files = BTreeMap::new();
    collect_files(files_dir, files_dir, &mut files)?;
    Ok(files)
}

fn read_text(path: &Path) -> Result<String, ContentError> {
    fs::read_to_string(path).map_err(|source| ContentError::Io {
        path: path.to_path_buf(),
        source,
    })
}

fn read_json(path: &Path) -> Result<Value, ContentError> {
    serde_json::from_str(&read_text(path)?).map_err(|error| ContentError::Invalid {
        path: path.to_path_buf(),
        reason: format!("JSON として読めない: {error}"),
    })
}

/// 演習のディレクトリから、問題文・解説・初期コードだけを読む。
fn read_exercise(dir: &Path) -> Result<Exercise, ContentError> {
    Ok(Exercise {
        problem_md: read_text(&dir.join("problem.md"))?,
        explanation_md: read_text(&dir.join("explanation.md"))?,
        starter_files: read_exercise_files(&dir.join("starter"))?,
    })
}

/// `dir` の下のファイルを、`base` からの相対パス（`/` 区切り）をキーにして集める。
fn collect_files(
    base: &Path,
    dir: &Path,
    files: &mut BTreeMap<String, String>,
) -> Result<(), ContentError> {
    let entries = fs::read_dir(dir).map_err(|source| ContentError::Io {
        path: dir.to_path_buf(),
        source,
    })?;
    for entry in entries {
        let entry = entry.map_err(|source| ContentError::Io {
            path: dir.to_path_buf(),
            source,
        })?;
        let path = entry.path();
        if path.is_dir() {
            collect_files(base, &path, files)?;
        } else {
            let relative = path
                .strip_prefix(base)
                .expect("base の下のパス")
                .components()
                .map(|component| component.as_os_str().to_string_lossy())
                .collect::<Vec<_>>()
                .join("/");
            files.insert(relative, read_text(&path)?);
        }
    }
    Ok(())
}
