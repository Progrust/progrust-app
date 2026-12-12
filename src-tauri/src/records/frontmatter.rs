//! Markdown を frontmatter（YAML）と本文に分け、frontmatter を読む部品。学習記録と分析ファイルの両方で使う
//! （spec/learning-record-and-analysis/design-principles.md「ファイル形式」）。
//!
//! 解析できないときの理由は、設定画面に出すので日本語で書き、分かるときはファイルの行番号を含める
//! （spec/learning-record-and-analysis/manual-edit.md）。

use serde_json::{Map, Value};

/// frontmatter の区切りの行。
const DELIMITER: &str = "---";

/// frontmatter と本文に分けた Markdown。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Document<'a> {
    /// 2 つの `---` の行の間（区切りの行を含まない）。
    pub frontmatter: &'a str,
    /// frontmatter の 1 行目が、ファイルの何行目か（1 から数える）。
    pub frontmatter_line: usize,
    /// 終わりの `---` の行の次の行から、ファイルの終わりまで。
    pub body: &'a str,
}

/// `text` を frontmatter と本文に分ける。1 行目が `---` の行でないときと、終わりの `---` の行が無いときは、
/// 理由を返す。行の終わりの空白と `\r` は、区切りの行かどうかを見るときに無視する。
pub fn split(text: &str) -> Result<Document<'_>, String> {
    let text = text.strip_prefix('\u{feff}').unwrap_or(text);
    let mut lines = LineSpans::new(text);
    let Some((_, first, after_first)) = lines.next() else {
        return Err("ファイルが空です。".to_string());
    };
    if !is_delimiter(first) {
        return Err("1 行目が `---` ではありません（frontmatter がありません）。".to_string());
    }
    for (start, line, after) in lines {
        if is_delimiter(line) {
            return Ok(Document {
                frontmatter: &text[after_first..start],
                frontmatter_line: 2,
                body: &text[after..],
            });
        }
    }
    Err("frontmatter の終わりの `---` の行がありません。".to_string())
}

fn is_delimiter(line: &str) -> bool {
    line.trim_end() == DELIMITER
}

/// 行ごとに、行の始まりの位置と、改行を除いた行と、次の行の始まりの位置を返す。
struct LineSpans<'a> {
    text: &'a str,
    position: usize,
}

impl<'a> LineSpans<'a> {
    fn new(text: &'a str) -> Self {
        Self { text, position: 0 }
    }
}

