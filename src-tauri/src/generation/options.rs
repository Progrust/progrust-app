//! 生成設定画面に渡す値 `get_generation_options`
//! （spec/architecture/commands/generation.md、spec/exercise-generation/settings.md）の計算。

use chrono::NaiveDate;
use serde::Serialize;

use crate::analysis::aggregate::review_due;
use crate::analysis::{Analysis, LoadedAnalysis};
use crate::content::{ChapterList, Element, Language};

/// 「苦手分野を中心にする」がオンのときの、要素の初期値の最大数。
const MAX_FOCUS_ELEMENTS: usize = 5;
/// 「苦手分野を中心にする」の初期値に入れる習熟レベルの上限。
const WEAK_LEVEL: u8 = 2;
/// 分析ファイルが無いか解析できないときの、難易度の初期値。
const DEFAULT_DIFFICULTY: u8 = 2;

/// `get_generation_options` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct GenerationOptions {
    pub chapters: Vec<OptionChapter>,
    pub analysis_state: &'static str,
    pub focus_weak_available: bool,
    pub focus_weak_elements: Vec<String>,
    pub recommended_difficulty: u8,
}

/// 要素を章ごとにまとめたもの。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OptionChapter {
    pub id: String,
    pub title: String,
    pub elements: Vec<OptionElement>,
}

/// 選択欄の要素。`level`・`provisional` は分析ファイルの値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct OptionElement {
    pub id: String,
    pub name: String,
    pub description: String,
    pub level: u8,
    pub provisional: bool,
}

impl GenerationOptions {
    /// `chapters` は学習順の章、`elements` は要素マスタ、`today` は復習推奨を決める日（現地時刻）。
    /// 章は Rust の章だけを入れる。要素は要素マスタの `chapter` で章に分ける。
    /// 分析ファイルの状態は `get_dashboard` と同じ決め方（無い、または `based_on_records` が 0 なら `none`）。
    pub fn new(
        chapters: &ChapterList,
        elements: &[Element],
        analysis: &LoadedAnalysis,
        today: NaiveDate,
    ) -> Self {
        let (analysis_state, file) = match analysis {
            LoadedAnalysis::Missing => ("none", None),
            LoadedAnalysis::Unreadable(_) => ("unreadable", None),
            LoadedAnalysis::Readable(file) if file.app.based_on_records == 0 => {
                ("none", Some(file))
            }
            LoadedAnalysis::Readable(file) => ("ok", Some(file)),
        };
        let file: Option<&Analysis> = file.map(|file| &**file);

        let chapters = chapters
            .chapters
            .iter()
            .filter(|chapter| chapter.language == Language::Rust)
            .map(|chapter| OptionChapter {
                id: chapter.id.clone(),
                title: chapter.title.clone(),
                elements: elements
                    .iter()
                    .filter(|element| element.chapter == chapter.id)
                    .map(|element| {
                        let state = file.and_then(|file| file.elements.get(&element.id));
                        OptionElement {
                            id: element.id.clone(),
                            name: element.name.clone(),
                            description: element.description.clone(),
                            level: state.map_or(0, |state| state.level),
                            provisional: state.is_some_and(|state| state.provisional),
                        }
                    })
                    .collect(),
            })
            .collect();

        Self {
            chapters,
            analysis_state,
            focus_weak_available: focus_weak_available(analysis),
            focus_weak_elements: file
                .map(|file| focus_weak_elements(file, elements, today))
                .unwrap_or_default(),
            recommended_difficulty: file
                .map_or(DEFAULT_DIFFICULTY, |file| file.ai.recommended_difficulty),
        }
    }
}

/// 「苦手分野を中心にする」をオンにできるか（`get_generation_options` の `focus_weak_available`）。分析ファイルを
/// 解析でき、要素が 1 件以上あるときだけ `true`。分析ファイルが無いか解析できないときは `false`
/// （spec/exercise-generation/settings.md、ADR 0317）。`request_generation` の確かめにも使う。
pub fn focus_weak_available(analysis: &LoadedAnalysis) -> bool {
    match analysis {
        LoadedAnalysis::Readable(file) => !file.elements.is_empty(),
        LoadedAnalysis::Missing | LoadedAnalysis::Unreadable(_) => false,
    }
}

