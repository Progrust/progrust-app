//! 分析ファイルの保存と、旧版の `analysis/history/` への退避（spec/learning-record-and-analysis/ai-jobs.md
//! 「分析セッション」の「出力の検証」、spec/architecture/data-locations.md）。
//!
//! 保存のたびに、現在の `analysis.md` を、中身をそのまま（解析できないものも、UTF-8 でないものも）
//! `history/analysis_{YYYYMMDDTHHMMSS}.md` に写してから、新しい `analysis.md` を書く。どちらも一時ファイルからの
//! リネームで書く。`analysis.md` をリネームで動かさないのは、途中で止まったときに `analysis.md` が無くならない
//! ようにするためである。
//!
//! - `{YYYYMMDDTHHMMSS}` は、保存したときの現地時刻。同じ名前のファイルが既にあるときは、上書きせず、
//!   `.md` の前に `-2`、`-3`… を付けた、まだ無い名前にする（ADR 0305）。
//! - `history/` には直近 [`HISTORY_LIMIT`] 件を残し、古いものから消す。新しさは、名前の日時と、同じ日時の中の
//!   番号（付かないものが 1）で比べる。名前がこの形に合わないファイルは、数えず、消さない（ADR 0305）。

use std::sync::{Mutex, PoisonError};

use chrono::{Local, NaiveDateTime};

use super::{ANALYSIS_FILE, Analysis, render_analysis};
use crate::storage::{AppDataDir, StorageError};

/// 旧版の分析ファイルのディレクトリ（`{app_data_dir}` からの相対パス）。
pub const HISTORY_DIR: &str = "analysis/history";

/// `history/` に残す旧版の数。
pub const HISTORY_LIMIT: usize = 20;

/// 退避の名前の日時の書き方（`YYYYMMDDTHHMMSS`）。
const STAMP_FORMAT: &str = "%Y%m%dT%H%M%S";

/// 保存（読む・退避する・消す・書く）の一続きを、プロセスの中で直列化する。2 つの保存が重なって、片方の旧版が
/// 退避されずに上書きされることがないようにする。
static SAVE: Mutex<()> = Mutex::new(());

/// 分析ファイルを `analysis/analysis.md` に保存する。現在の `analysis.md` があれば、先に `history/` に退避し、
/// `history/` を直近 [`HISTORY_LIMIT`] 件にする。
pub fn save_analysis(data_dir: &AppDataDir, analysis: &Analysis) -> Result<(), StorageError> {
    save_analysis_at(data_dir, analysis, Local::now().naive_local())
}

/// [`save_analysis`] の、退避の名前に付ける日時 `now`（現地時刻）を渡せるもの。
pub fn save_analysis_at(
    data_dir: &AppDataDir,
    analysis: &Analysis,
    now: NaiveDateTime,
) -> Result<(), StorageError> {
    let _guard = SAVE.lock().unwrap_or_else(PoisonError::into_inner);
    if let Some(current) = data_dir.read_bytes(ANALYSIS_FILE)? {
        let stamp = now.format(STAMP_FORMAT).to_string();
        let name = free_history_name(data_dir, &stamp)?;
        data_dir.write_bytes(format!("{HISTORY_DIR}/{name}"), &current)?;
        prune_history(data_dir)?;
    }
    data_dir.write_text(ANALYSIS_FILE, &render_analysis(analysis))
}

/// `history/` の中で、まだ無い退避の名前。
fn free_history_name(data_dir: &AppDataDir, stamp: &str) -> Result<String, StorageError> {
    let mut number = 1;
    loop {
        let name = history_name(stamp, number);
        let path = data_dir.path(format!("{HISTORY_DIR}/{name}"))?;
        let taken = path
            .try_exists()
            .map_err(|source| StorageError::Io { path, source })?;
        if !taken {
            return Ok(name);
        }
        number += 1;
    }
}

fn history_name(stamp: &str, number: u32) -> String {
    if number == 1 {
        format!("analysis_{stamp}.md")
    } else {
        format!("analysis_{stamp}-{number}.md")
    }
}

/// 退避の名前を、新しさを比べる値（日時と番号）にする。形に合わない名前は `None`。
fn history_order(name: &str) -> Option<(String, u32)> {
    let rest = name.strip_prefix("analysis_")?.strip_suffix(".md")?;
    let (stamp, number) = match rest.split_once('-') {
        None => (rest, 1),
        Some((stamp, digits)) => {
            if digits.starts_with('0') || !digits.bytes().all(|b| b.is_ascii_digit()) {
                return None;
            }
            (stamp, digits.parse().ok()?)
        }
    };
    if stamp.len() != "YYYYMMDDTHHMMSS".len()
        || NaiveDateTime::parse_from_str(stamp, STAMP_FORMAT).is_err()
    {
        return None;
    }
    Some((stamp.to_string(), number))
}

/// `history/` の旧版を、新しいものから [`HISTORY_LIMIT`] 件だけ残し、ほかを消す。
fn prune_history(data_dir: &AppDataDir) -> Result<(), StorageError> {
    let mut names: Vec<((String, u32), String)> = data_dir
        .list_file_names(HISTORY_DIR, ".md")?
        .into_iter()
        .filter_map(|name| history_order(&name).map(|order| (order, name)))
        .collect();
    names.sort();
    let excess = names.len().saturating_sub(HISTORY_LIMIT);
    for (_, name) in names.into_iter().take(excess) {
        data_dir.remove_file(format!("{HISTORY_DIR}/{name}"))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn history_names_are_ordered_by_time_and_number() {
        assert_eq!(
            history_order("analysis_20261031T133300.md"),
            Some(("20261031T133300".into(), 1))
        );
        assert_eq!(
            history_order("analysis_20261031T133300-2.md"),
            Some(("20261031T133300".into(), 2))
        );
        assert!(
            history_order("analysis_20261031T133300-10.md")
                > history_order("analysis_20261031T133300-2.md")
        );
        assert!(
            history_order("analysis_20261031T133301.md")
                > history_order("analysis_20261031T133300-10.md")
        );
        for name in [
            "analysis.md",
            "analysis_2026.md",
            "analysis_20261031T133300-.md",
            "analysis_20261031T133300-0.md",
            "analysis_20261031T133300-02.md",
            "analysis_20261031T133300-x.md",
            "analysis_20261399T133300.md",
            "notes.md",
        ] {
            assert_eq!(history_order(name), None, "{name}");
        }
    }
}