impl<'a> Iterator for LineSpans<'a> {
    type Item = (usize, &'a str, usize);

    fn next(&mut self) -> Option<Self::Item> {
        if self.position >= self.text.len() {
            return None;
        }
        let start = self.position;
        let rest = &self.text[start..];
        let (line, after) = match rest.find('\n') {
            Some(end) => (&rest[..end], start + end + 1),
            None => (rest, self.text.len()),
        };
        self.position = after;
        Some((start, line, after))
    }
}

/// AI の出力が、全体をコードフェンス（```` ``` ```` か `~~~`）で囲まれていたら、外側の 1 組を除く
/// （spec/learning-record-and-analysis/ai-jobs.md の冒頭）。囲まれていなければ、前の空白だけを除いて返す。
/// 本文の中のコードブロックには触れない。
pub fn strip_code_fence(output: &str) -> &str {
    let trimmed = output.trim();
    let Some(first_end) = trimmed.find('\n') else {
        return output.trim_start();
    };
    let opening = trimmed[..first_end].trim_end();
    let Some(fence) = fence_of(opening) else {
        return output.trim_start();
    };
    let inner = &trimmed[first_end + 1..];
    let (content, closing) = match inner.rfind('\n') {
        Some(last) => (&inner[..=last], &inner[last + 1..]),
        None => ("", inner),
    };
    let closing = closing.trim();
    let closes = !closing.is_empty()
        && closing.chars().all(|c| c == fence.0)
        && closing.chars().count() >= fence.1;
    if closes {
        content.trim_start()
    } else {
        output.trim_start()
    }
}

/// フェンスの開きの行なら、フェンスの文字と長さを返す。
fn fence_of(line: &str) -> Option<(char, usize)> {
    let first = line.chars().next()?;
    if first != '`' && first != '~' {
        return None;
    }
    let length = line.chars().take_while(|c| *c == first).count();
    let info = &line[length..];
    // バッククォートのフェンスの情報文字列は、バッククォートを含まない（CommonMark）。
    (length >= 3 && !(first == '`' && info.contains('`'))).then_some((first, length))
}

/// 本文の見出しの行（`## {name}`）を、コードブロックの外から集める。
pub fn headings(body: &str, level: usize) -> Vec<String> {
    let marker = format!("{} ", "#".repeat(level));
    marked_lines(body)
        .into_iter()
        .filter(|(_, outside)| *outside)
        .filter_map(|(line, _)| line.strip_prefix(&marker))
        .map(|text| text.trim().to_string())
        .collect()
}

/// 本文の、見出しの行 `## {name}`（コードブロックの外のもの）の次の行から、次の `#` か `##` の見出しの行
/// （コードブロックの外のもの）の前までを返す。`###` 以下の見出しは、セクションに含める。前後の空の行は除く。
/// その見出しが無いときは `None` を返す。
pub fn section(body: &str, name: &str) -> Option<String> {
    let lines = marked_lines(body);
    let is_top_heading = |line: &str| line.starts_with("# ") || line.starts_with("## ");
    let start = lines.iter().position(|(line, outside)| {
        *outside
            && line
                .strip_prefix("## ")
                .is_some_and(|text| text.trim() == name)
    })?;
    let rest = &lines[start + 1..];
    let end = rest
        .iter()
        .position(|(line, outside)| *outside && is_top_heading(line))
        .unwrap_or(rest.len());
    let content: Vec<&str> = rest[..end].iter().map(|(line, _)| *line).collect();
    let first = content.iter().position(|line| !line.trim().is_empty());
    let last = content.iter().rposition(|line| !line.trim().is_empty());
    Some(match (first, last) {
        (Some(first), Some(last)) => content[first..=last].join("\n"),
        _ => String::new(),
    })
}

/// 本文の行ごとに、行（改行を除く）と、その行がコードブロックの外の行かどうかを返す。フェンスの行は、
/// コードブロックの中の行とする。
fn marked_lines(body: &str) -> Vec<(&str, bool)> {
    let mut fence: Option<(char, usize)> = None;
    let mut marked = Vec::new();
    for line in body.lines() {
        let trimmed = line.trim();
        if let Some((c, length)) = fence {
            if !trimmed.is_empty()
                && trimmed.chars().all(|ch| ch == c)
                && trimmed.chars().count() >= length
            {
                fence = None;
            }
            marked.push((line, false));
            continue;
        }
        if let Some(opening) = fence_of(trimmed) {
            fence = Some(opening);
            marked.push((line, false));
            continue;
        }
        marked.push((line, true));
    }
    marked
}

/// YAML の二重引用符の文字列。JSON の文字列の書き方は、YAML の二重引用符の文字列としても同じ値に読める。
pub fn quoted(value: &str) -> String {
    serde_json::to_string(value).expect("文字列は JSON にできる")
}

/// 文字列の、YAML のフロー形式の配列（`["a", "b"]`。空なら `[]`）。
pub fn quoted_list(values: &[String]) -> String {
    let items: Vec<String> = values.iter().map(|value| quoted(value)).collect();
    format!("[{}]", items.join(", "))
}

/// frontmatter を YAML として読み、項目の表（マッピング）を返す。`first_line` は frontmatter の 1 行目が
/// ファイルの何行目か（エラーの行番号を、ファイルの行番号にするため）。
pub fn parse_yaml(frontmatter: &str, first_line: usize) -> Result<Map<String, Value>, String> {
    // 理由は学習者が読むので日本語で書く。crate のエラーの文（英語）は入れず、位置だけを使う。位置は
    // frontmatter の中の行番号なので、ファイルの行番号にする。
    let value: Value =
        serde_saphyr::from_str(frontmatter).map_err(|error| match error.location() {
            Some(location) if location.line() > 0 => format!(
                "{} 行目: frontmatter を YAML として読めません。",
                location.line() as usize + first_line - 1
            ),
            _ => "frontmatter を YAML として読めません。".to_string(),
        })?;
    match value {
        Value::Object(map) => Ok(map),
        Value::Null => Err("frontmatter が空です。".to_string()),
        _ => Err("frontmatter が「項目名: 値」の形ではありません。".to_string()),
    }
}

/// frontmatter の項目を、型と値を確かめながら取り出す。確かめられなかったときは、日本語の理由を返す。
pub struct Fields<'a> {
    map: &'a Map<String, Value>,
    frontmatter: &'a str,
    first_line: usize,
}

