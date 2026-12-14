//! 終わった試行セッションの試行ログとレッスンの定義から、学習記録のアプリ管理フィールドと `record_id` を
//! 計算する（spec/learning-record-and-analysis/record-file.md「ファイル名」「アプリ管理フィールド」、ADR 0292）。
//!
//! ファイルは読まない。`records/` にある学習記録のファイル名は、引数で受け取る。AI が出力した値は、記録ジョブ
//! （[`super::job`]）が、ここで計算した値に置き換える。

use chrono::{DateTime, FixedOffset, TimeDelta};
use serde::Deserialize;
use serde_json::Value;

use super::{AppFields, RecordKind};
use crate::attempts::{AttemptLog, Event, SessionKind, SubmitStatus};

/// 区間の長さの上限（これを超える区間は、`active_minutes` に数えない）。
const MAX_INTERVAL: TimeDelta = TimeDelta::minutes(10);

/// 開始から最初のイベントまでの区間の長さの上限（ADR 0292）。
const MAX_FIRST_INTERVAL: TimeDelta = TimeDelta::minutes(30);

/// `lesson.json` のうち、学習記録に使うもの（spec/content-format/lesson-json.md）。
#[derive(Debug, Clone, PartialEq, Eq, Deserialize)]
pub struct LessonDefinition {
    pub title: String,
    #[serde(default)]
    pub primary_elements: Vec<String>,
    #[serde(default)]
    pub secondary_elements: Vec<String>,
}

impl LessonDefinition {
    /// `lesson.json` の内容（レッスンは教材の、生成問題は `generated/{generation_id}/` のもの。
    /// `LessonSource::definition` が返す）から取り出す。
    pub fn from_value(value: &Value) -> Result<Self, String> {
        Self::deserialize(value)
            .map_err(|error| format!("lesson.json から学習記録に使う項目を読めません: {error}"))
    }
}

/// 試行ログ `log` と、レッスンの定義 `lesson` から、アプリ管理フィールドを計算する。
/// `existing_file_names` は、`records/` にある学習記録のファイル名（`{record_id}.md`）で、`record_id` の連番を
/// 決めるのに使う。
///
/// `passed_at` が無いとき（正解していないセッション）と、日時が RFC 3339 でないときは、理由を返す。
pub fn compute_app_fields(
    log: &AttemptLog,
    lesson: &LessonDefinition,
    existing_file_names: &[String],
) -> Result<AppFields, String> {
    let passed_at = log.passed_at.as_deref().ok_or(
        "試行ログに `passed_at` がありません。正解していないセッションの学習記録は作れません。",
    )?;
    let started = parse_time("started_at", &log.started_at)?;
    let passed = parse_time("passed_at", passed_at)?;

    let mut boundaries = vec![started];
    for event in &log.events {
        let at = parse_time("イベントの `at`", event_at(event))?;
        // `passed_at` より後のイベントは、`active_minutes` に数えない。
        if at <= passed {
            boundaries.push(at);
        }
    }
    boundaries.push(passed);

    let record_id = record_id(
        &passed.date_naive().format("%Y-%m-%d").to_string(),
        &log.lesson_id,
        existing_file_names,
    );
    Ok(AppFields {
        record_id,
        session_id: log.session_id.clone(),
        lesson_id: log.lesson_id.clone(),
        kind: record_kind(log.kind),
        title: lesson.title.clone(),
        difficulty: log.difficulty,
        primary_elements: lesson.primary_elements.clone(),
        secondary_elements: lesson.secondary_elements.clone(),
        started_at: log.started_at.clone(),
        completed_at: passed_at.to_string(),
        active_minutes: active_minutes(&boundaries),
        run_count: count(log, |event| matches!(event, Event::Run(_))),
        submit_count: count(log, |event| matches!(event, Event::Submit(_))),
        first_submit_passed: first_submit_passed(log),
        error_codes: error_codes(log),
        questions_asked: count(log, |event| matches!(event, Event::Chat(_))),
    })
}

fn parse_time(name: &str, value: &str) -> Result<DateTime<FixedOffset>, String> {
    DateTime::parse_from_rfc3339(value)
        .map_err(|_| format!("試行ログの {name} の値「{value}」が日時（RFC 3339）ではありません。"))
}

fn event_at(event: &Event) -> &str {
    match event {
        Event::Chat(chat) => &chat.at,
        Event::Run(run) => &run.at,
        Event::Submit(submit) => &submit.at,
    }
}

