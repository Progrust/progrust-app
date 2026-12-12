//! トップページ（spec/screens/top-page.md）に渡す値 `get_dashboard`
//! （spec/architecture/commands/learning-record.md）の計算。
//!
//! 分析に関する項目（`analysis`）は、分析ファイルと学習記録から、今日の日付で作る（[`Analysis`]）。

use std::cmp::Reverse;

use chrono::NaiveDate;
use serde::Serialize;

use crate::analysis::Analysis as AnalysisFile;
use crate::analysis::aggregate::{last_4_weeks, review_due};
use crate::analysis::summary_section;
use crate::content::{Chapter, ChapterList, Element, Language, LessonSummary};
use crate::progress::{LessonStatus, Progress, recommended_lesson_id};
use crate::records::Record;

/// 章ごとの完了率に表示する章の数。
const CHAPTER_TILES: usize = 9;

/// `get_dashboard` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Dashboard {
    pub next_lesson: Option<NextLesson>,
    pub lesson_counts: LessonCounts,
    pub chapters: Vec<ChapterCount>,
    pub analysis: Analysis,
}

/// 次にやるべきレッスン。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct NextLesson {
    pub lesson_id: String,
    pub chapter_id: String,
    pub chapter_title: String,
    pub language: Language,
    pub chapter_number: u32,
    pub title: String,
    pub summary: String,
    /// 進捗があれば `true`。`false` は未着手。
    pub started: bool,
}

/// 完了したレッスンの数と、全レッスンの数。どちらも準備中のレッスンを数えない。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
pub struct LessonCounts {
    pub completed: usize,
    pub total: usize,
}

/// 章ごとの完了数。準備中のレッスンを数えない。準備中でないレッスンが無い章は `total` が 0 になる。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ChapterCount {
    pub id: String,
    pub title: String,
    pub language: Language,
    pub number: u32,
    pub completed: usize,
    pub total: usize,
}

/// 苦手分野に出す要素の数。
const WEAK_ELEMENTS: usize = 3;

/// 分析に関する項目。`state` が `ok` でないときは、ほかは空（`summary_md` は `None`）にする。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Analysis {
    pub state: &'static str,
    pub weak_elements: Vec<ElementSummary>,
    pub review_due_elements: Vec<ElementSummary>,
    pub regressed_elements: Vec<ElementSummary>,
    pub last_4_weeks: Vec<u64>,
    pub summary_md: Option<String>,
}

/// 要素の要約。`id`・`name`・`chapter_id` は要素マスタ、`level`・`provisional` は分析ファイルの値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct ElementSummary {
    pub id: String,
    pub name: String,
    pub chapter_id: String,
    pub level: u8,
    pub provisional: bool,
}

impl Analysis {
    /// 学習記録がまだ分析に入っていない（`analysis.md` が無いか、`based_on_records` が `0`）。
    pub fn none() -> Self {
        Self::empty("none")
    }

    /// `analysis.md` を解析できない。
    pub fn unreadable() -> Self {
        Self::empty("unreadable")
    }

    fn empty(state: &'static str) -> Self {
        Self {
            state,
            weak_elements: Vec::new(),
            review_due_elements: Vec::new(),
            regressed_elements: Vec::new(),
            last_4_weeks: Vec::new(),
            summary_md: None,
        }
    }

