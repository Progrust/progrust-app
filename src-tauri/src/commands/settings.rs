//! 設定のコマンド（spec/architecture/commands/settings.md）。

use std::path::{Path, PathBuf};
use std::time::Duration;

use serde::Serialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, PackageInfo, Runtime, State};

use super::error::{CommandError, ErrorCode};
use crate::analysis::ANALYSIS_FILE;
use crate::claude::{ClaudeCall, ClaudeEnv, ClaudeError, ClaudeOutcome, ClaudeRequest};
use crate::environment::{ClaudeTool, Environment};
use crate::logging::csp::CspLog;
use crate::logging::{self, Area, Level};
use crate::records::RECORDS_DIR;
use crate::settings::Settings;
use crate::storage::{AppDataDir, MovedAside, RecoveredFile};

/// 接続テストの制限時間。質疑応答と同じ（spec/claude-integration/invocation.md「制限時間」）。
pub const CONNECTION_TEST_TIME_LIMIT: Duration = Duration::from_secs(120);

/// 接続テストで `--system-prompt` に渡す文。応答が返るかだけを確かめる。
pub const CONNECTION_TEST_SYSTEM_PROMPT: &str =
    "あなたは接続テストに答えるアシスタントです。指示に従い、できるだけ短く答えてください。";

/// 接続テストで標準入力に渡す指示文。
pub const CONNECTION_TEST_PROMPT: &str = "接続テストです。「OK」とだけ答えてください。";

/// `test_claude_connection` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ConnectionTestResult {
    /// 応答が返ったら `true`。
    pub ok: bool,
    /// 使ったモデル（質疑応答のモデル）。
    pub model: String,
    /// `ok` が `false` のときのエラー。
    pub error: Option<ClaudeError>,
}

/// 短い指示文を `model` で `claude` に実行させ、応答が返るかを確かめる。呼び出しが終わるまで待つ。
/// `claude` が見つからない（`claude` が `None`）ときは `claude_unavailable`。
pub fn run_connection_test(
    claude: Option<ClaudeTool>,
    model: String,
    env: ClaudeEnv,
    work_dir_parent: PathBuf,
    time_limit: Duration,
) -> Result<ConnectionTestResult, CommandError> {
    let Some(claude) = claude else {
        return Err(CommandError {
            code: ErrorCode::ClaudeUnavailable,
            message: "Claude Code が見つかりません。".into(),
            detail: None,
        });
    };
    let call = ClaudeCall::new(ClaudeRequest {
        claude: claude.path,
        env,
        model: model.clone(),
        system_prompt: CONNECTION_TEST_SYSTEM_PROMPT.into(),
        prompt: CONNECTION_TEST_PROMPT.into(),
        time_limit,
        work_dir_parent,
    });
    match call.run(None) {
        ClaudeOutcome::Completed { .. } => Ok(ConnectionTestResult {
            ok: true,
            model,
            error: None,
        }),
        ClaudeOutcome::Failed(error) => Ok(ConnectionTestResult {
            ok: false,
            model,
            error: Some(error),
        }),
        // 中断する手段を渡していないので、ここには来ない。
        ClaudeOutcome::Cancelled => Err(CommandError {
            code: ErrorCode::Internal,
            message: "接続テストが中断されました。".into(),
            detail: None,
        }),
    }
}

/// 設定の質疑応答のモデルで、短い指示文を実際の `claude` に実行させ、応答が返るかを確かめる。
/// 終わるまで最大 120 秒かかるので、async のコマンドにして、別のスレッドで呼ぶ。
/// AI 呼び出しのエラーと、`claude` が見つからないことは、返す前にアプリのログに書く。
#[tauri::command(rename_all = "snake_case")]
pub async fn test_claude_connection<R: Runtime>(
    app: AppHandle<R>,
    data_dir: State<'_, AppDataDir>,
    environment: State<'_, Environment>,
) -> Result<ConnectionTestResult, CommandError> {
    let model = data_dir.read_settings()?.models.chat;
    let environment = environment.inner().clone();
    let result = tauri::async_runtime::spawn_blocking(move || {
        run_connection_test(
            environment.claude(),
            model,
            ClaudeEnv::from_process(),
            std::env::temp_dir(),
            CONNECTION_TEST_TIME_LIMIT,
        )
    })
    .await
    .map_err(|error| CommandError {
        code: ErrorCode::Internal,
        message: "接続テストを実行できませんでした。".into(),
        detail: Some(error.to_string()),
    })?;
    log_connection_test(&app, &result);
    result
}

