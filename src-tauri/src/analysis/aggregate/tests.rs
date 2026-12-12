use super::*;
use crate::records::{AiFields, AppFields, Outcome, Stumble};

const E: &str = "ownership.move";

/// 学習記録を作る。`completed_at` の日時のほかは、関連しない値にする。
struct Build(Record);

impl Build {
    fn new(record_id: &str, completed_at: &str) -> Self {
        Self(Record {
            app: AppFields {
                record_id: record_id.into(),
                session_id: format!("session-{record_id}"),
                lesson_id: "ch04-04".into(),
                kind: RecordKind::Lesson,
                title: "所有権のムーブ".into(),
                difficulty: None,
                primary_elements: Vec::new(),
                secondary_elements: Vec::new(),
                started_at: completed_at.into(),
                completed_at: completed_at.into(),
                active_minutes: 10,
                run_count: 1,
                submit_count: 1,
                first_submit_passed: true,
                error_codes: Vec::new(),
                questions_asked: 0,
            },
            ai: AiFields {
                outcome: Outcome::Smooth,
                stumbles: Vec::new(),
                smooth_elements: Vec::new(),
            },
            body: String::new(),
        })
    }

    fn primary(mut self, ids: &[&str]) -> Self {
        self.0.app.primary_elements = ids.iter().map(|id| id.to_string()).collect();
        self
    }

    fn secondary(mut self, ids: &[&str]) -> Self {
        self.0.app.secondary_elements = ids.iter().map(|id| id.to_string()).collect();
        self
    }

    fn smooth(mut self, ids: &[&str]) -> Self {
        self.0.ai.smooth_elements = ids.iter().map(|id| id.to_string()).collect();
        self
    }

    fn kind(mut self, kind: RecordKind, difficulty: Option<u8>) -> Self {
        self.0.app.kind = kind;
        self.0.app.difficulty = difficulty;
        self
    }

    fn minutes(mut self, minutes: u64) -> Self {
        self.0.app.active_minutes = minutes;
        self
    }

    fn stumble(mut self, element: &str, severity: Severity, pattern: &str, resolved: bool) -> Self {
        self.0.ai.stumbles.push(Stumble {
            element: element.into(),
            severity,
            pattern: pattern.into(),
            resolved,
        });
        self
    }

    fn done(self) -> Record {
        self.0
    }
}

/// 2026 年 11 月 `day` 日 10 時（日本時間）に終えた、要素 `E` を主要素とするレッスンの記録。
fn on(day: u32) -> Build {
    Build::new(
        &format!("2026-11-{day:02}_ch04-04_01"),
        &format!("2026-11-{day:02}T10:00:00+09:00"),
    )
    .primary(&[E])
}

/// 躓き度 `degree`（0: なし、1: `minor`、2: `major`）の、要素 `E` の記録を、古い順に `degrees` の数だけ作る。
fn with_degrees(degrees: &[u8]) -> Vec<Record> {
    degrees
        .iter()
        .enumerate()
        .map(|(index, degree)| {
            let build = on(index as u32 + 1);
            let pattern = format!("pattern_{index}");
            match degree {
                0 => build,
                1 => build.stumble(E, Severity::Minor, &pattern, true),
                _ => build.stumble(E, Severity::Major, &pattern, true),
            }
            .done()
        })
        .collect()
}

fn date(text: &str) -> NaiveDate {
    NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
}

fn today() -> NaiveDate {
    date("2026-12-13")
}

fn element(records: &[Record]) -> ElementAggregate {
    aggregate(records, &BTreeMap::new(), today()).elements[E].clone()
}

fn base(records: &[Record]) -> u8 {
    element(records).base_level
}

fn trend_of(degrees: &[u8]) -> Trend {
    element(&with_degrees(degrees)).trend
}

// --- base_level ---

#[test]
fn base_level_is_0_without_related_records() {
    assert_eq!(base_level(E, &[]), 0);
}

#[test]
fn base_level_is_1_with_two_majors_in_the_window() {
    assert_eq!(base(&with_degrees(&[2, 0, 2])), 1);
}