    /// 解析できた分析ファイル（`based_on_records` が `1` 以上）から作る。`records` は解析できた学習記録、`elements` は
    /// 要素マスタ、`today` は表示する日の日付（現地時刻）。復習推奨と学習ペースは、分析ファイルに保存した値ではなく、
    /// `today` で計算し直す。要素マスタに無い要素 ID は、どの配列にも入れない。
    pub fn ok<'a>(
        analysis: &AnalysisFile,
        records: impl IntoIterator<Item = &'a Record>,
        elements: &[Element],
        today: NaiveDate,
    ) -> Self {
        // マスタにある要素だけを、要素 ID の順に。
        let known: Vec<(&Element, &crate::analysis::ElementState)> = analysis
            .elements
            .iter()
            .filter_map(|(id, state)| {
                let element = elements.iter().find(|element| &element.id == id)?;
                Some((element, state))
            })
            .collect();
        let summarize =
            |(element, state): &(&Element, &crate::analysis::ElementState)| ElementSummary {
                id: element.id.clone(),
                name: element.name.clone(),
                chapter_id: element.chapter.clone(),
                level: state.level,
                provisional: state.provisional,
            };
        let date = |text: &str| NaiveDate::parse_from_str(text, "%Y-%m-%d").ok();

        // 苦手分野: level の低い順、同じ level では last_stumbled の新しい順（無いものは最後）。
        let mut weak: Vec<_> = known
            .iter()
            .filter(|(_, state)| (1..=2).contains(&state.level) && !state.provisional)
            .collect();
        weak.sort_by_key(|(_, state)| {
            (
                state.level,
                Reverse(state.last_stumbled.as_deref().and_then(date)),
            )
        });
        weak.truncate(WEAK_ELEMENTS);

        // 復習推奨: last_practiced の古い順。
        let mut due: Vec<_> = known
            .iter()
            .filter_map(|entry| {
                let practiced = date(&entry.1.last_practiced)?;
                review_due(entry.1.level, practiced, today).then_some((practiced, entry))
            })
            .collect();
        due.sort_by_key(|(practiced, _)| *practiced);

        // 定着度が低下した要素: level の低い順、同じ level では last_practiced の新しい順。
        let mut regressed: Vec<_> = known.iter().filter(|(_, state)| state.regressed).collect();
        regressed.sort_by_key(|(_, state)| (state.level, Reverse(date(&state.last_practiced))));

        Self {
            state: "ok",
            weak_elements: weak.into_iter().map(summarize).collect(),
            review_due_elements: due.into_iter().map(|(_, entry)| summarize(entry)).collect(),
            regressed_elements: regressed.into_iter().map(summarize).collect(),
            last_4_weeks: last_4_weeks(records, today).to_vec(),
            summary_md: summary_section(&analysis.body),
        }
    }
}

impl Dashboard {
    pub fn new(chapters: &ChapterList, progress: &Progress, analysis: Analysis) -> Self {
        let counts: Vec<ChapterCount> = chapters
            .chapters
            .iter()
            .map(|chapter| chapter_count(chapter, progress))
            .collect();
        let lesson_counts = LessonCounts {
            completed: counts.iter().map(|count| count.completed).sum(),
            total: counts.iter().map(|count| count.total).sum(),
        };

        let next = recommended_lesson_id(chapters, progress).and_then(|id| {
            chapters
                .chapters
                .iter()
                .enumerate()
                .find_map(|(index, chapter)| {
                    let lesson = chapter.lessons.iter().find(|lesson| lesson.id == id)?;
                    Some((index, next_lesson(chapter, lesson, progress)))
                })
        });
        let next_chapter_index = next.as_ref().map(|(index, _)| *index);

        let (start, end) = visible_chapters(counts.len(), next_chapter_index);
        Self {
            next_lesson: next.map(|(_, lesson)| lesson),
            lesson_counts,
            chapters: counts[start..end].to_vec(),
            analysis,
        }
    }
}

fn next_lesson(chapter: &Chapter, lesson: &LessonSummary, progress: &Progress) -> NextLesson {
    NextLesson {
        lesson_id: lesson.id.clone(),
        chapter_id: chapter.id.clone(),
        chapter_title: chapter.title.clone(),
        language: chapter.language,
        chapter_number: chapter.number,
        title: lesson.title.clone().unwrap_or_default(),
        summary: lesson.summary.clone().unwrap_or_default(),
        started: progress.lessons.contains_key(&lesson.id),
    }
}

