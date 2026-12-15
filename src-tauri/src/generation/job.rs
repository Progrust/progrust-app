//! generate ジョブと生成問題の `meta.json` をつなぐ部品（spec/exercise-generation/storage.md、ADR 0314、ADR 0322）。
//!
//! - [`start_generate_job`]: generate ジョブを始めるときに `meta.json` を読み、生成中でなければ、`claude` を呼ばずに
//!   ジョブを終える結果を決める。generate の処理が、最初に呼ぶ。
//! - [`AppDataDir::fail_interrupted_generations`]: 起動時の整えで、generate ジョブが `jobs.json` に無い生成中の問題を
//!   `failed` にする。
//! - ジョブが `failed` になったときに `meta.json` を `failed` にするのは、ジョブの実行の仕組み
//!   （[`crate::jobs::executor`]）が行う。

use chrono::{DateTime, FixedOffset, Timelike};

use super::meta::{FailGenerating, GenerationMeta, GenerationStatus};
use crate::jobs::executor::JobOutcome;
use crate::jobs::{Job, JobFailure, JobType};
use crate::storage::{AppDataDir, StorageError};

/// 起動時に、ジョブの無い生成中の問題の `error` に書く理由。
pub const INTERRUPTED: &str = "生成が中断されました";

/// generate ジョブを始めるときの、`meta.json` を読んだ結果（[`start_generate_job`]）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum GenerateStart {
    /// 生成中（`generating`）。この `meta.json` の設定で生成する。
    Generate(Box<GenerationMeta>),
    /// 生成中でない。`claude` を呼ばずに、この結果でジョブを終える。
    Finish(JobOutcome),
}

/// generate ジョブ `job` を始めるときに、その生成問題の `meta.json` を読み、生成するかを決める。
///
/// - `generating` なら、[`GenerateStart::Generate`]。
/// - `ready`（保存した後、ジョブを `done` にする前にアプリが止まったとき）なら、ジョブを `done` にする。
/// - `failed` のときと、`meta.json` が無いか読み込めないとき（ジョブに `generation_id` が無いときも）は、再実行せずに
///   ジョブを `failed` にする。何度やり直しても、生成する先が無いからである。
/// - `meta.json` をファイルとして読めない（読み込みの権限が無いなど）ときは、ふつうの失敗にする（再実行を待つ）。
///   一時的なことがあるからである。
pub fn start_generate_job(data_dir: &AppDataDir, job: &Job) -> GenerateStart {
    let Some(generation_id) = job.generation_id.as_deref() else {
        return GenerateStart::Finish(JobOutcome::FailedWithoutRetry(JobFailure::other(
            "generate ジョブに、生成問題の generation_id がありません。",
        )));
    };
    match data_dir.read_generation_meta(generation_id) {
        Ok(Some(meta)) => match meta.status {
            GenerationStatus::Generating => GenerateStart::Generate(Box::new(meta)),
            GenerationStatus::Ready => GenerateStart::Finish(JobOutcome::Done),
            GenerationStatus::Failed => GenerateStart::Finish(JobOutcome::FailedWithoutRetry(
                JobFailure::other("生成問題は、既に失敗になっています。"),
            )),
        },
        Ok(None) => GenerateStart::Finish(JobOutcome::FailedWithoutRetry(JobFailure::other(
            "生成問題の meta.json が無いか、読み込めません。",
        ))),
        Err(error) => GenerateStart::Finish(JobOutcome::Failed(JobFailure::other(format!(
            "生成問題の meta.json を読めません: {error}"
        )))),
    }
}

