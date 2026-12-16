//! アプリのログの `runner` の領域の行（実行・テスト実行・提出と、生成問題の検証の判定の開始・終了）を読むための手助け。
//!
//! テストのクレートは `mod app_log;` と `mod runner_log;` で読み込む。

use std::path::Path;

use crate::app_log;

/// ログのディレクトリ `logs` の、`runner` の領域の行（`レベル 領域 本文`）。終了の行の、かかった時間
/// （`, かかった時間: 1.234 秒`）は、形を確かめてから除く（時間は実行ごとに変わるため）。
pub fn lines(logs: &Path) -> Vec<String> {
    app_log::lines_of(logs, "runner")
        .into_iter()
        .map(|line| match line.split_once(", かかった時間: ") {
            Some((head, tail)) => {
                let seconds = tail
                    .strip_suffix(" 秒）")
                    .unwrap_or_else(|| panic!("かかった時間の形が違う: {line}"));
                let (whole, millis) = seconds
                    .split_once('.')
                    .unwrap_or_else(|| panic!("かかった時間の形が違う: {line}"));
                assert!(
                    !whole.is_empty()
                        && whole.bytes().all(|b| b.is_ascii_digit())
                        && millis.len() == 3
                        && millis.bytes().all(|b| b.is_ascii_digit()),
                    "かかった時間の形が違う: {line}"
                );
                format!("{head}）")
            }
            None => line,
        })
        .collect()
}
