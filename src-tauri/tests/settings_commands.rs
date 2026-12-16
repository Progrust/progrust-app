//! 設定のコマンド（spec/architecture/commands/settings.md）を、モックの実行環境で確かめる。

mod app_log;
#[path = "fake_tools/claude.rs"]
mod claude;
mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

use claude::FakeClaude;
use common::{LOCAL_URL, TEST_APP_VERSION, app, invoke};
use progrust_lib::claude::{ClaudeEnv, ENV_VAR_NAMES};
use progrust_lib::commands::error::ErrorCode;
use progrust_lib::commands::settings::{
    CONNECTION_TEST_PROMPT, CONNECTION_TEST_SYSTEM_PROMPT, CONNECTION_TEST_TIME_LIMIT, PathOpener,
    run_connection_test,
};
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Manager, WebviewWindow};

#[test]
fn get_app_version_returns_the_app_version() {
    let (_app, window) = app();
    let response = invoke(&window, LOCAL_URL, "get_app_version", json!({}));
    assert_eq!(response, Ok(json!({ "version": TEST_APP_VERSION })));
}

fn app_with_data_dir(root: &Path) -> (App<MockRuntime>, WebviewWindow<MockRuntime>) {
    let (app, window) = app();
    app.manage(AppDataDir::new(root));
    (app, window)
}

fn settings_json() -> Value {
    json!({
        "schema_version": 2,
        "theme": "dark",
        "editor_font_size": 18,
        "video": { "volume": 0.25, "muted": true, "playback_rate": 1.25, "captions": true },
        "models": { "chat": "haiku", "background": "sonnet" },
        "tool_paths": { "cargo": "/opt/cargo", "claude": null, "clang": null },
        "first_launch_completed": true
    })
}

fn default_settings_json() -> Value {
    json!({
        "schema_version": 2,
        "theme": "system",
        "editor_font_size": 14,
        "video": { "volume": 1.0, "muted": false, "playback_rate": 1.0, "captions": false },
        "models": { "chat": "sonnet", "background": "opus" },
        "tool_paths": { "cargo": null, "claude": null, "clang": null },
        "first_launch_completed": false
    })
}

/// 版 1 の settings.json（`tool_paths` に `clang` が無い）。初期値と違う値にしてある。
const VERSION_1_SETTINGS: &str = r#"{
  "schema_version": 1,
  "theme": "dark",
  "editor_font_size": 18,
  "video": { "volume": 0.25, "muted": true, "playback_rate": 1.25, "captions": true },
  "models": { "chat": "haiku", "background": "claude-opus-4-1" },
  "tool_paths": { "cargo": "/opt/cargo", "claude": "/opt/claude" },
  "first_launch_completed": true
}
"#;

/// `VERSION_1_SETTINGS` を変換した版 2 の設定。
fn migrated_settings_json() -> Value {
    json!({
        "schema_version": 2,
        "theme": "dark",
        "editor_font_size": 18,
        "video": { "volume": 0.25, "muted": true, "playback_rate": 1.25, "captions": true },
        "models": { "chat": "haiku", "background": "claude-opus-4-1" },
        "tool_paths": { "cargo": "/opt/cargo", "claude": "/opt/claude", "clang": null },
        "first_launch_completed": true
    })
}

fn read_json(path: &Path) -> Value {
    serde_json::from_str(&fs::read_to_string(path).unwrap()).unwrap()
}

/// `{app_data_dir}` にあるファイルの名前（並べ替えたもの）。
fn file_names(root: &Path) -> Vec<String> {
    let mut names: Vec<_> = fs::read_dir(root)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

fn update(window: &WebviewWindow<MockRuntime>, settings: Value) -> Result<Value, Value> {
    invoke(
        window,
        LOCAL_URL,
        "update_settings",
        json!({ "settings": settings }),
    )
}

#[test]
fn get_settings_without_a_file_returns_the_defaults_and_creates_nothing() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(default_settings_json()));
    assert!(!temp.path().join("settings.json").exists());
}

