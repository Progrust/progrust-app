//! ジョブのコマンド（spec/architecture/commands/jobs.md）。

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};

use super::error::CommandError;
use crate::content::ContentDir;
use crate::jobs::events::{JobView, emit_job_updated, in_order, job_view};
use crate::jobs::executor;
use crate::storage::AppDataDir;

/// `list_jobs` の戻り値。
#[derive(Debug, Clone, Serialize)]
pub struct JobList {
    /// `jobs.json` にあるジョブ。登録の古い順。
    pub jobs: Vec<JobView>,
}

/// `jobs.json` にあるジョブを、登録の古い順に返す。
#[tauri::command(rename_all = "snake_case")]
pub fn list_jobs(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<JobList, CommandError> {
    // `jobs.json` の `jobs` は、登録した順に並ぶ。
    let jobs = data_dir
        .read_jobs()?
        .jobs
        .into_iter()
        .map(|job| JobView::new(job, Some(content.inner()), Some(data_dir.inner())))
        .collect();
    Ok(JobList { jobs })
}

/// `failed` のジョブを `pending` に戻し（`attempts` を `0`、`next_attempt_at` を `null`）、再実行を受け付けた後の
/// ジョブを返す。`job_updated` も送る。ジョブが無いときは `not_found`、`failed` でないときと、`type` が `generate`
/// のとき（生成の失敗は生成問題一覧で扱う。ADR 0310）は `invalid_state`。
#[tauri::command(rename_all = "snake_case")]
pub fn retry_job<R: Runtime>(app: AppHandle<R>, job_id: String) -> Result<JobView, CommandError> {
    let data_dir = app.state::<AppDataDir>();
    let now = executor::now(&app);
    let job = in_order(|| {
        let job = data_dir.retry_failed_job(&job_id, now)?;
        emit_job_updated(&app, job.clone());
        Ok::<_, CommandError>(job)
    })?;
    executor::wake(&app);
    Ok(job_view(&app, job))
}
