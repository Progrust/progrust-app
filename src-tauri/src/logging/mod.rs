//! アプリのログ（spec/non-functional/logging.md、ADR 0333）。
//!
//! - `{app_data_dir}/logs/` に、現地時刻の日付ごとのファイル `progrust-{YYYY-MM-DD}.log` を作り、1 つの出来事を
//!   1 行（日時・レベル・領域・本文）で書き足す。
//! - 7 日分を保持する。起動時（[`Logger::start`]）と、日付が変わって新しいファイルに書き始めるときに、名前が
//!   `progrust-{YYYY-MM-DD}.log` の形で、日付が今日の 7 日前以前のファイルを消す。名前の形に合わないファイルは消さない。
//! - 書き込みは [`Logger`] の中で直列化する。書き込みに失敗しても、呼んだ側にエラーを返さず、その行を捨てる。
//!
//! アプリでは、起動時に [`start`] で [`Logger`] を Tauri の状態に置き、ほかの処理は [`log`] で 1 行を書く。
//! [`Logger`] を置いていないとき（多くのテスト）は、何も書かない。テストでは、ディレクトリと時計
//! （[`Clock`]）を差し替えた [`Logger`] を置く。

pub mod csp;

use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

use chrono::{DateTime, FixedOffset, NaiveDate, SecondsFormat, TimeDelta};
use tauri::{AppHandle, Manager, Runtime};

use crate::commands::settings::LOGS_DIR;
pub use crate::jobs::executor::{Clock, SystemClock};
use crate::jobs::{FailureCategory, JobFailure};
use crate::storage::{AppDataDir, MovedAside};

/// ログのファイル名の前の部分と後ろの部分。間に現地時刻の日付（`YYYY-MM-DD`）が入る。
const FILE_PREFIX: &str = "progrust-";
const FILE_SUFFIX: &str = ".log";

/// 保持する日数。今日と、その前の 6 日分のファイルを残す。
pub const RETENTION_DAYS: i64 = 7;

/// 行のレベル。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Level {
    /// ふだんの出来事。
    Info,
    /// 続けられる異常（退避など）。
    Warn,
    /// 失敗。
    Error,
}

impl Level {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Info => "INFO",
            Self::Warn => "WARN",
            Self::Error => "ERROR",
        }
    }
}

/// 行の領域（出来事の出どころ）。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Area {
    /// 起動・終了。
    App,
    /// ツールの検出、初回準備。
    Environment,
    /// ビルド・実行・提出、生成問題の検証のビルドと実行。
    Runner,
    /// ジョブの開始・終了・エラー。
    Jobs,
    /// AI 呼び出しのエラー。
    Claude,
    /// 読み込めないファイルの退避。
    Storage,
    /// CSP の違反。
    Csp,
}

impl Area {
    pub fn as_str(self) -> &'static str {
        match self {
            Self::App => "app",
            Self::Environment => "environment",
            Self::Runner => "runner",
            Self::Jobs => "jobs",
            Self::Claude => "claude",
            Self::Storage => "storage",
            Self::Csp => "csp",
        }
    }
}

/// 日付 `date` のログのファイル名（`progrust-{YYYY-MM-DD}.log`）。
pub fn file_name(date: NaiveDate) -> String {
    format!("{FILE_PREFIX}{}{FILE_SUFFIX}", date.format("%Y-%m-%d"))
}

/// ログのファイル名から日付を取り出す。名前が `progrust-{YYYY-MM-DD}.log` の形でないときは `None`。
fn date_of_file_name(name: &str) -> Option<NaiveDate> {
    let date = name.strip_prefix(FILE_PREFIX)?.strip_suffix(FILE_SUFFIX)?;
    let parsed = NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
    // `2026-1-5` のように、桁が足りない名前は形に合わない。
    (file_name(parsed) == name).then_some(parsed)
}

/// 1 行を作る。`日時 レベル 領域 本文` と行の終わりの LF。本文の改行は `\n` の 2 文字に置き換える。
pub fn format_line(time: DateTime<FixedOffset>, level: Level, area: Area, message: &str) -> String {
    let message = message.replace("\r\n", "\\n").replace(['\r', '\n'], "\\n");
    format!(
        "{} {} {} {message}\n",
        time.to_rfc3339_opts(SecondsFormat::Millis, false),
        level.as_str(),
        area.as_str(),
    )
}

/// アプリのログを書く。Tauri の状態として、アプリに 1 つだけ置く。
pub struct Logger {
    /// ログのディレクトリ（アプリでは `{app_data_dir}/logs/`）。
    dir: PathBuf,
    clock: Arc<dyn Clock>,
    /// 書き込みを直列化するロック。最後に書いた（起動時は、起動した）日付を持つ。
    last_date: Mutex<NaiveDate>,
}

impl Logger {
    /// ディレクトリ `dir` に書くログを始める。起動時の、古いファイルの削除をする。ディレクトリは、ここでは作らず、
    /// 書くときに作る。
    pub fn start(dir: impl Into<PathBuf>, clock: Arc<dyn Clock>) -> Self {
        let dir = dir.into();
        let today = clock.now().date_naive();
        remove_old_files(&dir, today);
        Self {
            dir,
            clock,
            last_date: Mutex::new(today),
        }
    }