#[test]
fn update_settings_saves_and_a_fresh_read_returns_the_same_values() {
    let temp = tempfile::tempdir().unwrap();
    {
        let (_app, window) = app_with_data_dir(temp.path());
        assert_eq!(update(&window, settings_json()), Ok(settings_json()));
    }
    // アプリを作り直して（ファイルから読み込み直して）も、同じ値が返る。
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(settings_json()));
}

#[test]
fn update_settings_ignores_the_given_schema_version() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let mut settings = settings_json();
    settings["schema_version"] = json!(99);
    assert_eq!(update(&window, settings), Ok(settings_json()));
    let saved: Value =
        serde_json::from_str(&fs::read_to_string(temp.path().join("settings.json")).unwrap())
            .unwrap();
    assert_eq!(saved["schema_version"], json!(2));
}

/// `tool_paths.clang` を、`cargo`・`claude` と同じく保存でき、読み込み直しても残る。
#[test]
fn update_settings_saves_tool_paths_clang() {
    let temp = tempfile::tempdir().unwrap();
    let mut settings = settings_json();
    settings["tool_paths"]["clang"] = json!("/Library/Developer/CommandLineTools/usr/bin/clang");
    {
        let (_app, window) = app_with_data_dir(temp.path());
        assert_eq!(update(&window, settings.clone()), Ok(settings.clone()));
    }
    let saved = read_json(&temp.path().join("settings.json"));
    assert_eq!(
        saved["tool_paths"]["clang"],
        json!("/Library/Developer/CommandLineTools/usr/bin/clang")
    );
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(settings.clone()));

    // `null` に戻すと、自動検出に戻る。
    settings["tool_paths"]["clang"] = json!(null);
    assert_eq!(update(&window, settings.clone()), Ok(settings));
    let saved = read_json(&temp.path().join("settings.json"));
    assert_eq!(saved["tool_paths"]["clang"], json!(null));
}

/// `tool_paths.clang` も、`cargo`・`claude` と同じく、文字列か `null` でなければならず、省けない。
#[test]
fn update_settings_rejects_an_invalid_tool_paths_clang() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    for tool_paths in [
        json!({ "cargo": null, "claude": null, "clang": 1 }),
        json!({ "cargo": null, "claude": null, "clang": true }),
        json!({ "cargo": null, "claude": null, "clang": ["/opt/clang"] }),
        json!({ "cargo": null, "claude": null }),
    ] {
        let mut settings = settings_json();
        settings["tool_paths"] = tool_paths.clone();
        let error = update(&window, settings).unwrap_err();
        assert_eq!(error["code"], json!("invalid_argument"), "{tool_paths}");
    }
    assert!(!temp.path().join("settings.json").exists());
}

/// 版 1 の settings.json は、ほかの値を保ったまま、`tool_paths.clang` を `null` にした版 2 に変換される。
/// 変換前のファイルは `settings.json.v1.bak` に残る。
#[test]
fn a_version_1_settings_json_is_migrated_to_version_2() {
    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("settings.json"), VERSION_1_SETTINGS).unwrap();
    let (_app, window) = app_with_data_dir(temp.path());

    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(migrated_settings_json()));
    // 初回起動を済ませた設定は、変換した後も済んだまま（初回起動画面を表示しない）。
    assert_eq!(response.unwrap()["first_launch_completed"], json!(true));

    assert_eq!(
        read_json(&temp.path().join("settings.json")),
        migrated_settings_json()
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("settings.json.v1.bak")).unwrap(),
        VERSION_1_SETTINGS
    );
    assert_eq!(
        file_names(temp.path()),
        ["settings.json", "settings.json.v1.bak"]
    );

    // 2 回目からは変換しない。
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(migrated_settings_json()));
    assert_eq!(
        file_names(temp.path()),
        ["settings.json", "settings.json.v1.bak"]
    );
}

/// 版 1 に `tool_paths.clang` があっても、版 1 の値は使わずに `null` にする（版 1 の設定は `clang` を持たない）。
#[test]
fn a_clang_path_in_a_version_1_settings_json_becomes_null() {
    let temp = tempfile::tempdir().unwrap();
    let mut version_1: Value = serde_json::from_str(VERSION_1_SETTINGS).unwrap();
    version_1["tool_paths"]["clang"] = json!("/opt/clang");
    fs::write(temp.path().join("settings.json"), version_1.to_string()).unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(migrated_settings_json()));
}

