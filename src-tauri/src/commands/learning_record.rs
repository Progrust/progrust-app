//! 学習記録・分析のコマンド（spec/architecture/commands/learning-record.md）。

use serde::Serialize;
use tauri::State;

use super::error::CommandError;
use crate::content::ContentDir;
use crate::dashboard::Dashboard;
use crate::records::{UnreadableRecord, list_records};
use crate::storage::AppDataDir;

/// トップページの、次にやるべきレッスンと、完了数と、章ごとの完了率を返す。
/// 分析に関する項目は M6 で作る。それまでは、学習記録がない状態（`none`）を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn get_dashboard(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<Dashboard, CommandError> {
    let chapters = content.list_chapters()?;
    let progress = data_dir.read_progress()?;
    Ok(Dashboard::new(&chapters, &progress))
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
