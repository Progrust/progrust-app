//! 生成問題の `meta.json` と `lesson.json` の型と読み書き（spec/exercise-generation/storage.md）。

use std::collections::BTreeMap;
use std::fs;
use std::io::ErrorKind;
use std::num::NonZeroU32;

use chrono::{DateTime, FixedOffset, SecondsFormat};
use serde::{Deserialize, Serialize};

use super::id::{self, is_generation_id, lesson_id};
use super::output::{JudgeMode, Layout};
use super::{GENERATED_DIR, lock, problem_dir};
use crate::storage::{AppDataDir, StorageError, parse_versioned_json};

/// `meta.json` の `schema_version`（ADR 0314）。
pub const SCHEMA_VERSION: u64 = 1;

/// 生成問題の状態（`meta.json` の `status`）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum GenerationStatus {
    /// generate ジョブが終わるまで（再実行を待つ間を含む）。
    Generating,
    /// 生成した問題が検証に通り、`lesson.json` と `exercise/` を書いた。
    Ready,
    /// 生成に失敗した。
    Failed,
}

/// 生成設定（`meta.json` の `settings`。spec/exercise-generation/settings.md）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GenerationSettings {
    /// 苦手分野を中心にする。
    pub focus_weak: bool,
    /// 選んだ要素の ID。
    pub elements: Vec<String>,
    /// 難易度（1〜5）。
    pub difficulty: u32,
    /// AI へのメッセージ。
    pub message: String,
}

/// `generated/{generation_id}/meta.json`。日時は RFC 3339 の文字列（例: `2026-10-31T14:00:00+09:00`）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct GenerationMeta {
    pub schema_version: u64,
    pub generation_id: String,
    pub status: GenerationStatus,
    pub settings: GenerationSettings,
    /// 生成を依頼した日時。
    pub created_at: String,
    /// `ready` になった日時。`ready` になるまでは `None`。
    pub ready_at: Option<String>,
    /// 生成した問題の表示名。`ready` になるまでは `None`。
    pub title: Option<String>,
    /// 生成した問題の 1 行の説明。`ready` になるまでは `None`。
    pub summary: Option<String>,
    /// `failed` のときの理由。それ以外は `None`。
    pub error: Option<String>,
    /// 以下の 3 つは、進捗（spec/lesson-flow/progress.md）の同名の項目と同じ意味。
    pub completion_count: u64,
    pub last_completed_at: Option<String>,
    pub last_passed_session_id: Option<String>,
}

impl GenerationMeta {
    /// この生成問題の試行セッションの `difficulty`（spec/learning-record-and-analysis/attempt-log.md）。
    /// 難易度は、生成設定を確かめたときに 1〜5 にしてある。範囲の外の値（手で書き換えたものなど）は記録しない。
    pub fn session_difficulty(&self) -> Option<u8> {
        u8::try_from(self.settings.difficulty)
            .ok()
            .filter(|difficulty| (1..=5).contains(difficulty))
    }
}

/// 生成問題の `lesson.json`（spec/content-format/lesson-json.md）。`kind` は `generated` で、`chapter`・`tags`・
/// `estimated_minutes` は持たない（ADR 0314）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GeneratedLesson {
    /// `gen-{generation_id}`。
    pub id: String,
    /// `generated`。
    pub kind: String,
    pub title: String,
    pub summary: String,
    pub primary_elements: Vec<String>,
    pub secondary_elements: Vec<String>,
    pub exercise: GeneratedLessonExercise,
}

/// 生成問題の `lesson.json` の `exercise`。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct GeneratedLessonExercise {
    pub layout: Layout,
    pub judge: LessonJudge,
    pub dependencies: Vec<String>,
    pub readonly_files: Vec<String>,
    pub case_labels: BTreeMap<String, String>,
}

/// `lesson.json` の `exercise.judge`。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct LessonJudge {
    pub mode: JudgeMode,
    pub target: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub min_learner_tests: Option<NonZeroU32>,
}

/// [`AppDataDir::fail_generating`] の結果。
#[derive(Debug)]
pub enum FailGenerating {
    /// 生成中だったので、`failed` にした。値は、書いた内容。
    Failed(Box<GenerationMeta>),
    /// 生成中でない（`ready`・`failed`）か、`meta.json` が無いか読み込めない。何も書かなかった。
    Unchanged,
    /// `meta.json` をファイルとして読めなかった（読み込みの権限が無いなど）。何も書かなかった。
    Unreadable(StorageError),
}