/// `settings.json.v1.bak` が既にあるときは上書きせず、`settings.json.v1.bak-2` に残す。
#[test]
fn migrating_does_not_overwrite_an_existing_v1_bak() {
    let temp = tempfile::tempdir().unwrap();
    fs::write(temp.path().join("settings.json.v1.bak"), "前の退避").unwrap();
    fs::write(temp.path().join("settings.json"), VERSION_1_SETTINGS).unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(migrated_settings_json()));
    assert_eq!(
        fs::read_to_string(temp.path().join("settings.json.v1.bak")).unwrap(),
        "前の退避"
    );
    assert_eq!(
        fs::read_to_string(temp.path().join("settings.json.v1.bak-2")).unwrap(),
        VERSION_1_SETTINGS
    );
}

/// 版 2 のファイルは、そのまま読み、書き直さない。
#[test]
fn a_version_2_settings_json_is_read_without_migrating() {
    let temp = tempfile::tempdir().unwrap();
    let contents = serde_json::to_string_pretty(&settings_json()).unwrap();
    fs::write(temp.path().join("settings.json"), &contents).unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
    assert_eq!(response, Ok(settings_json()));
    assert_eq!(
        fs::read_to_string(temp.path().join("settings.json")).unwrap(),
        contents
    );
    assert_eq!(file_names(temp.path()), ["settings.json"]);
}

/// 版 3 以上と、形の合わないファイル（版 1 で形が合わないもの、版 2 なのに `clang` が無いものを含む）は、
/// これまでどおり `.broken-{日時}` に退避して初期値で作り直す。`.v1.bak` は残さない。
#[test]
fn unreadable_settings_json_is_moved_aside_and_recreated() {
    let mut version_3 = settings_json();
    version_3["schema_version"] = json!(3);
    let mut version_2_with_a_wrong_clang = settings_json();
    version_2_with_a_wrong_clang["tool_paths"]["clang"] = json!(1);
    let mut version_2_without_clang = settings_json();
    version_2_without_clang["tool_paths"]
        .as_object_mut()
        .unwrap()
        .remove("clang");
    let mut version_1_with_a_wrong_theme: Value = serde_json::from_str(VERSION_1_SETTINGS).unwrap();
    version_1_with_a_wrong_theme["theme"] = json!("pink");
    let mut version_1_with_non_object_tool_paths: Value =
        serde_json::from_str(VERSION_1_SETTINGS).unwrap();
    version_1_with_non_object_tool_paths["tool_paths"] = json!(null);
    let mut version_1_with_an_unknown_key: Value =
        serde_json::from_str(VERSION_1_SETTINGS).unwrap();
    version_1_with_an_unknown_key["unknown"] = json!(1);
    let mut version_0: Value = serde_json::from_str(VERSION_1_SETTINGS).unwrap();
    version_0["schema_version"] = json!(0);

    for contents in [
        version_3.to_string(),
        version_2_with_a_wrong_clang.to_string(),
        version_2_without_clang.to_string(),
        version_1_with_a_wrong_theme.to_string(),
        version_1_with_non_object_tool_paths.to_string(),
        version_1_with_an_unknown_key.to_string(),
        version_0.to_string(),
        "{ 壊れた".to_string(),
    ] {
        let temp = tempfile::tempdir().unwrap();
        fs::write(temp.path().join("settings.json"), &contents).unwrap();
        let (_app, window) = app_with_data_dir(temp.path());
        let response = invoke(&window, LOCAL_URL, "get_settings", json!({}));
        assert_eq!(response, Ok(default_settings_json()), "{contents}");
        assert_eq!(
            read_json(&temp.path().join("settings.json")),
            default_settings_json(),
            "{contents}"
        );
        let names = file_names(temp.path());
        assert_eq!(names.len(), 2, "{contents}: {names:?}");
        let broken = names
            .iter()
            .find(|name| name.starts_with("settings.json.broken-"))
            .unwrap_or_else(|| panic!("{contents}: {names:?}"));
        assert_eq!(
            fs::read_to_string(temp.path().join(broken)).unwrap(),
            contents
        );
    }
}

