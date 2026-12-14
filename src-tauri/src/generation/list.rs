//! `list_generated` が返す生成問題の一覧（spec/architecture/commands/generation.md「list_generated」）。
//! 生成問題の `meta.json` と `lesson.json` の要素に、その生成問題の試行セッションの記録ジョブが終わっていないか
//! （`recording`。ADR 0313）を足す。

use std::collections::BTreeSet;

use serde::Serialize;

use super::id::generation_id_of;
use super::meta::{GeneratedProblem, GenerationMeta, GenerationStatus};
use crate::attempts::lesson_id_of;
use crate::jobs::{Job, JobStatus, JobType};

/// 生成問題一覧の 1 件。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GeneratedItem {
    pub meta: GenerationMeta,
    /// `lesson.json` の `primary_elements`。`lesson.json` が無いとき（`status` が `ready` でないとき）は `None`。
    pub primary_elements: Option<Vec<String>>,
    /// `lesson.json` の `secondary_elements`。`primary_elements` と同じく、無いときは `None`。
    pub secondary_elements: Option<Vec<String>>,
    /// その生成問題の試行セッションの記録ジョブが `pending` か `running` のとき `true`。
    pub recording: bool,
}

/// 生成問題 `problems`（新しい順）を、一覧の項目にする。`jobs` は `jobs.json` のジョブ。
///
/// - `primary_elements`・`secondary_elements` は、`status` が `ready` で、`lesson.json` を読めたときだけ入れる。
///   `ready` になる前（`lesson.json` を書いてから `meta.json` を `ready` にする前にアプリが止まったときを含む）は
///   `None` にする。
/// - `recording` は、記録ジョブの `session_id`（`{開始日時}_{lesson_id}`）から取り出したレッスン ID が
///   `gen-{generation_id}` のものが、`pending` か `running` のとき `true`。
pub fn generated_items(problems: Vec<GeneratedProblem>, jobs: &[Job]) -> Vec<GeneratedItem> {
    let recording = recording_generation_ids(jobs);
    problems
        .into_iter()
        .map(|problem| {
            let lesson = problem
                .lesson
                .filter(|_| problem.meta.status == GenerationStatus::Ready);
            GeneratedItem {
                recording: recording.contains(problem.meta.generation_id.as_str()),
                primary_elements: lesson
                    .as_ref()
                    .map(|lesson| lesson.primary_elements.clone()),
                secondary_elements: lesson.map(|lesson| lesson.secondary_elements),
                meta: problem.meta,
            }
        })
        .collect()
}

/// 記録ジョブが `pending` か `running` の試行セッションのうち、生成問題のものの `generation_id`。
pub fn recording_generation_ids(jobs: &[Job]) -> BTreeSet<&str> {
    jobs.iter()
        .filter(|job| is_recording(job))
        .filter_map(record_job_generation_id)
        .collect()
}

/// `job` が、`pending` か `running` の記録ジョブか（終わっていない記録ジョブ）。
pub(super) fn is_recording(job: &Job) -> bool {
    job.job_type == JobType::Record && matches!(job.status, JobStatus::Pending | JobStatus::Running)
}