/// 生成問題 1 件（`meta.json` と、あれば `lesson.json`）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GeneratedProblem {
    pub meta: GenerationMeta,
    /// `lesson.json`。無いとき（`ready` になる前）と、読めないときは `None`。
    pub lesson: Option<GeneratedLesson>,
}

/// [`AppDataDir::list_generated_with_unreadable`] の結果。
#[derive(Debug, Default)]
pub struct GeneratedListing {
    /// [`AppDataDir::list_generated`] と同じ一覧。
    pub problems: Vec<GeneratedProblem>,
    /// ファイルとして読めなかった（読み込みの権限が無い、`meta.json` の場所にディレクトリがあるなど）生成問題。
    /// `generation_id` の順に並べる。
    pub unreadable: Vec<UnreadableGenerated>,
}

/// ファイルとして読めなかった生成問題 1 件。
#[derive(Debug)]
pub struct UnreadableGenerated {
    pub generation_id: String,
    pub error: StorageError,
}

/// `meta.json` の、`{app_data_dir}` からの相対パス。
pub(super) fn meta_file(generation_id: &str) -> String {
    format!("{}/meta.json", problem_dir(generation_id))
}

/// `lesson.json` の、`{app_data_dir}` からの相対パス。
pub(super) fn lesson_file(generation_id: &str) -> String {
    format!("{}/lesson.json", problem_dir(generation_id))
}

/// 日時を、`meta.json` に書く形（RFC 3339、秒まで）にする。
pub(super) fn timestamp(at: &DateTime<FixedOffset>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Secs, false)
}

impl AppDataDir {
    /// 生成問題を作る。依頼した日時 `requested_at`（現地時刻）から `generation_id` を決め、
    /// `generated/{generation_id}/meta.json` を `status: generating` で書いて、書いた内容を返す。
    /// 同じ名前のディレクトリが既にあるとき（その `meta.json` を読めないときも）は、`-2`、`-3`… を付ける。
    pub fn create_generation(
        &self,
        settings: GenerationSettings,
        requested_at: DateTime<FixedOffset>,
    ) -> Result<GenerationMeta, StorageError> {
        let _guard = lock();
        let generated = self.path(GENERATED_DIR)?;
        fs::create_dir_all(&generated).map_err(|source| StorageError::Io {
            path: generated.clone(),
            source,
        })?;
        let stamp = id::stamp(&requested_at);
        let mut number = 1;
        let generation_id = loop {
            let candidate = id::numbered(&stamp, number);
            let path = generated.join(&candidate);
            match fs::create_dir(&path) {
                Ok(()) => break candidate,
                Err(error) if error.kind() == ErrorKind::AlreadyExists => number += 1,
                Err(source) => return Err(StorageError::Io { path, source }),
            }
        };
        let meta = GenerationMeta {
            schema_version: SCHEMA_VERSION,
            generation_id: generation_id.clone(),
            status: GenerationStatus::Generating,
            settings,
            created_at: timestamp(&requested_at),
            ready_at: None,
            title: None,
            summary: None,
            error: None,
            completion_count: 0,
            last_completed_at: None,
            last_passed_session_id: None,
        };
        if let Err(error) = self.write_json(meta_file(&generation_id), &meta) {
            // `meta.json` の無いディレクトリを残さない（残っても、無い生成問題として扱われる）。
            let _ = self.remove_dir_all(problem_dir(&generation_id));
            return Err(error);
        }
        Ok(meta)
    }

    /// 生成問題の `meta.json` を読む。無いとき、読み込めないとき（JSON として読めない、形に合わない、
    /// `schema_version` が無いか 1 でない）、`generation_id` の形でない ID を渡したときは `None`。
    /// 読み込めないファイルは、退避も作り直しもしない（ADR 0314）。
    pub fn read_generation_meta(
        &self,
        generation_id: &str,
    ) -> Result<Option<GenerationMeta>, StorageError> {
        if !is_generation_id(generation_id) {
            return Ok(None);
        }
        let Some(bytes) = self.read_bytes(meta_file(generation_id))? else {
            return Ok(None);
        };
        Ok(parse_versioned_json(&bytes, SCHEMA_VERSION))
    }