/// アプリのログの `claude` の領域に書く、接続テストの呼び出しの種類。
const CONNECTION_TEST_CALL: &str = "接続テスト";

/// 接続テストの結果のうち、AI 呼び出しのエラーと、`claude` が見つからないことを、アプリのログの `claude` の領域に
/// 書く（spec/non-functional/logging.md「記録する内容」）。応答が返ったときは書かない。
fn log_connection_test<R: Runtime>(
    app: &AppHandle<R>,
    result: &Result<ConnectionTestResult, CommandError>,
) {
    match result {
        Ok(ConnectionTestResult {
            model,
            error: Some(error),
            ..
        }) => logging::record_claude_error(
            app,
            CONNECTION_TEST_CALL,
            &format!("モデル: {model}"),
            &error.clone().into(),
        ),
        Err(error) if error.code == ErrorCode::ClaudeUnavailable => logging::log(
            app,
            Level::Error,
            Area::Claude,
            &format!(
                "{CONNECTION_TEST_CALL}の AI 呼び出しができなかった: 分類: claude_unavailable"
            ),
        ),
        _ => {}
    }
}

/// `get_app_version` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct AppVersion {
    pub version: String,
}

impl AppVersion {
    /// アプリのパッケージの情報から作る。Tauri の実行時に頼らずに呼べる。
    pub fn from_package_info(package_info: &PackageInfo) -> Self {
        Self {
            version: package_info.version.to_string(),
        }
    }
}

/// アプリのバージョンを返す。フロントエンドには Tauri のアプリ情報の API を許可しないので、
/// 設定画面はこのコマンドでバージョンを受け取る。
#[tauri::command(rename_all = "snake_case")]
pub fn get_app_version<R: Runtime>(app: AppHandle<R>) -> Result<AppVersion, CommandError> {
    Ok(AppVersion::from_package_info(app.package_info()))
}

/// 設定を返す。`settings.json` が無いときは、初期値の設定を返す。
#[tauri::command(rename_all = "snake_case")]
pub fn get_settings(data_dir: State<'_, AppDataDir>) -> Result<Settings, CommandError> {
    Ok(data_dir.read_settings()?)
}

/// 設定の全体を検査してから保存し、保存した設定を返す。`schema_version` はバックエンドが付ける。
/// 値が条件を満たさないときは `invalid_argument` を返し、ファイルは変えない。
#[tauri::command(rename_all = "snake_case")]
pub fn update_settings(
    data_dir: State<'_, AppDataDir>,
    settings: Value,
) -> Result<Settings, CommandError> {
    let settings = Settings::from_argument(settings)?;
    data_dir.write_settings(&settings)?;
    Ok(settings)
}

/// イベント `files_recovered` の名前。
pub const FILES_RECOVERED: &str = "files_recovered";

/// `files_recovered` の内容。中身は無い（`{}`）。退避したものは `take_recovered_files` で渡す。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct FilesRecovered {}

/// `take_recovered_files` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RecoveredFiles {
    /// 退避した順。無いときは空。
    pub files: Vec<RecoveredFile>,
}

/// 起動してから退避した `settings.json`・`progress.json`・`jobs.json` のうち、まだ渡していないものを、退避した順に
/// 返す。返したものは忘れるので、同じ退避を 2 度は返さない（spec/architecture/commands/settings.md
/// 「take_recovered_files」）。
#[tauri::command(rename_all = "snake_case")]
pub fn take_recovered_files(
    data_dir: State<'_, AppDataDir>,
) -> Result<RecoveredFiles, CommandError> {
    Ok(RecoveredFiles {
        files: data_dir.take_recovered_files(),
    })
}

/// 学習者データのディレクトリ `data_dir` に、読み込めないファイルを退避したときの処理を付ける。退避するたびに、
/// `storage` の領域に `WARN` で記録し（下書き・試行ログを含む）、`settings.json`・`progress.json`・`jobs.json` の
/// ときは `files_recovered` を送る。アプリでは、起動時に、ログを始めた後で、学習者データのファイルを読む前に呼ぶ。
pub fn report_moved_aside<R: Runtime>(app: &AppHandle<R>, data_dir: AppDataDir) -> AppDataDir {
    let app = app.clone();
    data_dir.with_moved_aside_listener(move |moved: &MovedAside| {
        logging::record_moved_aside(&app, moved);
        if moved.recovered.is_some() {
            let _ = app.emit(FILES_RECOVERED, FilesRecovered {});
        }
    })
}