/// `job` が生成問題の試行セッションの記録ジョブなら、その生成問題の `generation_id`。記録ジョブの `session_id`
/// （`{開始日時}_{lesson_id}`）から取り出したレッスン ID が `gen-{generation_id}` のときに返す。
pub(super) fn record_job_generation_id(job: &Job) -> Option<&str> {
    if job.job_type != JobType::Record {
        return None;
    }
    generation_id_of(lesson_id_of(job.session_id.as_deref()?)?)
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::generation::meta::{
        GeneratedLesson, GeneratedLessonExercise, GenerationSettings, LessonJudge,
    };
    use crate::generation::output::{JudgeMode, Layout};

    fn meta(generation_id: &str, status: GenerationStatus) -> GenerationMeta {
        GenerationMeta {
            schema_version: 1,
            generation_id: generation_id.into(),
            status,
            settings: GenerationSettings {
                focus_weak: false,
                elements: vec![],
                difficulty: 2,
                message: String::new(),
            },
            created_at: "2026-10-31T14:00:00+09:00".into(),
            ready_at: None,
            title: None,
            summary: None,
            error: None,
            completion_count: 0,
            last_completed_at: None,
            last_passed_session_id: None,
        }
    }

    fn lesson(generation_id: &str) -> GeneratedLesson {
        GeneratedLesson {
            id: format!("gen-{generation_id}"),
            kind: "generated".into(),
            title: "題".into(),
            summary: "概要".into(),
            primary_elements: vec!["ownership.move".into()],
            secondary_elements: vec!["borrow.shared".into()],
            exercise: GeneratedLessonExercise {
                layout: Layout::Single,
                judge: LessonJudge {
                    mode: JudgeMode::Stdout,
                    target: "main".into(),
                    min_learner_tests: None,
                },
                dependencies: vec![],
                readonly_files: vec![],
                case_labels: BTreeMap::new(),
            },
        }
    }

    fn record_job(session_id: &str, status: JobStatus) -> Job {
        Job {
            job_id: format!("job-{session_id}-{status:?}"),
            job_type: JobType::Record,
            session_id: Some(session_id.into()),
            record_id: None,
            generation_id: None,
            status,
            attempts: 0,
            next_attempt_at: None,
            last_error: None,
            created_at: "2026-10-31T14:00:00+09:00".into(),
            updated_at: "2026-10-31T14:00:00+09:00".into(),
        }
    }

    #[test]
    fn only_pending_and_running_record_jobs_of_generated_problems_are_recording() {
        let jobs = [
            record_job("20261031T150000_gen-20261031T140000", JobStatus::Pending),
            record_job("20261031T150000_gen-20261031T140001", JobStatus::Running),
            record_job("20261031T150000_gen-20261031T140002", JobStatus::Done),
            record_job("20261031T150000_gen-20261031T140003", JobStatus::Failed),
            record_job("20261031T150000_gen-20261031T140000-2", JobStatus::Pending),
            // 生成問題でないレッスンの記録ジョブ。
            record_job("20261031T150000_ch04-04", JobStatus::Pending),
            // 形の合わない `session_id`。
            record_job("gen-20261031T140004", JobStatus::Pending),
        ];
        let ids: Vec<&str> = recording_generation_ids(&jobs).into_iter().collect();
        assert_eq!(
            ids,
            ["20261031T140000", "20261031T140000-2", "20261031T140001"]
        );
    }

    #[test]
    fn jobs_other_than_record_jobs_do_not_make_problems_recording() {
        let mut generate = record_job("20261031T150000_gen-20261031T140000", JobStatus::Running);
        generate.job_type = JobType::Generate;
        generate.generation_id = Some("20261031T140000".into());
        assert!(recording_generation_ids(&[generate]).is_empty());
    }

    #[test]
    fn elements_come_from_the_lesson_only_when_ready() {
        let problems = vec![
            GeneratedProblem {
                meta: meta("20261031T140002", GenerationStatus::Ready),
                lesson: Some(lesson("20261031T140002")),
            },
            // `lesson.json` を書いた後、`ready` にする前に止まった生成問題。
            GeneratedProblem {
                meta: meta("20261031T140001", GenerationStatus::Generating),
                lesson: Some(lesson("20261031T140001")),
            },
            GeneratedProblem {
                meta: meta("20261031T140000", GenerationStatus::Failed),
                lesson: None,
            },
        ];
        let jobs = [record_job(
            "20261031T150000_gen-20261031T140000",
            JobStatus::Running,
        )];
        let items = generated_items(problems, &jobs);
        let ids: Vec<&str> = items
            .iter()
            .map(|item| item.meta.generation_id.as_str())
            .collect();
        assert_eq!(
            ids,
            ["20261031T140002", "20261031T140001", "20261031T140000"]
        );
        assert_eq!(
            items[0].primary_elements,
            Some(vec!["ownership.move".to_string()])
        );
        assert_eq!(
            items[0].secondary_elements,
            Some(vec!["borrow.shared".to_string()])
        );
        for item in &items[1..] {
            assert_eq!(item.primary_elements, None);
            assert_eq!(item.secondary_elements, None);
        }
        let recording: Vec<bool> = items.iter().map(|item| item.recording).collect();
        assert_eq!(recording, [false, false, true]);
    }

    #[test]
    fn items_serialize_in_the_spec_shape() {
        let item = generated_items(
            vec![GeneratedProblem {
                meta: meta("20261031T140000", GenerationStatus::Generating),
                lesson: None,
            }],
            &[],
        )
        .remove(0);
        let value = serde_json::to_value(&item).unwrap();
        let keys: Vec<&String> = value.as_object().unwrap().keys().collect();
        assert_eq!(
            keys,
            [
                "meta",
                "primary_elements",
                "recording",
                "secondary_elements"
            ]
        );
        assert_eq!(value["primary_elements"], serde_json::Value::Null);
        assert_eq!(value["recording"], false);
        assert_eq!(value["meta"]["status"], "generating");
    }
}