#[test]
fn invalid_settings_are_invalid_argument_and_leave_the_file_unchanged() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    update(&window, settings_json()).unwrap();
    let before = fs::read(temp.path().join("settings.json")).unwrap();

    let invalid = [
        ("theme", json!("pink")),
        ("editor_font_size", json!(11)),
        ("editor_font_size", json!(25)),
        (
            "video",
            json!({ "volume": 1.5, "muted": false, "playback_rate": 1.0, "captions": false }),
        ),
        (
            "video",
            json!({ "volume": 1.0, "muted": false, "playback_rate": 3.0, "captions": false }),
        ),
        ("models", json!({ "chat": "", "background": "opus" })),
        // `-` で始まる値と、空白を含む値（ADR 0258）。
        ("models", json!({ "chat": "--bare", "background": "opus" })),
        ("models", json!({ "chat": "sonnet", "background": "-p" })),
        (
            "models",
            json!({ "chat": "sonnet", "background": "claude opus" }),
        ),
    ];
    for (key, value) in invalid {
        let mut settings = settings_json();
        settings[key] = value.clone();
        let error = update(&window, settings).unwrap_err();
        assert_eq!(error["code"], json!("invalid_argument"), "{key} = {value}");
        assert_eq!(fs::read(temp.path().join("settings.json")).unwrap(), before);
    }
}

#[test]
fn invalid_settings_do_not_create_the_file() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window) = app_with_data_dir(temp.path());
    let mut settings = settings_json();
    settings["theme"] = json!("pink");
    let error = update(&window, settings).unwrap_err();
    assert_eq!(error["code"], json!("invalid_argument"));
    assert!(!temp.path().join("settings.json").exists());
}

// ---- test_claude_connection ----

fn tool(fake: &FakeClaude) -> ClaudeTool {
    ClaudeTool {
        path: fake.path().to_path_buf(),
        version: "2.1.329".into(),
    }
}

/// 成功で終わる stream-json の出力（最後の `result` の行だけで足りる）。
fn success_output() -> String {
    format!(
        "{}\n",
        json!({ "type": "result", "subtype": "success", "is_error": false, "result": "OK" })
    )
}

/// `assistant` の行の `error` が `error` の、エラーで終わる出力（errors.md「分類」）。
fn api_error(error: &str, message: &str, _status: Option<u16>) -> String {
    format!(
        "{}\n{}\n",
        json!({ "type": "assistant", "error": error, "message": { "content": [] } }),
        json!({ "type": "result", "subtype": "success", "is_error": true, "result": message })
    )
}

fn run_with(fake: &FakeClaude, model: &str, time_limit: Duration) -> Value {
    let work = tempfile::tempdir().unwrap();
    let result = run_connection_test(
        Some(tool(fake)),
        model.into(),
        ClaudeEnv::from_process(),
        work.path().to_path_buf(),
        time_limit,
    )
    .unwrap();
    serde_json::to_value(result).unwrap()
}

#[test]
fn a_connection_test_that_gets_an_answer_is_ok_with_the_model() {
    let fake = FakeClaude::new();
    fake.write_beside("stdout", success_output());
    let result = run_with(&fake, "haiku", Duration::from_secs(60));
    assert_eq!(
        result,
        json!({ "ok": true, "model": "haiku", "error": null })
    );
    // 渡したモデルと、置き換えたシステムプロンプトと、指示文が、`claude` に届く。
    let calls = fake.calls();
    assert_eq!(calls.len(), 1);
    let args = &calls[0].args;
    let after = |flag: &str| &args[args.iter().position(|a| a == flag).unwrap() + 1];
    assert_eq!(after("--model"), "haiku");
    assert_eq!(after("--system-prompt"), CONNECTION_TEST_SYSTEM_PROMPT);
    assert_eq!(calls[0].stdin.as_deref(), Some(CONNECTION_TEST_PROMPT));
    // 渡す環境変数は 6 つの名前だけ。
    assert!(
        calls[0]
            .env
            .keys()
            .all(|name| ENV_VAR_NAMES.contains(&name.as_str()))
    );
}