    /// 生成問題 1 件（`meta.json` と、あれば `lesson.json`）を読む。`meta.json` が無いか読み込めないときは `None`
    /// （無い生成問題と同じ）。
    pub fn read_generated(
        &self,
        generation_id: &str,
    ) -> Result<Option<GeneratedProblem>, StorageError> {
        let Some(meta) = self.read_generation_meta(generation_id)? else {
            return Ok(None);
        };
        let lesson = self
            .read_bytes(lesson_file(generation_id))?
            .and_then(|bytes| serde_json::from_slice::<GeneratedLesson>(&bytes).ok());
        Ok(Some(GeneratedProblem { meta, lesson }))
    }

    /// 生成問題の一覧を、新しい順（`created_at` の新しい順。同じ日時なら `generation_id` の番号の大きい順）に返す。
    /// `meta.json` が無いか読み込めない生成問題と、名前が `generation_id` の形でないディレクトリは含めない。
    /// ファイルとして読めない（読み込みの権限が無いなど）生成問題も含めず、ほかの生成問題を返す（ADR 0327）。
    /// 読めなかった生成問題を知りたいときは [`Self::list_generated_with_unreadable`] を使う。
    pub fn list_generated(&self) -> Result<Vec<GeneratedProblem>, StorageError> {
        Ok(self.list_generated_with_unreadable()?.problems)
    }

    /// [`Self::list_generated`] と同じ一覧と、ファイルとして読めなかった生成問題を返す。`Err` は、`generated/` の
    /// ディレクトリそのものを読めなかったときだけ返す。
    pub fn list_generated_with_unreadable(&self) -> Result<GeneratedListing, StorageError> {
        let dir = self.path(GENERATED_DIR)?;
        let entries = match fs::read_dir(&dir) {
            Ok(entries) => entries,
            Err(error) if error.kind() == ErrorKind::NotFound => {
                return Ok(GeneratedListing::default());
            }
            Err(source) => return Err(StorageError::Io { path: dir, source }),
        };
        let mut listing = GeneratedListing::default();
        for entry in entries {
            let entry = entry.map_err(|source| StorageError::Io {
                path: dir.clone(),
                source,
            })?;
            let Ok(name) = entry.file_name().into_string() else {
                continue;
            };
            if !is_generation_id(&name) {
                continue;
            }
            let is_dir = match entry.file_type() {
                Ok(file_type) => file_type.is_dir(),
                Err(source) => {
                    listing.unreadable.push(UnreadableGenerated {
                        generation_id: name,
                        error: StorageError::Io {
                            path: entry.path(),
                            source,
                        },
                    });
                    continue;
                }
            };
            if !is_dir {
                continue;
            }
            match self.read_generated(&name) {
                Ok(Some(problem)) => listing.problems.push(problem),
                Ok(None) => {}
                Err(error) => listing.unreadable.push(UnreadableGenerated {
                    generation_id: name,
                    error,
                }),
            }
        }
        listing.problems.sort_by_cached_key(|problem| {
            std::cmp::Reverse((
                DateTime::parse_from_rfc3339(&problem.meta.created_at).ok(),
                id::parse(&problem.meta.generation_id)
                    .map(|(stamp, number)| (stamp.to_string(), number)),
            ))
        });
        listing
            .unreadable
            .sort_by(|a, b| a.generation_id.cmp(&b.generation_id));
        Ok(listing)
    }

    /// 生成問題を `failed` にし、`error` に理由を書いて、書いた内容を返す。`meta.json` が無いか読み込めないときは、
    /// 何も書かずに `None` を返す。
    pub fn mark_generation_failed(
        &self,
        generation_id: &str,
        error: &str,
    ) -> Result<Option<GenerationMeta>, StorageError> {
        self.update_generation_meta(generation_id, |meta| {
            meta.status = GenerationStatus::Failed;
            meta.error = Some(error.to_string());
        })
    }

