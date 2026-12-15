//! 設定画面の「分析のみリセット」と「学習履歴をすべてリセット」（spec/screens/settings-screen.md「設定項目」
//! 「リセット操作」、spec/architecture/commands/learning-record.md「reset_analysis」「reset_all」、ADR 0295、ADR 0036、
//! ADR 0311）。
//!
//! どちらも、次の順に行う。
//!
//! 1. ジョブを実行する仕組みが、新しいジョブを始めないようにする（[`crate::jobs::executor::pause`]）。
//! 2. 止めるジョブを止め、`claude` のプロセス（generate ジョブなら、検証のビルドも）が終わり、止めたジョブを
//!    `jobs.json` で `pending` に戻すか消すまで待つ。
//! 3. ファイルを書き換える・消す。学習履歴をすべてリセットするときは、学習履歴のファイルを消した後に、生成問題の
//!    `meta.json` の完了の項目を初期値に戻し、生成中の問題を `failed` にする（生成問題そのものは残す）。
//! 4. 新しいジョブを始めてよいことにし、実行のスレッドを起こす（1 の戻り値を捨てる。失敗したときも同じ）。
//!
//! 止まる前に消すと、止めたジョブが、消した後に書き込むおそれが残るので、止まってから書き換える。止めた generate
//! ジョブは、生成した問題を保存しない（`ready` にしない）ので、止めた後に `failed` にした生成問題が、`ready` に
//! 書き換わることはない。

use tauri::{AppHandle, Manager, Runtime};

use crate::analysis::history::save_analysis_at;
use crate::analysis::{InitialAnalysisError, initial_analysis};
use crate::commands::error::{CommandError, ErrorCode};
use crate::generation::FailGenerating;
use crate::jobs::JobType;
use crate::jobs::executor::{self, JobExecutor, StopDisposition};
use crate::records::templates::TemplateDir;
use crate::storage::{AppDataDir, StorageError};

/// 学習履歴をすべてリセットするときに消すディレクトリ（`{app_data_dir}` からの相対パス）。`generated/`・
/// `workspace/`・`logs/` と `settings.json` は消さない。生成問題は、消さずに `meta.json` を書き換える
/// （[`reset_generated`]。ADR 0036、ADR 0311）。
const RESET_ALL_DIRS: [&str; 4] = ["attempts", "records", "analysis", "drafts"];

/// 学習履歴をすべてリセットしたときに、生成中だった生成問題の `error` に書く理由（spec/screens/settings-screen.md
/// 「設定項目」、ADR 0311）。
pub const STOPPED_BY_RESET: &str = "学習履歴のリセットで生成を止めました";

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

/// 学習履歴をすべてリセットする。実行中のジョブ（generate ジョブを含む）を止めて捨て（出力を保存しない）、止まって
/// から、`jobs.json`・`attempts/`・`records/`・`analysis/`・`drafts/`・`progress.json` を消し、生成問題の
/// `meta.json` の完了の項目を初期値に戻して、生成中の問題を `failed` にする（[`reset_generated`]）。
/// `generated/` の生成問題そのものと、`settings.json`・`workspace/` は消さない。ジョブを実行する仕組みは、そのまま、
/// ジョブの無い `jobs.json` から続ける。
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
    // `jobs.json` を消したので、生成中の問題の generate ジョブ（実行中だったもの、待っていたもの、再実行を待っていた
    // もの）は、もう無い。止めた generate ジョブは終わっているので、この後に `ready` に書き換えるものは無い。
    reset_generated(&data_dir)?;
    Ok(())
}