impl AppDataDir {
    /// 起動時の整え。`status` が `generating` で、`jobs.json` にその `generation_id` の generate ジョブ（状態を
    /// 問わない）が無い生成問題を、`failed`（`error` は「生成が中断されました」）にする
    /// （spec/exercise-generation/storage.md）。`failed` にした生成問題の `meta.json` を返す。
    ///
    /// - 対象は、`started_at`（起動時の整えを始めた時刻）の秒より前に依頼した（`created_at` の）生成問題だけである。
    ///   起動した後に依頼した問題は、`meta.json` を作ってから generate ジョブを登録するまでの間に、ジョブが無いように
    ///   見えるからである（ADR 0322）。`created_at` が日時として読めない問題は、前に依頼したものとする。
    /// - 1 件の `meta.json` を読み書きできなくても、ほかの問題を続ける（読み書きできなかったことは標準エラー出力に
    ///   書く。ADR 0327）。
    pub fn fail_interrupted_generations(
        &self,
        started_at: DateTime<FixedOffset>,
    ) -> Result<Vec<GenerationMeta>, StorageError> {
        let jobs = self.read_jobs()?.jobs;
        let has_job = |generation_id: &str| {
            jobs.iter().any(|job| {
                job.job_type == JobType::Generate
                    && job.generation_id.as_deref() == Some(generation_id)
            })
        };
        let started_second = started_at.with_nanosecond(0).unwrap_or(started_at);
        let mut failed = Vec::new();
        let listing = self.list_generated_with_unreadable()?;
        for unreadable in &listing.unreadable {
            eprintln!(
                "生成問題 {} の meta.json を読めないので、中断されたものか確かめられない: {}",
                unreadable.generation_id, unreadable.error
            );
        }
        for problem in listing.problems {
            let meta = problem.meta;
            let requested_before = DateTime::parse_from_rfc3339(&meta.created_at)
                .ok()
                .is_none_or(|created_at| created_at < started_second);
            if meta.status != GenerationStatus::Generating
                || !requested_before
                || has_job(&meta.generation_id)
            {
                continue;
            }
            match self.fail_generating(&meta.generation_id, INTERRUPTED) {
                Ok(FailGenerating::Failed(meta)) => failed.push(*meta),
                Ok(FailGenerating::Unchanged) => {}
                Ok(FailGenerating::Unreadable(error)) | Err(error) => eprintln!(
                    "生成問題 {} を、中断されたものとして失敗にできない: {error}",
                    meta.generation_id
                ),
            }
        }
        Ok(failed)
    }
}

#[cfg(test)]
mod tests {
    use std::fs;

    use super::*;
    use crate::generation::GenerationSettings;
    use crate::jobs::{JobStatus, JobsFile, SCHEMA_VERSION as JOBS_SCHEMA_VERSION};

