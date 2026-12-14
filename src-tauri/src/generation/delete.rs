//! 生成問題の削除（spec/exercise-generation/list-and-exercise.md「削除」、spec/architecture/commands/generation.md
//! 「delete_generated」、spec/claude-integration/job-queue.md「保持」、ADR 0312、ADR 0313）。
//!
//! リセット（[`crate::reset`]）と同じく、次の順に行う。
//!
//! 1. ジョブを実行する仕組みが、新しいジョブを始めないようにする（[`crate::jobs::executor::pause`]）。
//! 2. 生成問題があり、その試行セッションの記録ジョブが `pending` でも `running` でもないことを確かめる。
//! 3. 実行中のジョブがその生成問題の generate ジョブなら、止め（出力を保存しない）、`claude` のプロセスと検証のビルドが
//!    終わり、`jobs.json` から消えるまで待つ。
//! 4. その生成問題の generate ジョブ（状態によらない）と、`failed` の記録ジョブを `jobs.json` から消す。
//! 5. 下書き（`drafts/gen-{generation_id}.json`）と、生成問題のディレクトリ（`generated/{generation_id}/`）を消す。
//! 6. 新しいジョブを始めてよいことにし、実行のスレッドを起こす（1 の戻り値を捨てる。失敗したときも同じ）。
//!
//! 止まる前に消すと、止めたジョブが、消した後に書き込むおそれが残るので、止まってから消す。消したジョブについては
//! `job_updated` を送らない（spec/architecture/commands/jobs.md「イベント」）。学習記録・分析ファイル・試行ログは
//! 消さない。

use std::fmt;

use tauri::{AppHandle, Manager, Runtime};

use super::list::{is_recording, record_job_generation_id};
use crate::commands::error::{CommandError, ErrorCode};
use crate::jobs::executor::{self, JobExecutor, StopDisposition};
use crate::jobs::{Job, JobStatus, JobType};
use crate::storage::{AppDataDir, StorageError};

/// 生成問題を削除できなかった理由。
#[derive(Debug)]
pub enum DeleteGeneratedError {
    /// その生成問題が無い（`meta.json` が無いか読み込めない）。コマンドのエラー `not_found`。
    NotFound,
    /// その生成問題の試行セッションの記録ジョブが `pending` か `running`。コマンドのエラー `invalid_state`。
    Recording,
    /// 学習者データを読み書きできなかった。
    Storage(StorageError),
}

impl From<StorageError> for DeleteGeneratedError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl fmt::Display for DeleteGeneratedError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotFound => write!(f, "生成問題が無い"),
            Self::Recording => write!(f, "生成問題の試行セッションの記録ジョブが終わっていない"),
            Self::Storage(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for DeleteGeneratedError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Storage(error) => Some(error),
            Self::NotFound | Self::Recording => None,
        }
    }
}

impl From<DeleteGeneratedError> for CommandError {
    fn from(error: DeleteGeneratedError) -> Self {
        match error {
            DeleteGeneratedError::NotFound => CommandError {
                code: ErrorCode::NotFound,
                message: "生成問題が見つかりません。".into(),
                detail: None,
            },
            DeleteGeneratedError::Recording => CommandError {
                code: ErrorCode::InvalidState,
                message: "学習記録を作っている間は、削除できません。".into(),
                detail: None,
            },
            DeleteGeneratedError::Storage(error) => error.into(),
        }
    }
}

/// `job` が、生成問題 `generation_id` を削除するときに `jobs.json` から消すジョブか。その生成問題の generate ジョブ
/// （状態によらない）と、その生成問題の試行セッションの `failed` の記録ジョブ。
fn removed_with(job: &Job, generation_id: &str) -> bool {
    match job.job_type {
        JobType::Generate => job.generation_id.as_deref() == Some(generation_id),
        JobType::Record => {
            job.status == JobStatus::Failed && record_job_generation_id(job) == Some(generation_id)
        }
        JobType::Analysis | JobType::Rebuild => false,
    }
}

