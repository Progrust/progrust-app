//! レッスン検索（spec/screens/lesson-search.md、spec/architecture/commands/content.md「search_lessons」）。
//!
//! 検索の索引（[`LessonIndex`]）は、アプリの起動時に、同梱の教材から作る。対象は、動画のあるレッスン
//! （`kind` が `lesson`・`video_only`。C のレッスンを含む）で、準備中のレッスン、章末復習レッスン、生成問題は入れない。
//!
//! 照合は、検索の語と、レッスンのタイトル・検索ワード（`lesson.json` の `tags`）に、同じ正規化（NFKC 正規化と、
//! 1 文字ずつの小文字化）をかけて、部分一致を見る。強調する位置は、正規化をかける前の元の文字列の、UTF-16 の添字で
//! 返す。そのために、元の文字列を、正規化の前後で対応の付く区切り（[`Cluster`]）に分けて持つ。

use serde::Serialize;
use serde_json::Value;
use unicode_normalization::UnicodeNormalization;

use super::{ContentDir, ContentError, Language, read_json};
use crate::commands::error::CommandError;

/// 検索の結果の件数の上限。
pub const MAX_RESULTS: usize = 20;

/// `search_lessons` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SearchResults {
    pub results: Vec<SearchResult>,
}

/// 検索の結果の 1 件（1 レッスン）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct SearchResult {
    pub lesson_id: String,
    pub chapter_id: String,
    pub chapter_title: String,
    /// レッスンの言語（`get_lesson` の `language`）。
    pub language: Language,
    /// レッスンが属する章の番号（`get_lesson` の `chapter_number`）。
    pub chapter_number: u32,
    pub title: String,
    /// タイトルの中で、検索の語に一致した範囲。
    pub title_highlights: Vec<Highlight>,
    /// 検索の語のどれかを含む検索ワード（`tags` の順）と、その中で一致した範囲。
    pub matched_tags: Vec<MatchedTag>,
}

/// 元の文字列の中の範囲。位置は UTF-16 の単位で数え、`end` は範囲の直後の位置。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct Highlight {
    pub start: usize,
    pub end: usize,
}

/// 一致した検索ワード。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct MatchedTag {
    pub tag: String,
    pub highlights: Vec<Highlight>,
}

/// 照合のための正規化。NFKC 正規化をかけてから、1 文字ずつ小文字にする。
///
/// 小文字化を 1 文字ずつにするのは、`str::to_lowercase` の、前後の文字で結果の変わる規則（ギリシャ文字の語末の
/// シグマ）を避けて、文字列を区切って正規化しても、まとめて正規化しても、同じ結果になるようにするためである。
pub fn normalize(text: &str) -> String {
    text.nfkc().flat_map(char::to_lowercase).collect()
}

/// 検索窓に入力した文字列を、照合する語に分ける。正規化してから、空白（全角の空白は、NFKC で半角の空白になる）で
/// 区切る。語が無いときは空。
pub fn query_terms(query: &str) -> Vec<String> {
    normalize(query)
        .split_whitespace()
        .map(str::to_string)
        .collect()
}

/// 元の文字列の区切り。区切りごとに正規化した文字列を並べると、元の文字列全体を正規化した文字列になる。
/// 区切りは、ふつうは 1 文字で、正規化で前後の文字とまとまる文字（半角カナと濁点など）は、まとめて 1 つにする。
#[derive(Debug, Clone, PartialEq, Eq)]
struct Cluster {
    /// 正規化した文字列の中で、この区切りの終わりの位置（バイト）。始まりは、前の区切りの終わり。
    normalized_end: usize,
    /// 元の文字列の中の、この区切りの範囲（UTF-16 の単位）。
    original: Highlight,
}

/// 照合する文字列（タイトルか検索ワード）。
#[derive(Debug, Clone, PartialEq, Eq)]
struct SearchText {
    original: String,
    normalized: String,
    clusters: Vec<Cluster>,
}

