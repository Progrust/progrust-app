//! コード実行・判定（spec/exercise-runner/）。
//!
//! - アプリ同梱の許可クレートの定義（`{app_resources}/runner/`。spec/exercise-runner/crates-and-workspace.md）は
//!   [`RunnerDir`]。ディレクトリは [`RunnerDir::new`] に渡す。アプリでは [`RunnerDir::from_app`] で
//!   Tauri の `resource_dir()` の下の `runner/` にし、テストでは一時ディレクトリを渡す。
//! - エディタから受け取るファイルパスの検証は [`file_path`]、作業領域のパスは [`workspace`]、
//!   実行・提出の `project/` と生成問題の検証の `validate/` の組み立てとビルドの条件は [`project`]。
//! - 学習者のプログラムなどを新しいプロセスグループで動かし、出力・標準入力・停止・制限を扱う部品は [`process`]。
//! - `project/` を cargo でビルドし、ビルドの出力・エラーコード・実行ファイルを得る部品は [`build`]。
//! - C の演習の `c-project/` の組み立て（`main.c` と、メモリリークの検査のライブラリのソースを置く）は [`c_project`]、
//!   `c-project/` を `clang` で検査なし・検査つき・メモリリークの検査のライブラリにビルドする部品は [`c_build`]。
//!   C の演習の実行の手順（検査なしでビルドして `c-project/main` を動かし、シグナルで終わったときの 1 行を送る）は
//!   [`c_run`]。
//! - C の演習の提出で、メモリの検査の報告のファイルから、誤りがあるかどうかと `kind`・`location`・`report` を
//!   取り出す部品は [`sanitizer_report`]。メモリリークの検査のライブラリ（埋め込んだ C のソース）のビルドと、
//!   その結果のファイルの読み取りは [`leak_check`]。C の演習の提出の判定の手順（3 つのビルド、検査つきの実行、
//!   `memory_error`、メモリリークの検査、テストケースの結果）は [`c_judge`]。
//! - ビルドの失敗が、初回準備のやり直しが要る失敗に当たるかの判定は [`lost_crates`]。
//! - ビルド済みの実行ファイルを `stdout` 方式で判定する部品は [`judge`]、`test` 方式の隠しテストを組み込んで
//!   判定し、`min_learner_tests` のある演習では学習者が書いたテストも判定する部品は [`judge_test`]。
//! - 実行・提出を同時に 1 つだけ行う状態（止める操作と標準入力を含む）は [`runs`]、実行・テスト実行のタスクと
//!   イベント `run_started`・`run_output`・`run_finished` の内容は [`run`]（C の演習と Rust の演習で共通）、
//!   提出のタスクとイベント `submit_progress` と `run_finished` の `submit` の内容は [`submit`]。
//! - 初回準備の状態の記録 `prepared.json` の読み書きと、初回準備を実行する条件の判定は [`prepared`]。
//! - 初回準備の手順（`allcrates/`・`warmup/` を作ってビルドし、`target-validate/` に複製し、`prepared.json` に書く）を
//!   1 回動かす部品は [`preparation`]。
//! - 教材チェックツールが使う、判定だけを行うコマンドラインのプログラム（`src/bin/progrust-judge.rs`）の中身は
//!   [`lesson_judge`]（ADR 0208）。
//! - 教材を作る AI エージェントが、教材のコードをアプリと同じ方法でビルド・実行して出力を得るコマンドラインの
//!   プログラム（`src/bin/progrust-run.rs`）の中身は [`content_run`]（ADR 0353）。
//! - 実行・テスト実行・提出と、生成問題の検証の判定の、開始・終了の行（アプリのログの `runner` の領域）は [`log`]。

pub mod build;
pub mod c_build;
pub mod c_judge;
pub mod c_project;
pub mod c_run;
pub mod content_run;
pub mod file_path;
pub mod judge;
pub mod judge_test;
pub mod leak_check;
pub mod lesson_judge;
pub mod log;
pub mod lost_crates;
pub mod preparation;
pub mod prepared;
pub mod process;
pub mod project;
pub mod run;
pub mod runs;
pub mod sanitizer_report;
pub mod submit;
pub mod workspace;

use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, Runtime};

/// 許可クレートの一覧のファイル名。
pub const ALLOWED_CRATES_FILE: &str = "allowed-crates.toml";
/// 同梱の `Cargo.lock` のファイル名。
pub const CARGO_LOCK_FILE: &str = "Cargo.lock";

/// 同梱の `runner/` のディレクトリ。
#[derive(Debug, Clone)]
pub struct RunnerDir {
    root: PathBuf,
}

impl RunnerDir {
    /// `root` を `runner/` のディレクトリとして使う。
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    /// Tauri の `resource_dir()` の下の `runner/` を使う。
    pub fn from_app<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Self> {
        Ok(Self::new(app.path().resource_dir()?.join("runner")))
    }

    /// `runner/` のディレクトリのパス。
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// `allowed-crates.toml` のパス。
    pub fn allowed_crates(&self) -> PathBuf {
        self.root.join(ALLOWED_CRATES_FILE)
    }

    /// `Cargo.lock` のパス。
    pub fn cargo_lock(&self) -> PathBuf {
        self.root.join(CARGO_LOCK_FILE)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn paths_are_under_the_given_directory() {
        let dir = RunnerDir::new("/tmp/runner");
        assert_eq!(dir.root(), Path::new("/tmp/runner"));
        assert_eq!(
            dir.allowed_crates(),
            Path::new("/tmp/runner/allowed-crates.toml")
        );
        assert_eq!(dir.cargo_lock(), Path::new("/tmp/runner/Cargo.lock"));
    }
}