/// `jobs` に、生成問題 `generation_id` の試行セッションの、`pending` か `running` の記録ジョブがあるか。
fn has_recording(jobs: &[Job], generation_id: &str) -> bool {
    jobs.iter()
        .any(|job| is_recording(job) && record_job_generation_id(job) == Some(generation_id))
}

impl AppDataDir {
    /// 生成問題 `generation_id` を削除するときに消すジョブ（[`removed_with`]）を、`jobs.json` から消し、消したジョブを
    /// 返す。その生成問題の試行セッションの記録ジョブが `pending` か `running` のときは、何も消さずに
    /// [`DeleteGeneratedError::Recording`] を返す。確かめるのと消すのを、1 回の「読んで、変えて、書く」で行う。
    /// `job_updated` は送らない。
    pub fn remove_generation_jobs(
        &self,
        generation_id: &str,
    ) -> Result<Vec<Job>, DeleteGeneratedError> {
        self.update_jobs(|file| {
            if has_recording(&file.jobs, generation_id) {
                return Err(DeleteGeneratedError::Recording);
            }
            let (removed, kept) = std::mem::take(&mut file.jobs)
                .into_iter()
                .partition(|job| removed_with(job, generation_id));
            file.jobs = kept;
            Ok(removed)
        })?
    }
}