impl SearchText {
    fn new(original: &str) -> Self {
        let boundaries: Vec<usize> = original
            .char_indices()
            .map(|(index, _)| index)
            .chain([original.len()])
            .collect();
        let utf16_len = |from: usize, to: usize| original[from..to].encode_utf16().count();
        let mut normalized = String::new();
        let mut clusters = Vec::new();
        let mut utf16_start = 0;
        let mut start = 0;
        while start + 1 < boundaries.len() {
            let rest = &original[boundaries[start]..];
            let rest_normalized = normalize(rest);
            // 区切りの後ろを別に正規化してつないでも、残り全体を正規化したものと同じになる、最も短い区切りを選ぶ。
            // 最後の文字までを区切りにすれば、必ず同じになる。
            let mut end = start + 1;
            let head_normalized = loop {
                let head = normalize(&original[boundaries[start]..boundaries[end]]);
                if end + 1 == boundaries.len() {
                    break head;
                }
                let tail = normalize(&original[boundaries[end]..]);
                if rest_normalized.len() == head.len() + tail.len()
                    && rest_normalized.starts_with(&head)
                    && rest_normalized.ends_with(&tail)
                {
                    break head;
                }
                end += 1;
            };
            normalized.push_str(&head_normalized);
            let utf16_end = utf16_start + utf16_len(boundaries[start], boundaries[end]);
            clusters.push(Cluster {
                normalized_end: normalized.len(),
                original: Highlight {
                    start: utf16_start,
                    end: utf16_end,
                },
            });
            utf16_start = utf16_end;
            start = end;
        }
        Self {
            original: original.to_string(),
            normalized,
            clusters,
        }
    }

    fn contains(&self, term: &str) -> bool {
        self.normalized.contains(term)
    }

    /// `terms` のどれかに一致した、元の文字列の範囲。重なる範囲と接する範囲は 1 つにまとめ、`start` の小さい順に並べる。
    fn highlights(&self, terms: &[String]) -> Vec<Highlight> {
        let mut ranges: Vec<Highlight> = terms
            .iter()
            .flat_map(|term| occurrences(&self.normalized, term))
            .map(|(start, end)| self.original_range(start, end))
            .collect();
        ranges.sort_by_key(|range| (range.start, range.end));
        let mut merged: Vec<Highlight> = Vec::with_capacity(ranges.len());
        for range in ranges {
            match merged.last_mut() {
                Some(last) if range.start <= last.end => last.end = last.end.max(range.end),
                _ => merged.push(range),
            }
        }
        merged
    }

    /// 正規化した文字列の範囲（バイト。空でない）を、元の文字列の範囲にする。区切りの途中から始まる・途中で終わる範囲は、
    /// その区切り全体に広げる（例: `㍿` を正規化した「株式会社」の「株式」に一致したら、`㍿` 全体）。
    fn original_range(&self, start: usize, end: usize) -> Highlight {
        let first = self
            .clusters
            .iter()
            .find(|cluster| cluster.normalized_end > start)
            .expect("範囲は正規化した文字列の中にある");
        let last = self
            .clusters
            .iter()
            .find(|cluster| cluster.normalized_end >= end)
            .expect("範囲は正規化した文字列の中にある");
        Highlight {
            start: first.original.start,
            end: last.original.end,
        }
    }
}

/// `text` の中の `term`（空でない）の出現の位置（バイト）。重なる出現も、すべて返す。
fn occurrences(text: &str, term: &str) -> Vec<(usize, usize)> {
    let mut found = Vec::new();
    let mut from = 0;
    while let Some(offset) = text[from..].find(term) {
        let start = from + offset;
        found.push((start, start + term.len()));
        let step = text[start..].chars().next().map_or(1, char::len_utf8);
        from = start + step;
    }
    found
}

/// 索引の中の 1 レッスン。
#[derive(Debug, Clone, PartialEq, Eq)]
struct IndexedLesson {
    lesson_id: String,
    chapter_id: String,
    chapter_title: String,
    language: Language,
    chapter_number: u32,
    title: SearchText,
    tags: Vec<SearchText>,
}

/// 検索の索引。レッスンを学習順に並べて持つ。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct LessonIndex {
    lessons: Vec<IndexedLesson>,
}