#[test]
fn a_connection_test_error_returns_ok_false_with_the_category() {
    let cases = [
        (
            api_error("authentication_failed", "Not logged in", None),
            json!({ "category": "not_logged_in", "detail": null }),
        ),
        (
            api_error("rate_limit", "limit", Some(429)),
            json!({ "category": "rate_limited", "detail": null }),
        ),
        (
            api_error("unknown", "There's an issue with the selected model", None),
            json!({ "category": "other", "detail": "There's an issue with the selected model" }),
        ),
    ];
    for (stdout, error) in cases {
        let fake = FakeClaude::new();
        fake.write_beside("stdout", &stdout);
        fake.write_beside("exit-code", "1");
        let result = run_with(&fake, "sonnet", Duration::from_secs(60));
        assert_eq!(
            result,
            json!({ "ok": false, "model": "sonnet", "error": error })
        );
    }
}

#[test]
fn a_connection_test_that_times_out_is_a_timeout_error() {
    let fake = FakeClaude::new();
    fake.write_beside("hang", "");
    let result = run_with(&fake, "sonnet", Duration::from_millis(300));
    assert_eq!(
        result,
        json!({ "ok": false, "model": "sonnet", "error": { "category": "timeout", "detail": null } })
    );
}

#[test]
fn the_connection_test_time_limit_is_120_seconds() {
    assert_eq!(CONNECTION_TEST_TIME_LIMIT, Duration::from_secs(120));
}

#[test]
fn a_connection_test_without_claude_is_claude_unavailable() {
    let work = tempfile::tempdir().unwrap();
    let error = run_connection_test(
        None,
        "sonnet".into(),
        ClaudeEnv::from_process(),
        work.path().to_path_buf(),
        Duration::from_secs(1),
    )
    .unwrap_err();
    assert_eq!(error.code, ErrorCode::ClaudeUnavailable);
}

/// コマンドは、設定の質疑応答のモデルを使い、見つかった `claude` を呼ぶ。
#[test]
fn the_command_uses_the_chat_model_from_settings() {
    let temp = tempfile::tempdir().unwrap();
    let (app, window) = app_with_data_dir(temp.path());
    let mut settings = settings_json();
    settings["models"] = json!({ "chat": "haiku", "background": "opus" });
    update(&window, settings).unwrap();

    let fake = FakeClaude::new();
    fake.write_beside("stdout", success_output());
    app.manage(Environment::detected(DetectedTools {
        cargo: None,
        claude: Some(tool(&fake)),
        clang: None,
    }));
    let response = invoke(&window, LOCAL_URL, "test_claude_connection", json!({}));
    assert_eq!(
        response,
        Ok(json!({ "ok": true, "model": "haiku", "error": null }))
    );
    assert!(
        fake.calls()[0]
            .args
            .windows(2)
            .any(|w| w == ["--model", "haiku"])
    );
}

#[test]
fn the_command_without_claude_is_claude_unavailable() {
    let temp = tempfile::tempdir().unwrap();
    let (app, window) = app_with_data_dir(temp.path());
    app.manage(Environment::detected(DetectedTools::default()));
    let error = invoke(&window, LOCAL_URL, "test_claude_connection", json!({})).unwrap_err();
    assert_eq!(error["code"], json!("claude_unavailable"));
}

