//! 問題生成のコマンド（spec/architecture/commands/generation.md）。

use chrono::Local;
use tauri::State;

use super::error::CommandError;
use crate::analysis::read_analysis;
use crate::content::ContentDir;
use crate::generation::options::GenerationOptions;
use crate::storage::AppDataDir;

/// 生成設定画面を開いたときに、要素の一覧と習熟レベル、分析ファイルの状態、設定の初期値の材料を返す。
/// 分析ファイルが無いか解析できないときも、失敗にせず、習熟レベル 0・難易度 2 で返す。
#[tauri::command(rename_all = "snake_case")]
pub fn get_generation_options(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<GenerationOptions, CommandError> {
    let chapters = content.list_chapters()?;
    let elements = content.elements()?;
    let analysis = read_analysis(&data_dir)?;
    Ok(GenerationOptions::new(
        &chapters,
        &elements,
        &analysis,
        Local::now().date_naive(),
    ))
}
