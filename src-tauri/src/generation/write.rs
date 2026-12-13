//! 検証に通った AI の出力から、生成問題の `lesson.json` と `exercise/` を書く（spec/exercise-generation/storage.md）。
//!
//! 書く形は、教材のレッスンと同じ（spec/content-format/lesson-json.md、spec/content-format/exercise.md）なので、
//! 教材の読み込み（[`crate::content`]）の関数で、レッスンのディレクトリとして読める。

use std::collections::BTreeMap;

use chrono::{DateTime, FixedOffset};

use super::id::lesson_id;
use super::meta::{
    GeneratedLesson, GeneratedLessonExercise, GenerationMeta, GenerationStatus, LessonJudge,
    lesson_file, timestamp,
};
use super::output::{GenerationOutput, JudgeMode, OutputJudge};
use super::{lock, problem_dir};
use crate::storage::{AppDataDir, StorageError};

/// 生成問題の `lesson.json` の `kind`。
const KIND: &str = "generated";

impl GenerationOutput {
    /// 生成問題 `generation_id` の `lesson.json` の内容。
    pub fn lesson(&self, generation_id: &str) -> GeneratedLesson {
        let judge = match &self.judge {
            OutputJudge::Stdout { target, .. } => LessonJudge {
                mode: JudgeMode::Stdout,
                target: target.clone(),
                min_learner_tests: None,
            },
            OutputJudge::Test {
                target,
                min_learner_tests,
                ..
            } => LessonJudge {
                mode: JudgeMode::Test,
                target: target.clone(),
                min_learner_tests: *min_learner_tests,
            },
        };
        GeneratedLesson {
            id: lesson_id(generation_id),
            kind: KIND.to_string(),
            title: self.title.clone(),
            summary: self.summary.clone(),
            primary_elements: self.primary_elements.clone(),
            secondary_elements: self.secondary_elements.clone(),
            exercise: GeneratedLessonExercise {
                layout: self.layout,
                judge,
                dependencies: self.dependencies.clone(),
                readonly_files: self.readonly_files.clone(),
                case_labels: self.case_labels.clone(),
            },
        }
    }
}

impl AppDataDir {
    /// 検証に通った出力 `output` から、生成問題 `generation_id` の `exercise/`（`problem.md`、`explanation.md`、
    /// `starter/`、`solution/`、`stdout` 方式では `cases.json`、`test` 方式では `judge_tests.rs`）と `lesson.json` を書き、
    /// 書き終えてから `meta.json` を `ready` にする（`ready_at` を `ready_at`、`title`・`summary` を出力の同名の項目、
    /// `error` を `null` にする）。書いた `meta.json` の内容を返す。
    ///
    /// - `meta.json` が無いか読み込めないときは、何も書かずに `None` を返す。
    /// - 前に書きかけた `exercise/` があれば、消してから書く（古いファイルが残らないように）。
    /// - ファイルパスの検証（検証の 4）は、呼ぶ側が済ませておくこと。ここでは、`{app_data_dir}` の外を指すパスを
    ///   [`StorageError::InvalidPath`] にするだけである。
    pub fn save_generated_exercise(
        &self,
        generation_id: &str,
        output: &GenerationOutput,
        ready_at: DateTime<FixedOffset>,
    ) -> Result<Option<GenerationMeta>, StorageError> {
        let _guard = lock();
        if self.read_generation_meta(generation_id)?.is_none() {
            return Ok(None);
        }

        let exercise = format!("{}/exercise", problem_dir(generation_id));
        self.remove_dir_all(&exercise)?;
        self.write_text(format!("{exercise}/problem.md"), &output.problem_md)?;
        self.write_text(format!("{exercise}/explanation.md"), &output.explanation_md)?;
        self.write_files(&format!("{exercise}/starter"), &output.starter_files)?;
        self.write_files(&format!("{exercise}/solution"), &output.solution_files)?;
        match &output.judge {
            OutputJudge::Stdout { cases, .. } => {
                self.write_json(format!("{exercise}/cases.json"), cases)?;
            }
            OutputJudge::Test { judge_tests_rs, .. } => {
                self.write_text(format!("{exercise}/judge_tests.rs"), judge_tests_rs)?;
            }
        }
        self.write_json(lesson_file(generation_id), &output.lesson(generation_id))?;

        self.update_generation_meta_locked(generation_id, |meta| {
            meta.status = GenerationStatus::Ready;
            meta.ready_at = Some(timestamp(&ready_at));
            meta.title = Some(output.title.clone());
            meta.summary = Some(output.summary.clone());
            meta.error = None;
        })
    }