/// 学習履歴をすべてリセットしたときに、`generated/` の生成問題を、消さずに書き換える。どの生成問題も、`meta.json`
/// の完了の項目（`completion_count`・`last_completed_at`・`last_passed_session_id`）を初期値（`0`・`null`・`null`）に
/// 戻す。生成中（`generating`）の問題は、`failed` にし、`error` を [`STOPPED_BY_RESET`] にする。`ready`・`failed` の
/// 問題の状態と `error` は変えない。`meta.json` が無いか読み込めない生成問題は、無いものとして、何もしない。
///
/// 1 件の `meta.json` を読み書きできなくても、ほかの生成問題を続け、最初の失敗を返す（書けなかったことは標準エラー
/// 出力に書く）。1 件のために、ほかの生成問題が生成中のまま残らないようにするためである。
fn reset_generated(data_dir: &AppDataDir) -> Result<(), StorageError> {
    let mut first_error = None;
    let listing = data_dir.list_generated_with_unreadable()?;
    for unreadable in listing.unreadable {
        eprintln!(
            "生成問題 {} の meta.json を読めないので、リセットできない: {}",
            unreadable.generation_id, unreadable.error
        );
        first_error.get_or_insert(unreadable.error);
    }
    for problem in listing.problems {
        let generation_id = problem.meta.generation_id;
        if let Err(error) = reset_generated_problem(data_dir, &generation_id) {
            eprintln!("生成問題 {generation_id} の meta.json をリセットできない: {error}");
            first_error.get_or_insert(error);
        }
    }
    first_error.map_or(Ok(()), Err)
}

