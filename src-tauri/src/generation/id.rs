//! `generation_id` とレッスン ID（spec/exercise-generation/storage.md、ADR 0314）。
//!
//! `generation_id` は、生成を依頼した現地時刻の `YYYYMMDDTHHMMSS` である。同じ秒の生成問題が既にあるときは、
//! 後ろに `-2`、`-3`… を付ける（例: `20261031T140000-2`）。レッスン ID として扱うときは `gen-{generation_id}` にする。

use chrono::{DateTime, Datelike, FixedOffset, Timelike};

/// 生成問題のレッスン ID の接頭辞。
pub const LESSON_ID_PREFIX: &str = "gen-";

/// `generation_id` の日時の部分（`YYYYMMDDTHHMMSS`）の長さ。
const STAMP_LEN: usize = 15;

/// 生成問題のレッスン ID（`gen-{generation_id}`）。
pub fn lesson_id(generation_id: &str) -> String {
    format!("{LESSON_ID_PREFIX}{generation_id}")
}

/// レッスン ID が生成問題のもの（`gen-{generation_id}`）なら、その `generation_id` を返す。
/// `gen-` で始まらないものと、`gen-` の後ろが `generation_id` の形でないものは `None`。
pub fn generation_id_of(lesson_id: &str) -> Option<&str> {
    lesson_id
        .strip_prefix(LESSON_ID_PREFIX)
        .filter(|generation_id| is_generation_id(generation_id))
}

/// `value` が `generation_id` の形（`YYYYMMDDTHHMMSS`、または後ろに `-2` 以上の番号を付けたもの）かどうか。
/// 形を確かめてからパスに使うので、`/` や `..` を含む値で `generated/` の外や `generated/` そのものを指すことは無い。
pub fn is_generation_id(value: &str) -> bool {
    parse(value).is_some()
}

/// `generation_id` を、日時の部分と番号（番号が無いものは 1）に分ける。形が合わないときは `None`。
pub(super) fn parse(value: &str) -> Option<(&str, u64)> {
    let (stamp, number) = match value.split_once('-') {
        Some((stamp, number)) => (stamp, Some(number)),
        None => (value, None),
    };
    let bytes = stamp.as_bytes();
    let stamp_ok = bytes.len() == STAMP_LEN
        && bytes.iter().enumerate().all(|(index, byte)| {
            if index == 8 {
                *byte == b'T'
            } else {
                byte.is_ascii_digit()
            }
        });
    if !stamp_ok {
        return None;
    }
    let number = match number {
        None => 1,
        Some(number) => {
            // 先頭の 0 と符号を認めない（同じ ID の書き方が 1 つに決まるように）。
            if number.is_empty()
                || number.starts_with('0')
                || !number.bytes().all(|byte| byte.is_ascii_digit())
            {
                return None;
            }
            let number: u64 = number.parse().ok()?;
            if number < 2 {
                return None;
            }
            number
        }
    };
    Some((stamp, number))
}

/// 依頼した日時 `at`（現地時刻）の `generation_id` の日時の部分（`YYYYMMDDTHHMMSS`）。
pub(super) fn stamp(at: &DateTime<FixedOffset>) -> String {
    format!(
        "{:04}{:02}{:02}T{:02}{:02}{:02}",
        at.year(),
        at.month(),
        at.day(),
        at.hour(),
        at.minute(),
        at.second()
    )
}

/// 日時の部分 `stamp` に、番号 `number` を付けた `generation_id`。番号が 1 のときは付けない。
pub(super) fn numbered(stamp: &str, number: u64) -> String {
    if number == 1 {
        stamp.to_string()
    } else {
        format!("{stamp}-{number}")
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_stamp_is_the_local_date_and_time_to_the_second() {
        let at = DateTime::parse_from_rfc3339("2026-10-31T14:05:09+09:00").unwrap();
        assert_eq!(stamp(&at), "20261031T140509");
        assert_eq!(numbered("20261031T140509", 1), "20261031T140509");
        assert_eq!(numbered("20261031T140509", 2), "20261031T140509-2");
    }

    #[test]
    fn lesson_ids_and_generation_ids_convert_both_ways() {
        assert_eq!(lesson_id("20261031T140000"), "gen-20261031T140000");
        assert_eq!(
            generation_id_of("gen-20261031T140000"),
            Some("20261031T140000")
        );
        assert_eq!(
            generation_id_of("gen-20261031T140000-12"),
            Some("20261031T140000-12")
        );
    }

    #[test]
    fn only_the_generation_id_shape_is_accepted() {
        for invalid in [
            "",
            "ch04-04",
            "gen-",
            "gen-../20261031T140000",
            "gen-20261031T140000/x",
            "gen-20261031T140000-1",
            "gen-20261031T140000-02",
            "gen-20261031T140000-",
            "gen-20261031T140000-+2",
            "gen-20261031140000",
            "gen-2026103T1400000",
            "gen-20261031T14000",
            "20261031T140000",
        ] {
            assert_eq!(generation_id_of(invalid), None, "{invalid}");
        }
        assert!(!is_generation_id(""));
        assert!(!is_generation_id(".."));
        assert!(is_generation_id("20261031T140000"));
        assert!(is_generation_id("20261031T140000-2"));
    }

    #[test]
    fn parse_splits_the_stamp_and_the_number() {
        assert_eq!(parse("20261031T140000"), Some(("20261031T140000", 1)));
        assert_eq!(parse("20261031T140000-10"), Some(("20261031T140000", 10)));
    }
}