    fn at(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).unwrap()
    }

    fn settings() -> GenerationSettings {
        GenerationSettings {
            focus_weak: false,
            elements: vec!["ownership.move".into()],
            difficulty: 2,
            message: String::new(),
        }
    }

    fn generate_job(job_id: &str, generation_id: Option<&str>, status: JobStatus) -> Job {
        Job {
            job_id: job_id.into(),
            job_type: JobType::Generate,
            session_id: None,
            record_id: None,
            generation_id: generation_id.map(String::from),
            status,
            attempts: 0,
            next_attempt_at: None,
            last_error: None,
            created_at: "2026-10-31T14:00:00+09:00".into(),
            updated_at: "2026-10-31T14:00:00+09:00".into(),
        }
    }

    fn write_jobs(dir: &AppDataDir, jobs: Vec<Job>) {
        dir.write_json(
            "jobs.json",
            &JobsFile {
                schema_version: JOBS_SCHEMA_VERSION,
                jobs,
            },
        )
        .unwrap();
    }

    fn status(dir: &AppDataDir, generation_id: &str) -> GenerationStatus {
        dir.read_generation_meta(generation_id)
            .unwrap()
            .unwrap()
            .status
    }

    #[test]
    fn a_generating_problem_is_generated() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let meta = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap();
        let job = generate_job("job-1", Some(&meta.generation_id), JobStatus::Running);
        assert_eq!(
            start_generate_job(&dir, &job),
            GenerateStart::Generate(Box::new(meta))
        );
    }

    #[test]
    fn a_ready_problem_finishes_the_job_as_done() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;
        let path = temp.path().join(format!("generated/{id}/meta.json"));
        let text = fs::read_to_string(&path)
            .unwrap()
            .replace("\"generating\"", "\"ready\"");
        fs::write(&path, &text).unwrap();

        let job = generate_job("job-1", Some(&id), JobStatus::Running);
        assert_eq!(
            start_generate_job(&dir, &job),
            GenerateStart::Finish(JobOutcome::Done)
        );
        // meta.json は変えない。
        assert_eq!(fs::read_to_string(&path).unwrap(), text);
    }

    #[test]
    fn failed_missing_or_unreadable_problems_fail_the_job_without_retry() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let failed = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;
        assert!(matches!(
            dir.fail_generating(&failed, "前の理由").unwrap(),
            FailGenerating::Failed(_)
        ));
        let unreadable = dir
            .create_generation(settings(), at("2026-10-31T15:00:00+09:00"))
            .unwrap()
            .generation_id;
        let unreadable_path = temp
            .path()
            .join(format!("generated/{unreadable}/meta.json"));
        fs::write(&unreadable_path, "{ 壊れている").unwrap();

        for generation_id in [
            Some(failed.as_str()),
            Some(unreadable.as_str()),
            Some("20261031T160000"),
            None,
        ] {
            let job = generate_job("job-1", generation_id, JobStatus::Running);
            assert!(
                matches!(
                    start_generate_job(&dir, &job),
                    GenerateStart::Finish(JobOutcome::FailedWithoutRetry(_))
                ),
                "{generation_id:?}"
            );
        }
        // 何も書き換えず、無い問題のディレクトリも作らない。
        let meta = dir.read_generation_meta(&failed).unwrap().unwrap();
        assert_eq!(meta.error.as_deref(), Some("前の理由"));
        assert_eq!(
            fs::read_to_string(&unreadable_path).unwrap(),
            "{ 壊れている"
        );
        assert!(!temp.path().join("generated/20261031T160000").exists());
    }

    #[test]
    fn startup_fails_generating_problems_without_a_generate_job() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let created = |time: &str| {
            dir.create_generation(settings(), at(time))
                .unwrap()
                .generation_id
        };
        let orphan = created("2026-10-31T14:00:00+09:00");
        let pending = created("2026-10-31T14:01:00+09:00");
        let failed_job = created("2026-10-31T14:02:00+09:00");
        let already_failed = created("2026-10-31T14:03:00+09:00");
        dir.fail_generating(&already_failed, "前の理由").unwrap();
        // 起動した後（同じ秒を含む）に依頼した問題は、まだジョブが登録されていなくても変えない。
        let same_second = created("2026-10-31T15:00:00+09:00");
        let after_start = created("2026-10-31T15:00:01+09:00");
        write_jobs(
            &dir,
            vec![
                generate_job("job-1", Some(&pending), JobStatus::Pending),
                generate_job("job-2", Some(&failed_job), JobStatus::Failed),
                // 別の種類のジョブが同じ値を持っていても、generate ジョブとは数えない。
                Job {
                    job_type: JobType::Record,
                    session_id: Some(orphan.clone()),
                    ..generate_job("job-3", Some(&orphan), JobStatus::Pending)
                },
            ],
        );

        let started_at = at("2026-10-31T15:00:00.500+09:00");
        let failed = dir.fail_interrupted_generations(started_at).unwrap();
        let ids: Vec<&str> = failed
            .iter()
            .map(|meta| meta.generation_id.as_str())
            .collect();
        assert_eq!(ids, [orphan.as_str()]);
        let meta = dir.read_generation_meta(&orphan).unwrap().unwrap();
        assert_eq!(meta.status, GenerationStatus::Failed);
        assert_eq!(meta.error.as_deref(), Some("生成が中断されました"));

        for id in [&pending, &failed_job, &same_second, &after_start] {
            assert_eq!(status(&dir, id), GenerationStatus::Generating, "{id}");
        }
        let meta = dir.read_generation_meta(&already_failed).unwrap().unwrap();
        assert_eq!(meta.error.as_deref(), Some("前の理由"));
    }

    #[test]
    fn startup_without_jobs_json_fails_every_earlier_generating_problem() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let id = dir
            .create_generation(settings(), at("2026-10-31T14:00:00+09:00"))
            .unwrap()
            .generation_id;
        let failed = dir
            .fail_interrupted_generations(at("2026-10-31T15:00:00+09:00"))
            .unwrap();
        assert_eq!(failed.len(), 1);
        assert_eq!(status(&dir, &id), GenerationStatus::Failed);
        // 生成問題が無いときは、何もしない。
        let empty = tempfile::tempdir().unwrap();
        let empty = AppDataDir::new(empty.path());
        assert!(
            empty
                .fail_interrupted_generations(at("2026-10-31T15:00:00+09:00"))
                .unwrap()
                .is_empty()
        );
    }

    /// `meta.json` をファイルとして読めない生成問題が 1 件あっても、ほかの生成中の問題を失敗にする（ADR 0327）。
    #[test]
    fn startup_skips_a_problem_whose_meta_cannot_be_read_as_a_file() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let created = |time: &str| {
            dir.create_generation(settings(), at(time))
                .unwrap()
                .generation_id
        };
        let first = created("2026-10-31T14:00:00+09:00");
        let blocked = created("2026-10-31T14:01:00+09:00");
        let last = created("2026-10-31T14:02:00+09:00");
        let blocked_meta = temp.path().join(format!("generated/{blocked}/meta.json"));
        fs::remove_file(&blocked_meta).unwrap();
        fs::create_dir(&blocked_meta).unwrap();

        let failed = dir
            .fail_interrupted_generations(at("2026-10-31T15:00:00+09:00"))
            .unwrap();
        let mut ids: Vec<&str> = failed
            .iter()
            .map(|meta| meta.generation_id.as_str())
            .collect();
        ids.sort_unstable();
        assert_eq!(ids, [first.as_str(), last.as_str()]);
        assert!(blocked_meta.is_dir());
    }
}