/// フロントエンドが、ページの CSP の違反の受け取りを始めたことを、`csp` の領域に `INFO` で記録する
/// （spec/non-functional/logging.md「CSP の違反」）。起動している間の 2 度目からは記録しない。ログに書けなかった
/// ときも、エラーにしない。
#[tauri::command(rename_all = "snake_case")]
pub fn log_csp_listening<R: Runtime>(
    app: AppHandle<R>,
    csp: State<'_, CspLog>,
) -> Result<(), CommandError> {
    if let Some(line) = csp.listening() {
        logging::log(&app, Level::Info, Area::Csp, line);
    }
    Ok(())
}

/// ページで起きた CSP の違反の、違反した指令と拒否された読み込み先を、`csp` の領域に `WARN` で記録する
/// （spec/non-functional/logging.md「CSP の違反」）。読み込み先は、`data:`・`blob:` のときはその文字だけ、ほかは
/// 先頭の 200 文字までにする。起動している間に、同じ組は 1 度だけ記録する。ログに書けなかったときも、エラーにしない。
#[tauri::command(rename_all = "snake_case")]
pub fn log_csp_violation<R: Runtime>(
    app: AppHandle<R>,
    csp: State<'_, CspLog>,
    directive: String,
    blocked_uri: String,
) -> Result<(), CommandError> {
    if let Some(line) = csp.violation(&directive, &blocked_uri) {
        logging::log(&app, Level::Warn, Area::Csp, &line);
    }
    Ok(())
}

/// アプリのログのディレクトリ（`{app_data_dir}` からの相対パス。spec/architecture/data-locations.md）。
pub const LOGS_DIR: &str = "logs";

/// パスを OS の既定アプリで開く処理。アプリでは [`PathOpener::system`] を Tauri の状態に置き、テストでは、実際には
/// 開かない処理に差し替える。
///
/// `app_builder` では置かない（`manage` は、既に置いた型を置き換えないので、テストで差し替えられなくなる）。
pub struct PathOpener {
    open: Box<OpenPath>,
}

/// パスを開き、失敗したときは原因の説明を返す処理。
type OpenPath = dyn Fn(&Path) -> Result<(), String> + Send + Sync;

impl PathOpener {
    /// `open` でパスを開く。失敗したときは、原因の説明を返す。
    pub fn new(open: impl Fn(&Path) -> Result<(), String> + Send + Sync + 'static) -> Self {
        Self {
            open: Box::new(open),
        }
    }

    /// `tauri-plugin-opener` で、OS の既定アプリで開く。
    pub fn system() -> Self {
        Self::new(|path| {
            tauri_plugin_opener::open_path(path, None::<&str>).map_err(|error| error.to_string())
        })
    }

    fn open(&self, path: &Path) -> Result<(), String> {
        (self.open)(path)
    }
}

/// `open_in_os` で開く対象（spec/architecture/commands/settings.md「open_in_os」）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum OpenTarget {
    Records,
    Record,
    Analysis,
    Logs,
}

impl OpenTarget {
    fn parse(target: &str) -> Result<Self, CommandError> {
        match target {
            "records" => Ok(Self::Records),
            "record" => Ok(Self::Record),
            "analysis" => Ok(Self::Analysis),
            "logs" => Ok(Self::Logs),
            _ => Err(open_invalid_argument(format!(
                "target が records・record・analysis・logs のどれでもない: {target:?}"
            ))),
        }
    }
}

