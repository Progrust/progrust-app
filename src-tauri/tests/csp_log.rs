//! CSP の違反の記録（spec/non-functional/logging.md「CSP の違反」、spec/architecture/commands/settings.md
//! 「log_csp_listening」「log_csp_violation」、ADR 0335）を、モックの実行環境と一時ディレクトリのログで確かめる。

mod app_log;
mod common;

use std::fs;
use std::path::PathBuf;

use common::{LOCAL_URL, app, invoke};
use serde_json::{Value, json};
use tauri::App;
use tauri::WebviewWindow;
use tauri::test::MockRuntime;
use tempfile::TempDir;

struct Fixture {
    _data: TempDir,
    _app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    logs: PathBuf,
}

impl Fixture {
    fn new() -> Self {
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        let logs = app_log::start(app.handle(), data.path());
        Self {
            _data: data,
            _app: app,
            window,
            logs,
        }
    }

    fn invoke(&self, cmd: &str, args: Value) -> Value {
        invoke(&self.window, LOCAL_URL, cmd, args)
            .unwrap_or_else(|error| panic!("{cmd} が失敗した: {error}"))
    }

    fn violation(&self, directive: &str, blocked_uri: &str) -> Value {
        self.invoke(
            "log_csp_violation",
            json!({ "directive": directive, "blocked_uri": blocked_uri }),
        )
    }

    /// `csp` の領域の行（`レベル 領域 本文`）。
    fn csp_lines(&self) -> Vec<String> {
        app_log::lines_of(&self.logs, "csp")
    }
}

fn violation_line(directive: &str, blocked_uri: &str) -> String {
    format!("WARN csp CSP の違反（指令: {directive}, 読み込み先: {blocked_uri}）")
}

const LISTENING_LINE: &str = "INFO csp CSP の違反の受け取りを始めた";

/// `log_csp_listening` を呼ぶと、`csp` の領域に、違反の受け取りを始めたことが `INFO` で 1 度だけ記録される。
#[test]
fn listening_is_logged_only_once() {
    let fx = Fixture::new();
    assert_eq!(fx.invoke("log_csp_listening", json!({})), Value::Null);
    assert_eq!(fx.invoke("log_csp_listening", json!({})), Value::Null);
    assert_eq!(fx.csp_lines(), [LISTENING_LINE]);
}

/// `log_csp_violation` を呼ぶと、`csp` の領域に、違反した指令と読み込み先が記録される。
#[test]
fn a_violation_is_logged_with_its_directive_and_blocked_uri() {
    let fx = Fixture::new();
    assert_eq!(
        fx.violation("script-src-elem", "https://example.com/a.js"),
        Value::Null
    );
    assert_eq!(
        fx.csp_lines(),
        [violation_line(
            "script-src-elem",
            "https://example.com/a.js"
        )]
    );
}

/// `data:`・`blob:` の読み込み先は、その文字だけが記録され、中身は記録されない。
#[test]
fn data_and_blob_uris_are_logged_as_the_scheme_only() {
    let fx = Fixture::new();
    fx.violation("media-src", "data:audio/mp3;base64,SUQzBAAAMARK");
    fx.violation("connect-src", "blob:tauri://localhost/3f2a-MARK");
    assert_eq!(
        fx.csp_lines(),
        [
            violation_line("media-src", "data:"),
            violation_line("connect-src", "blob:"),
        ]
    );
    assert!(!app_log::text(&fx.logs).contains("MARK"));
}

/// 長い読み込み先は、先頭の 200 文字までが記録される。
#[test]
fn a_long_blocked_uri_is_cut_to_200_characters() {
    let fx = Fixture::new();
    let long = format!("https://example.com/{}", "あ".repeat(300));
    fx.violation("connect-src", &long);
    let expected: String = long.chars().take(200).collect();
    assert_eq!(fx.csp_lines(), [violation_line("connect-src", &expected)]);
}

/// 同じ指令と読み込み先の組の 2 度目は記録されない。指令か読み込み先が違えば記録される。
#[test]
fn the_same_pair_is_logged_only_once() {
    let fx = Fixture::new();
    fx.violation("media-src", "data:audio/mp3;base64,AAAA");
    // 中身の違う `data:` も、記録する読み込み先が同じなので、同じ組として扱う。
    fx.violation("media-src", "data:audio/mp3;base64,BBBB");
    fx.violation("img-src", "data:image/png;base64,AAAA");
    fx.violation("media-src", "https://example.com/a.mp3");
    fx.violation("media-src", "https://example.com/a.mp3");
    assert_eq!(
        fx.csp_lines(),
        [
            violation_line("media-src", "data:"),
            violation_line("img-src", "data:"),
            violation_line("media-src", "https://example.com/a.mp3"),
        ]
    );
}

/// 本文の改行は、1 行に収められる。
#[test]
fn a_newline_in_the_arguments_stays_in_one_line() {
    let fx = Fixture::new();
    fx.violation("img-src", "https://example.com/a\nb");
    assert_eq!(
        fx.csp_lines(),
        [violation_line("img-src", "https://example.com/a\\nb")]
    );
}

/// ログに書けないとき（ログのディレクトリの場所にファイルがあるとき）も、エラーにしない。
#[test]
fn the_commands_succeed_when_the_log_cannot_be_written() {
    let data = tempfile::tempdir().unwrap();
    fs::write(data.path().join("logs"), "").unwrap();
    let (app, window) = app();
    app_log::start(app.handle(), data.path());
    assert_eq!(
        invoke(&window, LOCAL_URL, "log_csp_listening", json!({})),
        Ok(Value::Null)
    );
    assert_eq!(
        invoke(
            &window,
            LOCAL_URL,
            "log_csp_violation",
            json!({ "directive": "img-src", "blocked_uri": "data:" }),
        ),
        Ok(Value::Null)
    );
    assert!(data.path().join("logs").is_file());
}
