//! 学習記録から、分析ファイルのアプリ管理フィールドを計算する（spec/learning-record-and-analysis/analysis-file.md
//! 「基準レベルの計算（アプリ）」「推移と時間軸（アプリ）」）。ファイルは読まない。
//!
//! - 集計: 解析できた学習記録から、要素ごとの `base_level`・`trend` など（[`ElementAggregate`]）と、`activity`・
//!   `based_on_records`・`last_record_id` を計算する（[`aggregate`]）。再構築では、`completed_at` の古い順に並べた
//!   ときの指定した記録までに絞ってから集計する（[`records_through`]）。
//! - `level` で決まる値: `review_due`（[`review_due`]）と `regressed`（[`regressed`]）は、`level` を引数に取る。
//!   AI が `level` を決める前と後のどちらでも使え、トップページで計算し直すときにも使う。
//!   [`ElementAggregate::to_state`] は、`level` を決めた後に、分析ファイルの要素の状態（[`ElementState`]）にする。
//! - 学習ペース: `activity.last_4_weeks` は、学習記録と今日の日付だけから計算する（[`last_4_weeks`]）。
//!
//! 日付: 学習記録の日付は、`completed_at` に書かれた時差のままの日付とする（`record_id` の日付と同じ）。試行ログの
//! 日時は、記録した時点の現地時刻で書く（`attempts`）ので、現地時刻の日付になる。今日の日付は、呼ぶ側が現地時刻で
//! 渡す。この関数の中では、時計とタイムゾーンを読まない。
//!
//! 並べ方: 記録は `completed_at` の時刻の順に並べ、時刻が同じときは `record_id` の順とする。`completed_at` を
//! 日時として読めない記録は、集計に入れない（[`crate::records::parse_record`] で解析できた記録には無い）。

use std::collections::{BTreeMap, BTreeSet};

use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, TimeDelta};

use super::{Activity, ElementState, Trend};
use crate::records::{Record, RecordKind, Severity};

/// 直近ウィンドウ W の件数。
const WINDOW: usize = 3;

/// `trend` で比べる、直近の記録と、その前の記録の件数。
const TREND_SPAN: usize = 3;

/// `trend` を `unknown` にしない、関連記録の最小の件数。
const TREND_MIN_RECORDS: usize = 4;

/// 高負荷の記録になる、生成問題の難易度の下限。
const HIGH_LOAD_DIFFICULTY: u8 = 4;

/// 分析ファイルに書く日付の形（`YYYY-MM-DD`）。
const DATE_FORMAT: &str = "%Y-%m-%d";

/// 学習記録から計算した、分析ファイルのアプリ管理フィールド（`updated_at` を除く）。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Aggregation {
    /// 集計に入れた学習記録の数。
    pub based_on_records: u64,
    /// 集計に入れた学習記録のうち、`completed_at` が最も新しいものの `record_id`。
    pub last_record_id: Option<String>,
    pub activity: Activity,
    /// 要素 ID ごとの集計。関連記録が 1 件以上ある要素だけを持つ。
    pub elements: BTreeMap<String, ElementAggregate>,
}

/// 1 つの要素の集計。`level` で決まる `review_due`・`regressed` と、AI 管理の `level`・`level_reason` は持たない。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ElementAggregate {
    pub base_level: u8,
    /// 関連記録が 1 件だけか。
    pub provisional: bool,
    /// 更新前の分析ファイルの `level`。新しい要素は `None`。
    pub previous_level: Option<u8>,
    pub trend: Trend,
    /// 関連記録の数。
    pub practice_count: u64,
    /// 躓き度 1 以上の関連記録の数。
    pub stumble_count: u64,
    /// 関連記録の最新の `completed_at` の日付。
    pub last_practiced: NaiveDate,
    /// 躓き度 1 以上の関連記録の最新の日付。
    pub last_stumbled: Option<NaiveDate>,
    /// 2 件以上の関連記録に出た `pattern`。最初に出た記録の古い順。
    pub recurring_patterns: Vec<String>,
}