#[test]
fn an_unresolved_stumble_counts_as_major() {
    let records = vec![
        on(1).stumble(E, Severity::Minor, "a", false).done(),
        on(2).done(),
        on(3).stumble(E, Severity::Major, "b", true).done(),
    ];
    assert_eq!(base(&records), 1);
    // 未解決の minor が 1 件だけなら、major 1 件と同じく 2。
    let records = vec![
        on(1).done(),
        on(2).stumble(E, Severity::Minor, "a", false).done(),
    ];
    assert_eq!(base(&records), 2);
}

#[test]
fn the_same_pattern_in_two_records_of_the_window_makes_1_before_rule_3() {
    // minor 2 件だけなら 2 だが、同じ pattern なので 1。
    let records = vec![
        on(1)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .done(),
        on(2).done(),
        on(3)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .done(),
    ];
    assert_eq!(base(&records), 1);
}

#[test]
fn the_same_pattern_twice_in_one_record_is_not_repeated() {
    let records = vec![
        on(1)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .done(),
        on(2).done(),
    ];
    // 躓き度 1 の記録が 1 件だけ: 3。
    assert_eq!(base(&records), 3);
}

#[test]
fn several_stumbles_in_one_record_use_the_maximum_degree() {
    // 同じ記録の minor と major は、major 1 件として数える: 2。
    let records = vec![
        on(1)
            .stumble(E, Severity::Minor, "a", true)
            .stumble(E, Severity::Major, "b", true)
            .done(),
        on(2).done(),
    ];
    assert_eq!(base(&records), 2);
    // 同じ記録の minor 2 件は、minor 1 件として数える: 3。
    let records = vec![
        on(1)
            .stumble(E, Severity::Minor, "a", true)
            .stumble(E, Severity::Minor, "b", true)
            .done(),
        on(2).done(),
    ];
    assert_eq!(base(&records), 3);
}

#[test]
fn base_level_is_2_with_one_major_or_two_minors() {
    assert_eq!(base(&with_degrees(&[0, 2, 0])), 2);
    assert_eq!(base(&with_degrees(&[1, 0, 1])), 2);
}

#[test]
fn base_level_is_3_with_one_minor_or_without_a_high_load_record() {
    assert_eq!(base(&with_degrees(&[0, 1, 0])), 3);
    assert_eq!(base(&with_degrees(&[0, 0, 0])), 3);
}

#[test]
fn only_the_three_newest_related_records_are_the_window() {
    // 古い 2 件の major は W の外。
    let mut records = with_degrees(&[2, 2, 0, 0, 0]);
    assert_eq!(base(&records), 3);
    records[4] = on(5).kind(RecordKind::ChapterReview, None).done();
    assert_eq!(base(&records), 4);
}

#[test]
fn stumbles_of_other_elements_do_not_count() {
    let records = vec![
        on(1)
            .stumble("borrow.mutable", Severity::Major, "a", true)
            .done(),
        on(2)
            .stumble("borrow.mutable", Severity::Major, "a", true)
            .done(),
    ];
    assert_eq!(base(&records), 3);
    assert_eq!(element(&records).stumble_count, 0);
}

#[test]
fn base_level_is_4_with_three_clean_records_and_a_chapter_review_as_primary() {
    let records = vec![
        on(1).done(),
        on(2).kind(RecordKind::ChapterReview, None).done(),
        on(3).done(),
    ];
    assert_eq!(base(&records), 4);
}

#[test]
fn a_generated_problem_is_high_load_from_difficulty_4() {
    let records = |difficulty: u8| {
        vec![
            on(1).done(),
            on(2).done(),
            on(3).kind(RecordKind::Generated, Some(difficulty)).done(),
        ]
    };
    assert_eq!(base(&records(4)), 4);
    assert_eq!(base(&records(5)), 4);
    assert_eq!(base(&records(3)), 3);
}

#[test]
fn a_high_load_record_needs_the_element_as_primary() {
    for kind in [
        (RecordKind::ChapterReview, None),
        (RecordKind::Generated, Some(5)),
    ] {
        let records = vec![
            on(1).done(),
            on(2).done(),
            on(3)
                .primary(&["fn.basic"])
                .secondary(&[E])
                .kind(kind.0, kind.1)
                .done(),
        ];
        assert_eq!(base(&records), 3);
    }
}

