//! 読み込めないファイルを退避したことの知らせ（spec/screens/notifications.md、
//! spec/architecture/commands/settings.md「take_recovered_files」、ADR 0332）と、ログへの記録
//! （spec/non-functional/logging.md）を、モックの実行環境と一時ディレクトリの学習者データで確かめる。
//!
//! 学習者データのディレクトリには、アプリと同じく、退避したときの処理（`report_moved_aside`）を付ける。

mod app_log;
mod common;

use std::fs;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use common::{LOCAL_URL, app, invoke};
use progrust_lib::commands::settings::{FILES_RECOVERED, report_moved_aside};
use progrust_lib::content::ContentDir;
use progrust_lib::runner::runs::Runs;
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// 教材: e（動画と演習）。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    let root = dir.path();
    write(
        root,
        "chapters.json",
        &json!([{ "id": "ch01", "title": "第1章", "description": "", "lessons": ["e"] }])
            .to_string(),
    );
    write(
        root,
        "lessons/e/lesson.json",
        &json!({ "id": "e", "kind": "lesson", "title": "e" }).to_string(),
    );
    write(
        root,
        "lessons/e/exercise/starter/src/main.rs",
        "fn main() {}\n",
    );
    dir
}

struct Fixture {
    _content: TempDir,
    data: TempDir,
    _app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    logs: PathBuf,
    /// 受け取った `files_recovered` の内容。
    events: Arc<Mutex<Vec<Value>>>,
}

impl Fixture {
    /// 学習者データに `files`（相対パスと中身）を置いてから、アプリを作る。
    fn new(files: &[(&str, &str)]) -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        for (relative, contents) in files {
            write(data.path(), relative, contents);
        }
        let (app, window) = app();
        let logs = app_log::start(app.handle(), data.path());
        app.manage(report_moved_aside(
            app.handle(),
            AppDataDir::new(data.path()),
        ));
        app.manage(ContentDir::new(content.path()));
        app.manage(Runs::default());
        let events = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&events);
        app.listen(FILES_RECOVERED, move |event| {
            sink.lock()
                .unwrap()
                .push(serde_json::from_str(event.payload()).unwrap());
        });
        Self {
            _content: content,
            data,
            _app: app,
            window,
            logs,
            events,
        }
    }

    fn invoke(&self, cmd: &str, args: Value) -> Value {
        invoke(&self.window, LOCAL_URL, cmd, args)
            .unwrap_or_else(|error| panic!("{cmd} が失敗した: {error}"))
    }

    fn take(&self) -> Value {
        self.invoke("take_recovered_files", json!({}))
    }

    fn events(&self) -> Vec<Value> {
        self.events.lock().unwrap().clone()
    }

    /// `storage` の領域のログの行（`レベル 領域 本文`）。
    fn storage_lines(&self) -> Vec<String> {
        if !self.logs.exists() {
            return Vec::new();
        }
        app_log::lines_of(&self.logs, "storage")
    }

    /// 学習者データの `dir` の直下の、名前が `prefix` で始まるファイルの名前。
    fn names_starting_with(&self, dir: &str, prefix: &str) -> Vec<String> {
        let mut names: Vec<String> = fs::read_dir(self.data.path().join(dir))
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .filter(|name| name.starts_with(prefix))
            .collect();
        names.sort();
        names
    }
}

/// 退避の記録の行。
fn warn_line(file: &str, backup: &str) -> String {
    format!("WARN storage 読み込めないファイルを退避した（ファイル: {file}, 退避先: {backup}）")
}

/// 読み込めない `settings.json`・`progress.json`・`jobs.json` を、それを読むコマンドで退避すると、
/// `files_recovered` が送られ、`take_recovered_files` が退避した後のファイル名を返す。退避は `WARN` で記録される。
#[test]
fn recreated_files_are_taken_with_their_backup_names_and_logged() {
    for (name, file, command) in [
        ("settings.json", "settings", "get_settings"),
        ("progress.json", "progress", "get_progress"),
        ("jobs.json", "jobs", "list_jobs"),
    ] {
        let fx = Fixture::new(&[(name, "{ 壊れた")]);
        assert_eq!(fx.take(), json!({ "files": [] }), "{name}");

        fx.invoke(command, json!({}));
        let backups = fx.names_starting_with(".", &format!("{name}.broken-"));
        assert_eq!(backups.len(), 1, "{name}: {backups:?}");
        let backup = &backups[0];
        assert_eq!(
            fs::read_to_string(fx.data.path().join(backup)).unwrap(),
            "{ 壊れた"
        );
        assert_eq!(fx.events(), [json!({})], "{name}");
        assert_eq!(
            fx.take(),
            json!({ "files": [{ "file": file, "backup_file_name": backup }] }),
            "{name}"
        );
        assert_eq!(fx.storage_lines(), [warn_line(name, backup)], "{name}");
    }
}

