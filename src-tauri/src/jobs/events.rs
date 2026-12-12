//! ジョブをフロントエンドに渡す形（spec/architecture/commands/jobs.md「ジョブの形」）と、イベント `job_updated`。
//!
//! - ジョブは、`jobs.json` の項目に、対象の表示名 `target_title` を足した形（[`JobView`]）で渡す。
//! - `jobs.json` を変えてイベントを送るところは、どれも [`in_order`] の中で、変えてから送る。登録・実行・再実行が
//!   別のスレッドで重なっても、イベントが `jobs.json` を変えた順に届く（登録の `pending` が、実行の `running` の
//!   後に届くことがない）。

use std::sync::{Mutex, PoisonError};

use serde::Serialize;
use tauri::{AppHandle, Emitter, Manager, Runtime};

use super::{Job, JobType};
use crate::attempts::lesson_id_of;
use crate::content::ContentDir;

/// ジョブを登録したときと、ジョブの状態が変わるたびに送るイベントの名前。
pub const JOB_UPDATED: &str = "job_updated";

/// `jobs.json` を変えてイベントを送るまでを、1 つずつ行うためのロック。
static ORDER: Mutex<()> = Mutex::new(());

/// `change`（`jobs.json` を変えて、イベントを送る）を、ほかの `jobs.json` の変更とイベントと重ならないように行う。
pub(crate) fn in_order<T>(change: impl FnOnce() -> T) -> T {
    let _guard = ORDER.lock().unwrap_or_else(PoisonError::into_inner);
    change()
}

/// フロントエンドに渡すジョブ。`jobs.json` のジョブの項目と、対象の表示名。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct JobView {
    #[serde(flatten)]
    pub job: Job,
    /// ジョブの対象の表示名。`record` は試行セッションのレッスンのタイトル（レッスンが見つからなければ `None`）。
    /// `analysis` は、学習記録を読む部品ができるまで `None`。`rebuild` は `None`。
    pub target_title: Option<String>,
}

impl JobView {
    /// `job` に、教材 `content` から決めた対象の表示名を足す。教材が無いときは、表示名を `None` にする。
    pub fn new(job: Job, content: Option<&ContentDir>) -> Self {
        let target_title = content.and_then(|content| target_title(&job, content));
        Self { job, target_title }
    }
}

/// ジョブの対象の表示名。決められないとき（レッスンが無い、`lesson.json` を読めないなど）は `None`。
fn target_title(job: &Job, content: &ContentDir) -> Option<String> {
    match job.job_type {
        JobType::Record => {
            let lesson_id = lesson_id_of(job.session_id.as_deref()?)?;
            let lesson = content.lesson_definition(lesson_id).ok()?;
            lesson.get("title")?.as_str().map(String::from)
        }
        // `analysis` の学習記録の `title` は、学習記録を読む部品ができてから、分析ジョブのタスクで足す。
        // `generate` の生成問題の `title` は、M7 で足す。
        JobType::Analysis | JobType::Rebuild | JobType::Generate => None,
    }
}

/// イベント `job_updated` の内容。
#[derive(Debug, Clone, Serialize)]
pub struct JobUpdated {
    /// 状態が変わった後のジョブ。
    pub job: JobView,
}

/// `job` を、フロントエンドに渡す形にする。教材は、アプリの状態に置いた [`ContentDir`] を使う。
pub fn job_view<R: Runtime>(app: &AppHandle<R>, job: Job) -> JobView {
    let content = app.try_state::<ContentDir>();
    JobView::new(job, content.as_deref())
}

/// `job_updated` を送る。[`in_order`] の中で、`jobs.json` を変えた後に呼ぶ。
pub(crate) fn emit_job_updated<R: Runtime>(app: &AppHandle<R>, job: Job) {
    let payload = JobUpdated {
        job: job_view(app, job),
    };
    // 送れなくても（ウィンドウがまだ無いなど）、画面は list_jobs で読む。
    let _ = app.emit(JOB_UPDATED, payload);
}