    /// 生成中（`generating`）の生成問題を `failed` にし、`error` に理由を書く（[`FailGenerating::Failed`]）。生成中で
    /// ないとき（`ready`・`failed`）と、`meta.json` が無いか読み込めないときは、何も書かない
    /// （[`FailGenerating::Unchanged`]。前の失敗の理由や、保存した問題を書き換えない）。`meta.json` をファイルとして
    /// 読めない（読み込みの権限が無いなど）ときも、何も書かない（[`FailGenerating::Unreadable`]）。
    /// `Err` は、`meta.json` を書けなかったときだけ返す。
    pub fn fail_generating(
        &self,
        generation_id: &str,
        error: &str,
    ) -> Result<FailGenerating, StorageError> {
        let _guard = lock();
        let mut meta = match self.read_generation_meta(generation_id) {
            Ok(Some(meta)) => meta,
            Ok(None) => return Ok(FailGenerating::Unchanged),
            Err(error) => return Ok(FailGenerating::Unreadable(error)),
        };
        if meta.status != GenerationStatus::Generating {
            return Ok(FailGenerating::Unchanged);
        }
        meta.status = GenerationStatus::Failed;
        meta.error = Some(error.to_string());
        self.write_json(meta_file(generation_id), &meta)?;
        Ok(FailGenerating::Failed(Box::new(meta)))
    }

    /// 生成問題の完了に関する項目（`completion_count`・`last_completed_at`・`last_passed_session_id`）を
    /// 書き換え、書いた内容を返す。`meta.json` が無いか読み込めないときは、何も書かずに `None` を返す。
    pub fn set_generated_completion(
        &self,
        generation_id: &str,
        completion_count: u64,
        last_completed_at: Option<String>,
        last_passed_session_id: Option<String>,
    ) -> Result<Option<GenerationMeta>, StorageError> {
        self.update_generation_meta(generation_id, |meta| {
            meta.completion_count = completion_count;
            meta.last_completed_at = last_completed_at;
            meta.last_passed_session_id = last_passed_session_id;
        })
    }

    /// 生成問題の提出で正解した。`completion_count` を 1 増やし、`last_completed_at` を `at`、
    /// `last_passed_session_id` を `session_id` にする（進捗の `record_pass` と同じ）。
    /// `meta.json` が無いか読み込めないときは、何も書かずに `None` を返す。
    pub fn record_generated_pass(
        &self,
        generation_id: &str,
        session_id: &str,
        at: &str,
    ) -> Result<Option<GenerationMeta>, StorageError> {
        self.update_generation_meta(generation_id, |meta| {
            meta.completion_count += 1;
            meta.last_completed_at = Some(at.to_string());
            meta.last_passed_session_id = Some(session_id.to_string());
        })
    }

    /// 生成問題のディレクトリ（`generated/{generation_id}/`）のパス。ディレクトリがあるかどうかは見ない。
    /// `generation_id` の形でない ID を渡したときは [`StorageError::InvalidPath`] を返す。
    pub fn generated_problem_path(
        &self,
        generation_id: &str,
    ) -> Result<std::path::PathBuf, StorageError> {
        check_generation_id(generation_id)?;
        self.path(problem_dir(generation_id))
    }

    /// 生成問題のディレクトリ（`generated/{generation_id}/`）を、中身ごと消す。無いときは、何もしない。
    /// `generation_id` の形でない ID を渡したときは、何も消さずに [`StorageError::InvalidPath`] を返す。
    pub fn delete_generated_dir(&self, generation_id: &str) -> Result<(), StorageError> {
        check_generation_id(generation_id)?;
        let _guard = lock();
        self.remove_dir_all(problem_dir(generation_id))
    }

    /// 生成問題の下書き（`drafts/gen-{generation_id}.json`）を消す。無いときは、何もしない。
    /// `generation_id` の形でない ID を渡したときは、何も消さずに [`StorageError::InvalidPath`] を返す。
    pub fn delete_generated_draft(&self, generation_id: &str) -> Result<(), StorageError> {
        check_generation_id(generation_id)?;
        self.delete_draft(&lesson_id(generation_id))
    }

    /// `meta.json` を読み、`update` で書き換えて書く。`meta.json` が無いか読み込めないときは、何も書かずに `None`。
    fn update_generation_meta(
        &self,
        generation_id: &str,
        update: impl FnOnce(&mut GenerationMeta),
    ) -> Result<Option<GenerationMeta>, StorageError> {
        let _guard = lock();
        self.update_generation_meta_locked(generation_id, update)
    }