/// `target` と `file_name` を検査し、開くパスを返す。任意のパスは受け付けない。
///
/// 確かめる順は、引数の形（`invalid_argument`）→ 開く対象があるか（`not_found`）。`record` の `file_name` は、
/// パスの区切りを含まず、`.` で始まらず、`.md` で終わり、`records/` の直下にあるファイルの名前と一致するものだけを
/// 受け付ける（ADR 0296）。一致は、`records/` の一覧（`.` で始まる名前、ディレクトリ、シンボリックリンクを含まない）
/// の名前と比べて確かめる。
fn resolve_open_target(
    data_dir: &AppDataDir,
    target: &str,
    file_name: Option<&str>,
) -> Result<PathBuf, CommandError> {
    let target = OpenTarget::parse(target)?;
    if target != OpenTarget::Record
        && let Some(file_name) = file_name
    {
        return Err(open_invalid_argument(format!(
            "target が record でないのに file_name がある: {file_name:?}"
        )));
    }
    match target {
        OpenTarget::Record => {
            let Some(file_name) = file_name else {
                return Err(open_invalid_argument(
                    "target が record なのに file_name が null",
                ));
            };
            if !is_record_file_name(file_name) {
                return Err(open_invalid_argument(format!(
                    "学習記録のファイル名にできない名前: {file_name:?}"
                )));
            }
            let listed = data_dir.list_file_names(RECORDS_DIR, ".md")?;
            if !listed.iter().any(|name| name == file_name) {
                return Err(open_not_found(
                    "この学習記録はありません。",
                    format!("{RECORDS_DIR}/{file_name} が無い"),
                ));
            }
            Ok(data_dir.path(format!("{RECORDS_DIR}/{file_name}"))?)
        }
        OpenTarget::Records => existing(
            data_dir.path(RECORDS_DIR)?,
            Kind::Dir,
            "学習記録のフォルダがありません。",
        ),
        OpenTarget::Analysis => existing(
            data_dir.path(ANALYSIS_FILE)?,
            Kind::File,
            "分析ファイルがありません。",
        ),
        OpenTarget::Logs => existing(
            data_dir.path(LOGS_DIR)?,
            Kind::Dir,
            "ログのフォルダがありません。",
        ),
    }
}

/// `file_name` が、学習記録のファイル名の条件（パスの区切りを含まない、`.` で始まらない、`.md` で終わる）を満たすか。
fn is_record_file_name(file_name: &str) -> bool {
    !file_name.contains(['/', '\\']) && !file_name.starts_with('.') && file_name.ends_with(".md")
}

/// 開く対象の種類。
enum Kind {
    File,
    Dir,
}

/// `path` が `kind` の種類であれば、そのまま返す。無いとき（種類が違うときを含む）は `not_found`。
fn existing(path: PathBuf, kind: Kind, message: &str) -> Result<PathBuf, CommandError> {
    let found = match kind {
        Kind::File => path.is_file(),
        Kind::Dir => path.is_dir(),
    };
    if found {
        Ok(path)
    } else {
        let detail = format!("{} が無い", path.display());
        Err(open_not_found(message, detail))
    }
}

fn open_invalid_argument(detail: impl Into<String>) -> CommandError {
    CommandError {
        code: ErrorCode::InvalidArgument,
        message: "開く対象の指定が正しくありません。".into(),
        detail: Some(detail.into()),
    }
}

fn open_not_found(message: &str, detail: String) -> CommandError {
    CommandError {
        code: ErrorCode::NotFound,
        message: message.into(),
        detail: Some(detail),
    }
}

/// 決まった対象（`records/`、`records/` の中の学習記録 1 件、`analysis/analysis.md`、`logs/`）を、OS の既定アプリで
/// 開く。任意のパスは受け付けない。開くのはバックエンドで、フロントエンドにはパスを開く権限を与えない
/// （spec/architecture/tauri-permissions.md）。
#[tauri::command(rename_all = "snake_case")]
pub fn open_in_os(
    data_dir: State<'_, AppDataDir>,
    opener: State<'_, PathOpener>,
    target: String,
    file_name: Option<String>,
) -> Result<(), CommandError> {
    let path = resolve_open_target(&data_dir, &target, file_name.as_deref())?;
    opener.open(&path).map_err(|detail| CommandError {
        code: ErrorCode::IoError,
        message: "開けませんでした。".into(),
        detail: Some(detail),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn package_info(version: &str) -> PackageInfo {
        PackageInfo {
            name: "Progrust".into(),
            version: version.parse().unwrap(),
            authors: "",
            description: "",
            crate_name: "progrust",
        }
    }

    /// `files_recovered` の内容は `{}`（`null` でない）。
    #[test]
    fn files_recovered_is_an_empty_object() {
        assert_eq!(
            serde_json::to_value(FilesRecovered {}).unwrap(),
            serde_json::json!({})
        );
    }

    #[test]
    fn app_version_is_the_package_version() {
        assert_eq!(
            AppVersion::from_package_info(&package_info("9.8.7")),
            AppVersion {
                version: "9.8.7".into()
            }
        );
    }

    #[test]
    fn app_version_serializes_as_an_object() {
        assert_eq!(
            serde_json::to_value(AppVersion::from_package_info(&package_info("1.2.3-beta.1")))
                .unwrap(),
            serde_json::json!({ "version": "1.2.3-beta.1" })
        );
    }
}
