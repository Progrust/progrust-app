//! 教材のコマンド（spec/architecture/commands/content.md）。

use tauri::State;

use super::error::CommandError;
use crate::content::search::{LessonSearch, SearchResults};
use crate::content::{
    ChapterList, ContentDir, LessonDetail, get_generated_lesson, is_generated_lesson_id,
};
use crate::storage::AppDataDir;

/// 章とレッスンの並びを返す。
#[tauri::command(rename_all = "snake_case")]
pub fn list_chapters(content: State<'_, ContentDir>) -> Result<ChapterList, CommandError> {
    Ok(content.list_chapters()?)
}

/// レッスン（または生成問題）を表示するのに要るものを返す。生成問題（`gen-{generation_id}`）は、`ready` のものだけを
/// 学習者データの `generated/` から読み、それ以外は `not_found` にする。
#[tauri::command(rename_all = "snake_case")]
pub fn get_lesson(
    content: State<'_, ContentDir>,
    data_dir: State<'_, AppDataDir>,
    lesson_id: String,
) -> Result<LessonDetail, CommandError> {
    if is_generated_lesson_id(&lesson_id) {
        return Ok(get_generated_lesson(&data_dir, &lesson_id)?);
    }
    Ok(content.get_lesson(&lesson_id)?)
}

/// ヘッダーの検索窓のレッスン検索。起動時に作った索引で検索する。索引を作れなかったときは、そのときの失敗を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn search_lessons(
    search: State<'_, LessonSearch>,
    query: String,
) -> Result<SearchResults, CommandError> {
    search.search(&query)
}