/// 生成問題 `generation_id` を削除する（このモジュールの先頭の順）。生成問題が無いときは
/// [`DeleteGeneratedError::NotFound`]、その試行セッションの記録ジョブが `pending` か `running` のときは
/// [`DeleteGeneratedError::Recording`] で、どちらも何も止めず、何も消さない。
///
/// 止めたジョブが終わるのを待つので、メインスレッドでは呼ばない。
pub fn delete_generated<R: Runtime>(
    app: &AppHandle<R>,
    data_dir: &AppDataDir,
    generation_id: &str,
) -> Result<(), DeleteGeneratedError> {
    // 止めてから `jobs.json` から消すまでの間に、その生成問題の待っている generate ジョブが選ばれないように、先に
    // 新しいジョブを始めないようにする。
    let _paused = executor::pause(app);
    if data_dir.read_generation_meta(generation_id)?.is_none() {
        return Err(DeleteGeneratedError::NotFound);
    }
    if has_recording(&data_dir.read_jobs()?.jobs, generation_id) {
        return Err(DeleteGeneratedError::Recording);
    }
    if let Some(executor) = app.try_state::<JobExecutor>() {
        executor.stop_running_generate_job(generation_id, StopDisposition::Discard);
    }
    // 止めたジョブは、止まったときに消えている。止める前に処理が終わって `done`・`failed`・再実行待ちで残ったものと、
    // 待っているものを、ここで消す。
    data_dir.remove_generation_jobs(generation_id)?;
    // ディレクトリを消せずに終わっても、もう一度削除できるように、下書きを先に消す。
    data_dir.delete_generated_draft(generation_id)?;
    data_dir.delete_generated_dir(generation_id)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::{JobsFile, SCHEMA_VERSION};

    const ID: &str = "20261031T140000";
    const OTHER: &str = "20261031T140000-2";

    fn job(job_id: &str, job_type: JobType, status: JobStatus) -> Job {
        Job {
            job_id: job_id.into(),
            job_type,
            session_id: None,
            record_id: None,
            generation_id: None,
            status,
            attempts: 0,
            next_attempt_at: None,
            last_error: None,
            created_at: "2026-10-31T15:00:00+09:00".into(),
            updated_at: "2026-10-31T15:00:00+09:00".into(),
        }
    }

    fn generate(job_id: &str, generation_id: &str, status: JobStatus) -> Job {
        Job {
            generation_id: Some(generation_id.into()),
            ..job(job_id, JobType::Generate, status)
        }
    }

    fn record(job_id: &str, lesson_id: &str, status: JobStatus) -> Job {
        Job {
            session_id: Some(format!("20261031T150000_{lesson_id}")),
            ..job(job_id, JobType::Record, status)
        }
    }

    fn write_jobs(dir: &AppDataDir, jobs: Vec<Job>) {
        dir.write_json(
            "jobs.json",
            &JobsFile {
                schema_version: SCHEMA_VERSION,
                jobs,
            },
        )
        .unwrap();
    }

    fn ids(jobs: &[Job]) -> Vec<&str> {
        jobs.iter().map(|job| job.job_id.as_str()).collect()
    }

    /// その生成問題の generate ジョブ（状態によらない）と `failed` の記録ジョブだけを消す。ほかの生成問題とレッスンの
    /// ジョブ、`done` の記録ジョブ、分析・再構築のジョブは残す。
    #[test]
    fn only_generate_jobs_and_failed_record_jobs_of_the_problem_are_removed() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let gen_lesson = format!("gen-{ID}");
        let other_lesson = format!("gen-{OTHER}");
        write_jobs(
            &dir,
            vec![
                generate("g-pending", ID, JobStatus::Pending),
                generate("g-running", ID, JobStatus::Running),
                generate("g-done", ID, JobStatus::Done),
                generate("g-failed", ID, JobStatus::Failed),
                generate("g-other", OTHER, JobStatus::Failed),
                record("r-done", &gen_lesson, JobStatus::Done),
                record("r-failed", &gen_lesson, JobStatus::Failed),
                record("r-other", &other_lesson, JobStatus::Failed),
                record("r-lesson", "ch04-04", JobStatus::Failed),
                job("analysis", JobType::Analysis, JobStatus::Failed),
                job("rebuild", JobType::Rebuild, JobStatus::Pending),
            ],
        );
        let removed = dir.remove_generation_jobs(ID).unwrap();
        assert_eq!(
            ids(&removed),
            ["g-pending", "g-running", "g-done", "g-failed", "r-failed"]
        );
        assert_eq!(
            ids(&dir.read_jobs().unwrap().jobs),
            [
                "g-other", "r-done", "r-other", "r-lesson", "analysis", "rebuild"
            ]
        );
    }

    /// その生成問題の試行セッションの記録ジョブが `pending` か `running` なら、何も消さない。ほかの生成問題の記録ジョブは
    /// 妨げにならない。
    #[test]
    fn nothing_is_removed_while_a_record_job_of_the_problem_is_unfinished() {
        let gen_lesson = format!("gen-{ID}");
        for status in [JobStatus::Pending, JobStatus::Running] {
            let temp = tempfile::tempdir().unwrap();
            let dir = AppDataDir::new(temp.path());
            let jobs = vec![
                generate("g-done", ID, JobStatus::Done),
                record("r-failed", &gen_lesson, JobStatus::Failed),
                record("r-unfinished", &gen_lesson, status),
            ];
            write_jobs(&dir, jobs.clone());
            assert!(matches!(
                dir.remove_generation_jobs(ID),
                Err(DeleteGeneratedError::Recording)
            ));
            assert_eq!(dir.read_jobs().unwrap().jobs, jobs);
        }

        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        write_jobs(
            &dir,
            vec![
                generate("g-done", ID, JobStatus::Done),
                record("r-other", &format!("gen-{OTHER}"), JobStatus::Running),
            ],
        );
        assert_eq!(ids(&dir.remove_generation_jobs(ID).unwrap()), ["g-done"]);
        assert_eq!(ids(&dir.read_jobs().unwrap().jobs), ["r-other"]);
    }

    /// 消すジョブが無いときは、`jobs.json` を作らない。
    #[test]
    fn without_jobs_nothing_is_written() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        assert!(dir.remove_generation_jobs(ID).unwrap().is_empty());
        assert!(!temp.path().join("jobs.json").exists());
    }
}