/// 接続テストの AI 呼び出しがエラーになると、アプリのログの `claude` の領域に、呼び出しの種類（接続テスト）と
/// 分類・詳細が書かれる。`claude` が見つからないときは、未検出として書かれる。応答が返ったときは書かれない。
#[test]
fn connection_test_errors_are_logged() {
    let temp = tempfile::tempdir().unwrap();
    let (app, window) = app_with_data_dir(temp.path());
    let logs = app_log::start(app.handle(), temp.path());
    let mut settings = settings_json();
    settings["models"] = json!({ "chat": "haiku", "background": "opus" });
    update(&window, settings).unwrap();

    let fake = FakeClaude::new();
    fake.write_beside(
        "stdout",
        api_error("unknown", "There's an issue with the selected model", None),
    );
    fake.write_beside("stderr", "STDERR_HEAD\n");
    fake.write_beside("exit-code", "1");
    app.manage(Environment::detected(DetectedTools {
        cargo: None,
        claude: Some(tool(&fake)),
        clang: None,
    }));
    let response = invoke(&window, LOCAL_URL, "test_claude_connection", json!({})).unwrap();
    assert_eq!(response["ok"], json!(false));
    // 応答が返ったときは、書かない。
    fake.write_beside("stdout", success_output());
    fake.write_beside("stderr", "");
    fake.write_beside("exit-code", "0");
    let response = invoke(&window, LOCAL_URL, "test_claude_connection", json!({})).unwrap();
    assert_eq!(response["ok"], json!(true));

    let temp_without = tempfile::tempdir().unwrap();
    let (app_without, window_without) = app_with_data_dir(temp_without.path());
    let logs_without = app_log::start(app_without.handle(), temp_without.path());
    app_without.manage(Environment::detected(DetectedTools::default()));
    invoke(
        &window_without,
        LOCAL_URL,
        "test_claude_connection",
        json!({}),
    )
    .unwrap_err();

    assert_eq!(
        app_log::lines_of(&logs, "claude"),
        [
            "ERROR claude 接続テストの AI 呼び出しがエラーになった（モデル: haiku）: 分類: other, \
             詳細: There's an issue with the selected model\\n\\n標準エラー出力:\\nSTDERR_HEAD"
        ]
    );
    assert_eq!(
        app_log::lines_of(&logs_without, "claude"),
        ["ERROR claude 接続テストの AI 呼び出しができなかった: 分類: claude_unavailable"]
    );
    assert!(!app_log::text(&logs).contains(CONNECTION_TEST_PROMPT));
}

// ---- open_in_os ----

/// `open_in_os` が開こうとしたパスを記録する。実際には開かない。
#[derive(Clone, Default)]
struct OpenedPaths(Arc<Mutex<Vec<PathBuf>>>);

impl OpenedPaths {
    fn get(&self) -> Vec<PathBuf> {
        self.0.lock().unwrap().clone()
    }
}

/// 開く処理を、開こうとしたパスを記録するだけの処理に差し替えたアプリ。`failure` を渡すと、開くのに失敗する。
fn app_with_opener(
    root: &Path,
    failure: Option<&'static str>,
) -> (App<MockRuntime>, WebviewWindow<MockRuntime>, OpenedPaths) {
    let (app, window) = app_with_data_dir(root);
    let opened = OpenedPaths::default();
    let recorded = opened.clone();
    app.manage(PathOpener::new(move |path| {
        recorded.0.lock().unwrap().push(path.to_path_buf());
        match failure {
            Some(message) => Err(message.to_string()),
            None => Ok(()),
        }
    }));
    (app, window, opened)
}

fn open(
    window: &WebviewWindow<MockRuntime>,
    target: &str,
    file_name: Value,
) -> Result<Value, Value> {
    invoke(
        window,
        LOCAL_URL,
        "open_in_os",
        json!({ "target": target, "file_name": file_name }),
    )
}

/// 開く対象を、すべて作る（`records/` に学習記録 1 件、`analysis/analysis.md`、`logs/`）。
fn create_open_targets(root: &Path) {
    fs::create_dir_all(root.join("records")).unwrap();
    fs::write(root.join("records/rec-1.md"), "記録").unwrap();
    fs::create_dir_all(root.join("analysis")).unwrap();
    fs::write(root.join("analysis/analysis.md"), "分析").unwrap();
    fs::create_dir_all(root.join("logs")).unwrap();
}