#[test]
fn base_level_is_not_4_with_a_high_load_record_outside_the_window_or_fewer_than_3_records() {
    let records = vec![
        on(1).kind(RecordKind::ChapterReview, None).done(),
        on(2).done(),
        on(3).done(),
        on(4).done(),
    ];
    assert_eq!(base(&records), 3);
    let records = vec![
        on(1).done(),
        on(2).kind(RecordKind::ChapterReview, None).done(),
    ];
    assert_eq!(base(&records), 3);
}

#[test]
fn base_level_is_not_4_with_a_minor_in_the_window() {
    let records = vec![
        on(1).stumble(E, Severity::Minor, "a", true).done(),
        on(2).kind(RecordKind::ChapterReview, None).done(),
        on(3).done(),
    ];
    assert_eq!(base(&records), 3);
}

// --- trend ---

#[test]
fn trend_is_unknown_with_fewer_than_4_related_records() {
    assert_eq!(trend_of(&[2, 0, 0]), Trend::Unknown);
    assert_eq!(trend_of(&[2]), Trend::Unknown);
    assert_eq!(trend_of(&[2, 0, 0, 0]), Trend::Improving);
}

#[test]
fn trend_changes_at_a_difference_of_exactly_one_half() {
    // 前の 2 件の平均 0.5、直近 3 件の平均 0: 差 0.5 の改善。
    assert_eq!(trend_of(&[1, 0, 0, 0, 0]), Trend::Improving);
    // 前の 2 件の平均 0.5、直近 3 件の平均 1: 差 0.5 の悪化。
    assert_eq!(trend_of(&[1, 0, 1, 1, 1]), Trend::Declining);
    // 前の 3 件の平均 1/3、直近 3 件の平均 0: 差 0.5 未満。
    assert_eq!(trend_of(&[1, 0, 0, 0, 0, 0]), Trend::Stable);
    assert_eq!(trend_of(&[0, 0, 0, 1, 0, 0]), Trend::Stable);
    // 差 2/3。
    assert_eq!(trend_of(&[2, 0, 0, 0, 0, 0]), Trend::Improving);
    assert_eq!(trend_of(&[0, 0, 0, 2, 0, 0]), Trend::Declining);
}

#[test]
fn trend_compares_only_the_six_newest_related_records() {
    assert_eq!(trend_of(&[2, 2, 0, 0, 0, 0, 0, 0]), Trend::Stable);
}

#[test]
fn trend_uses_the_stumble_degree_with_unresolved_as_major() {
    let mut records = with_degrees(&[0, 0, 0, 0]);
    // 直近 3 件の平均 2/3、前の 1 件 0: 悪化。
    records[3] = on(4).stumble(E, Severity::Minor, "a", false).done();
    assert_eq!(element(&records).trend, Trend::Declining);
}

// --- review_due と regressed ---

#[test]
fn review_due_is_true_from_the_number_of_days_for_the_level() {
    let last = date("2026-11-01");
    for (level, days) in [(1, 7), (2, 7), (3, 21), (4, 45)] {
        let day = |n: i64| last + TimeDelta::days(n);
        assert!(!review_due(level, last, day(days - 1)), "level {level}");
        assert!(review_due(level, last, day(days)), "level {level}");
    }
    assert!(!review_due(0, last, last + TimeDelta::days(400)));
}

#[test]
fn regressed_is_true_from_3_or_more_to_2_or_less() {
    assert!(regressed(Some(3), 2));
    assert!(regressed(Some(4), 1));
    assert!(!regressed(Some(3), 3));
    assert!(!regressed(Some(2), 1));
    assert!(!regressed(None, 1));
}

#[test]
fn to_state_computes_review_due_and_regressed_from_the_level() {
    let records = vec![on(1).done()];
    let mut previous = BTreeMap::new();
    previous.insert(E.to_string(), 3);
    let aggregation = aggregate(&records, &previous, today());
    let element = &aggregation.elements[E];
    assert_eq!(element.base_level, 3);
    assert_eq!(element.previous_level, Some(3));
    // 11 月 1 日から 12 月 13 日は 42 日。
    let state = element.to_state(2, "理由".into(), today());
    assert!(state.review_due);
    assert!(state.regressed);
    assert_eq!(state.level, 2);
    assert_eq!(state.level_reason, "理由");
    let state = element.to_state(3, String::new(), today());
    assert!(state.review_due);
    assert!(!state.regressed);
    let state = element.to_state(4, String::new(), today());
    assert!(!state.review_due);
    assert_eq!(state.last_practiced, "2026-11-01");
}