fn record_kind(kind: SessionKind) -> RecordKind {
    match kind {
        SessionKind::Lesson => RecordKind::Lesson,
        SessionKind::ChapterReview => RecordKind::ChapterReview,
        SessionKind::Generated => RecordKind::Generated,
    }
}

/// `{YYYY-MM-DD}_{lesson_id}_{連番2桁}`。連番は、同じ日付・同じレッスンの既にある記録の最大の番号の次（01 から）。
fn record_id(date: &str, lesson_id: &str, existing_file_names: &[String]) -> String {
    let prefix = format!("{date}_{lesson_id}_");
    let last = existing_file_names
        .iter()
        .filter_map(|name| {
            let number = name.strip_prefix(&prefix)?.strip_suffix(".md")?;
            if number.is_empty() || !number.chars().all(|c| c.is_ascii_digit()) {
                return None;
            }
            number.parse::<u64>().ok()
        })
        .max()
        .unwrap_or(0);
    format!("{prefix}{:02}", last + 1)
}

/// 区切りの日時（時刻順。先頭が `started_at`、最後が `passed_at`）から、`active_minutes` を計算する。
/// 区間の長さを足してから分に切り捨てる。10 分を超える区間は除く。ただし、最初の区間は 30 分を上限として数える。
fn active_minutes(boundaries: &[DateTime<FixedOffset>]) -> u64 {
    let mut total = TimeDelta::zero();
    for (index, pair) in boundaries.windows(2).enumerate() {
        // 時計が戻ったときなど、負の区間は 0 とする。
        let length = (pair[1] - pair[0]).max(TimeDelta::zero());
        if index == 0 {
            total += length.min(MAX_FIRST_INTERVAL);
        } else if length <= MAX_INTERVAL {
            total += length;
        }
    }
    total.num_minutes() as u64
}

fn count(log: &AttemptLog, is_target: impl Fn(&Event) -> bool) -> u64 {
    log.events.iter().filter(|event| is_target(event)).count() as u64
}

/// 最初の `submit` が `passed` か。`submit` が無いときは `false`。
fn first_submit_passed(log: &AttemptLog) -> bool {
    log.events.iter().find_map(|event| match event {
        Event::Submit(submit) => Some(submit.result.status == SubmitStatus::Passed),
        _ => None,
    }) == Some(true)
}