    /// [`AppDataDir::update_generation_meta`] の、[`super::GENERATION_LOCK`] を呼ぶ側が持っているもの。
    pub(super) fn update_generation_meta_locked(
        &self,
        generation_id: &str,
        update: impl FnOnce(&mut GenerationMeta),
    ) -> Result<Option<GenerationMeta>, StorageError> {
        let Some(mut meta) = self.read_generation_meta(generation_id)? else {
            return Ok(None);
        };
        update(&mut meta);
        self.write_json(meta_file(generation_id), &meta)?;
        Ok(Some(meta))
    }
}

/// `generation_id` の形でないときは [`StorageError::InvalidPath`] にする（空の ID で `generated/` 全体を消すことなどを
/// 防ぐ）。
fn check_generation_id(generation_id: &str) -> Result<(), StorageError> {
    if is_generation_id(generation_id) {
        Ok(())
    } else {
        Err(StorageError::InvalidPath {
            path: problem_dir(generation_id).into(),
        })
    }
}

#[cfg(test)]
mod tests {
    use std::path::Path;

    use serde_json::json;

    use super::*;
    use crate::content::Language;

    fn settings() -> GenerationSettings {
        GenerationSettings {
            focus_weak: true,
            elements: vec!["ownership.move".into()],
            difficulty: 2,
            message: String::new(),
        }
    }