// --- recurring_patterns と、要素ごとのほかの値 ---

#[test]
fn recurring_patterns_are_patterns_in_two_or_more_related_records() {
    let records = vec![
        on(1)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .done(),
        on(2)
            .stumble(E, Severity::Minor, "moved_in_loop", true)
            .stumble(E, Severity::Minor, "moved_in_loop", true)
            .done(),
        on(3)
            .stumble(E, Severity::Minor, "partial_move", true)
            .done(),
        on(4)
            .stumble(E, Severity::Minor, "partial_move", true)
            .done(),
        on(5)
            .stumble(E, Severity::Minor, "use_after_move", true)
            .done(),
        // ほかの要素の躓きは数えない。
        on(6)
            .stumble("borrow.mutable", Severity::Minor, "moved_in_loop", true)
            .done(),
    ];
    assert_eq!(
        element(&records).recurring_patterns,
        vec!["use_after_move".to_string(), "partial_move".to_string()]
    );
}

#[test]
fn element_values_come_from_its_related_records() {
    let records = vec![
        on(3).stumble(E, Severity::Major, "a", true).done(),
        on(5).done(),
        on(9).secondary(&["fn.basic"]).done(),
    ];
    let mut previous = BTreeMap::new();
    previous.insert(E.to_string(), 2);
    let aggregation = aggregate(&records, &previous, today());
    let move_ = &aggregation.elements[E];
    assert_eq!(move_.practice_count, 3);
    assert_eq!(move_.stumble_count, 1);
    assert_eq!(move_.last_practiced, date("2026-11-09"));
    assert_eq!(move_.last_stumbled, Some(date("2026-11-03")));
    assert!(!move_.provisional);
    assert_eq!(move_.previous_level, Some(2));
    let basic = &aggregation.elements["fn.basic"];
    assert_eq!(basic.practice_count, 1);
    assert!(basic.provisional);
    assert_eq!(basic.previous_level, None);
    assert_eq!(basic.last_stumbled, None);
    assert_eq!(basic.last_practiced, date("2026-11-09"));
}

// --- elements に入る要素 ---

#[test]
fn elements_have_only_elements_with_related_records() {
    let records = vec![
        Build::new("r1", "2026-11-01T10:00:00+09:00")
            .primary(&["ownership.move"])
            .secondary(&["fn.basic"])
            .smooth(&["string.basic"])
            .stumble("borrow.mutable", Severity::Minor, "a", true)
            .done(),
    ];
    let aggregation = aggregate(&records, &BTreeMap::new(), today());
    let ids: Vec<&str> = aggregation.elements.keys().map(String::as_str).collect();
    // 躓きの要素だけの記録も関連記録になる。smooth_elements だけの要素は入らない。
    assert_eq!(ids, vec!["borrow.mutable", "fn.basic", "ownership.move"]);
    let stumbled = &aggregation.elements["borrow.mutable"];
    assert_eq!(stumbled.practice_count, 1);
    assert_eq!(stumbled.base_level, 3);
    // 前の分析ファイルにあっても、関連記録の無い要素は入らない。
    let mut previous = BTreeMap::new();
    previous.insert("closure.basic".to_string(), 3);
    let aggregation = aggregate(&records, &previous, today());
    assert!(!aggregation.elements.contains_key("closure.basic"));
}

// --- activity・based_on_records・last_record_id ---

#[test]
fn activity_and_counts_come_from_all_records_in_any_order() {
    let records = vec![
        Build::new("2026-11-10_ch04-04_01", "2026-11-10T09:00:00+09:00")
            .minutes(18)
            .done(),
        Build::new("2026-12-12_ch05-01_01", "2026-12-12T21:00:00+09:00")
            .minutes(30)
            .done(),
        Build::new("2026-12-01_ch04-05_01", "2026-12-01T08:00:00+09:00")
            .minutes(7)
            .done(),
    ];
    let aggregation = aggregate(&records, &BTreeMap::new(), today());
    assert_eq!(aggregation.based_on_records, 3);
    assert_eq!(
        aggregation.last_record_id.as_deref(),
        Some("2026-12-12_ch05-01_01")
    );
    assert_eq!(
        aggregation.activity,
        Activity {
            total_records: 3,
            total_active_minutes: 55,
            last_4_weeks: [0, 0, 1, 1],
            last_studied: Some("2026-12-12".into()),
        }
    );
    assert!(aggregation.elements.is_empty());
}