impl LessonIndex {
    /// 教材から索引を作る。`chapters.json` の学習順に、準備中でないレッスンの `lesson.json` を読み、`kind` が
    /// `lesson`・`video_only` のものを入れる。`lesson.json` を読めないとき（ディレクトリがあり、`lesson.json` が無い
    /// ときを含む）と、`kind`・`title`・`tags` が期待する形でないときは、失敗にする（`list_chapters` と同じ）。
    pub fn build(content: &ContentDir) -> Result<Self, ContentError> {
        let mut lessons = Vec::new();
        for chapter in content.read_chapters_json()? {
            for lesson_id in &chapter.lessons {
                let dir = content.lesson_dir(lesson_id);
                if !dir.is_dir() {
                    // 準備中のレッスン。
                    continue;
                }
                let path = dir.join("lesson.json");
                let lesson = read_json(&path)?;
                let invalid = |reason: &str| ContentError::Invalid {
                    path: path.clone(),
                    reason: reason.to_string(),
                };
                let kind = lesson
                    .get("kind")
                    .and_then(Value::as_str)
                    .ok_or_else(|| invalid("kind が文字列でない"))?;
                if !matches!(kind, "lesson" | "video_only") {
                    continue;
                }
                let title = lesson
                    .get("title")
                    .and_then(Value::as_str)
                    .ok_or_else(|| invalid("title が文字列でない"))?;
                let tags = lesson
                    .get("tags")
                    .and_then(Value::as_array)
                    .and_then(|tags| tags.iter().map(Value::as_str).collect::<Option<Vec<_>>>())
                    .ok_or_else(|| invalid("tags が文字列の配列でない"))?;
                lessons.push(IndexedLesson {
                    lesson_id: lesson_id.clone(),
                    chapter_id: chapter.id.clone(),
                    chapter_title: chapter.title.clone(),
                    language: chapter.language,
                    chapter_number: chapter.number,
                    title: SearchText::new(title),
                    tags: tags.into_iter().map(SearchText::new).collect(),
                });
            }
        }
        Ok(Self { lessons })
    }

    /// 検索窓に入力した文字列 `query` で検索する。空白で区切った語のすべてを、タイトルか検索ワードのどれかに含む
    /// レッスンに一致する。すべての語がタイトルに含まれるものを先に、その中では学習順に並べ、最大 20 件を返す。
    /// 語が無いときは、結果を空にする。
    pub fn search(&self, query: &str) -> SearchResults {
        let terms = query_terms(query);
        if terms.is_empty() {
            return SearchResults {
                results: Vec::new(),
            };
        }
        let mut matched: Vec<(bool, &IndexedLesson)> = self
            .lessons
            .iter()
            .filter(|lesson| {
                terms.iter().all(|term| {
                    lesson.title.contains(term) || lesson.tags.iter().any(|tag| tag.contains(term))
                })
            })
            .map(|lesson| {
                let all_in_title = terms.iter().all(|term| lesson.title.contains(term));
                (all_in_title, lesson)
            })
            .collect();
        // 安定な並べ替えなので、同じ組の中では学習順のまま。
        matched.sort_by_key(|(all_in_title, _)| !all_in_title);
        let results = matched
            .into_iter()
            .take(MAX_RESULTS)
            .map(|(_, lesson)| SearchResult {
                lesson_id: lesson.lesson_id.clone(),
                chapter_id: lesson.chapter_id.clone(),
                chapter_title: lesson.chapter_title.clone(),
                language: lesson.language,
                chapter_number: lesson.chapter_number,
                title: lesson.title.original.clone(),
                title_highlights: lesson.title.highlights(&terms),
                matched_tags: lesson
                    .tags
                    .iter()
                    .filter(|tag| terms.iter().any(|term| tag.contains(term)))
                    .map(|tag| MatchedTag {
                        tag: tag.original.clone(),
                        highlights: tag.highlights(&terms),
                    })
                    .collect(),
            })
            .collect();
        SearchResults { results }
    }
}

/// アプリが持つ検索の索引（Tauri の状態）。起動時に作れなかったときは、その失敗を持ち、`search_lessons` が返す。
#[derive(Debug, Clone)]
pub struct LessonSearch(Result<LessonIndex, CommandError>);

impl LessonSearch {
    /// 教材から索引を作る。作れなかったときも、アプリの起動は止めず、失敗を持つ。
    pub fn build(content: &ContentDir) -> Self {
        Self(LessonIndex::build(content).map_err(CommandError::from))
    }