#[test]
fn open_in_os_opens_each_target_path() {
    let temp = tempfile::tempdir().unwrap();
    create_open_targets(temp.path());
    let (_app, window, opened) = app_with_opener(temp.path(), None);

    assert_eq!(open(&window, "records", json!(null)), Ok(json!(null)));
    assert_eq!(open(&window, "record", json!("rec-1.md")), Ok(json!(null)));
    assert_eq!(open(&window, "analysis", json!(null)), Ok(json!(null)));
    assert_eq!(open(&window, "logs", json!(null)), Ok(json!(null)));
    // `file_name` を省いても `null` と同じ。
    assert_eq!(
        invoke(
            &window,
            LOCAL_URL,
            "open_in_os",
            json!({ "target": "logs" })
        ),
        Ok(json!(null))
    );

    let root = temp.path();
    assert_eq!(
        opened.get(),
        [
            root.join("records"),
            root.join("records/rec-1.md"),
            root.join("analysis/analysis.md"),
            root.join("logs"),
            root.join("logs"),
        ]
    );
}

/// `record` の `file_name` に、パスの区切りを含む名前、`.` で始まる名前、`.md` で終わらない名前を渡すと
/// `invalid_argument` になり、開かない。`records/` に同じ名前のファイルがあっても、`records/` が無くても同じ。
#[test]
fn open_in_os_rejects_record_file_names_that_break_the_rules() {
    let invalid_names = [
        "../x.md",
        "a/b.md",
        "/etc/x.md",
        "..\\x.md",
        ".hidden.md",
        ".md",
        "..md",
        "rec-1.txt",
        "rec-1.md.bak",
        "rec-1",
        "",
    ];
    for with_files in [false, true] {
        let temp = tempfile::tempdir().unwrap();
        if with_files {
            create_open_targets(temp.path());
            fs::write(temp.path().join("records/.hidden.md"), "").unwrap();
            fs::write(temp.path().join("records/rec-1.txt"), "").unwrap();
            fs::write(temp.path().join("x.md"), "").unwrap();
        }
        let (_app, window, opened) = app_with_opener(temp.path(), None);
        for name in invalid_names {
            let error = open(&window, "record", json!(name)).unwrap_err();
            assert_eq!(error["code"], json!("invalid_argument"), "{name:?}");
        }
        // `record` で `file_name` が無いときも `invalid_argument`。
        let error = open(&window, "record", json!(null)).unwrap_err();
        assert_eq!(error["code"], json!("invalid_argument"));
        assert_eq!(opened.get(), Vec::<PathBuf>::new());
    }
}

/// `records/` の直下に無い名前は `not_found` になり、開かない。同じ名前のディレクトリ、ほかの場所のファイル、
/// 大文字・小文字だけが違う名前も、直下のファイルの名前と一致しないので `not_found`。
#[test]
fn open_in_os_record_not_in_records_is_not_found() {
    let temp = tempfile::tempdir().unwrap();
    create_open_targets(temp.path());
    fs::create_dir(temp.path().join("records/dir.md")).unwrap();
    fs::create_dir_all(temp.path().join("records/sub")).unwrap();
    fs::write(temp.path().join("records/sub/nested.md"), "").unwrap();
    fs::write(temp.path().join("outside.md"), "").unwrap();
    let (_app, window, opened) = app_with_opener(temp.path(), None);
    for name in [
        "missing.md",
        "dir.md",
        "nested.md",
        "outside.md",
        "REC-1.md",
    ] {
        let error = open(&window, "record", json!(name)).unwrap_err();
        assert_eq!(error["code"], json!("not_found"), "{name:?}");
    }
    assert_eq!(opened.get(), Vec::<PathBuf>::new());

    // `records/` が無いときも `not_found`。
    let empty = tempfile::tempdir().unwrap();
    let (_app, window, opened) = app_with_opener(empty.path(), None);
    let error = open(&window, "record", json!("rec-1.md")).unwrap_err();
    assert_eq!(error["code"], json!("not_found"));
    assert_eq!(opened.get(), Vec::<PathBuf>::new());
}

