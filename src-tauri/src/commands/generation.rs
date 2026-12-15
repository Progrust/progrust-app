//! 問題生成のコマンド（spec/architecture/commands/generation.md）。

use chrono::Local;
use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Manager, Runtime, State};

use super::error::{CommandError, ErrorCode};
use crate::analysis::read_analysis;
use crate::content::ContentDir;
use crate::environment::Environment;
use crate::generation::GenerationSettings;
use crate::generation::delete;
use crate::generation::list::{GeneratedItem, generated_items};
use crate::generation::options::{GenerationOptions, focus_weak_available};
use crate::generation::request::check_settings;
use crate::jobs::executor::{self, NewJob, register_job};
use crate::storage::AppDataDir;

/// `list_generated` の戻り値。
#[derive(Debug, Clone, Serialize)]
pub struct GeneratedList {
    /// 生成問題。新しい順（`created_at` の新しい順）。
    pub items: Vec<GeneratedItem>,
}

/// 生成問題一覧に出す生成問題を、新しい順に返す。各項目には、`lesson.json` の要素（`ready` でないときは `null`）と、
/// その生成問題の試行セッションの記録ジョブが `pending` か `running` かを表す `recording` を付ける。
/// `meta.json` が無いか読み込めない生成問題は含めない。
#[tauri::command(rename_all = "snake_case")]
pub fn list_generated(data_dir: State<'_, AppDataDir>) -> Result<GeneratedList, CommandError> {
    let problems = data_dir.list_generated()?;
    let jobs = data_dir.read_jobs()?.jobs;
    Ok(GeneratedList {
        items: generated_items(problems, &jobs),
    })
}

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

/// `request_generation` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GenerationRequested {
    /// 作った生成問題の ID。
    pub generation_id: String,
    /// 登録した generate ジョブの ID。
    pub job_id: String,
}

/// 生成を依頼する。生成設定を確かめ、`generated/{generation_id}/meta.json` を `generating` で作ってから、
/// generate ジョブを登録する（`job_updated` を送る）。生成の経過と完了は、generate ジョブの `job_updated` で知らせる。
///
/// `settings` の形が違うときと、条件を満たさないときは `invalid_argument`。`claude` が見つからないときは
/// `claude_unavailable`、`cargo` が見つからないときは `cargo_unavailable`（どちらも無いときは `claude_unavailable`）で、
/// `meta.json` もジョブも作らない。ツールの検出が終わるのを待つことがあるので、async のコマンドにして、別のスレッドで
/// 行う。
#[tauri::command(rename_all = "snake_case")]
pub async fn request_generation<R: Runtime>(
    app: AppHandle<R>,
    settings: Value,
) -> Result<GenerationRequested, CommandError> {
    tauri::async_runtime::spawn_blocking(move || request(&app, settings))
        .await
        .map_err(|error| CommandError {
            code: ErrorCode::Internal,
            message: "生成を依頼できませんでした。".into(),
            detail: Some(error.to_string()),
        })?
}

/// 確かめる順は、設定の形 → 設定の条件 → `claude` → `cargo` → `meta.json` の作成 → generate ジョブの登録。
fn request<R: Runtime>(
    app: &AppHandle<R>,
    settings: Value,
) -> Result<GenerationRequested, CommandError> {
    // 型の違い（負の難易度、項目の過不足など）も `invalid_argument` にするため、引数は JSON のまま受け取って読む。
    let settings: GenerationSettings = serde_json::from_value(settings)
        .map_err(|error| invalid_argument("生成の設定が正しくありません。", error))?;
    let content = app.state::<ContentDir>();
    let data_dir = app.state::<AppDataDir>();
    let master = content.elements()?;
    let analysis = read_analysis(&data_dir)?;
    check_settings(&settings, &master, focus_weak_available(&analysis))
        .map_err(|error| invalid_argument(error.message(), error))?;

    let environment = app.state::<Environment>();
    if environment.claude().is_none() {
        return Err(CommandError {
            code: ErrorCode::ClaudeUnavailable,
            message: "Claude Code が見つかりません。".into(),
            detail: None,
        });
    }
    // 生成した問題は cargo で判定して確かめるので、cargo が無いと生成を終えられない（ADR 0329）。
    // rustc のバージョンが足りないだけのときは、Rust の演習と同じく受け付ける。
    environment.rust_tools()?;

    // 依頼した日時は、ジョブの実行の仕組みと同じ時計から得る（起動時の整えが、依頼した日時と比べるため）。
    let meta = data_dir.create_generation(settings, executor::now(app))?;
    let generation_id = meta.generation_id;
    match register_job(
        app,
        NewJob::Generate {
            generation_id: &generation_id,
        },
    ) {
        Ok(registered) => Ok(GenerationRequested {
            generation_id,
            job_id: registered.job.job_id,
        }),
        Err(error) => {
            // ジョブを登録できなかった生成問題は、生成されないまま「生成中」に残るので、作った `meta.json` を消す。
            if let Err(remove_error) = data_dir.delete_generated_dir(&generation_id) {
                eprintln!(
                    "ジョブを登録できなかった生成問題 {generation_id} を消せない: {remove_error}"
                );
            }
            Err(error.into())
        }
    }
}

/// 生成問題を削除する。`generated/{generation_id}/` と下書きを消し、その問題の generate ジョブ（状態によらない）と
/// `failed` の記録ジョブを `jobs.json` から消す（`job_updated` は送らない）。generate ジョブが実行中なら、止めて
/// （出力を保存しない）、`claude` と検証のビルドが止まるのを待ってから消す。学習記録・試行ログは消さない。
///
/// 生成問題が無いときは `not_found`。その生成問題の試行セッションの記録ジョブが `pending` か `running` のときは
/// `invalid_state` で、何も消さない。止めたジョブが終わるのを待つので、async のコマンドにして、別のスレッドで行う
/// （画面のスレッドを止めない）。
#[tauri::command(rename_all = "snake_case")]
pub async fn delete_generated<R: Runtime>(
    app: AppHandle<R>,
    generation_id: String,
) -> Result<(), CommandError> {
    tauri::async_runtime::spawn_blocking(move || {
        let data_dir = app.state::<AppDataDir>();
        Ok(delete::delete_generated(&app, &data_dir, &generation_id)?)
    })
    .await
    .map_err(|error| CommandError {
        code: ErrorCode::Internal,
        message: "生成問題を削除できませんでした。".into(),
        detail: Some(error.to_string()),
    })?
}

fn invalid_argument(message: &str, detail: impl ToString) -> CommandError {
    CommandError {
        code: ErrorCode::InvalidArgument,
        message: message.into(),
        detail: Some(detail.to_string()),
    }
}