impl ElementAggregate {
    /// `level`・`level_reason` を決めた後の、分析ファイルの要素の状態。`review_due` は `today` の日付で、
    /// `regressed` は `previous_level` と `level` から計算する。
    pub fn to_state(&self, level: u8, level_reason: String, today: NaiveDate) -> ElementState {
        ElementState {
            level,
            level_reason,
            base_level: self.base_level,
            provisional: self.provisional,
            previous_level: self.previous_level,
            regressed: regressed(self.previous_level, level),
            trend: self.trend,
            practice_count: self.practice_count,
            stumble_count: self.stumble_count,
            last_practiced: format_date(self.last_practiced),
            last_stumbled: self.last_stumbled.map(format_date),
            recurring_patterns: self.recurring_patterns.clone(),
            review_due: review_due(level, self.last_practiced, today),
        }
    }
}

/// 復習推奨 `review_due`。`last_practiced` から `today` までの日数が、`level` 1〜2 で 7 日以上、3 で 21 日以上、
/// 4 で 45 日以上なら `true`。`level` 0 は `false`。
pub fn review_due(level: u8, last_practiced: NaiveDate, today: NaiveDate) -> bool {
    let days = match level {
        1 | 2 => 7,
        3 => 21,
        4 => 45,
        _ => return false,
    };
    today.signed_duration_since(last_practiced).num_days() >= days
}

/// 定着度の低下 `regressed`。`previous_level >= 3` かつ新しい `level <= 2` なら `true`。
pub fn regressed(previous_level: Option<u8>, level: u8) -> bool {
    previous_level.is_some_and(|previous| previous >= 3) && level <= 2
}

/// 学習記録を集計する。`records` は解析できた学習記録（順は問わない）、`previous_levels` は更新前の分析ファイルの
/// 要素ごとの `level`（無ければ空）、`today` は今日の日付（現地時刻）。
pub fn aggregate<'a>(
    records: impl IntoIterator<Item = &'a Record>,
    previous_levels: &BTreeMap<String, u8>,
    today: NaiveDate,
) -> Aggregation {
    let dated = chronological_dated(records);
    let ids: BTreeSet<&str> = dated
        .iter()
        .flat_map(|entry| related_element_ids(entry.record))
        .collect();
    let elements = ids
        .into_iter()
        .map(|id| {
            let newest_first: Vec<&Dated<'_>> = dated
                .iter()
                .rev()
                .filter(|entry| is_related(entry.record, id))
                .collect();
            let state = element_aggregate(id, &newest_first, previous_levels.get(id).copied());
            (id.to_string(), state)
        })
        .collect();
    let latest = dated.last();
    let total_records = dated.len() as u64;
    Aggregation {
        based_on_records: total_records,
        last_record_id: latest.map(|entry| entry.record.app.record_id.clone()),
        activity: Activity {
            total_records,
            total_active_minutes: dated
                .iter()
                .map(|entry| entry.record.app.active_minutes)
                .sum(),
            last_4_weeks: count_weeks(dated.iter().map(Dated::date), today),
            last_studied: latest.map(|entry| format_date(entry.date())),
        },
        elements,
    }
}

/// 学習ペース `activity.last_4_weeks`。今週と、その前の 3 週の、それぞれの週に `completed_at` がある記録の数
/// （古い順）。週は、月曜日に始まる 7 日。今週は `today` を含む週。
pub fn last_4_weeks<'a>(
    records: impl IntoIterator<Item = &'a Record>,
    today: NaiveDate,
) -> [u64; 4] {
    count_weeks(chronological_dated(records).iter().map(Dated::date), today)
}

/// 学習記録を、`completed_at` の古い順に並べる。
pub fn chronological<'a>(records: impl IntoIterator<Item = &'a Record>) -> Vec<&'a Record> {
    chronological_dated(records)
        .into_iter()
        .map(|entry| entry.record)
        .collect()
}