    /// `files`（キーは cargo パッケージのルートからの相対パス）を、`{app_data_dir}` からの相対パス `dir` の下に書く。
    fn write_files(&self, dir: &str, files: &BTreeMap<String, String>) -> Result<(), StorageError> {
        for (path, contents) in files {
            self.write_text(format!("{dir}/{path}"), contents)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use std::fs;
    use std::num::NonZeroU32;
    use std::path::Path;

    use serde_json::json;

    use super::*;
    use crate::content::{
        ExerciseJudge, read_exercise_dependencies, read_exercise_files, read_exercise_judge,
        read_lesson_kind,
    };
    use crate::generation::meta::GenerationSettings;
    use crate::generation::output::{GeneratedCase, Layout, parse_generation_output};
    use crate::runner::judge::StdoutCase;

    fn at(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).unwrap()
    }

    fn files(entries: &[(&str, &str)]) -> BTreeMap<String, String> {
        entries
            .iter()
            .map(|(path, contents)| (path.to_string(), contents.to_string()))
            .collect()
    }

    fn create(dir: &AppDataDir) -> String {
        dir.create_generation(
            GenerationSettings {
                focus_weak: false,
                elements: Vec::new(),
                difficulty: 2,
                message: String::new(),
            },
            at("2026-10-31T14:00:00+09:00"),
        )
        .unwrap()
        .generation_id
    }

    fn stdout_single() -> GenerationOutput {
        GenerationOutput {
            title: "在庫リストの集計".into(),
            summary: "所有権を意識しながらベクタを集計する".into(),
            primary_elements: vec!["ownership.move".into()],
            secondary_elements: vec!["vec.basic".into()],
            layout: Layout::Single,
            judge: OutputJudge::Stdout {
                target: "src/main.rs".into(),
                cases: vec![
                    GeneratedCase {
                        name: "基本の例".into(),
                        stdin: "3\n1 2 3\n".into(),
                        expected_stdout: "6\n".into(),
                    },
                    GeneratedCase {
                        name: "空の入力".into(),
                        stdin: "0\n\n".into(),
                        expected_stdout: "0\n".into(),
                    },
                ],
            },
            dependencies: Vec::new(),
            readonly_files: Vec::new(),
            case_labels: BTreeMap::new(),
            problem_md: "## 問題\n合計を出す。\n".into(),
            explanation_md: "## 考え方\n足す。\n".into(),
            starter_files: files(&[("src/main.rs", "fn main() {\n    todo!()\n}\n")]),
            solution_files: files(&[("src/main.rs", "fn main() {\n    println!(\"6\");\n}\n")]),
        }
    }

    fn test_multi() -> GenerationOutput {
        GenerationOutput {
            title: "図形の面積".into(),
            summary: "モジュールに分けた図形の面積を求める".into(),
            primary_elements: vec!["module.file".into()],
            secondary_elements: Vec::new(),
            layout: Layout::Multi,
            judge: OutputJudge::Test {
                target: "src/lib.rs".into(),
                min_learner_tests: NonZeroU32::new(1),
                judge_tests_rs:
                    "use super::*;\n\n#[test]\nfn unit_square() {\n    assert_eq!(area(1), 1);\n}\n"
                        .into(),
            },
            dependencies: vec!["rand".into()],
            readonly_files: vec!["src/shapes/circle.rs".into()],
            case_labels: BTreeMap::from([("unit_square".into(), "1 辺が 1 の正方形".into())]),
            problem_md: "## 問題\n面積を求める。\n".into(),
            explanation_md: "## 考え方\n掛ける。\n".into(),
            starter_files: files(&[
                ("src/main.rs", "fn main() {}\n"),
                (
                    "src/lib.rs",
                    "pub mod shapes;\npub fn area(n: u32) -> u32 { todo!() }\n",
                ),
                ("src/shapes/circle.rs", "pub struct Circle;\n"),
            ]),
            solution_files: files(&[
                ("src/main.rs", "fn main() {}\n"),
                (
                    "src/lib.rs",
                    "pub mod shapes;\npub fn area(n: u32) -> u32 { n * n }\n",
                ),
                ("src/shapes/circle.rs", "pub struct Circle;\n"),
            ]),
        }
    }

    fn read_json(path: &Path) -> serde_json::Value {
        serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
    }

    #[test]
    fn a_stdout_single_output_is_written_in_the_content_format_and_the_meta_becomes_ready() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = create(&dir);
        let output = stdout_single();

        let meta = dir
            .save_generated_exercise(&id, &output, at("2026-10-31T14:02:10+09:00"))
            .unwrap()
            .unwrap();
        assert_eq!(meta.status, GenerationStatus::Ready);
        assert_eq!(meta.ready_at.as_deref(), Some("2026-10-31T14:02:10+09:00"));
        assert_eq!(meta.title.as_deref(), Some("在庫リストの集計"));
        assert_eq!(
            meta.summary.as_deref(),
            Some("所有権を意識しながらベクタを集計する")
        );
        assert_eq!(meta.error, None);
        assert_eq!(dir.read_generation_meta(&id).unwrap(), Some(meta.clone()));

        let lesson_dir = temp.path().join("generated").join(&id);
        assert_eq!(
            read_json(&lesson_dir.join("lesson.json")),
            json!({
                "id": "gen-20261031T140000",
                "kind": "generated",
                "title": "在庫リストの集計",
                "summary": "所有権を意識しながらベクタを集計する",
                "primary_elements": ["ownership.move"],
                "secondary_elements": ["vec.basic"],
                "exercise": {
                    "layout": "single",
                    "judge": { "mode": "stdout", "target": "src/main.rs" },
                    "dependencies": [],
                    "readonly_files": [],
                    "case_labels": {},
                },
            })
        );

        // 教材の読み込みで、レッスンのディレクトリとして読める。
        assert_eq!(read_lesson_kind(&lesson_dir).unwrap(), "generated");
        assert!(read_exercise_dependencies(&lesson_dir).unwrap().is_empty());
        assert_eq!(
            read_exercise_judge(&lesson_dir).unwrap(),
            ExerciseJudge::Stdout {
                cases: vec![
                    StdoutCase {
                        name: "基本の例".into(),
                        stdin: "3\n1 2 3\n".into(),
                        expected_stdout: "6\n".into(),
                    },
                    StdoutCase {
                        name: "空の入力".into(),
                        stdin: "0\n\n".into(),
                        expected_stdout: "0\n".into(),
                    },
                ],
            }
        );
        let exercise = lesson_dir.join("exercise");
        assert_eq!(
            read_exercise_files(&exercise.join("starter")).unwrap(),
            output.starter_files
        );
        assert_eq!(
            read_exercise_files(&exercise.join("solution")).unwrap(),
            output.solution_files
        );
        assert_eq!(
            fs::read_to_string(exercise.join("problem.md")).unwrap(),
            output.problem_md
        );
        assert_eq!(
            fs::read_to_string(exercise.join("explanation.md")).unwrap(),
            output.explanation_md
        );
        assert!(!exercise.join("judge_tests.rs").exists());

        let problem = dir.read_generated(&id).unwrap().unwrap();
        assert_eq!(problem.meta, meta);
        assert_eq!(problem.lesson, Some(output.lesson(&id)));
    }