/// 生成問題 1 件を、[`reset_generated`] のとおりに書き換える。
fn reset_generated_problem(data_dir: &AppDataDir, generation_id: &str) -> Result<(), StorageError> {
    if let FailGenerating::Unreadable(error) =
        data_dir.fail_generating(generation_id, STOPPED_BY_RESET)?
    {
        return Err(error);
    }
    data_dir.set_generated_completion(generation_id, 0, None, None)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use std::fs;

    use chrono::{DateTime, FixedOffset};

    use super::*;
    use crate::generation::{GenerationMeta, GenerationSettings, GenerationStatus};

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

    fn create(dir: &AppDataDir, requested_at: &str) -> String {
        dir.create_generation(settings(), at(requested_at))
            .unwrap()
            .generation_id
    }

    fn meta(dir: &AppDataDir, generation_id: &str) -> GenerationMeta {
        dir.read_generation_meta(generation_id).unwrap().unwrap()
    }

    /// `meta.json` の `status` を書き換える（`ready` にするときは、表示名なども書く）。
    fn set_status(dir: &AppDataDir, generation_id: &str, status: GenerationStatus) {
        let mut meta = meta(dir, generation_id);
        meta.status = status;
        if status == GenerationStatus::Ready {
            meta.ready_at = Some("2026-10-31T14:02:10+09:00".into());
            meta.title = Some("在庫リストの集計".into());
            meta.summary = Some("ベクタを集計する".into());
        }
        dir.write_json(format!("generated/{generation_id}/meta.json"), &meta)
            .unwrap();
    }

    fn assert_initial_completion(meta: &GenerationMeta) {
        assert_eq!(
            (
                meta.completion_count,
                meta.last_completed_at.as_deref(),
                meta.last_passed_session_id.as_deref()
            ),
            (0, None, None),
            "{meta:?}"
        );
    }

    /// どの生成問題も完了の項目を初期値に戻し、生成中の問題だけを「学習履歴のリセットで生成を止めました」の `failed`
    /// にする。`ready`・`failed` の問題の状態と `error`、ほかの項目は変えない。
    #[test]
    fn completion_is_reset_and_only_generating_problems_fail() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let generating = create(&dir, "2026-10-31T14:00:00+09:00");
        let ready = create(&dir, "2026-10-31T15:00:00+09:00");
        set_status(&dir, &ready, GenerationStatus::Ready);
        let failed = create(&dir, "2026-10-31T16:00:00+09:00");
        dir.fail_generating(&failed, "前の理由").unwrap();
        for id in [&generating, &ready, &failed] {
            dir.record_generated_pass(id, "20261031T170000_x", "2026-10-31T17:10:00+09:00")
                .unwrap();
        }
        let ready_before = meta(&dir, &ready);
        let failed_before = meta(&dir, &failed);

        reset_generated(&dir).unwrap();

        let after = meta(&dir, &generating);
        assert_eq!(after.status, GenerationStatus::Failed);
        assert_eq!(after.error.as_deref(), Some(STOPPED_BY_RESET));
        assert_eq!(STOPPED_BY_RESET, "学習履歴のリセットで生成を止めました");
        assert_initial_completion(&after);

        for (id, before) in [(&ready, ready_before), (&failed, failed_before)] {
            let after = meta(&dir, id);
            assert_initial_completion(&after);
            assert_eq!(
                GenerationMeta {
                    completion_count: before.completion_count,
                    last_completed_at: before.last_completed_at.clone(),
                    last_passed_session_id: before.last_passed_session_id.clone(),
                    ..after
                },
                before
            );
        }
    }

    /// 読み込めない `meta.json` と、名前が `generation_id` の形でないディレクトリは、書き換えない。生成問題が無いとき
    /// は、`generated/` を作らない。
    #[test]
    fn unreadable_problems_are_left_as_they_are() {
        let empty = tempfile::tempdir().unwrap();
        reset_generated(&AppDataDir::new(empty.path())).unwrap();
        assert!(!empty.path().join("generated").exists());

        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let broken = create(&dir, "2026-10-31T14:00:00+09:00");
        let broken_meta = temp.path().join(format!("generated/{broken}/meta.json"));
        fs::write(&broken_meta, "{ 壊れている").unwrap();
        let other = temp.path().join("generated/other/meta.json");
        fs::create_dir_all(other.parent().unwrap()).unwrap();
        fs::write(&other, "{\"status\": \"generating\"}").unwrap();
        let generating = create(&dir, "2026-10-31T15:00:00+09:00");

        reset_generated(&dir).unwrap();

        assert_eq!(fs::read_to_string(&broken_meta).unwrap(), "{ 壊れている");
        assert_eq!(
            fs::read_to_string(&other).unwrap(),
            "{\"status\": \"generating\"}"
        );
        assert_eq!(meta(&dir, &generating).status, GenerationStatus::Failed);
    }

    /// 1 件の `meta.json` をファイルとして読めなくても、ほかの生成問題を書き換えてから、失敗を返す（ADR 0327）。
    #[test]
    fn one_problem_that_cannot_be_read_as_a_file_does_not_stop_the_others() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let first = create(&dir, "2026-10-31T14:00:00+09:00");
        let blocked = create(&dir, "2026-10-31T15:00:00+09:00");
        let last = create(&dir, "2026-10-31T16:00:00+09:00");
        let blocked_meta = temp.path().join(format!("generated/{blocked}/meta.json"));
        fs::remove_file(&blocked_meta).unwrap();
        fs::create_dir(&blocked_meta).unwrap();

        assert!(reset_generated(&dir).is_err());
        assert!(blocked_meta.is_dir());
        for id in [&first, &last] {
            assert_eq!(meta(&dir, id).status, GenerationStatus::Failed, "{id}");
        }
    }

    /// 1 件の `meta.json` を書けなくても、ほかの生成問題を書き換えてから、失敗を返す。
    #[test]
    fn one_unwritable_problem_does_not_stop_the_others() {
        use std::os::unix::fs::PermissionsExt;

        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        let first = create(&dir, "2026-10-31T14:00:00+09:00");
        let blocked = create(&dir, "2026-10-31T15:00:00+09:00");
        let last = create(&dir, "2026-10-31T16:00:00+09:00");
        // 生成問題のディレクトリを読むだけにして、`meta.json` を書けなくする。
        let blocked_dir = temp.path().join(format!("generated/{blocked}"));
        fs::set_permissions(&blocked_dir, fs::Permissions::from_mode(0o555)).unwrap();

        let result = reset_generated(&dir);
        fs::set_permissions(&blocked_dir, fs::Permissions::from_mode(0o755)).unwrap();

        assert!(result.is_err());
        assert_eq!(meta(&dir, &blocked).status, GenerationStatus::Generating);
        for id in [&first, &last] {
            assert_eq!(meta(&dir, id).status, GenerationStatus::Failed, "{id}");
        }
    }
}
