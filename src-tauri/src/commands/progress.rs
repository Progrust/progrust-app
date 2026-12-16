//! 進捗のコマンド（spec/architecture/commands/progress.md）。

use std::collections::BTreeMap;

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime, State};

use super::error::{CommandError, ErrorCode};
use crate::attempts::SessionKind;
use crate::completion::{PassedCode, end_passed_session_of_app};
use crate::content::{
    ContentDir, has_exercise, is_generated_lesson_id, lesson_source, ready_generated_meta,
};
use crate::drafts::{Draft, OpenedDraft};
use crate::generation::GenerationMeta;
use crate::progress::{LessonProgress, ProgressSummary, now_string};
use crate::runner::runs::Runs;
use crate::storage::AppDataDir;

/// 進捗と、推奨レッスンを返す。`progress.json` が無いときは、何も進んでいない状態として扱う。
/// `chapters.json` に無いレッスンの進捗は含めない。
#[tauri::command(rename_all = "snake_case")]
pub fn get_progress(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
) -> Result<ProgressSummary, CommandError> {
    let chapters = content.list_chapters()?;
    let progress = data_dir.read_progress()?;
    Ok(ProgressSummary::new(&chapters, progress))
}

/// `open_lesson` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OpenedLesson {
    /// 開始または継続した試行セッションの ID。動画のみのレッスンでは `None`。
    pub session_id: Option<String>,
    /// 更新した後の進捗。生成問題では `None`（生成問題の進捗は `meta.json` にある）。
    pub progress: Option<LessonProgress>,
    /// 生成問題の `meta.json`。レッスンでは `None`。
    pub generated: Option<GenerationMeta>,
    /// 下書き。無いときと、演習の無いレッスンでは `None`。
    pub draft: Option<Draft>,
    /// この呼び出しで、読み込めない下書きを退避したときの、退避した後のファイル名
    /// （例: `ch04-04.json.broken-20261216T143205`）。退避しなかったときは `None`。画面はトーストで知らせる。
    pub recovered_draft_file_name: Option<String>,
}

/// レッスンを開いたことを進捗に記録し、試行セッションを始めるか続けて、更新した後の進捗と、セッションの ID と、
/// 下書きを返す。読み込めない下書きを退避したときは、退避した後のファイル名も返す。動画のみのレッスンでは、
/// 試行セッションを作らない。
///
/// 生成問題（`gen-{generation_id}`）は、`ready` のものだけを開ける（それ以外は `not_found`）。進捗は書かず、
/// `kind` が `generated`・`difficulty` が `meta.json` の `settings.difficulty` の試行セッションを始めるか続けて、
/// `meta.json` を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn open_lesson(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
    lesson_id: String,
) -> Result<OpenedLesson, CommandError> {
    if is_generated_lesson_id(&lesson_id) {
        return open_generated(&data_dir, &lesson_id);
    }
    let kind = content.lesson_kind(&lesson_id)?;
    let now = now_string();
    let progress =
        data_dir.update_progress(|progress| progress.open_lesson(&lesson_id, &now).clone())?;
    let session_id = match SessionKind::for_lesson_kind(&kind) {
        Some(session_kind) => Some(
            data_dir
                .start_or_continue_session(&lesson_id, session_kind, None)?
                .session_id,
        ),
        None => None,
    };
    let draft = if has_exercise(&kind) {
        data_dir.open_draft(&lesson_id)?
    } else {
        OpenedDraft {
            draft: None,
            recovered_file_name: None,
        }
    };
    Ok(OpenedLesson {
        session_id,
        progress: Some(progress),
        generated: None,
        draft: draft.draft,
        recovered_draft_file_name: draft.recovered_file_name,
    })
}

/// 生成問題 `lesson_id` の `open_lesson`。
fn open_generated(data_dir: &AppDataDir, lesson_id: &str) -> Result<OpenedLesson, CommandError> {
    let meta = ready_generated_meta(data_dir, lesson_id)?;
    let session = data_dir.start_or_continue_session(
        lesson_id,
        SessionKind::Generated,
        meta.session_difficulty(),
    )?;
    let draft = data_dir.open_draft(lesson_id)?;
    Ok(OpenedLesson {
        session_id: Some(session.session_id),
        progress: None,
        generated: Some(meta),
        draft: draft.draft,
        recovered_draft_file_name: draft.recovered_file_name,
    })
}