    fn at(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).unwrap()
    }

    /// ディレクトリの中のファイルとディレクトリの名前を、名前の順に返す。
    fn names(dir: &Path) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .collect();
        names.sort();
        names
    }

    fn ids(problems: &[GeneratedProblem]) -> Vec<&str> {
        problems
            .iter()
            .map(|problem| problem.meta.generation_id.as_str())
            .collect()
    }

    #[test]
    fn a_new_generation_is_written_as_generating_in_the_spec_shape() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let meta = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        assert_eq!(meta.generation_id, "20261031T140000");

        let json: serde_json::Value = serde_json::from_slice(
            &fs::read(temp.path().join("generated/20261031T140000/meta.json")).unwrap(),
        )
        .unwrap();
        assert_eq!(
            json,
            json!({
                "schema_version": 1,
                "generation_id": "20261031T140000",
                "status": "generating",
                "settings": {
                    "focus_weak": true,
                    "elements": ["ownership.move"],
                    "difficulty": 2,
                    "message": "",
                },
                "created_at": "2026-10-31T14:00:00+09:00",
                "ready_at": null,
                "title": null,
                "summary": null,
                "error": null,
                "completion_count": 0,
                "last_completed_at": null,
                "last_passed_session_id": null,
            })
        );
        assert_eq!(
            dir.read_generation_meta("20261031T140000").unwrap(),
            Some(meta)
        );
    }

    #[test]
    fn generations_in_the_same_second_get_numbers_from_2() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let now = at("2026-10-31T14:00:00+09:00");
        let first = dir.create_generation(settings(), now).unwrap();
        let second = dir.create_generation(settings(), now).unwrap();
        let third = dir.create_generation(settings(), now).unwrap();
        assert_eq!(first.generation_id, "20261031T140000");
        assert_eq!(second.generation_id, "20261031T140000-2");
        assert_eq!(third.generation_id, "20261031T140000-3");
        assert_eq!(second.created_at, first.created_at);
        assert_eq!(
            dir.read_generation_meta("20261031T140000-2")
                .unwrap()
                .unwrap()
                .generation_id,
            "20261031T140000-2"
        );
    }

    #[test]
    fn an_existing_directory_with_an_unreadable_meta_is_not_reused() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        fs::create_dir_all(temp.path().join("generated/20261031T140000")).unwrap();
        fs::write(
            temp.path().join("generated/20261031T140000/meta.json"),
            "{ broken",
        )
        .unwrap();
        let meta = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        assert_eq!(meta.generation_id, "20261031T140000-2");
        assert_eq!(
            fs::read_to_string(temp.path().join("generated/20261031T140000/meta.json")).unwrap(),
            "{ broken"
        );
    }

    #[test]
    fn unreadable_meta_files_are_treated_as_missing_and_left_in_place() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        dir.create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        let mut without_version = serde_json::to_value(
            dir.create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
                .unwrap(),
        )
        .unwrap();
        without_version
            .as_object_mut()
            .unwrap()
            .remove("schema_version");
        let without_version = serde_json::to_string(&without_version).unwrap();
        fs::write(
            temp.path().join("generated/20261031T150000/meta.json"),
            &without_version,
        )
        .unwrap();
        dir.create_generation(settings(), at("2026-10-31T16:00:00+09:00"))
            .unwrap();
        fs::write(
            temp.path().join("generated/20261031T160000/meta.json"),
            "not json",
        )
        .unwrap();

        assert_eq!(ids(&dir.list_generated().unwrap()), vec!["20261031T140000"]);
        assert_eq!(dir.read_generation_meta("20261031T150000").unwrap(), None);
        assert_eq!(dir.read_generated("20261031T150000").unwrap(), None);
        assert_eq!(dir.read_generated("20261031T160000").unwrap(), None);

        // 退避も作り直しもしない。
        assert_eq!(
            fs::read_to_string(temp.path().join("generated/20261031T150000/meta.json")).unwrap(),
            without_version
        );
        assert_eq!(
            fs::read_to_string(temp.path().join("generated/20261031T160000/meta.json")).unwrap(),
            "not json"
        );
        assert_eq!(
            names(&temp.path().join("generated/20261031T150000")),
            vec!["meta.json"]
        );
        assert_eq!(
            names(&temp.path().join("generated/20261031T160000")),
            vec!["meta.json"]
        );
    }

    #[test]
    fn other_unreadable_cases_are_treated_as_missing() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        // schema_version が 1 でない。
        dir.create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        let path = temp.path().join("generated/20261031T140000/meta.json");
        let text = fs::read_to_string(&path)
            .unwrap()
            .replace("\"schema_version\": 1", "\"schema_version\": 2");
        fs::write(&path, text).unwrap();
        // 形に合わない（status が決まった値でない）。
        dir.create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
            .unwrap();
        let path = temp.path().join("generated/20261031T150000/meta.json");
        let text = fs::read_to_string(&path)
            .unwrap()
            .replace("\"generating\"", "\"done\"");
        fs::write(&path, text).unwrap();
        // meta.json の無いディレクトリと、名前が generation_id の形でないディレクトリ・ファイル。
        fs::create_dir_all(temp.path().join("generated/20261031T160000")).unwrap();
        fs::create_dir_all(temp.path().join("generated/other")).unwrap();
        fs::write(temp.path().join("generated/20261031T170000"), "").unwrap();

        assert!(dir.list_generated().unwrap().is_empty());
        assert_eq!(dir.read_generation_meta("20261031T140000").unwrap(), None);
        assert_eq!(dir.read_generation_meta("20261031T150000").unwrap(), None);
        assert_eq!(dir.read_generation_meta("20261031T160000").unwrap(), None);
        assert_eq!(dir.read_generation_meta("../progress").unwrap(), None);
    }

    #[test]
    fn the_list_is_newest_first_by_created_at() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let same = at("2026-10-31T14:00:00+09:00");
        dir.create_generation(settings(), at("2026-10-30T09:00:00+09:00"))
            .unwrap();
        for _ in 0..10 {
            dir.create_generation(settings(), same).unwrap();
        }
        dir.create_generation(settings(), at("2026-11-01T08:00:00+09:00"))
            .unwrap();
        // 依頼した日時のオフセットが違っても、時刻として比べる（UTC で 2026-10-31T06:30:00 は、
        // 2026-10-31T14:00:00+09:00 より新しい）。
        dir.create_generation(settings(), at("2026-10-31T06:30:00+00:00"))
            .unwrap();

        let list = dir.list_generated().unwrap();
        assert_eq!(
            ids(&list),
            vec![
                "20261101T080000",
                "20261031T063000",
                "20261031T140000-10",
                "20261031T140000-9",
                "20261031T140000-8",
                "20261031T140000-7",
                "20261031T140000-6",
                "20261031T140000-5",
                "20261031T140000-4",
                "20261031T140000-3",
                "20261031T140000-2",
                "20261031T140000",
                "20261030T090000",
            ]
        );
        assert!(list.iter().all(|problem| problem.lesson.is_none()));
    }

    /// ファイルとして読めない生成問題（`meta.json` や `lesson.json` の場所にディレクトリがあるなど）は一覧から外し、
    /// ほかの生成問題を返す（ADR 0327）。読めなかった生成問題は `list_generated_with_unreadable` で分かる。
    #[test]
    fn problems_that_cannot_be_read_as_files_are_left_out_of_the_list() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = |meta: GenerationMeta| meta.generation_id;
        let first = id(dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap());
        let blocked_meta = id(dir
            .create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
            .unwrap());
        let blocked_lesson = id(dir
            .create_generation(settings(), at("2026-10-31T16:00:00+09:00"))
            .unwrap());
        let last = id(dir
            .create_generation(settings(), at("2026-10-31T17:00:00+09:00"))
            .unwrap());
        let meta_path = temp
            .path()
            .join(format!("generated/{blocked_meta}/meta.json"));
        fs::remove_file(&meta_path).unwrap();
        fs::create_dir(&meta_path).unwrap();
        fs::create_dir(
            temp.path()
                .join(format!("generated/{blocked_lesson}/lesson.json")),
        )
        .unwrap();

        assert_eq!(
            ids(&dir.list_generated().unwrap()),
            vec![last.as_str(), first.as_str()]
        );
        let listing = dir.list_generated_with_unreadable().unwrap();
        assert_eq!(ids(&listing.problems), vec![last.as_str(), first.as_str()]);
        let unreadable: Vec<&str> = listing
            .unreadable
            .iter()
            .map(|problem| problem.generation_id.as_str())
            .collect();
        assert_eq!(
            unreadable,
            vec![blocked_meta.as_str(), blocked_lesson.as_str()]
        );
        assert!(
            listing
                .unreadable
                .iter()
                .all(|problem| matches!(problem.error, StorageError::Io { .. }))
        );
        // 1 件を開くときは、これまでどおり失敗を返す。
        assert!(dir.read_generated(&blocked_meta).is_err());
    }

    #[test]
    fn the_list_is_empty_without_the_generated_directory() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        assert!(dir.list_generated().unwrap().is_empty());
        assert!(!temp.path().join("generated").exists());
    }

    #[test]
    fn failing_and_completing_rewrite_the_meta() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;

        let failed = dir
            .mark_generation_failed(&id, "生成が中断されました")
            .unwrap()
            .unwrap();
        assert_eq!(failed.status, GenerationStatus::Failed);
        assert_eq!(failed.error.as_deref(), Some("生成が中断されました"));
        assert_eq!(dir.read_generation_meta(&id).unwrap(), Some(failed));

        dir.record_generated_pass(&id, "session-1", "2026-10-31T15:00:00+09:00")
            .unwrap();
        let passed = dir
            .record_generated_pass(&id, "session-2", "2026-10-31T16:00:00+09:00")
            .unwrap()
            .unwrap();
        assert_eq!(passed.completion_count, 2);
        assert_eq!(
            passed.last_completed_at.as_deref(),
            Some("2026-10-31T16:00:00+09:00")
        );
        assert_eq!(passed.last_passed_session_id.as_deref(), Some("session-2"));
        assert_eq!(dir.read_generation_meta(&id).unwrap(), Some(passed));

        let reset = dir
            .set_generated_completion(&id, 0, None, None)
            .unwrap()
            .unwrap();
        assert_eq!(reset.completion_count, 0);
        assert_eq!(reset.last_completed_at, None);
        assert_eq!(reset.last_passed_session_id, None);
        assert_eq!(dir.read_generation_meta(&id).unwrap(), Some(reset));
    }

    /// `fail_generating` は、生成中の問題だけを `failed` にする。`ready`・`failed` の問題と、無い問題は変えない。
    #[test]
    fn only_generating_problems_are_failed_by_fail_generating() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;

        let FailGenerating::Failed(failed) = dir.fail_generating(&id, "最初の理由").unwrap()
        else {
            panic!("failed にならない");
        };
        assert_eq!(failed.status, GenerationStatus::Failed);
        assert_eq!(failed.error.as_deref(), Some("最初の理由"));
        assert_eq!(
            dir.read_generation_meta(&id).unwrap().as_ref(),
            Some(&*failed)
        );

        // 既に失敗した問題の理由は、書き換えない。
        assert!(matches!(
            dir.fail_generating(&id, "次の理由").unwrap(),
            FailGenerating::Unchanged
        ));
        assert_eq!(
            dir.read_generation_meta(&id).unwrap().as_ref(),
            Some(&*failed)
        );

        // ready の問題も変えない。
        let ready = dir
            .create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
            .unwrap()
            .generation_id;
        let path = temp.path().join(format!("generated/{ready}/meta.json"));
        let text = fs::read_to_string(&path)
            .unwrap()
            .replace("\"generating\"", "\"ready\"");
        fs::write(&path, &text).unwrap();
        assert!(matches!(
            dir.fail_generating(&ready, "理由").unwrap(),
            FailGenerating::Unchanged
        ));
        assert_eq!(fs::read_to_string(&path).unwrap(), text);

        // 無い問題は、ディレクトリを作らない。
        assert!(matches!(
            dir.fail_generating("20261031T160000", "理由").unwrap(),
            FailGenerating::Unchanged
        ));
        assert!(!temp.path().join("generated/20261031T160000").exists());

        // ファイルとして読めない（meta.json の場所にディレクトリがある）ときは、Err にせず、何も書かない。
        let blocked = dir
            .create_generation(settings(), at("2026-10-31T17:00:00+09:00"))
            .unwrap()
            .generation_id;
        let blocked_meta = temp.path().join(format!("generated/{blocked}/meta.json"));
        fs::remove_file(&blocked_meta).unwrap();
        fs::create_dir(&blocked_meta).unwrap();
        assert!(matches!(
            dir.fail_generating(&blocked, "理由").unwrap(),
            FailGenerating::Unreadable(_)
        ));
        assert!(blocked_meta.is_dir());
    }

    #[test]
    fn updates_without_a_readable_meta_write_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        assert_eq!(
            dir.mark_generation_failed("20261031T140000", "x").unwrap(),
            None
        );
        assert_eq!(
            dir.record_generated_pass("20261031T140000", "s", "t")
                .unwrap(),
            None
        );
        assert!(!temp.path().join("generated").exists());

        fs::create_dir_all(temp.path().join("generated/20261031T140000")).unwrap();
        fs::write(
            temp.path().join("generated/20261031T140000/meta.json"),
            "{}",
        )
        .unwrap();
        assert_eq!(
            dir.set_generated_completion("20261031T140000", 1, None, None)
                .unwrap(),
            None
        );
        assert_eq!(
            fs::read_to_string(temp.path().join("generated/20261031T140000/meta.json")).unwrap(),
            "{}"
        );
    }

    #[test]
    fn deleting_removes_the_directory_and_the_draft_only() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let keep = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;
        let remove = dir
            .create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
            .unwrap()
            .generation_id;
        let files = BTreeMap::from([("src/main.rs".to_string(), "fn main() {}\n".to_string())]);
        dir.save_draft(&lesson_id(&keep), Language::Rust, files.clone())
            .unwrap();
        dir.save_draft(&lesson_id(&remove), Language::Rust, files)
            .unwrap();

        dir.delete_generated_dir(&remove).unwrap();
        dir.delete_generated_draft(&remove).unwrap();

        assert!(!temp.path().join("generated").join(&remove).exists());
        assert!(
            !temp
                .path()
                .join(format!("drafts/gen-{remove}.json"))
                .exists()
        );
        assert_eq!(ids(&dir.list_generated().unwrap()), vec![keep.as_str()]);
        assert!(dir.read_draft(&lesson_id(&keep)).unwrap().is_some());

        // 無いものを消しても、失敗しない。
        dir.delete_generated_dir(&remove).unwrap();
        dir.delete_generated_draft(&remove).unwrap();
    }

    #[test]
    fn deleting_with_an_invalid_id_removes_nothing() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        dir.create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        for invalid in ["", ".", "..", "20261031T140000/..", "x"] {
            assert!(matches!(
                dir.delete_generated_dir(invalid),
                Err(StorageError::InvalidPath { .. })
            ));
            assert!(matches!(
                dir.delete_generated_draft(invalid),
                Err(StorageError::InvalidPath { .. })
            ));
        }
        assert_eq!(dir.list_generated().unwrap().len(), 1);
    }
}