/// 全イベントのエラーコード。重複を除き、出現順。
fn error_codes(log: &AttemptLog) -> Vec<String> {
    let mut codes: Vec<String> = Vec::new();
    for event in &log.events {
        let found = match event {
            Event::Run(run) => &run.result.error_codes,
            Event::Submit(submit) => &submit.result.error_codes,
            Event::Chat(_) => continue,
        };
        for code in found {
            if !codes.contains(code) {
                codes.push(code.clone());
            }
        }
    }
    codes
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::attempts::{
        ChatEvent, RunEvent, RunMode, RunResult, RunStatus, SubmitEvent, SubmitResult,
    };

    fn at(minute: u32, second: u32) -> String {
        format!("2026-10-31T13:{minute:02}:{second:02}+09:00")
    }

    fn lesson() -> LessonDefinition {
        LessonDefinition {
            title: "所有権のムーブ".into(),
            primary_elements: vec!["ownership.move".into()],
            secondary_elements: vec!["fn.basic".into(), "string.basic".into()],
        }
    }

    fn chat(at: String) -> Event {
        Event::Chat(ChatEvent {
            at,
            context: "explanation".into(),
            question: "なぜ？".into(),
            answer_summary: None,
        })
    }

    fn run(at: String, codes: &[&str]) -> Event {
        Event::Run(RunEvent {
            at,
            mode: RunMode::Main,
            files: BTreeMap::new(),
            result: RunResult {
                status: RunStatus::CompileError,
                error_codes: codes.iter().map(|c| c.to_string()).collect(),
                stdout: String::new(),
                stderr: String::new(),
                exit_code: None,
                stdin: String::new(),
            },
        })
    }

    fn submit(at: String, status: SubmitStatus, codes: &[&str]) -> Event {
        Event::Submit(SubmitEvent {
            at,
            files: BTreeMap::new(),
            result: SubmitResult {
                status,
                error_codes: codes.iter().map(|c| c.to_string()).collect(),
                passed: 0,
                total: 0,
                failed_cases: vec![],
                stderr: String::new(),
            },
        })
    }

    fn log(started: String, passed: Option<String>, events: Vec<Event>) -> AttemptLog {
        AttemptLog {
            schema_version: 1,
            session_id: "20261031T130200_ch04-04".into(),
            lesson_id: "ch04-04".into(),
            kind: SessionKind::Lesson,
            difficulty: None,
            started_at: started,
            passed_at: passed,
            ended_at: None,
            events,
        }
    }

    fn compute(log: &AttemptLog) -> AppFields {
        compute_app_fields(log, &lesson(), &[]).unwrap()
    }

    #[test]
    fn sets_fixed_fields_from_session_and_lesson() {
        let mut attempt = log(at(2, 0), Some(at(25, 0)), vec![]);
        attempt.kind = SessionKind::Generated;
        attempt.difficulty = Some(3);
        let fields = compute(&attempt);
        assert_eq!(fields.record_id, "2026-10-31_ch04-04_01");
        assert_eq!(fields.session_id, "20261031T130200_ch04-04");
        assert_eq!(fields.lesson_id, "ch04-04");
        assert_eq!(fields.kind, RecordKind::Generated);
        assert_eq!(fields.title, "所有権のムーブ");
        assert_eq!(fields.difficulty, Some(3));
        assert_eq!(fields.primary_elements, vec!["ownership.move"]);
        assert_eq!(fields.secondary_elements, vec!["fn.basic", "string.basic"]);
        assert_eq!(fields.started_at, at(2, 0));
        assert_eq!(fields.completed_at, at(25, 0));
    }

    #[test]
    fn counts_events_and_first_submit() {
        let attempt = log(
            at(2, 0),
            Some(at(25, 0)),
            vec![
                chat(at(3, 0)),
                run(at(4, 0), &["E0382"]),
                run(at(5, 0), &[]),
                submit(at(6, 0), SubmitStatus::Wrong, &[]),
                chat(at(7, 0)),
                submit(at(8, 0), SubmitStatus::Passed, &[]),
            ],
        );
        let fields = compute(&attempt);
        assert_eq!(fields.run_count, 2);
        assert_eq!(fields.submit_count, 2);
        assert_eq!(fields.questions_asked, 2);
        assert!(!fields.first_submit_passed);

        let first_passed = log(
            at(2, 0),
            Some(at(6, 0)),
            vec![submit(at(6, 0), SubmitStatus::Passed, &[])],
        );
        assert!(compute(&first_passed).first_submit_passed);

        let no_submit = log(at(2, 0), Some(at(6, 0)), vec![run(at(3, 0), &[])]);
        assert!(!compute(&no_submit).first_submit_passed);
    }

    #[test]
    fn error_codes_are_unique_in_order_of_appearance() {
        let attempt = log(
            at(2, 0),
            Some(at(25, 0)),
            vec![
                run(at(3, 0), &["E0382", "E0499"]),
                submit(at(4, 0), SubmitStatus::CompileError, &["E0308", "E0382"]),
                run(at(5, 0), &["E0499", "E0106"]),
            ],
        );
        assert_eq!(
            compute(&attempt).error_codes,
            vec!["E0382", "E0499", "E0308", "E0106"]
        );
        assert!(
            compute(&log(at(2, 0), Some(at(3, 0)), vec![]))
                .error_codes
                .is_empty()
        );
    }

    #[test]
    fn active_minutes_sums_intervals_and_floors() {
        // 2:00 → 3:30（最初の区間 90 秒）→ 8:30（300 秒）→ 9:10（40 秒）→ passed 9:10。計 430 秒 = 7 分。
        let attempt = log(
            at(2, 0),
            Some(at(9, 10)),
            vec![
                run(at(3, 30), &[]),
                run(at(8, 30), &[]),
                run(at(9, 10), &[]),
            ],
        );
        assert_eq!(compute(&attempt).active_minutes, 7);
    }

    #[test]
    fn active_minutes_excludes_intervals_over_ten_minutes_but_not_exactly_ten() {
        // 区間: 1 分（最初）、10 分ちょうど（数える）、10 分 1 秒（除く）、1 分、2 分。
        let attempt = log(
            at(0, 0),
            Some(at(24, 1)),
            vec![
                run(at(1, 0), &[]),
                run(at(11, 0), &[]),
                run(at(21, 1), &[]),
                run(at(22, 1), &[]),
            ],
        );
        // 1 + 10 + 1 + 2 = 14 分
        assert_eq!(compute(&attempt).active_minutes, 14);
    }

    #[test]
    fn active_minutes_counts_first_interval_up_to_thirty_minutes() {
        let over = log(
            at(0, 0),
            Some("2026-10-31T14:00:00+09:00".into()),
            vec![run("2026-10-31T13:45:00+09:00".into(), &[])],
        );
        // 最初の区間 45 分 → 30 分。次の区間 15 分 → 除く。
        assert_eq!(compute(&over).active_minutes, 30);

        let within = log(at(0, 0), Some(at(20, 0)), vec![run(at(20, 0), &[])]);
        assert_eq!(compute(&within).active_minutes, 20);
    }

    #[test]
    fn active_minutes_without_events_uses_started_to_passed() {
        assert_eq!(
            compute(&log(at(0, 0), Some(at(12, 30)), vec![])).active_minutes,
            12
        );
        assert_eq!(
            compute(&log(at(0, 0), Some(at(50, 0)), vec![])).active_minutes,
            30
        );
        assert_eq!(
            compute(&log(at(5, 0), Some(at(5, 0)), vec![])).active_minutes,
            0
        );
    }

    #[test]
    fn active_minutes_ignores_events_after_passed_at() {
        let attempt = log(
            at(0, 0),
            Some(at(5, 0)),
            vec![
                run(at(2, 0), &[]),
                submit(at(5, 0), SubmitStatus::Passed, &[]),
                chat(at(8, 0)),
                run(at(9, 0), &[]),
            ],
        );
        let fields = compute(&attempt);
        assert_eq!(fields.active_minutes, 5);
        // 件数は、passed_at より後のイベントも数える。
        assert_eq!(fields.questions_asked, 1);
        assert_eq!(fields.run_count, 2);
    }

    #[test]
    fn record_id_uses_date_of_completed_at() {
        let attempt = log(
            "2026-10-31T23:50:00+09:00".into(),
            Some("2026-11-01T00:10:00+09:00".into()),
            vec![],
        );
        assert_eq!(compute(&attempt).record_id, "2026-11-01_ch04-04_01");
    }

    #[test]
    fn record_id_number_follows_existing_records_of_same_day_and_lesson() {
        let attempt = log(at(2, 0), Some(at(25, 0)), vec![]);
        let names = |list: &[&str]| -> Vec<String> { list.iter().map(|s| s.to_string()).collect() };
        let id = |existing: &[&str]| {
            compute_app_fields(&attempt, &lesson(), &names(existing))
                .unwrap()
                .record_id
        };
        assert_eq!(id(&[]), "2026-10-31_ch04-04_01");
        assert_eq!(id(&["2026-10-31_ch04-04_01.md"]), "2026-10-31_ch04-04_02");
        assert_eq!(
            id(&["2026-10-31_ch04-04_01.md", "2026-10-31_ch04-04_02.md"]),
            "2026-10-31_ch04-04_03"
        );
        // 別の日・別のレッスン・別の形のファイルは数えない。
        assert_eq!(
            id(&[
                "2026-10-30_ch04-04_01.md",
                "2026-10-31_ch04-05_01.md",
                "2026-10-31_ch04-04_01_x.md",
                "2026-10-31_ch04-04_01.md.tmp",
            ]),
            "2026-10-31_ch04-04_01"
        );
    }

    #[test]
    fn fails_without_passed_at_or_with_invalid_time() {
        assert!(compute_app_fields(&log(at(0, 0), None, vec![]), &lesson(), &[]).is_err());
        assert!(
            compute_app_fields(&log("昨日".into(), Some(at(5, 0)), vec![]), &lesson(), &[])
                .is_err()
        );
    }

    #[test]
    fn lesson_definition_is_read_from_lesson_json() {
        let value = serde_json::json!({
            "kind": "lesson", "title": "所有権のムーブ",
            "primary_elements": ["ownership.move"], "secondary_elements": ["fn.basic"],
        });
        let lesson = LessonDefinition::from_value(&value).unwrap();
        assert_eq!(lesson.title, "所有権のムーブ");
        assert_eq!(lesson.primary_elements, vec!["ownership.move"]);
        let c_lesson = serde_json::json!({ "kind": "lesson", "title": "malloc" });
        assert!(
            LessonDefinition::from_value(&c_lesson)
                .unwrap()
                .primary_elements
                .is_empty()
        );
        assert!(LessonDefinition::from_value(&serde_json::json!({})).is_err());
    }
}
