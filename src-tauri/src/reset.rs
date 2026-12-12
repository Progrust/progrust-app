//! 設定画面の「分析のみリセット」と「学習履歴をすべてリセット」（spec/screens/settings-screen.md「設定項目」
//! 「リセット操作」、spec/architecture/commands/learning-record.md「reset_analysis」「reset_all」、ADR 0295、ADR 0036）。
//!
//! どちらも、次の順に行う。
//!
//! 1. ジョブを実行する仕組みが、新しいジョブを始めないようにする（[`crate::jobs::executor::pause`]）。
//! 2. 止めるジョブを止め、`claude` のプロセスが終わり、止めたジョブを `jobs.json` で `pending` に戻すか消すまで待つ。
//! 3. ファイルを書き換える・消す。
//! 4. 新しいジョブを始めてよいことにし、実行のスレッドを起こす（1 の戻り値を捨てる。失敗したときも同じ）。
//!
//! 止まる前に消すと、止めたジョブが、消した後に書き込むおそれが残るので、止まってから書き換える。

use tauri::{AppHandle, Manager, Runtime};

use crate::analysis::history::save_analysis_at;
use crate::analysis::{InitialAnalysisError, initial_analysis};
use crate::commands::error::{CommandError, ErrorCode};
use crate::jobs::JobType;
use crate::jobs::executor::{self, JobExecutor, StopDisposition};
use crate::records::templates::TemplateDir;
use crate::storage::{AppDataDir, StorageError};

/// 学習履歴をすべてリセットするときに消すディレクトリ（`{app_data_dir}` からの相対パス）。`generated/`・
/// `workspace/`・`logs/` と `settings.json` は消さない（ADR 0036）。
const RESET_ALL_DIRS: [&str; 4] = ["attempts", "records", "analysis", "drafts"];

/// リセットが失敗した理由。
#[derive(Debug)]
pub enum ResetError {
    /// 学習者データを読み書きできなかった。
    Storage(StorageError),
    /// テンプレートから初期の分析ファイルを作れなかった。
    Template(InitialAnalysisError),
    /// アプリの状態に、要るもの（学習者データのディレクトリ、テンプレート）が置かれていない。値はその名前。
    Missing(&'static str),
}

impl From<StorageError> for ResetError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl std::fmt::Display for ResetError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            Self::Storage(error) => write!(f, "{error}"),
            Self::Template(error) => write!(f, "{error}"),
            Self::Missing(name) => write!(f, "{name}を使えない"),
        }
    }
}

impl std::error::Error for ResetError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Storage(error) => Some(error),
            Self::Template(error) => Some(error),
            Self::Missing(_) => None,
        }
    }
}

impl From<ResetError> for CommandError {
    fn from(error: ResetError) -> Self {
        match error {
            ResetError::Storage(error) => error.into(),
            ResetError::Template(_) | ResetError::Missing(_) => CommandError {
                code: ErrorCode::Internal,
                message: "想定外のエラーが起きました。".into(),
                detail: Some(error.to_string()),
            },
        }
    }
}

fn state<'a, R: Runtime, T: Send + Sync + 'static>(
    app: &'a AppHandle<R>,
    name: &'static str,
) -> Result<tauri::State<'a, T>, ResetError> {
    app.try_state::<T>().ok_or(ResetError::Missing(name))
}

/// 分析のみリセットする。実行中のジョブが `analysis` か `rebuild` なら、止めて、出力を保存せずに `pending` に戻し
/// （`attempts` は増やさない）、止まってから、`analysis/analysis.md` をテンプレートで書く（旧版は `history/` に
/// 退避する）。`records/` は残す。ほかのジョブは止めない。止めたジョブは、この後に実行される。
///
/// 止めたジョブが終わるのを待つので、メインスレッドでは呼ばない。
pub fn reset_analysis<R: Runtime>(app: &AppHandle<R>) -> Result<(), ResetError> {
    let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;
    let templates = state::<R, TemplateDir>(app, "分析のテンプレート")?;
    let analysis = initial_analysis(&templates).map_err(ResetError::Template)?;

    let _paused = executor::pause(app);
    if let Some(executor) = app.try_state::<JobExecutor>() {
        executor.stop_running_job_of(
            &[JobType::Analysis, JobType::Rebuild],
            StopDisposition::Requeue,
        );
    }
    save_analysis_at(&data_dir, &analysis, executor::now(app).naive_local())?;
    Ok(())
}

/// 学習履歴をすべてリセットする。実行中のジョブを止めて捨て（出力を保存しない）、止まってから、`jobs.json`・
/// `attempts/`・`records/`・`analysis/`・`drafts/`・`progress.json` を消す。`generated/`・`settings.json`・
/// `workspace/` は消さない。ジョブを実行する仕組みは、そのまま、ジョブの無い `jobs.json` から続ける。
///
/// 止めたジョブが終わるのを待つので、メインスレッドでは呼ばない。
pub fn reset_all<R: Runtime>(app: &AppHandle<R>) -> Result<(), ResetError> {
    let data_dir = state::<R, AppDataDir>(app, "学習者データのディレクトリ")?;

    let _paused = executor::pause(app);
    if let Some(executor) = app.try_state::<JobExecutor>() {
        executor.stop_running_job(StopDisposition::Discard);
    }
    // 途中で失敗しても、消した学習記録を指すジョブが残らないように、`jobs.json` を先に消す。
    data_dir.remove_jobs()?;
    for dir in RESET_ALL_DIRS {
        data_dir.remove_dir_all(dir)?;
    }
    data_dir.remove_progress()?;
    Ok(())
}