/// 学習記録を `completed_at` の古い順に並べ、`record_id` の記録までに絞る（その記録を含む）。再構築で、まとまりの
/// 最後の記録までを集計するのに使う。`record_id` の記録が無いときは `None`。
pub fn records_through<'a>(
    records: impl IntoIterator<Item = &'a Record>,
    record_id: &str,
) -> Option<Vec<&'a Record>> {
    let mut sorted = chronological(records);
    let position = sorted
        .iter()
        .position(|record| record.app.record_id == record_id)?;
    sorted.truncate(position + 1);
    Some(sorted)
}

/// `completed_at` を読んだ学習記録。
struct Dated<'a> {
    record: &'a Record,
    completed: DateTime<FixedOffset>,
}

impl Dated<'_> {
    fn date(&self) -> NaiveDate {
        self.completed.date_naive()
    }
}

fn chronological_dated<'a>(records: impl IntoIterator<Item = &'a Record>) -> Vec<Dated<'a>> {
    let mut dated: Vec<Dated<'a>> = records
        .into_iter()
        .filter_map(|record| {
            DateTime::parse_from_rfc3339(&record.app.completed_at)
                .ok()
                .map(|completed| Dated { record, completed })
        })
        .collect();
    dated.sort_by(|a, b| {
        a.completed
            .cmp(&b.completed)
            .then_with(|| a.record.app.record_id.cmp(&b.record.app.record_id))
    });
    dated
}

fn format_date(date: NaiveDate) -> String {
    date.format(DATE_FORMAT).to_string()
}

/// 記録が関連記録になる要素 ID（`elements.primary`・`elements.secondary`・`stumbles[].element`）。
fn related_element_ids(record: &Record) -> impl Iterator<Item = &str> {
    record
        .app
        .primary_elements
        .iter()
        .chain(&record.app.secondary_elements)
        .map(String::as_str)
        .chain(
            record
                .ai
                .stumbles
                .iter()
                .map(|stumble| stumble.element.as_str()),
        )
}

fn is_related(record: &Record, element: &str) -> bool {
    related_element_ids(record).any(|id| id == element)
}

/// 記録のその要素に対する躓き度。躓きなし = 0、`minor` = 1、`major` = 2。`resolved: false` は `major` として
/// 扱い、同じ記録に複数あれば最大値。
fn stumble_degree(record: &Record, element: &str) -> u8 {
    record
        .ai
        .stumbles
        .iter()
        .filter(|stumble| stumble.element == element)
        .map(|stumble| {
            if stumble.severity == Severity::Major || !stumble.resolved {
                2
            } else {
                1
            }
        })
        .max()
        .unwrap_or(0)
}

/// 記録のその要素の躓きの `pattern`（同じ記録の中の重複を除く）。
fn patterns<'a>(record: &'a Record, element: &str) -> BTreeSet<&'a str> {
    record
        .ai
        .stumbles
        .iter()
        .filter(|stumble| stumble.element == element)
        .map(|stumble| stumble.pattern.as_str())
        .collect()
}

/// 高負荷の記録か。`kind: chapter_review`、または `kind: generated` かつ `difficulty >= 4` で、その要素が
/// `primary` に含まれる記録（ADR 0158）。
fn is_high_load(record: &Record, element: &str) -> bool {
    let app = &record.app;
    let heavy = match app.kind {
        RecordKind::ChapterReview => true,
        RecordKind::Generated => app
            .difficulty
            .is_some_and(|difficulty| difficulty >= HIGH_LOAD_DIFFICULTY),
        RecordKind::Lesson => false,
    };
    heavy && app.primary_elements.iter().any(|id| id == element)
}

/// 2 件以上の記録に出た `pattern`。最初に出た記録の順（`records` の順）。
fn repeated_patterns<'a>(records: &[&'a Record], element: &str) -> Vec<&'a str> {
    let mut counts: Vec<(&str, usize)> = Vec::new();
    for record in records {
        for pattern in patterns(record, element) {
            match counts.iter_mut().find(|(seen, _)| *seen == pattern) {
                Some((_, count)) => *count += 1,
                None => counts.push((pattern, 1)),
            }
        }
    }
    counts
        .into_iter()
        .filter(|(_, count)| *count >= 2)
        .map(|(pattern, _)| pattern)
        .collect()
}