    /// 1 行を書く。書き込みに失敗しても、エラーを返さない（その行は捨てる）。
    ///
    /// `message` には、記録しない内容（spec/non-functional/logging.md「記録しない内容」）を入れない。学習者のコード
    /// （エディタのファイルの内容、標準入力）と、それを含みうる出力（コンパイラの診断、cargo・clang の出力、
    /// プログラムの出力、判定結果の `detail`、メモリの検査の報告）、質問の本文と会話の履歴、AI に渡した入力と AI の
    /// 出力の本文（回答、学習記録、分析ファイル、生成問題）、レッスン検索の検索語である。
    pub fn write(&self, level: Level, area: Area, message: &str) {
        // ロックを持つ間に時刻を読み、日付とファイルを決めて書く。毒されていても、日付しか持たないので使う。
        let mut last_date = self
            .last_date
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner());
        let now = self.clock.now();
        let date = now.date_naive();
        if date != *last_date {
            // 日付が変わって、新しいファイルに書き始める。
            remove_old_files(&self.dir, date);
            *last_date = date;
        }
        let line = format_line(now, level, area, message);
        let _ = append(&self.dir, &file_name(date), line.as_bytes());
    }
}

/// `dir` の `name` のファイルに、`bytes` を 1 回で書き足す。ディレクトリが無ければ作る。
fn append(dir: &Path, name: &str, bytes: &[u8]) -> std::io::Result<()> {
    fs::create_dir_all(dir)?;
    let mut file = OpenOptions::new()
        .create(true)
        .append(true)
        .open(dir.join(name))?;
    file.write_all(bytes)
}

/// `dir` の中の、名前が `progrust-{YYYY-MM-DD}.log` の形で、日付が `today` の 7 日前以前のファイルを消す。
/// 読めない・消せないときは、そのままにする。
fn remove_old_files(dir: &Path, today: NaiveDate) {
    let Some(oldest_kept) = today.checked_sub_signed(TimeDelta::days(RETENTION_DAYS - 1)) else {
        return;
    };
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        let Some(date) = entry.file_name().to_str().and_then(date_of_file_name) else {
            continue;
        };
        if date < oldest_kept && entry.file_type().is_ok_and(|kind| kind.is_file()) {
            let _ = fs::remove_file(entry.path());
        }
    }
}

/// アプリのログのディレクトリ（`{app_data_dir}/logs/`）。
pub fn logs_dir(data_dir: &AppDataDir) -> PathBuf {
    data_dir.root().join(LOGS_DIR)
}

/// ログを始め（[`Logger::start`]）、[`Logger`] をアプリの状態に置いて、起動したことをアプリのバージョンと一緒に
/// 書く。アプリでは、起動時に、学習者データのディレクトリを決めた直後に呼ぶ。
pub fn start<R: Runtime>(app: &AppHandle<R>, dir: impl Into<PathBuf>, clock: Arc<dyn Clock>) {
    app.manage(Logger::start(dir, clock));
    log(
        app,
        Level::Info,
        Area::App,
        &format!("起動した（バージョン: {}）", app.package_info().version),
    );
}

/// アプリを終了することを書く。アプリでは、終了の処理の始めに呼ぶ。
pub fn record_exit<R: Runtime>(app: &AppHandle<R>) {
    log(
        app,
        Level::Info,
        Area::App,
        &format!("終了する（バージョン: {}）", app.package_info().version),
    );
}

/// AI 呼び出しのエラーを、`claude` の領域に `ERROR` で書く（spec/non-functional/logging.md「記録する内容」）。
///
/// - `call`: 呼び出しの種類（`質疑応答`、`接続テスト`、`record ジョブ` など）。
/// - `context`: 呼び出しを見分けるもの（`request_id: q1, lesson_id: ch01-01` など）。括弧に入れて書く。
/// - `failure`: 分類と詳細（[`JobFailure::log_text`]。出力不正では、検証に通らなかった理由の 1 行目だけ）。
pub fn record_claude_error<R: Runtime>(
    app: &AppHandle<R>,
    call: &str,
    context: &str,
    failure: &JobFailure,
) {
    log(
        app,
        Level::Error,
        Area::Claude,
        &claude_error_line(call, context, failure),
    );
}

/// [`record_claude_error`] が書く本文。
pub fn claude_error_line(call: &str, context: &str, failure: &JobFailure) -> String {
    let what = match failure.category {
        FailureCategory::InvalidOutput => "AI の出力が検証に通らなかった",
        _ => "AI 呼び出しがエラーになった",
    };
    format!("{call}の {what}（{context}）: {}", failure.log_text())
}

/// 読み込めないファイルを退避したことを、`storage` の領域に `WARN` で書く（spec/non-functional/logging.md
/// 「記録する内容」）。退避したファイル（`{app_data_dir}` からの相対パス）と、退避した後のファイル名を書く。
pub fn record_moved_aside<R: Runtime>(app: &AppHandle<R>, moved: &MovedAside) {
    log(app, Level::Warn, Area::Storage, &moved_aside_line(moved));
}

/// [`record_moved_aside`] が書く本文。
pub fn moved_aside_line(moved: &MovedAside) -> String {
    format!(
        "読み込めないファイルを退避した（ファイル: {}, 退避先: {}）",
        moved.file, moved.backup_file_name
    )
}

/// アプリのログに、領域 `area`・レベル `level` の 1 行を書く。[`Logger`] をアプリの状態に置いていないときは、
/// 何もしない。書き込みに失敗しても、エラーを返さない。
///
/// `message` に、記録しない内容を入れない（[`Logger::write`]）。学習者のコードとそれを含みうる出力（コンパイラの
/// 診断、cargo・clang の出力、プログラムの出力、判定結果の `detail`、メモリの検査の報告）、質問の本文と会話の履歴、
/// AI の入力と出力の本文、レッスン検索の検索語は、渡さない。
pub fn log<R: Runtime>(app: &AppHandle<R>, level: Level, area: Area, message: &str) {
    if let Some(logger) = app.try_state::<Logger>() {
        logger.write(level, area, message);
    }
}

#[cfg(test)]
mod tests;