/// 要素の初期値（settings.md「要素の初期値」）。1. `focus_recommendation` の順、2. `level <= 2` の要素
/// （level の低い順）、3. 復習推奨の要素（`last_practiced` の古い順）を、重複を除いて最大 5 件。
/// 要素マスタに無い要素 ID は入れない。`level` が 0（未学習）の要素は、2 に入れる（`level <= 2` に当たるため）。
/// 復習推奨は、保存した値ではなく `today` で計算し直す（`get_dashboard` と同じ）。
fn focus_weak_elements(file: &Analysis, master: &[Element], today: NaiveDate) -> Vec<String> {
    let date = |text: &str| NaiveDate::parse_from_str(text, "%Y-%m-%d").ok();
    let known = |id: &String| master.iter().any(|element| &element.id == id);

    let mut weak: Vec<_> = file
        .elements
        .iter()
        .filter(|(id, state)| state.level <= WEAK_LEVEL && known(id))
        .collect();
    weak.sort_by_key(|(_, state)| state.level);

    let mut due: Vec<_> = file
        .elements
        .iter()
        .filter(|(id, _)| known(id))
        .filter_map(|(id, state)| {
            let practiced = date(&state.last_practiced)?;
            review_due(state.level, practiced, today).then_some((practiced, id))
        })
        .collect();
    due.sort_by_key(|(practiced, _)| *practiced);

    let mut selected: Vec<String> = Vec::new();
    let candidates = file
        .ai
        .focus_recommendation
        .iter()
        .filter(|id| file.elements.contains_key(*id) && known(id))
        .chain(weak.into_iter().map(|(id, _)| id))
        .chain(due.into_iter().map(|(_, id)| id));
    for id in candidates {
        if selected.len() == MAX_FOCUS_ELEMENTS {
            break;
        }
        if !selected.contains(id) {
            selected.push(id.clone());
        }
    }
    selected
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::analysis::{Activity, AiFields, AppFields, ElementState, Trend};
    use crate::content::Chapter;

    fn day(text: &str) -> NaiveDate {
        NaiveDate::parse_from_str(text, "%Y-%m-%d").unwrap()
    }

    fn chapter(id: &str, language: Language) -> Chapter {
        Chapter {
            id: id.into(),
            title: format!("{id} の章"),
            description: String::new(),
            language,
            number: 1,
            lessons: Vec::new(),
        }
    }

    fn chapter_list() -> ChapterList {
        ChapterList {
            chapters: vec![
                chapter("c01", Language::C),
                chapter("ch01", Language::Rust),
                chapter("ch02", Language::Rust),
            ],
        }
    }

    fn element(id: &str, chapter: &str) -> Element {
        Element {
            id: id.into(),
            chapter: chapter.into(),
            name: format!("{id} の名前"),
            description: format!("{id} の説明"),
            related_errors: Vec::new(),
            deprecated: false,
        }
    }

    fn master(ids: &[&str]) -> Vec<Element> {
        ids.iter().map(|id| element(id, "ch01")).collect()
    }

    fn state(level: u8, last_practiced: &str) -> ElementState {
        ElementState {
            level,
            level_reason: String::new(),
            base_level: level,
            provisional: false,
            previous_level: None,
            regressed: false,
            trend: Trend::Stable,
            practice_count: 1,
            stumble_count: 0,
            last_practiced: last_practiced.into(),
            last_stumbled: None,
            recurring_patterns: Vec::new(),
            // 保存した値は使わない。わざと食い違う値にしておく。
            review_due: false,
        }
    }

    fn file(
        elements: Vec<(&str, ElementState)>,
        focus: &[&str],
        difficulty: u8,
        based_on: u64,
    ) -> LoadedAnalysis {
        LoadedAnalysis::Readable(Box::new(Analysis {
            app: AppFields {
                updated_at: None,
                based_on_records: based_on,
                last_record_id: None,
                last_job_id: None,
                activity: Activity {
                    total_records: based_on,
                    total_active_minutes: 0,
                    last_4_weeks: [0; 4],
                    last_studied: None,
                },
            },
            elements: elements
                .into_iter()
                .map(|(id, state)| (id.to_string(), state))
                .collect(),
            ai: AiFields {
                focus_recommendation: focus.iter().map(|id| id.to_string()).collect(),
                recommended_difficulty: difficulty,
            },
            body: String::new(),
        }))
    }

    fn options(master: &[Element], analysis: &LoadedAnalysis) -> GenerationOptions {
        GenerationOptions::new(&chapter_list(), master, analysis, day("2026-11-10"))
    }

    #[test]
    fn c_chapters_are_left_out_and_elements_are_grouped_by_chapter() {
        let master = vec![
            element("a", "ch01"),
            element("b", "ch02"),
            element("c", "c01"),
            element("d", "ch01"),
        ];
        let options = options(&master, &LoadedAnalysis::Missing);
        let ids: Vec<&str> = options.chapters.iter().map(|c| c.id.as_str()).collect();
        assert_eq!(ids, ["ch01", "ch02"]);
        let in_ch01: Vec<&str> = options.chapters[0]
            .elements
            .iter()
            .map(|e| e.id.as_str())
            .collect();
        assert_eq!(in_ch01, ["a", "d"]);
        assert_eq!(options.chapters[0].title, "ch01 の章");
        assert_eq!(options.chapters[0].elements[0].name, "a の名前");
        assert_eq!(options.chapters[0].elements[0].description, "a の説明");
    }

    #[test]
    fn without_an_analysis_file_everything_is_unlearned_and_focus_is_unavailable() {
        let options = options(&master(&["a"]), &LoadedAnalysis::Missing);
        assert_eq!(options.analysis_state, "none");
        assert!(!options.focus_weak_available);
        assert!(options.focus_weak_elements.is_empty());
        assert_eq!(options.recommended_difficulty, 2);
        let element = &options.chapters[0].elements[0];
        assert_eq!((element.level, element.provisional), (0, false));
    }

    #[test]
    fn an_analysis_file_without_elements_cannot_focus_on_weak_elements() {
        let options = options(&master(&["a"]), &file(vec![], &[], 4, 0));
        assert_eq!(options.analysis_state, "none");
        assert!(!options.focus_weak_available);
        assert!(options.focus_weak_elements.is_empty());
    }

    #[test]
    fn an_unreadable_analysis_file_hides_levels_and_uses_difficulty_2() {
        let options = options(
            &master(&["a"]),
            &LoadedAnalysis::Unreadable("壊れている".into()),
        );
        assert_eq!(options.analysis_state, "unreadable");
        assert!(!options.focus_weak_available);
        assert!(options.focus_weak_elements.is_empty());
        assert_eq!(options.recommended_difficulty, 2);
        assert_eq!(options.chapters[0].elements[0].level, 0);
    }

    #[test]
    fn levels_and_provisional_come_from_the_analysis_file() {
        let mut provisional = state(2, "2026-11-09");
        provisional.provisional = true;
        let analysis = file(
            vec![("a", state(4, "2026-11-09")), ("b", provisional)],
            &[],
            5,
            3,
        );
        let options = options(&master(&["a", "b", "c"]), &analysis);
        assert_eq!(options.analysis_state, "ok");
        assert!(options.focus_weak_available);
        assert_eq!(options.recommended_difficulty, 5);
        let elements = &options.chapters[0].elements;
        assert_eq!((elements[0].level, elements[0].provisional), (4, false));
        assert_eq!((elements[1].level, elements[1].provisional), (2, true));
        // 分析ファイルに無い要素は未学習。
        assert_eq!((elements[2].level, elements[2].provisional), (0, false));
    }

    #[test]
    fn focus_elements_follow_recommendation_then_low_levels_then_review_due() {
        let analysis = file(
            vec![
                ("rec1", state(4, "2026-11-09")),
                ("rec2", state(1, "2026-11-09")),
                ("low1", state(1, "2026-11-09")),
                ("low2", state(2, "2026-11-09")),
                ("due_old", state(3, "2026-10-01")),
                ("due_new", state(3, "2026-10-10")),
                ("fine", state(4, "2026-11-09")),
            ],
            &["rec1", "rec2"],
            3,
            3,
        );
        let master = master(&["rec1", "rec2", "low1", "low2", "due_old", "due_new", "fine"]);
        // 推薦 2 件、level の低い順（rec2 は重複を除く）で low1・low2、復習推奨の古い順で 1 件、最大 5 件。
        assert_eq!(
            options(&master, &analysis).focus_weak_elements,
            ["rec1", "rec2", "low1", "low2", "due_old"]
        );
    }

    #[test]
    fn low_levels_are_sorted_by_level_and_review_due_by_oldest_practice() {
        let analysis = file(
            vec![
                ("a", state(2, "2026-11-09")),
                ("b", state(1, "2026-11-09")),
                ("c", state(4, "2026-09-01")),
                ("d", state(3, "2026-10-01")),
            ],
            &[],
            3,
            3,
        );
        assert_eq!(
            options(&master(&["a", "b", "c", "d"]), &analysis).focus_weak_elements,
            ["b", "a", "c", "d"]
        );
    }

    #[test]
    fn review_due_is_recomputed_for_today_and_unknown_elements_are_left_out() {
        let analysis = file(
            vec![
                // 保存した `review_due` は false。11/10 では 16 日、11/30 では 36 日たっている。
                ("a", state(3, "2026-10-25")),
                ("ghost", state(1, "2026-11-09")),
            ],
            &["ghost", "missing"],
            3,
            3,
        );
        let options = options(&master(&["a"]), &analysis);
        assert!(options.focus_weak_available);
        // 21 日以上たっていない a は入らない。要素マスタに無い要素も入らない。
        assert!(options.focus_weak_elements.is_empty());
        let later = GenerationOptions::new(
            &chapter_list(),
            &master(&["a"]),
            &analysis,
            day("2026-11-30"),
        );
        assert_eq!(later.focus_weak_elements, ["a"]);
    }

    #[test]
    fn focus_elements_are_limited_to_five() {
        let ids = ["a", "b", "c", "d", "e", "f", "g"];
        let analysis = file(
            ids.iter().map(|id| (*id, state(1, "2026-11-09"))).collect(),
            &[],
            3,
            3,
        );
        assert_eq!(
            options(&master(&ids), &analysis).focus_weak_elements.len(),
            5
        );
    }
}
