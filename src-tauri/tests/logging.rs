//! アプリのログ（spec/non-functional/logging.md）に、起動・終了と、見つからなかったツールが記録されることを、
//! ログのディレクトリと時計を差し替えたモックの実行環境で確かめる。
//!
//! 見つかったツールの記録は tests/environment_commands.rs に、初回準備の開始・終了の記録は
//! tests/crate_preparation.rs にある（偽の `cargo`・`claude` を使うテストのファイル）。

mod common;

use std::{fs, path::PathBuf, sync::Arc};

use chrono::{DateTime, FixedOffset, TimeZone};
use common::{LOCAL_URL, TEST_APP_VERSION, app, invoke};
use progrust_lib::environment::{
    CargoSearch, ClangSearch, ClaudeSearch, Environment, ToolSearch, start_detection,
};
use progrust_lib::logging::{self, Clock};
use progrust_lib::storage::AppDataDir;
use serde_json::json;
use tauri::test::MockRuntime;
use tauri::{App, Manager, WebviewWindow};
use tempfile::TempDir;

/// テストの時計。いつも 2026-12-16 10:00:00.250（日本時間）を返す。
struct FixedClock;

impl Clock for FixedClock {
    fn now(&self) -> DateTime<FixedOffset> {
        FixedOffset::east_opt(9 * 3600)
            .unwrap()
            .with_ymd_and_hms(2026, 12, 16, 10, 0, 0)
            .unwrap()
            + chrono::TimeDelta::milliseconds(250)
    }
}

const TIME: &str = "2026-12-16T10:00:00.250+09:00";
const LOG_FILE: &str = "progrust-2026-12-16.log";

/// テストごとの学習者データのディレクトリと、ログのディレクトリと時計を差し替えたアプリ。
struct Fixture {
    _dirs: Vec<TempDir>,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    logs: PathBuf,
}

impl Fixture {
    /// 学習者データのディレクトリを置き、ログを始める（起動したことを書く）。
    fn new() -> Self {
        let (app, window) = app();
        let data = TempDir::new().unwrap();
        let data_dir = AppDataDir::new(data.path());
        let logs = logging::logs_dir(&data_dir);
        app.manage(data_dir);
        logging::start(app.handle(), &logs, Arc::new(FixedClock));
        Self {
            _dirs: vec![data],
            app,
            window,
            logs,
        }
    }

    /// 起動時の検出を、何も無いディレクトリだけを `PATH` とホームディレクトリにして始める。設定のパスは使わない。
    fn start_detection(&mut self) {
        let home = TempDir::new().unwrap();
        let empty = TempDir::new().unwrap();
        let path_var = std::env::join_paths([empty.path()]).unwrap();
        let search = ToolSearch {
            cargo: CargoSearch {
                configured_cargo: None,
                path_var: Some(path_var.clone()),
                home: Some(home.path().to_path_buf()),
            },
            claude: ClaudeSearch {
                path_var: Some(path_var.clone()),
                ..ClaudeSearch::nowhere()
            },
            clang: ClangSearch {
                path_var: Some(path_var),
                ..ClangSearch::nowhere()
            },
        };
        start_detection(self.app.handle(), search);
        self._dirs.push(home);
        self._dirs.push(empty);
    }

    fn environment(&self) -> Environment {
        self.app.state::<Environment>().inner().clone()
    }

    /// その日のログのファイルの行。
    fn lines(&self) -> Vec<String> {
        fs::read_to_string(self.logs.join(LOG_FILE))
            .unwrap()
            .lines()
            .map(str::to_string)
            .collect()
    }
}

/// `level area message` の行。
fn line(level: &str, area: &str, message: &str) -> String {
    format!("{TIME} {level} {area} {message}")
}

/// 起動したときと、終了するときに、アプリのバージョンと一緒に記録する。
#[test]
fn start_and_exit_are_recorded() {
    let fx = Fixture::new();
    progrust_lib::on_exit(fx.app.handle());
    assert_eq!(
        fx.lines(),
        [
            line(
                "INFO",
                "app",
                &format!("起動した（バージョン: {TEST_APP_VERSION}）")
            ),
            line(
                "INFO",
                "app",
                &format!("終了する（バージョン: {TEST_APP_VERSION}）")
            ),
        ]
    );
}

/// 見つからなかったツールを、起動時の検出と再検出のたびに記録する。
#[test]
fn missing_tools_are_recorded_at_start_and_on_redetection() {
    let mut fx = Fixture::new();
    fx.start_detection();
    let _ = fx.environment().status();
    invoke(&fx.window, LOCAL_URL, "redetect_tools", json!({})).unwrap();
    let not_found = |when: &str, tool: &str| {
        line(
            "WARN",
            "environment",
            &format!("{when}: {tool} が見つからなかった"),
        )
    };
    assert_eq!(
        fx.lines()[1..],
        [
            not_found("起動時の検出", "cargo"),
            not_found("起動時の検出", "claude"),
            not_found("起動時の検出", "clang"),
            not_found("再検出", "cargo"),
            not_found("再検出", "claude"),
            not_found("再検出", "clang"),
        ]
    );
}
