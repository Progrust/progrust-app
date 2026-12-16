//! CSP の違反の記録（spec/non-functional/logging.md「CSP の違反」、ADR 0335）。
//!
//! - 違反の受け取りを始めたことは、起動している間に 1 度だけ書く。
//! - 違反は、違反した指令と、拒否された読み込み先を書く。読み込み先は、`data:`・`blob:` のときはその文字だけ、
//!   ほかは先頭の 200 文字までにする。起動している間に、同じ指令と読み込み先の組（書く文字の組）は 1 度だけ書く。
//!
//! [`CspLog`] は、何を書いたかを覚える。アプリに 1 つだけ置く（`app_builder` で置く）。

use std::collections::HashSet;
use std::sync::Mutex;

/// 読み込み先を書くときの、最大の文字数。
pub const MAX_BLOCKED_URI_CHARS: usize = 200;

/// その文字だけを書く読み込み先のスキーム。
const SCHEME_ONLY: [&str; 2] = ["data", "blob"];

/// 違反の受け取りを始めたことの本文。
pub const LISTENING_LINE: &str = "CSP の違反の受け取りを始めた";

/// 書く読み込み先。`data:`・`blob:` のときは、その文字（`data:`・`blob:`）だけにする。CSP の報告では、これらは
/// スキームだけ（`data`）で渡ることもあるので、その形も同じに扱う。ほかは、先頭の 200 文字までにする。
pub fn blocked_uri_for_log(blocked_uri: &str) -> String {
    for scheme in SCHEME_ONLY {
        let matches = blocked_uri
            .get(..scheme.len())
            .is_some_and(|head| head.eq_ignore_ascii_case(scheme))
            && matches!(blocked_uri.as_bytes().get(scheme.len()), None | Some(b':'));
        if matches {
            return format!("{scheme}:");
        }
    }
    blocked_uri.chars().take(MAX_BLOCKED_URI_CHARS).collect()
}

/// 違反の本文。`blocked_uri` は、[`blocked_uri_for_log`] で整えたもの。
pub fn violation_line(directive: &str, blocked_uri: &str) -> String {
    format!("CSP の違反（指令: {directive}, 読み込み先: {blocked_uri}）")
}

/// 起動している間に、CSP について何を書いたかを覚える。
#[derive(Debug, Default)]
pub struct CspLog {
    state: Mutex<State>,
}

#[derive(Debug, Default)]
struct State {
    /// 違反の受け取りを始めたことを書いたか。
    listening: bool,
    /// 書いた違反の、指令と読み込み先（書く文字）の組。
    seen: HashSet<(String, String)>,
}

impl CspLog {
    fn state(&self) -> std::sync::MutexGuard<'_, State> {
        // 毒されていても、覚えている組しか持たないので使う。
        self.state
            .lock()
            .unwrap_or_else(|poisoned| poisoned.into_inner())
    }

    /// 違反の受け取りを始めたことの本文。起動している間の 2 度目からは `None`。
    pub fn listening(&self) -> Option<&'static str> {
        let mut state = self.state();
        if state.listening {
            return None;
        }
        state.listening = true;
        Some(LISTENING_LINE)
    }

    /// 違反の本文。同じ指令と読み込み先（書く文字）の組の 2 度目からは `None`。
    pub fn violation(&self, directive: &str, blocked_uri: &str) -> Option<String> {
        let blocked_uri = blocked_uri_for_log(blocked_uri);
        let line = violation_line(directive, &blocked_uri);
        self.state()
            .seen
            .insert((directive.to_string(), blocked_uri))
            .then_some(line)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn data_and_blob_are_written_as_the_scheme_only() {
        for (uri, expected) in [
            ("data:audio/mp3;base64,SUQzBAAAAAAA", "data:"),
            ("data", "data:"),
            ("DATA:image/png;base64,AAAA", "data:"),
            ("blob:tauri://localhost/3f2a-11", "blob:"),
            ("blob", "blob:"),
        ] {
            assert_eq!(blocked_uri_for_log(uri), expected, "{uri}");
        }
    }

    #[test]
    fn other_uris_are_kept_up_to_200_characters() {
        assert_eq!(
            blocked_uri_for_log("https://example.com/a.js"),
            "https://example.com/a.js"
        );
        // `data` で始まっても、スキームが違えば、そのまま書く。
        assert_eq!(blocked_uri_for_log("database://x"), "database://x");
        assert_eq!(blocked_uri_for_log("inline"), "inline");
        assert_eq!(blocked_uri_for_log(""), "");

        let long = format!("https://example.com/{}", "あ".repeat(300));
        let written = blocked_uri_for_log(&long);
        assert_eq!(written.chars().count(), MAX_BLOCKED_URI_CHARS);
        assert!(long.starts_with(&written));

        let exact = "a".repeat(MAX_BLOCKED_URI_CHARS);
        assert_eq!(blocked_uri_for_log(&exact), exact);
    }

    #[test]
    fn listening_is_written_only_once() {
        let log = CspLog::default();
        assert_eq!(log.listening(), Some(LISTENING_LINE));
        assert_eq!(log.listening(), None);
    }

    #[test]
    fn the_same_pair_is_written_only_once() {
        let log = CspLog::default();
        assert_eq!(
            log.violation("media-src", "data:audio/mp3;base64,AAAA"),
            Some("CSP の違反（指令: media-src, 読み込み先: data:）".to_string())
        );
        // 中身の違う `data:` も、書く文字が同じなので、2 度目は書かない。
        assert_eq!(
            log.violation("media-src", "data:audio/mp3;base64,BBBB"),
            None
        );
        assert_eq!(log.violation("media-src", "data"), None);
        // 指令が違えば書く。
        assert!(
            log.violation("img-src", "data:image/png;base64,AAAA")
                .is_some()
        );
        // 読み込み先が違えば書く。
        assert!(
            log.violation("media-src", "https://example.com/a.mp3")
                .is_some()
        );
        assert_eq!(
            log.violation("media-src", "https://example.com/a.mp3"),
            None
        );
    }
}