    #[test]
    fn a_test_multi_output_is_written_in_the_content_format() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = create(&dir);
        let output = test_multi();
        dir.save_generated_exercise(&id, &output, at("2026-10-31T14:02:10+09:00"))
            .unwrap()
            .unwrap();

        let lesson_dir = temp.path().join("generated").join(&id);
        let lesson = read_json(&lesson_dir.join("lesson.json"));
        assert_eq!(
            lesson["exercise"],
            json!({
                "layout": "multi",
                "judge": { "mode": "test", "target": "src/lib.rs", "min_learner_tests": 1 },
                "dependencies": ["rand"],
                "readonly_files": ["src/shapes/circle.rs"],
                "case_labels": { "unit_square": "1 辺が 1 の正方形" },
            })
        );
        for absent in ["chapter", "tags", "estimated_minutes"] {
            assert!(lesson.get(absent).is_none(), "{absent}");
        }

        assert_eq!(read_lesson_kind(&lesson_dir).unwrap(), "generated");
        assert_eq!(
            read_exercise_dependencies(&lesson_dir).unwrap(),
            vec!["rand"]
        );
        let OutputJudge::Test { judge_tests_rs, .. } = &output.judge else {
            unreachable!()
        };
        assert_eq!(
            read_exercise_judge(&lesson_dir).unwrap(),
            ExerciseJudge::Test {
                target: "src/lib.rs".into(),
                judge_tests: judge_tests_rs.clone(),
                case_labels: output.case_labels.clone(),
                min_learner_tests: NonZeroU32::new(1),
            }
        );
        let exercise = lesson_dir.join("exercise");
        assert_eq!(
            read_exercise_files(&exercise.join("starter")).unwrap(),
            output.starter_files
        );
        assert_eq!(
            read_exercise_files(&exercise.join("solution")).unwrap(),
            output.solution_files
        );
        assert!(!exercise.join("cases.json").exists());
    }

    #[test]
    fn a_parsed_output_is_written_and_read_back_by_the_content_readers() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = create(&dir);
        let text = json!({
            "title": "t",
            "summary": "s",
            "primary_elements": ["ownership.move"],
            "secondary_elements": [],
            "layout": "single",
            "judge": { "mode": "test", "target": "src/main.rs" },
            "dependencies": [],
            "readonly_files": [],
            "case_labels": {},
            "problem_md": "## 問題\n",
            "explanation_md": "## 考え方\n",
            "starter_files": { "src/main.rs": "fn main() {}\n" },
            "solution_files": { "src/main.rs": "fn main() {}\n" },
            "cases": null,
            "judge_tests_rs": "use super::*;\n"
        })
        .to_string();
        let output = parse_generation_output(&format!("```json\n{text}\n```")).unwrap();
        dir.save_generated_exercise(&id, &output, at("2026-10-31T14:02:10+09:00"))
            .unwrap()
            .unwrap();

        let lesson_dir = temp.path().join("generated").join(&id);
        assert_eq!(
            read_exercise_judge(&lesson_dir).unwrap(),
            ExerciseJudge::Test {
                target: "src/main.rs".into(),
                judge_tests: "use super::*;\n".into(),
                case_labels: BTreeMap::new(),
                min_learner_tests: None,
            }
        );
        assert!(
            read_json(&lesson_dir.join("lesson.json"))["exercise"]["judge"]
                .get("min_learner_tests")
                .is_none()
        );
    }

    #[test]
    fn writing_again_leaves_no_files_from_the_earlier_write() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = create(&dir);
        dir.save_generated_exercise(&id, &test_multi(), at("2026-10-31T14:02:10+09:00"))
            .unwrap();
        dir.save_generated_exercise(&id, &stdout_single(), at("2026-10-31T14:03:00+09:00"))
            .unwrap();

        let exercise = temp.path().join("generated").join(&id).join("exercise");
        assert_eq!(
            read_exercise_files(&exercise.join("starter")).unwrap(),
            stdout_single().starter_files
        );
        assert!(!exercise.join("judge_tests.rs").exists());
        assert!(exercise.join("cases.json").exists());
    }

    #[test]
    fn nothing_is_written_without_a_readable_meta() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        assert_eq!(
            dir.save_generated_exercise(
                "20261031T140000",
                &stdout_single(),
                at("2026-10-31T14:02:10+09:00")
            )
            .unwrap(),
            None
        );
        assert!(!temp.path().join("generated").exists());

        let id = create(&dir);
        let meta = temp.path().join("generated").join(&id).join("meta.json");
        fs::write(&meta, "{}").unwrap();
        assert_eq!(
            dir.save_generated_exercise(&id, &stdout_single(), at("2026-10-31T14:02:10+09:00"))
                .unwrap(),
            None
        );
        assert_eq!(fs::read_to_string(&meta).unwrap(), "{}");
        assert!(
            !temp
                .path()
                .join("generated")
                .join(&id)
                .join("exercise")
                .exists()
        );
        assert!(
            !temp
                .path()
                .join("generated")
                .join(&id)
                .join("lesson.json")
                .exists()
        );
    }

    #[test]
    fn a_file_path_outside_the_directory_is_rejected() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = create(&dir);
        let mut output = stdout_single();
        output.starter_files = files(&[("../../../escape.rs", "")]);
        assert!(matches!(
            dir.save_generated_exercise(&id, &output, at("2026-10-31T14:02:10+09:00")),
            Err(StorageError::InvalidPath { .. })
        ));
        assert!(!temp.path().join("escape.rs").exists());
        assert_eq!(
            dir.read_generation_meta(&id).unwrap().unwrap().status,
            GenerationStatus::Generating
        );
    }
}