fn chapter_count(chapter: &Chapter, progress: &Progress) -> ChapterCount {
    let prepared = chapter
        .lessons
        .iter()
        .filter(|lesson| !lesson.in_preparation);
    let (mut completed, mut total) = (0, 0);
    for lesson in prepared {
        total += 1;
        if progress
            .lessons
            .get(&lesson.id)
            .is_some_and(|entry| entry.status == LessonStatus::Completed)
        {
            completed += 1;
        }
    }
    ChapterCount {
        id: chapter.id.clone(),
        title: chapter.title.clone(),
        language: chapter.language,
        number: chapter.number,
        completed,
        total,
    }
}

/// 表示する章の範囲（`start..end`）を返す。
/// 次にやるべきレッスンの章の 2 つ前の章から続く 9 章。はみ出す分は反対側にずらす。
/// 次にやるべきレッスンが無ければ、最後の 9 章。章が 9 章以下なら、すべての章。
fn visible_chapters(count: usize, next_chapter_index: Option<usize>) -> (usize, usize) {
    let last_start = count.saturating_sub(CHAPTER_TILES);
    let start = match next_chapter_index {
        Some(index) => index.saturating_sub(2).min(last_start),
        None => last_start,
    };
    (start, count.min(start + CHAPTER_TILES))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn new_dashboard(chapters: &ChapterList, progress: &Progress) -> Dashboard {
        Dashboard::new(chapters, progress, Analysis::none())
    }
    use crate::progress::LessonProgress;

    fn lesson(id: &str, in_preparation: bool) -> LessonSummary {
        LessonSummary {
            id: id.into(),
            kind: (!in_preparation).then(|| "lesson".to_string()),
            title: (!in_preparation).then(|| format!("{id} のタイトル")),
            summary: (!in_preparation).then(|| format!("{id} の概要")),
            estimated_minutes: None,
            in_preparation,
        }
    }

    fn chapter(index: usize, lessons: &[(&str, bool)]) -> Chapter {
        Chapter {
            id: format!("ch{index:02}"),
            title: format!("第{index}章"),
            description: String::new(),
            language: Language::Rust,
            number: u32::try_from(index).unwrap(),
            lessons: lessons.iter().map(|(id, prep)| lesson(id, *prep)).collect(),
        }
    }

    /// 1 章に 1 レッスンずつの `n` 章。レッスン ID は `l01`、`l02`、…。
    fn many_chapters(n: usize) -> ChapterList {
        ChapterList {
            chapters: (1..=n)
                .map(|i| chapter(i, &[(format!("l{i:02}").as_str(), false)]))
                .collect(),
        }
    }

    fn entry(status: LessonStatus, at: &str) -> LessonProgress {
        let completed = status == LessonStatus::Completed;
        LessonProgress {
            status,
            first_completed_at: completed.then(|| at.to_string()),
            last_completed_at: completed.then(|| at.to_string()),
            completion_count: u64::from(completed),
            last_opened_at: at.into(),
            last_sentence_id: None,
            video_watched: false,
            last_passed_session_id: None,
        }
    }

    fn progress(entries: &[(&str, LessonStatus)]) -> Progress {
        Progress {
            schema_version: 1,
            lessons: entries
                .iter()
                .map(|(id, status)| (id.to_string(), entry(*status, "2026-10-31T10:00:00+09:00")))
                .collect(),
        }
    }

    fn chapter_ids(dashboard: &Dashboard) -> Vec<&str> {
        dashboard.chapters.iter().map(|c| c.id.as_str()).collect()
    }

    fn ids(from: usize, to: usize) -> Vec<String> {
        (from..=to).map(|i| format!("ch{i:02}")).collect()
    }

    #[test]
    fn nine_chapters_start_two_before_the_next_lessons_chapter() {
        let chapters = many_chapters(23);
        // 第1〜3章を完了した。次にやるべきレッスンは第4章にある。
        let progress = progress(&[
            ("l01", LessonStatus::Completed),
            ("l02", LessonStatus::Completed),
            ("l03", LessonStatus::Completed),
        ]);
        let dashboard = new_dashboard(&chapters, &progress);
        assert_eq!(dashboard.next_lesson.as_ref().unwrap().chapter_id, "ch04");
        assert_eq!(chapter_ids(&dashboard), ids(2, 10));
    }

    #[test]
    fn chapters_that_overflow_are_shifted_to_the_other_side() {
        let chapters = many_chapters(23);
        // 第1章が次: 第1〜9章。
        let dashboard = new_dashboard(&chapters, &Progress::default());
        assert_eq!(chapter_ids(&dashboard), ids(1, 9));
        // 第2章が次: 第1〜9章（2 つ前は存在しないので、前にずらす）。
        let dashboard = new_dashboard(&chapters, &progress(&[("l01", LessonStatus::Completed)]));
        assert_eq!(chapter_ids(&dashboard), ids(1, 9));
        // 第23章が次: 第15〜23章。
        let all_but_last: Vec<(String, LessonStatus)> = (1..=22)
            .map(|i| (format!("l{i:02}"), LessonStatus::Completed))
            .collect();
        let refs: Vec<(&str, LessonStatus)> = all_but_last
            .iter()
            .map(|(id, s)| (id.as_str(), *s))
            .collect();
        let dashboard = new_dashboard(&chapters, &progress(&refs));
        assert_eq!(dashboard.next_lesson.as_ref().unwrap().chapter_id, "ch23");
        assert_eq!(chapter_ids(&dashboard), ids(15, 23));
    }

    #[test]
    fn without_a_next_lesson_the_last_nine_chapters_are_shown() {
        let chapters = many_chapters(23);
        let done: Vec<(String, LessonStatus)> = (1..=23)
            .map(|i| (format!("l{i:02}"), LessonStatus::Completed))
            .collect();
        let refs: Vec<(&str, LessonStatus)> =
            done.iter().map(|(id, s)| (id.as_str(), *s)).collect();
        let dashboard = new_dashboard(&chapters, &progress(&refs));
        assert_eq!(dashboard.next_lesson, None);
        assert_eq!(chapter_ids(&dashboard), ids(15, 23));
    }

    #[test]
    fn nine_or_fewer_chapters_are_all_shown() {
        let dashboard = new_dashboard(&many_chapters(9), &Progress::default());
        assert_eq!(chapter_ids(&dashboard), ids(1, 9));
        let dashboard = new_dashboard(&many_chapters(3), &Progress::default());
        assert_eq!(chapter_ids(&dashboard), ids(1, 3));
        let dashboard = new_dashboard(&many_chapters(0), &Progress::default());
        assert!(dashboard.chapters.is_empty());
        assert_eq!(dashboard.next_lesson, None);
    }

    #[test]
    fn lessons_in_preparation_are_not_counted() {
        // 7 レッスンのうち 2 レッスンが準備中。3 レッスンを完了した。
        let chapters = ChapterList {
            chapters: vec![chapter(
                1,
                &[
                    ("a", false),
                    ("b", false),
                    ("c", false),
                    ("d", false),
                    ("e", false),
                    ("p", true),
                    ("q", true),
                ],
            )],
        };
        let progress = progress(&[
            ("a", LessonStatus::Completed),
            ("b", LessonStatus::Completed),
            ("c", LessonStatus::Completed),
        ]);
        let dashboard = new_dashboard(&chapters, &progress);
        assert_eq!(dashboard.chapters[0].completed, 3);
        assert_eq!(dashboard.chapters[0].total, 5);
        assert_eq!(
            dashboard.lesson_counts,
            LessonCounts {
                completed: 3,
                total: 5
            }
        );
    }

    #[test]
    fn a_chapter_with_only_unprepared_lessons_has_a_zero_total() {
        let chapters = ChapterList {
            chapters: vec![chapter(1, &[("p", true)]), chapter(2, &[("a", false)])],
        };
        let dashboard = new_dashboard(&chapters, &Progress::default());
        assert_eq!(dashboard.chapters[0].total, 0);
        assert_eq!(dashboard.chapters[0].completed, 0);
        assert_eq!(dashboard.lesson_counts.total, 1);
    }

    #[test]
    fn the_next_lesson_carries_its_chapter_and_whether_it_was_started() {
        let chapters = many_chapters(3);
        let dashboard = new_dashboard(&chapters, &Progress::default());
        assert_eq!(
            dashboard.next_lesson,
            Some(NextLesson {
                lesson_id: "l01".into(),
                chapter_id: "ch01".into(),
                chapter_title: "第1章".into(),
                language: Language::Rust,
                chapter_number: 1,
                title: "l01 のタイトル".into(),
                summary: "l01 の概要".into(),
                started: false,
            })
        );
        let dashboard = new_dashboard(&chapters, &progress(&[("l01", LessonStatus::InProgress)]));
        assert!(dashboard.next_lesson.unwrap().started);
    }

    /// C の章 3 章（`c01`〜`c03`）に続けて、Rust の章 `n` 章（`ch01`〜）。レッスン ID は章の ID に `-1` を付けたもの。
    fn c_and_rust_chapters(rust_chapters: usize) -> ChapterList {
        let c_chapters = (1..=3).map(|i| (format!("c{i:02}"), Language::C, i));
        let rust = (1..=rust_chapters).map(|i| (format!("ch{i:02}"), Language::Rust, i));
        ChapterList {
            chapters: c_chapters
                .chain(rust)
                .map(|(id, language, number)| Chapter {
                    title: format!("{id} の章"),
                    description: String::new(),
                    language,
                    number: u32::try_from(number).unwrap(),
                    lessons: vec![lesson(&format!("{id}-1"), false)],
                    id,
                })
                .collect(),
        }
    }

    fn tiles(dashboard: &Dashboard) -> Vec<(&str, Language, u32)> {
        dashboard
            .chapters
            .iter()
            .map(|c| (c.id.as_str(), c.language, c.number))
            .collect()
    }

    #[test]
    fn when_the_next_lesson_is_in_c_chapter_1_three_c_and_six_rust_chapters_are_shown() {
        let dashboard = new_dashboard(&c_and_rust_chapters(23), &Progress::default());
        let next = dashboard.next_lesson.as_ref().unwrap();
        assert_eq!(next.lesson_id, "c01-1");
        assert_eq!((next.language, next.chapter_number), (Language::C, 1));
        let expected: Vec<(String, Language, u32)> = (1..=3)
            .map(|i| (format!("c{i:02}"), Language::C, i))
            .chain((1..=6).map(|i| (format!("ch{i:02}"), Language::Rust, i)))
            .collect();
        let expected: Vec<(&str, Language, u32)> = expected
            .iter()
            .map(|(id, language, number)| (id.as_str(), *language, *number))
            .collect();
        assert_eq!(tiles(&dashboard), expected);
    }

    #[test]
    fn when_the_next_lesson_is_in_rust_chapter_1_c_chapters_2_and_3_come_first() {
        let progress = progress(&[
            ("c01-1", LessonStatus::Completed),
            ("c02-1", LessonStatus::Completed),
            ("c03-1", LessonStatus::Completed),
        ]);
        let dashboard = new_dashboard(&c_and_rust_chapters(23), &progress);
        let next = dashboard.next_lesson.as_ref().unwrap();
        assert_eq!((next.language, next.chapter_number), (Language::Rust, 1));
        let shown = tiles(&dashboard);
        assert_eq!(shown.len(), 9);
        assert_eq!(shown[0], ("c02", Language::C, 2));
        assert_eq!(shown[1], ("c03", Language::C, 3));
        assert_eq!(shown[2], ("ch01", Language::Rust, 1));
        assert_eq!(shown[8], ("ch07", Language::Rust, 7));
    }

    #[test]
    fn when_the_next_lesson_is_in_rust_chapter_4_rust_chapters_2_to_10_are_shown() {
        let mut done = vec!["c01-1", "c02-1", "c03-1", "ch01-1", "ch02-1", "ch03-1"];
        let entries: Vec<(&str, LessonStatus)> = done
            .drain(..)
            .map(|id| (id, LessonStatus::Completed))
            .collect();
        let dashboard = new_dashboard(&c_and_rust_chapters(23), &progress(&entries));
        let shown = tiles(&dashboard);
        assert_eq!(shown[0], ("ch02", Language::Rust, 2));
        assert_eq!(shown[8], ("ch10", Language::Rust, 10));
    }

    #[test]
    fn completing_a_c_lesson_counts_in_the_totals_and_in_its_chapter() {
        let chapters = c_and_rust_chapters(2);
        let dashboard = new_dashboard(&chapters, &progress(&[("c01-1", LessonStatus::Completed)]));
        assert_eq!(
            dashboard.lesson_counts,
            LessonCounts {
                completed: 1,
                total: 5
            }
        );
        assert_eq!(dashboard.chapters[0].completed, 1);
        assert_eq!(dashboard.chapters[1].completed, 0);
        assert_eq!(dashboard.next_lesson.unwrap().lesson_id, "c02-1");
    }

    // --- 分析に関する項目 ---

    use crate::analysis::{Activity, AiFields, AppFields, ElementState, Trend};

    fn day(text: &str) -> NaiveDate {
        NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
    }

    fn master(ids: &[&str]) -> Vec<Element> {
        ids.iter()
            .map(|id| Element {
                id: id.to_string(),
                chapter: "ch04".into(),
                name: format!("{id} の名前"),
                description: String::new(),
                related_errors: Vec::new(),
                deprecated: false,
            })
            .collect()
    }

    fn state(level: u8, last_practiced: &str, last_stumbled: Option<&str>) -> ElementState {
        ElementState {
            level,
            level_reason: String::new(),
            base_level: level,
            provisional: false,
            previous_level: None,
            regressed: false,
            trend: Trend::Stable,
            practice_count: 2,
            stumble_count: 1,
            last_practiced: last_practiced.into(),
            last_stumbled: last_stumbled.map(str::to_string),
            recurring_patterns: Vec::new(),
            // 保存した値は使わない。わざと食い違う値にしておく。
            review_due: false,
        }
    }

    fn analysis_file(elements: Vec<(&str, ElementState)>, body: &str) -> AnalysisFile {
        AnalysisFile {
            app: AppFields {
                updated_at: None,
                based_on_records: 1,
                last_record_id: None,
                last_job_id: None,
                activity: Activity {
                    total_records: 1,
                    total_active_minutes: 0,
                    last_4_weeks: [9, 9, 9, 9],
                    last_studied: None,
                },
            },
            elements: elements
                .into_iter()
                .map(|(id, state)| (id.to_string(), state))
                .collect(),
            ai: AiFields {
                focus_recommendation: Vec::new(),
                recommended_difficulty: 3,
            },
            body: body.into(),
        }
    }

    fn summary_ids(elements: &[ElementSummary]) -> Vec<&str> {
        elements.iter().map(|e| e.id.as_str()).collect()
    }

    #[test]
    fn weak_elements_are_the_top_three_of_level_1_or_2_without_provisional() {
        let mut provisional = state(1, "2026-11-01", Some("2026-11-01"));
        provisional.provisional = true;
        let file = analysis_file(
            vec![
                ("a", state(2, "2026-11-01", Some("2026-11-01"))),
                ("b", state(1, "2026-11-01", Some("2026-10-01"))),
                ("c", state(1, "2026-11-01", Some("2026-10-20"))),
                ("d", state(2, "2026-11-01", Some("2026-11-05"))),
                ("e", state(3, "2026-11-01", Some("2026-11-06"))),
                ("f", provisional),
                ("g", state(0, "2026-11-01", Some("2026-11-06"))),
            ],
            "",
        );
        let ids_in_master = ["a", "b", "c", "d", "e", "f", "g"];
        let analysis = Analysis::ok(&file, [], &master(&ids_in_master), day("2026-11-07"));
        // level の低い順、同じ level では last_stumbled の新しい順。上位 3 件。
        assert_eq!(summary_ids(&analysis.weak_elements), ["c", "b", "d"]);
        assert_eq!(
            analysis.weak_elements[0],
            ElementSummary {
                id: "c".into(),
                name: "c の名前".into(),
                chapter_id: "ch04".into(),
                level: 1,
                provisional: false,
            }
        );
    }

    #[test]
    fn review_due_is_recomputed_for_today_and_the_oldest_practice_comes_first() {
        let file = analysis_file(
            vec![
                ("a", state(3, "2026-10-20", None)),
                ("b", state(2, "2026-10-30", None)),
                ("c", state(4, "2026-10-01", None)),
                ("d", state(0, "2026-01-01", None)),
            ],
            "",
        );
        let master = master(&["a", "b", "c", "d"]);
        // 11/06: b は 7 日たった。a は 17 日、c は 36 日で、まだ。
        let analysis = Analysis::ok(&file, [], &master, day("2026-11-06"));
        assert_eq!(summary_ids(&analysis.review_due_elements), ["b"]);
        // 11/10: a は 21 日たった。c は 40 日で、まだ。古い順。
        let analysis = Analysis::ok(&file, [], &master, day("2026-11-10"));
        assert_eq!(summary_ids(&analysis.review_due_elements), ["a", "b"]);
        // 11/16: c は 46 日たった。level 0 は復習推奨にならない。
        let analysis = Analysis::ok(&file, [], &master, day("2026-11-16"));
        assert_eq!(summary_ids(&analysis.review_due_elements), ["c", "a", "b"]);
    }

    #[test]
    fn regressed_elements_are_sorted_by_level_then_newest_practice() {
        let regressed = |level, practiced| {
            let mut state = state(level, practiced, None);
            state.previous_level = Some(3);
            state.regressed = true;
            state
        };
        let file = analysis_file(
            vec![
                ("a", regressed(2, "2026-11-01")),
                ("b", regressed(1, "2026-10-01")),
                ("c", regressed(2, "2026-11-03")),
                ("d", state(2, "2026-11-04", None)),
            ],
            "",
        );
        let analysis = Analysis::ok(&file, [], &master(&["a", "b", "c", "d"]), day("2026-11-05"));
        assert_eq!(summary_ids(&analysis.regressed_elements), ["b", "c", "a"]);
    }

    #[test]
    fn elements_missing_from_the_master_are_left_out_of_every_list() {
        let mut regressed = state(1, "2026-10-01", Some("2026-10-01"));
        regressed.regressed = true;
        let file = analysis_file(
            vec![("known", regressed.clone()), ("unknown", regressed)],
            "",
        );
        let analysis = Analysis::ok(&file, [], &master(&["known"]), day("2026-11-05"));
        assert_eq!(summary_ids(&analysis.weak_elements), ["known"]);
        assert_eq!(summary_ids(&analysis.review_due_elements), ["known"]);
        assert_eq!(summary_ids(&analysis.regressed_elements), ["known"]);
    }

    #[test]
    fn the_summary_is_the_body_of_the_summary_section() {
        let file = analysis_file(
            vec![],
            "# 分析\n\n## 総評\n\nよく進んでいます。\n\n## 次\n\n別。\n",
        );
        let analysis = Analysis::ok(&file, [], &[], day("2026-11-05"));
        assert_eq!(analysis.state, "ok");
        assert_eq!(analysis.summary_md.as_deref(), Some("よく進んでいます。"));
        assert_eq!(analysis.last_4_weeks, [0, 0, 0, 0]);
    }

    #[test]
    fn none_and_unreadable_are_empty() {
        for (analysis, state) in [
            (Analysis::none(), "none"),
            (Analysis::unreadable(), "unreadable"),
        ] {
            assert_eq!(
                serde_json::to_value(&analysis).unwrap(),
                serde_json::json!({
                    "state": state, "weak_elements": [], "review_due_elements": [],
                    "regressed_elements": [], "last_4_weeks": [], "summary_md": null
                })
            );
        }
    }
}
