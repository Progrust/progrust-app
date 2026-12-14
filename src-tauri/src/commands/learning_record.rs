//! 学習記録・分析のコマンド（spec/architecture/commands/learning-record.md）。

use chrono::Local;
use serde::Serialize;
use tauri::{AppHandle, Runtime, State};

use super::error::{CommandError, ErrorCode};
use crate::analysis::{LoadedAnalysis, read_analysis};
use crate::content::ContentDir;
use crate::dashboard::{Analysis, Dashboard};
use crate::jobs::executor::{NewJob, register_job};
use crate::records::{UnreadableRecord, list_records};
use crate::reset;
use crate::storage::AppDataDir;

/// トップページの、次にやるべきレッスンと、完了数と、章ごとの完了率と、分析に関する項目を返す。
/// 分析に関する項目は、分析ファイルと学習記録から、呼んだ日の日付（現地時刻）で作る。学習記録がまだ分析に入って
/// いないとき（`none`）と、`analysis.md` を解析できないとき（`unreadable`）は、学習記録と要素マスタを読まない。
#[tauri::command(rename_all = "snake_case")]
pub fn get_dashboard(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<Dashboard, CommandError> {
    let chapters = content.list_chapters()?;
    let progress = data_dir.read_progress()?;
    let analysis = match read_analysis(&data_dir)? {
        LoadedAnalysis::Missing => Analysis::none(),
        LoadedAnalysis::Unreadable(_) => Analysis::unreadable(),
        LoadedAnalysis::Readable(file) if file.app.based_on_records == 0 => Analysis::none(),
        LoadedAnalysis::Readable(file) => {
            let elements = content.elements()?;
            let list = list_records(&data_dir, &elements)?;
            let records = list.records.iter().map(|listed| &listed.record);
            Analysis::ok(&file, records, &elements, Local::now().date_naive())
        }
    };
    Ok(Dashboard::new(&chapters, &progress, analysis))
}

/// `list_unreadable_records` の戻り値。
#[derive(Debug, Clone, Serialize)]
pub struct UnreadableRecords {
    /// frontmatter を解析できず、集計から除外した学習記録。ファイル名の順。
    pub records: Vec<UnreadableRecord>,
}

/// `records/` の学習記録のうち、frontmatter を解析できないもの（spec/learning-record-and-analysis/manual-edit.md）を、
/// ファイル名と理由で返す。`records/` が無いときは空を返す。要素 ID が要素マスタにあるかも確かめるので、
/// 要素マスタを読む。
#[tauri::command(rename_all = "snake_case")]
pub fn list_unreadable_records(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<UnreadableRecords, CommandError> {
    let list = list_records(&data_dir, &content.elements()?)?;
    Ok(UnreadableRecords {
        records: list.unreadable,
    })
}

/// `rebuild_analysis` の戻り値。
#[derive(Debug, Clone, Serialize)]
pub struct RebuildAnalysis {
    /// 登録した rebuild ジョブの ID。`pending` の rebuild ジョブが既にあったときは、そのジョブの ID。
    pub job_id: String,
}

/// 全記録から分析ファイルを作り直す rebuild ジョブを登録し、その ID を返す
/// （spec/learning-record-and-analysis/ai-jobs.md「分析の再構築（rebuild）」）。`pending` の rebuild ジョブが既にあるときは、
/// 新しく登録せずに、そのジョブの ID を返す。新しく登録したときは、`job_updated` を送る。
#[tauri::command(rename_all = "snake_case")]
pub fn rebuild_analysis<R: Runtime>(app: AppHandle<R>) -> Result<RebuildAnalysis, CommandError> {
    let registered = register_job(&app, NewJob::Rebuild)?;
    Ok(RebuildAnalysis {
        job_id: registered.job.job_id,
    })
}

/// 分析のみリセットする（設定画面の「分析のみリセット」。確認ダイアログの後に呼ぶ）。実行中のジョブが `analysis` か
/// `rebuild` なら止めて `pending` に戻し、止まってから `analysis/analysis.md` をテンプレートに戻す（[`reset::reset_analysis`]）。
///
/// 止めたジョブが終わるのを待つので、async のコマンドにして、別のスレッドで行う（画面のスレッドを止めない）。
#[tauri::command(rename_all = "snake_case")]
pub async fn reset_analysis<R: Runtime>(app: AppHandle<R>) -> Result<(), CommandError> {
    tauri::async_runtime::spawn_blocking(move || Ok(reset::reset_analysis(&app)?))
        .await
        .map_err(|error| CommandError {
            code: ErrorCode::Internal,
            message: "分析をリセットできませんでした。".into(),
            detail: Some(error.to_string()),
        })?
}

/// 学習履歴をすべてリセットする（設定画面の「学習履歴をすべてリセット」。確認ダイアログの後に呼ぶ）。実行中のジョブを
/// 止めて捨て、止まってから、試行ログ・学習記録・分析・ジョブキュー・進捗・下書きを消し、生成問題の完了の項目を
/// 初期値に戻して、生成中の問題を `failed` にする（[`reset::reset_all`]）。生成問題そのものは消さない。
///
/// 止めたジョブが終わるのを待つので、async のコマンドにして、別のスレッドで行う（画面のスレッドを止めない）。
#[tauri::command(rename_all = "snake_case")]
pub async fn reset_all<R: Runtime>(app: AppHandle<R>) -> Result<(), CommandError> {
    tauri::async_runtime::spawn_blocking(move || Ok(reset::reset_all(&app)?))
        .await
        .map_err(|error| CommandError {
            code: ErrorCode::Internal,
            message: "学習履歴をリセットできませんでした。".into(),
            detail: Some(error.to_string()),
        })?
}