#[test]
fn without_records_the_aggregation_is_empty() {
    let aggregation = aggregate(std::iter::empty(), &BTreeMap::new(), today());
    assert_eq!(
        aggregation,
        Aggregation {
            based_on_records: 0,
            last_record_id: None,
            activity: Activity {
                total_records: 0,
                total_active_minutes: 0,
                last_4_weeks: [0, 0, 0, 0],
                last_studied: None,
            },
            elements: BTreeMap::new(),
        }
    );
}

#[test]
fn records_are_ordered_by_the_instant_of_completed_at_then_by_record_id() {
    // 文字列の順と時刻の順が違う（10:00+09:00 は UTC の 01:00、02:30+01:00 は UTC の 01:30）。b と c は同じ時刻。
    let records = vec![
        Build::new("c", "2026-11-01T02:30:00+01:00").done(),
        Build::new("a", "2026-11-01T10:00:00+09:00").done(),
        Build::new("b", "2026-11-01T02:30:00+01:00").done(),
    ];
    let ids: Vec<&str> = chronological(&records)
        .iter()
        .map(|record| record.app.record_id.as_str())
        .collect();
    assert_eq!(ids, vec!["a", "b", "c"]);
    let aggregation = aggregate(&records, &BTreeMap::new(), today());
    assert_eq!(aggregation.last_record_id.as_deref(), Some("c"));
}

#[test]
fn records_through_keeps_the_oldest_records_up_to_the_given_one() {
    let records = vec![
        on(3).minutes(5).done(),
        on(1).minutes(1).done(),
        on(2)
            .stumble(E, Severity::Major, "a", true)
            .minutes(2)
            .done(),
    ];
    let through = records_through(&records, "2026-11-02_ch04-04_01").unwrap();
    let ids: Vec<&str> = through
        .iter()
        .map(|record| record.app.record_id.as_str())
        .collect();
    assert_eq!(ids, vec!["2026-11-01_ch04-04_01", "2026-11-02_ch04-04_01"]);
    let aggregation = aggregate(through, &BTreeMap::new(), today());
    assert_eq!(aggregation.based_on_records, 2);
    assert_eq!(aggregation.activity.total_active_minutes, 3);
    assert_eq!(
        aggregation.last_record_id.as_deref(),
        Some("2026-11-02_ch04-04_01")
    );
    assert_eq!(aggregation.elements[E].practice_count, 2);
    assert_eq!(aggregation.elements[E].base_level, 2);
    assert!(records_through(&records, "unknown").is_none());
}

// --- last_4_weeks ---

fn at(record_id: &str, completed_at: &str) -> Record {
    Build::new(record_id, completed_at).done()
}

#[test]
fn last_4_weeks_switches_weeks_at_monday_midnight() {
    // 2026-12-13 は日曜日。今週は 12 月 7 日（月）〜 13 日（日）。
    let records = vec![
        at("sun", "2026-12-06T23:59:59+09:00"),
        at("mon", "2026-12-07T00:00:00+09:00"),
        at("today", "2026-12-13T23:00:00+09:00"),
        at("first-week-monday", "2026-11-16T00:00:00+09:00"),
        at("too-old", "2026-11-15T23:59:59+09:00"),
        at("week-2", "2026-11-25T12:00:00+09:00"),
    ];
    assert_eq!(last_4_weeks(&records, date("2026-12-13")), [1, 1, 1, 2]);
    // 月曜日の今日は、新しい週の最初の日。
    assert_eq!(last_4_weeks(&records, date("2026-12-14")), [1, 1, 2, 0]);
    // 今日が今週の途中でも、今週の記録を数える。
    assert_eq!(last_4_weeks(&records, date("2026-12-09")), [1, 1, 1, 2]);
}

#[test]
fn last_4_weeks_uses_the_date_written_in_completed_at() {
    // 日本時間の月曜日 0 時 30 分（UTC では日曜日）は、今週に入る。
    let records = vec![at("r", "2026-12-07T00:30:00+09:00")];
    assert_eq!(last_4_weeks(&records, today()), [0, 0, 0, 1]);
}