/// 画面の操作（「レッスン一覧へ」「次のレッスンへ」「生成問題一覧へ」、解説表示中の演習画面から別の画面へ移った）で、
/// 試行セッションを終える。生成問題（`gen-{generation_id}`）は、開ける（`ready` の）ものだけを受け付ける。
/// そのレッスンの実行・テスト実行が動いていれば、止めて、`stopped` の `run` イベントを試行ログに追記し終えるまで待つ。
/// その後、そのレッスンの未完了のセッションが正解済みのときだけ、Rust のレッスンと生成問題なら記録ジョブを登録し、
/// 下書きを消し、`ended_at` を書く。それ以外のときは何もしない。
///
/// 実行が止まって追記し終えるのを待つので、async のコマンドにして、別のスレッドで行う（画面のスレッドを止めない）。
#[tauri::command(rename_all = "snake_case")]
pub async fn end_session<R: Runtime>(
    app: AppHandle<R>,
    lesson_id: String,
) -> Result<(), CommandError> {
    tauri::async_runtime::spawn_blocking(move || {
        lesson_source(
            &app.state::<ContentDir>(),
            &app.state::<AppDataDir>(),
            &lesson_id,
        )?;
        // フロントエンドが先に stop_run を呼んでいても、止めた実行は、終える前のセッションに追記される
        // （spec/architecture/commands/progress.md「end_session」）。
        app.state::<Runs>().stop_lesson_run_and_wait(&lesson_id);
        end_passed_session_of_app(&app, &lesson_id)?;
        Ok(())
    })
    .await
    .map_err(|error| CommandError {
        code: ErrorCode::Internal,
        message: "試行セッションを終えられませんでした。".into(),
        detail: Some(error.to_string()),
    })?
}

/// 前回の正解コード（`last_passed_session_id` の試行ログの、正解した `submit` イベントの日時とファイル）を返す。
/// 生成問題（`gen-{generation_id}`）は、開ける（`ready` の）ものだけを受け付け、`last_passed_session_id` を `meta.json`
/// から読む。`last_passed_session_id` が無いときと、その試行ログ（正解した `submit` イベント）が無いときは `not_found`。
#[tauri::command(rename_all = "snake_case")]
pub fn get_passed_code(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
    lesson_id: String,
) -> Result<PassedCode, CommandError> {
    if is_generated_lesson_id(&lesson_id) {
        ready_generated_meta(&data_dir, &lesson_id)?;
    } else {
        content.lesson_kind(&lesson_id)?;
    }
    data_dir
        .passed_code(&lesson_id)?
        .ok_or_else(|| CommandError {
            code: ErrorCode::NotFound,
            message: "前回の正解コードが見つかりません。".into(),
            detail: Some(format!("レッスン {lesson_id} の正解した提出の記録が無い")),
        })
}

/// 演習の無いレッスン（動画のみのレッスン）の下書きを扱おうとしたときのエラー。
fn no_exercise(lesson_id: &str) -> CommandError {
    CommandError {
        code: ErrorCode::InvalidArgument,
        message: "このレッスンには演習がありません。".into(),
        detail: Some(format!("レッスン {lesson_id} は演習の無いレッスン")),
    }
}

/// エディタ上の全ファイルを下書きに保存する。生成問題（`gen-{generation_id}`。開ける（`ready` の）ものだけ）の下書きも、
/// レッスンと同じに `drafts/gen-{generation_id}.json` に保存する。ファイルパスが条件（C の演習では `main.c` だけ）を満たさないときは、
/// 何も書かずに `invalid_argument` を返す。演習の無いレッスンでも `invalid_argument` を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn save_draft(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
    lesson_id: String,
    files: BTreeMap<String, String>,
) -> Result<(), CommandError> {
    let lesson = lesson_source(&content, &data_dir, &lesson_id)?;
    if !has_exercise(&lesson.kind()?) {
        return Err(no_exercise(&lesson_id));
    }
    data_dir.save_draft(&lesson_id, lesson.language(), files)?;
    Ok(())
}

/// 下書きを初期コード（生成問題では `generated/{generation_id}/exercise/starter/`）で上書きし、上書きした後の下書きを
/// 返す。演習の無いレッスンでは `invalid_argument` を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn reset_draft(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
    lesson_id: String,
) -> Result<Draft, CommandError> {
    let Some(starter_files) = lesson_source(&content, &data_dir, &lesson_id)?.starter_files()?
    else {
        return Err(no_exercise(&lesson_id));
    };
    Ok(data_dir.reset_draft(&lesson_id, starter_files)?)
}

/// 動画の再生位置と、最後まで再生したかを保存する。動画のみのレッスンで初めて最後まで再生したときは、完了にする。
/// 動画の無いレッスン（章末復習レッスン）では `invalid_argument` を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn save_video_position(
    data_dir: State<'_, AppDataDir>,
    content: State<'_, ContentDir>,
    lesson_id: String,
    last_sentence_id: String,
    video_watched: bool,
) -> Result<LessonProgress, CommandError> {
    let kind = content.lesson_kind(&lesson_id)?;
    if kind == "chapter_review" {
        return Err(CommandError {
            code: ErrorCode::InvalidArgument,
            message: "このレッスンには動画がありません。".into(),
            detail: Some(format!("レッスン {lesson_id} は動画の無いレッスン")),
        });
    }
    let now = now_string();
    Ok(data_dir.update_progress(|progress| {
        progress
            .save_video_position(
                &lesson_id,
                &last_sentence_id,
                video_watched,
                kind == "video_only",
                &now,
            )
            .clone()
    })?)
}