/// 基準レベル `base_level`。`newest_first` は、その要素の関連記録を `completed_at` の新しい順に並べたもの。
fn base_level(element: &str, newest_first: &[&Record]) -> u8 {
    if newest_first.is_empty() {
        return 0;
    }
    let window = &newest_first[..newest_first.len().min(WINDOW)];
    let degrees: Vec<u8> = window
        .iter()
        .map(|record| stumble_degree(record, element))
        .collect();
    let majors = degrees.iter().filter(|degree| **degree == 2).count();
    let minors = degrees.iter().filter(|degree| **degree == 1).count();
    if majors >= 2 || !repeated_patterns(window, element).is_empty() {
        return 1;
    }
    if majors == 1 || minors >= 2 {
        return 2;
    }
    if window.len() == WINDOW
        && degrees.iter().all(|degree| *degree == 0)
        && window.iter().any(|record| is_high_load(record, element))
    {
        return 4;
    }
    3
}

/// 推移 `trend`。直近 3 件と、その前の 3 件（関連記録が 4〜5 件のときは、残りの 1〜2 件）の平均躓き度を比べる。
/// 関連記録が 4 件未満なら `unknown`。
fn trend(element: &str, newest_first: &[&Record]) -> Trend {
    if newest_first.len() < TREND_MIN_RECORDS {
        return Trend::Unknown;
    }
    let sum = |records: &[&Record]| -> i64 {
        records
            .iter()
            .map(|record| i64::from(stumble_degree(record, element)))
            .sum()
    };
    let recent = &newest_first[..TREND_SPAN];
    let before = &newest_first[TREND_SPAN..newest_first.len().min(TREND_SPAN * 2)];
    let (recent_count, before_count) = (recent.len() as i64, before.len() as i64);
    // 平均の差（前 − 直近）が 0.5 以上かを、分母を払った整数で比べる（小数の誤差で境目がずれないように）。
    let difference = sum(before) * recent_count - sum(recent) * before_count;
    let threshold = recent_count * before_count;
    if difference * 2 >= threshold {
        Trend::Improving
    } else if -difference * 2 >= threshold {
        Trend::Declining
    } else {
        Trend::Stable
    }
}

/// 1 つの要素の集計。`newest_first` は関連記録（1 件以上）の新しい順。
fn element_aggregate(
    element: &str,
    newest_first: &[&Dated<'_>],
    previous_level: Option<u8>,
) -> ElementAggregate {
    let records: Vec<&Record> = newest_first.iter().map(|entry| entry.record).collect();
    let stumbled: Vec<&&Dated<'_>> = newest_first
        .iter()
        .filter(|entry| stumble_degree(entry.record, element) >= 1)
        .collect();
    let oldest_first: Vec<&Record> = records.iter().rev().copied().collect();
    ElementAggregate {
        base_level: base_level(element, &records),
        provisional: records.len() == 1,
        previous_level,
        trend: trend(element, &records),
        practice_count: records.len() as u64,
        stumble_count: stumbled.len() as u64,
        last_practiced: newest_first[0].date(),
        last_stumbled: stumbled.first().map(|entry| entry.date()),
        recurring_patterns: repeated_patterns(&oldest_first, element)
            .into_iter()
            .map(str::to_string)
            .collect(),
    }
}

/// 日付ごとの記録を、今週とその前の 3 週に数える（古い順）。どの週にも入らない日付は数えない。
fn count_weeks(dates: impl Iterator<Item = NaiveDate>, today: NaiveDate) -> [u64; 4] {
    let this_week = today - TimeDelta::days(i64::from(today.weekday().num_days_from_monday()));
    let first_week = this_week - TimeDelta::weeks(3);
    let mut weeks = [0; 4];
    for date in dates {
        let days = date.signed_duration_since(first_week).num_days();
        if (0..28).contains(&days) {
            weeks[(days / 7) as usize] += 1;
        }
    }
    weeks
}

#[cfg(test)]
mod tests;