/// 設定を退避したときは、初期設定（初回起動画面に戻る）で作り直す。
#[test]
fn a_broken_settings_file_is_recreated_with_the_initial_settings() {
    let fx = Fixture::new(&[("settings.json", "{\"schema_version\": 99}")]);
    let settings = fx.invoke("get_settings", json!({}));
    assert_eq!(settings["first_launch_completed"], false);
    let files = fx.take()["files"].clone();
    assert_eq!(files.as_array().unwrap().len(), 1);
    assert_eq!(files[0]["file"], "settings");
}

/// 同じ退避を 2 度返さない。起動の直後の呼び出しと、`files_recovered` を受けた後の呼び出しで、同じものを受け取らない。
#[test]
fn the_same_backup_is_taken_only_once() {
    let fx = Fixture::new(&[("settings.json", "{"), ("jobs.json", "[]")]);
    fx.invoke("get_settings", json!({}));
    // 起動の直後の呼び出し。
    let first = fx.take()["files"].clone();
    assert_eq!(first.as_array().unwrap().len(), 1);
    assert_eq!(first[0]["file"], "settings");
    // その後に届いた `files_recovered`（settings.json の分）を受けて呼んでも、もう返さない。
    assert_eq!(fx.take(), json!({ "files": [] }));

    // 次の退避は、そのイベントの後の呼び出しで、1 度だけ返す。
    fx.invoke("list_jobs", json!({}));
    assert_eq!(fx.events().len(), 2);
    let second = fx.take()["files"].clone();
    assert_eq!(second.as_array().unwrap().len(), 1);
    assert_eq!(second[0]["file"], "jobs");
    assert_eq!(fx.take(), json!({ "files": [] }));
}

/// 退避した順に返す。
#[test]
fn backups_are_returned_in_the_order_they_were_made() {
    let fx = Fixture::new(&[
        ("settings.json", "{"),
        ("progress.json", "{"),
        ("jobs.json", "{"),
    ]);
    fx.invoke("list_jobs", json!({}));
    fx.invoke("get_settings", json!({}));
    fx.invoke("get_progress", json!({}));
    let files: Vec<Value> = fx.take()["files"]
        .as_array()
        .unwrap()
        .iter()
        .map(|file| file["file"].clone())
        .collect();
    assert_eq!(files, [json!("jobs"), json!("settings"), json!("progress")]);
    assert_eq!(fx.events().len(), 3);
}

/// 読み込めない下書きは、`open_lesson` の戻り値で知らせ、`take_recovered_files` では返さず、`files_recovered` も
/// 送らない。退避はログに記録する。
#[test]
fn a_broken_draft_is_returned_by_open_lesson_and_logged() {
    let fx = Fixture::new(&[("drafts/e.json", "{ 壊れた")]);
    let opened = fx.invoke("open_lesson", json!({ "lesson_id": "e" }));
    // 初期コードで開く（下書きは無いものとして扱う）。
    assert_eq!(opened["draft"], Value::Null);
    let backups = fx.names_starting_with("drafts", "e.json.broken-");
    assert_eq!(backups.len(), 1, "{backups:?}");
    assert_eq!(opened["recovered_draft_file_name"], json!(backups[0]));
    assert_eq!(fx.take(), json!({ "files": [] }));
    assert!(fx.events().is_empty());
    assert_eq!(
        fx.storage_lines(),
        [warn_line("drafts/e.json", &backups[0])]
    );
    // 下書きの中身（学習者のコード）は記録しない。
    assert!(!app_log::text(&fx.logs).contains("壊れた"));
}

/// 読み込めない試行ログは、画面には知らせず（`take_recovered_files` でも `open_lesson` でも返さず、
/// `files_recovered` も送らない）、ログにだけ記録する。
#[test]
fn a_broken_attempt_log_is_only_logged() {
    let session = "20261030T090000_e";
    let fx = Fixture::new(&[(&format!("attempts/{session}.json"), "{ 壊れた")]);
    let opened = fx.invoke("open_lesson", json!({ "lesson_id": "e" }));
    assert_ne!(opened["session_id"], session);
    assert_eq!(opened["recovered_draft_file_name"], Value::Null);
    assert_eq!(fx.take(), json!({ "files": [] }));
    assert!(fx.events().is_empty());
    let backups = fx.names_starting_with("attempts", &format!("{session}.json.broken-"));
    assert_eq!(backups.len(), 1, "{backups:?}");
    assert_eq!(
        fx.storage_lines(),
        [warn_line(&format!("attempts/{session}.json"), &backups[0])]
    );
}

/// 読めるファイルと、無いファイルでは、退避せず、知らせず、記録しない。
#[test]
fn nothing_is_reported_without_a_backup() {
    let fx = Fixture::new(&[]);
    fx.invoke("get_settings", json!({}));
    fx.invoke("get_progress", json!({}));
    fx.invoke("list_jobs", json!({}));
    fx.invoke("open_lesson", json!({ "lesson_id": "e" }));
    fx.invoke("open_lesson", json!({ "lesson_id": "e" }));
    assert_eq!(fx.take(), json!({ "files": [] }));
    assert!(fx.events().is_empty());
    assert!(fx.storage_lines().is_empty());
}
