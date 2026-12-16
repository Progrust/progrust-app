//! アプリのログ（spec/non-functional/logging.md）を始め、書かれた行を読むための手助け。
//!
//! テストのクレートは `mod app_log;` で読み込む。時計はアプリと同じ（現地時刻）にするので、日付をまたいでも読める
//! ように、ログのディレクトリのファイルを名前の順につないで読む。

use std::{
    fs,
    path::{Path, PathBuf},
    sync::Arc,
};

use progrust_lib::logging::{self, SystemClock};
use tauri::{AppHandle, Runtime};

/// `dir` にログを始める（起動したことを書く）。返すのはログのディレクトリ。
pub fn start<R: Runtime>(app: &AppHandle<R>, dir: &Path) -> PathBuf {
    let logs = dir.join("logs");
    logging::start(app, &logs, Arc::new(SystemClock));
    logs
}

/// ログのディレクトリ `logs` の、すべての行の、日時を除いた部分（`レベル 領域 本文`）。
pub fn lines(logs: &Path) -> Vec<String> {
    let mut paths: Vec<PathBuf> = fs::read_dir(logs)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    paths.sort();
    paths
        .iter()
        .flat_map(|path| {
            fs::read_to_string(path)
                .unwrap()
                .lines()
                .map(|line| line.split_once(' ').unwrap().1.to_string())
                .collect::<Vec<_>>()
        })
        .collect()
}

/// ログのディレクトリ `logs` の、すべてのファイルの中身をつないだもの（目印が無いことを確かめるときに使う）。
pub fn text(logs: &Path) -> String {
    let mut paths: Vec<PathBuf> = fs::read_dir(logs)
        .unwrap()
        .map(|entry| entry.unwrap().path())
        .collect();
    paths.sort();
    paths
        .iter()
        .map(|path| fs::read_to_string(path).unwrap())
        .collect()
}

/// 領域 `area` の行（`レベル 領域 本文`）。
pub fn lines_of(logs: &Path, area: &str) -> Vec<String> {
    lines(logs)
        .into_iter()
        .filter(|line| line.split(' ').nth(1) == Some(area))
        .collect()
}
