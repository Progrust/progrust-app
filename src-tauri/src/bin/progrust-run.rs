//! 教材のコードを、アプリと同じ方法でビルド・実行して出力を得るコマンドラインのプログラム
//! （spec/content-guidelines/run-tool.md、ADR 0353）。`npm run content:run` が、
//! `cargo run --features content-check --bin progrust-run` で起動する（feature を付けたときだけビルドし、アプリには
//! 入れない）。中身は `progrust_lib::runner::content_run`。

use std::process::ExitCode;

fn main() -> ExitCode {
    progrust_lib::runner::content_run::main(std::env::args_os().skip(1))
}