    /// 索引を作れなかったときの失敗。
    pub fn error(&self) -> Option<&CommandError> {
        self.0.as_ref().err()
    }

    /// 検索する（[`LessonIndex::search`]）。索引を作れなかったときは、その失敗を返す。
    pub fn search(&self, query: &str) -> Result<SearchResults, CommandError> {
        self.0
            .as_ref()
            .map(|index| index.search(query))
            .map_err(Clone::clone)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn highlight(start: usize, end: usize) -> Highlight {
        Highlight { start, end }
    }

    fn terms(query: &str) -> Vec<String> {
        query_terms(query)
    }

    #[test]
    fn normalize_ignores_case_and_width() {
        assert_eq!(normalize("ｏｗｎｅｒｓｈｉｐ"), "ownership");
        assert_eq!(normalize("Ownership"), "ownership");
        assert_eq!(normalize("ﾑｰﾌﾞ"), "ムーブ");
        assert_eq!(normalize("㍿"), "株式会社");
    }

    #[test]
    fn query_terms_split_on_ascii_and_ideographic_spaces() {
        assert_eq!(
            terms("  所有権\u{3000}ムーブ  move "),
            ["所有権", "ムーブ", "move"]
        );
        assert!(terms("").is_empty());
        assert!(terms(" \u{3000}\t").is_empty());
    }

    #[test]
    fn clusters_join_characters_that_normalize_together() {
        // 「ﾌ」と「ﾞ」は、まとめて正規化すると「ブ」の 1 文字になるので、1 つの区切りになる。
        let text = SearchText::new("ﾑｰﾌﾞ");
        assert_eq!(text.normalized, "ムーブ");
        let ranges: Vec<Highlight> = text.clusters.iter().map(|c| c.original).collect();
        assert_eq!(ranges, [highlight(0, 1), highlight(1, 2), highlight(2, 4)]);
    }

    #[test]
    fn highlights_of_full_width_letters_point_to_the_original() {
        // 「Ｒｕｓｔの所有権」の「ｓｔ」は、元の文字列の 2〜4。
        let text = SearchText::new("Ｒｕｓｔの所有権");
        assert_eq!(text.highlights(&terms("ST")), [highlight(2, 4)]);
    }

    #[test]
    fn highlights_count_surrogate_pairs_as_two() {
        // 「🦀」は UTF-16 で 2 単位なので、「所有権」は 3〜6。
        let text = SearchText::new("🦀 所有権");
        assert_eq!(text.highlights(&terms("所有権")), [highlight(3, 6)]);
        assert_eq!(text.highlights(&terms("🦀")), [highlight(0, 2)]);
    }

    #[test]
    fn highlights_widen_to_a_character_whose_length_changes() {
        // 「㍿」は「株式会社」の 4 文字になる。一部に一致しても、元の 1 文字全体を指す。後ろの文字の位置はずれない。
        let text = SearchText::new("A㍿のRust");
        assert_eq!(text.highlights(&terms("株式")), [highlight(1, 2)]);
        assert_eq!(text.highlights(&terms("rust")), [highlight(3, 7)]);
        assert_eq!(text.highlights(&terms("会社の")), [highlight(1, 3)]);
    }

    #[test]
    fn highlights_of_half_width_katakana() {
        let text = SearchText::new("所有権のﾑｰﾌﾞ");
        assert_eq!(text.highlights(&terms("ムーブ")), [highlight(4, 8)]);
        // 「ﾌﾞ」は「ブ」の 1 文字になるので、「フ」では一致しない。
        assert!(!text.contains("ムーフ"));
    }

    #[test]
    fn overlapping_and_touching_ranges_are_merged_in_order() {
        // 「所有」と「所有権」は重なり、「の」は「所有権」に接する。
        let text = SearchText::new("所有権の移動と所有");
        assert_eq!(
            text.highlights(&terms("の 所有 所有権")),
            [highlight(0, 4), highlight(7, 9)]
        );
        // 重なる出現（「あああ」の中の 2 つの「ああ」）も 1 つにまとめる。
        let text = SearchText::new("あああ");
        assert_eq!(text.highlights(&terms("ああ")), [highlight(0, 3)]);
    }
}