impl<'a> Fields<'a> {
    pub fn new(map: &'a Map<String, Value>, document: &Document<'a>) -> Self {
        Self {
            map,
            frontmatter: document.frontmatter,
            first_line: document.frontmatter_line,
        }
    }

    /// 最上位の項目 `key` が書かれた行の、ファイルの行番号。見つからなければ `None`。
    fn line_of(&self, key: &str) -> Option<usize> {
        let prefix = format!("{key}:");
        self.frontmatter
            .lines()
            .position(|line| line.starts_with(&prefix))
            .map(|index| index + self.first_line)
    }

    /// 項目 `key` について、`problem`（例: 「の値が整数ではありません」）を述べた理由。
    pub fn error(&self, key: &str, problem: &str) -> String {
        match self.line_of(key) {
            Some(line) => format!("{line} 行目: `{key}`{problem}。"),
            None => format!("`{key}`{problem}。"),
        }
    }

    /// 項目 `key` があるか。
    pub fn has(&self, key: &str) -> bool {
        self.map.contains_key(key)
    }

    /// 項目 `key` の値。無いときは理由を返す。
    pub fn get(&self, key: &str) -> Result<&'a Value, String> {
        self.map
            .get(key)
            .ok_or_else(|| format!("`{key}` がありません。"))
    }

    pub fn string(&self, key: &str) -> Result<String, String> {
        as_string(self.get(key)?).ok_or_else(|| self.error(key, " の値が文字列ではありません"))
    }

    pub fn count(&self, key: &str) -> Result<u64, String> {
        self.get(key)?
            .as_u64()
            .ok_or_else(|| self.error(key, " の値が 0 以上の整数ではありません"))
    }

    pub fn boolean(&self, key: &str) -> Result<bool, String> {
        self.get(key)?
            .as_bool()
            .ok_or_else(|| self.error(key, " の値が true か false ではありません"))
    }

    pub fn strings(&self, key: &str) -> Result<Vec<String>, String> {
        string_list(self.get(key)?)
            .ok_or_else(|| self.error(key, " の値が文字列の配列ではありません"))
    }

    /// 日時（RFC 3339。例: `2026-10-31T13:02:00+09:00`）の文字列。書かれたままの文字列を返す。
    pub fn timestamp(&self, key: &str) -> Result<String, String> {
        let value = self.string(key)?;
        chrono::DateTime::parse_from_rfc3339(&value)
            .map(|_| value.clone())
            .map_err(|_| {
                self.error(
                    key,
                    " の値が日時（例: 2026-10-31T13:02:00+09:00）ではありません",
                )
            })
    }
}

/// 文字列の値。YAML で引用符なしに書いた日時も、文字列として読まれる。
pub fn as_string(value: &Value) -> Option<String> {
    value.as_str().map(str::to_string)
}

pub fn string_list(value: &Value) -> Option<Vec<String>> {
    value.as_array()?.iter().map(as_string).collect()
}