/// `records/` の中の、ほかの場所を指すシンボリックリンクは、直下のファイルではないので開かない。
#[cfg(unix)]
#[test]
fn open_in_os_record_does_not_follow_symlinks() {
    let temp = tempfile::tempdir().unwrap();
    create_open_targets(temp.path());
    fs::write(temp.path().join("outside.md"), "").unwrap();
    std::os::unix::fs::symlink(
        temp.path().join("outside.md"),
        temp.path().join("records/link.md"),
    )
    .unwrap();
    let (_app, window, opened) = app_with_opener(temp.path(), None);
    let error = open(&window, "record", json!("link.md")).unwrap_err();
    assert_eq!(error["code"], json!("not_found"));
    assert_eq!(opened.get(), Vec::<PathBuf>::new());
}

/// `record` 以外の `target` で `file_name` を渡すと `invalid_argument` になり、開かない。
/// 開く対象が無くても、`not_found` より先に `invalid_argument` になる。
#[test]
fn open_in_os_rejects_file_name_for_other_targets() {
    for with_files in [false, true] {
        let temp = tempfile::tempdir().unwrap();
        if with_files {
            create_open_targets(temp.path());
        }
        let (_app, window, opened) = app_with_opener(temp.path(), None);
        for target in ["records", "analysis", "logs"] {
            for name in ["rec-1.md", ""] {
                let error = open(&window, target, json!(name)).unwrap_err();
                assert_eq!(
                    error["code"],
                    json!("invalid_argument"),
                    "{target} {name:?}"
                );
            }
        }
        assert_eq!(opened.get(), Vec::<PathBuf>::new());
    }
}

/// 決まった対象でない `target` は `invalid_argument` になり、開かない。
#[test]
fn open_in_os_rejects_unknown_targets() {
    let temp = tempfile::tempdir().unwrap();
    create_open_targets(temp.path());
    let (_app, window, opened) = app_with_opener(temp.path(), None);
    for target in [
        "",
        "Records",
        "settings",
        "../records",
        "/etc",
        "analysis/analysis.md",
    ] {
        let error = open(&window, target, json!(null)).unwrap_err();
        assert_eq!(error["code"], json!("invalid_argument"), "{target:?}");
    }
    assert_eq!(opened.get(), Vec::<PathBuf>::new());
}

/// 開く対象（`records/`・`analysis.md`・`logs/`）が無いときは `not_found` になり、開かない。
/// 種類が違うもの（`records` という名前のファイル、`analysis.md` という名前のディレクトリなど）も、無いものとする。
#[test]
fn open_in_os_missing_targets_are_not_found() {
    let temp = tempfile::tempdir().unwrap();
    let (_app, window, opened) = app_with_opener(temp.path(), None);
    for target in ["records", "analysis", "logs"] {
        let error = open(&window, target, json!(null)).unwrap_err();
        assert_eq!(error["code"], json!("not_found"), "{target}");
    }

    let wrong_kinds = tempfile::tempdir().unwrap();
    fs::write(wrong_kinds.path().join("records"), "").unwrap();
    fs::create_dir_all(wrong_kinds.path().join("analysis/analysis.md")).unwrap();
    fs::write(wrong_kinds.path().join("logs"), "").unwrap();
    let (_app, wrong_window, wrong_opened) = app_with_opener(wrong_kinds.path(), None);
    for target in ["records", "analysis", "logs"] {
        let error = open(&wrong_window, target, json!(null)).unwrap_err();
        assert_eq!(error["code"], json!("not_found"), "{target}");
    }

    assert_eq!(opened.get(), Vec::<PathBuf>::new());
    assert_eq!(wrong_opened.get(), Vec::<PathBuf>::new());
}

/// OS が開けなかったときは `io_error` になり、原因を `detail` に入れる。
#[test]
fn open_in_os_failure_to_open_is_io_error() {
    let temp = tempfile::tempdir().unwrap();
    create_open_targets(temp.path());
    let (_app, window, opened) = app_with_opener(temp.path(), Some("開くアプリが無い"));
    let error = open(&window, "analysis", json!(null)).unwrap_err();
    assert_eq!(error["code"], json!("io_error"));
    assert_eq!(error["detail"], json!("開くアプリが無い"));
    assert_eq!(opened.get(), [temp.path().join("analysis/analysis.md")]);
}
