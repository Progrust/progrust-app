//! 記録セッションの入力の組み立て（spec/learning-record-and-analysis/ai-jobs.md「記録セッション」）を確かめる。

use std::fs;

use serde_json::json;

use super::*;
use crate::attempts::{ChatEvent, RunEvent, SessionKind, SubmitEvent};
use crate::records::frontmatter::{self, Fields};
use crate::records::{AiFields, Outcome, RecordKind, Severity, Stumble, write_record};

// --- 試行ログを作る部品 ---

fn at(minute: u32) -> String {
    format!("2026-10-31T13:{minute:02}:00+09:00")
}

fn files(main: &str) -> BTreeMap<String, String> {
    BTreeMap::from([("src/main.rs".to_string(), main.to_string())])
}

/// `n` 番目の版のコード。行が 1 つずつ違う。
fn code(n: usize) -> String {
    format!("fn main() {{\n    println!(\"{n}\");\n}}\n")
}

fn run_with(at: String, code: String, status: RunStatus, stderr: &str) -> Event {
    Event::Run(RunEvent {
        at,
        mode: RunMode::Main,
        files: files(&code),
        result: RunResult {
            status,
            error_codes: vec![],
            stdout: String::new(),
            stderr: stderr.to_string(),
            exit_code: Some(0),
            stdin: String::new(),
        },
    })
}

fn run(n: usize, status: RunStatus) -> Event {
    run_with(at(n as u32 % 60), code(n), status, "")
}

fn submit_with(at: String, code: String, status: SubmitStatus, stderr: &str) -> Event {
    Event::Submit(SubmitEvent {
        at,
        files: files(&code),
        result: SubmitResult {
            status,
            error_codes: vec![],
            passed: 0,
            total: 2,
            failed_cases: vec![],
            stderr: stderr.to_string(),
        },
    })
}

fn submit(n: usize, status: SubmitStatus) -> Event {
    submit_with(at(n as u32 % 60), code(n), status, "")
}

fn chat(question: &str) -> Event {
    Event::Chat(ChatEvent {
        at: at(0),
        context: "explanation".into(),
        question: question.into(),
        answer_summary: None,
    })
}

fn log(events: Vec<Event>) -> AttemptLog {
    AttemptLog {
        schema_version: 1,
        session_id: "20261031T130200_ch04-04".into(),
        lesson_id: "ch04-04".into(),
        kind: SessionKind::Lesson,
        difficulty: None,
        started_at: at(2),
        passed_at: Some(at(25)),
        ended_at: None,
        events,
    }
}

/// 圧縮したイベントの `attempt` と、コード（全文か差分か）。`chat` は `None`。
fn attempt_and_code(event: &CompressedEvent) -> Option<(usize, &Code)> {
    match event {
        CompressedEvent::Chat { .. } => None,
        CompressedEvent::Run { attempt, code, .. }
        | CompressedEvent::Submit { attempt, code, .. } => Some((*attempt, code)),
    }
}

fn kept_numbers(compressed: &CompressedLog) -> Vec<usize> {
    compressed
        .events
        .iter()
        .filter_map(attempt_and_code)
        .map(|(attempt, _)| attempt)
        .collect()
}

fn code_of(compressed: &CompressedLog, attempt: usize) -> &Code {
    compressed
        .events
        .iter()
        .filter_map(attempt_and_code)
        .find(|(number, _)| *number == attempt)
        .map(|(_, code)| code)
        .unwrap_or_else(|| panic!("{attempt} 件目が残っていない"))
}

fn one_line_diff(before: usize, after: usize) -> String {
    format!(
        "--- a/src/main.rs\n+++ b/src/main.rs\n@@ -1,3 +1,3 @@\n fn main() {{\n-    println!(\"{before}\");\n\
         +    println!(\"{after}\");\n }}\n"
    )
}

// --- 試行ログの圧縮 ---

/// 最初の `run`・`submit` と最後の提出は全文、ほかは直前のスナップショットとの unified diff になる。
#[test]
fn first_and_last_submit_are_full_and_others_are_diffs() {
    let compressed = compress_attempt_log(&log(vec![
        chat("最初の質問"),
        run(1, RunStatus::CompileError),
        run(2, RunStatus::Success),
        chat("途中の質問"),
        submit(3, SubmitStatus::Wrong),
        submit(4, SubmitStatus::Passed),
        run(5, RunStatus::Success),
    ]));
    assert_eq!(compressed.run_submit_events, 5);
    assert_eq!(compressed.omitted_run_submit_events, 0);
    assert_eq!(kept_numbers(&compressed), vec![1, 2, 3, 4, 5]);
    assert_eq!(code_of(&compressed, 1), &Code::Files(files(&code(1))));
    assert_eq!(
        code_of(&compressed, 2),
        &Code::DiffFromPrevious(one_line_diff(1, 2))
    );
    assert_eq!(
        code_of(&compressed, 3),
        &Code::DiffFromPrevious(one_line_diff(2, 3))
    );
    // 最後の提出は全文。その後の実行は、最後の提出からの差分。
    assert_eq!(code_of(&compressed, 4), &Code::Files(files(&code(4))));
    assert_eq!(
        code_of(&compressed, 5),
        &Code::DiffFromPrevious(one_line_diff(4, 5))
    );

    // chat は省かず、試行ログの順のまま残る。
    let order: Vec<String> = compressed
        .events
        .iter()
        .map(|event| match event {
            CompressedEvent::Chat { question, .. } => question.clone(),
            CompressedEvent::Run { attempt, .. } => format!("run{attempt}"),
            CompressedEvent::Submit { attempt, .. } => format!("submit{attempt}"),
        })
        .collect();
    assert_eq!(
        order,
        [
            "最初の質問",
            "run1",
            "run2",
            "途中の質問",
            "submit3",
            "submit4",
            "run5"
        ]
    );
}

/// JSON にしたときのキーの名前（指示文の「試行ログの読み方」と合わせる）。
#[test]
fn compressed_log_json_uses_the_names_in_the_prompt() {
    let compressed = compress_attempt_log(&log(vec![
        run(1, RunStatus::Success),
        submit(2, SubmitStatus::Passed),
        chat("質問"),
    ]));
    let mut value = serde_json::to_value(&compressed).unwrap();
    assert_eq!(value["omitted_run_submit_events"], json!(0));
    assert_eq!(value["events"][0]["type"], json!("run"));
    assert_eq!(value["events"][0]["attempt"], json!(1));
    assert_eq!(value["events"][0]["mode"], json!("main"));
    assert_eq!(
        value["events"][0]["files"],
        json!({ "src/main.rs": code(1) })
    );
    assert!(
        value["events"][0]["result"]
            .get("stderr_truncated")
            .is_none()
    );
    assert_eq!(value["events"][1]["type"], json!("submit"));
    assert_eq!(
        value["events"][1]["files"],
        json!({ "src/main.rs": code(2) })
    );
    assert_eq!(value["events"][1]["result"]["status"], json!("passed"));
    assert_eq!(
        value["events"][2].take(),
        json!({ "type": "chat", "at": at(0), "context": "explanation", "question": "質問" })
    );

    let with_diff = compress_attempt_log(&log(vec![
        run(1, RunStatus::Success),
        run(2, RunStatus::Success),
    ]));
    let value = serde_json::to_value(&with_diff).unwrap();
    assert_eq!(
        value["events"][1]["diff_from_previous"],
        json!(one_line_diff(1, 2))
    );
    assert!(value["events"][1].get("files").is_none());
}

#[test]
fn diff_of_unchanged_code_is_empty() {
    let compressed = compress_attempt_log(&log(vec![
        run(1, RunStatus::CompileError),
        run_with(at(5), code(1), RunStatus::CompileError, ""),
    ]));
    assert_eq!(
        code_of(&compressed, 2),
        &Code::DiffFromPrevious(String::new())
    );
}

/// ファイルが増えたとき・消えたときは、ない側を `/dev/null` にする。変わらないファイルは書かない。
#[test]
fn diff_covers_added_removed_and_unchanged_files() {
    let before = BTreeMap::from([
        ("src/main.rs".to_string(), "fn main() {}\n".to_string()),
        ("src/old.rs".to_string(), "// old\n".to_string()),
        ("src/same.rs".to_string(), "// same\n".to_string()),
    ]);
    let after = BTreeMap::from([
        ("src/main.rs".to_string(), "fn main() {}\n".to_string()),
        ("src/new.rs".to_string(), "// new\n".to_string()),
        ("src/same.rs".to_string(), "// same\n".to_string()),
    ]);
    assert_eq!(
        files_diff(&before, &after),
        "--- /dev/null\n+++ b/src/new.rs\n@@ -0,0 +1 @@\n+// new\n\
         --- a/src/old.rs\n+++ /dev/null\n@@ -1 +0,0 @@\n-// old\n"
    );
}

/// 30 件ちょうどなら、何も省かない。
#[test]
fn thirty_runs_and_submits_are_all_kept() {
    let events: Vec<Event> = (1..=30).map(|n| run(n, RunStatus::CompileError)).collect();
    let compressed = compress_attempt_log(&log(events));
    assert_eq!(compressed.omitted_run_submit_events, 0);
    assert_eq!(kept_numbers(&compressed), (1..=30).collect::<Vec<_>>());
}

/// 30 件を超えるときは、最初の 5 件、最後の 10 件、`status` が直前から変わったものが残り、ほかは省かれる。
/// 差分は、残したもののうち直前のものとの差分になる。
#[test]
fn over_thirty_keeps_first_last_and_status_changes() {
    // 1〜31 件目。12 件目だけ success（12 件目と、compile_error に戻る 13 件目が変わったもの）。
    // 最後の 2 件（30・31 件目）は提出で、31 件目が最後の提出。
    let mut events: Vec<Event> = Vec::new();
    for n in 1..=29 {
        let status = if n == 12 {
            RunStatus::Success
        } else {
            RunStatus::CompileError
        };
        events.push(run(n, status));
        if n == 8 {
            events.push(chat("省かれる実行の間の質問"));
        }
    }
    events.push(submit(30, SubmitStatus::CompileError));
    events.push(submit(31, SubmitStatus::Passed));

    let compressed = compress_attempt_log(&log(events));
    let expected: Vec<usize> = [1, 2, 3, 4, 5, 12, 13].into_iter().chain(22..=31).collect();
    assert_eq!(kept_numbers(&compressed), expected);
    assert_eq!(compressed.run_submit_events, 31);
    assert_eq!(compressed.omitted_run_submit_events, 31 - expected.len());
    // 省いた実行の間の質問は残る。
    assert!(compressed.events.iter().any(|event| matches!(
        event,
        CompressedEvent::Chat { question, .. } if question == "省かれる実行の間の質問"
    )));
    // 12 件目は、省いた 6〜11 件目ではなく、残した 5 件目との差分。
    assert_eq!(
        code_of(&compressed, 12),
        &Code::DiffFromPrevious(one_line_diff(5, 12))
    );
    assert_eq!(
        code_of(&compressed, 22),
        &Code::DiffFromPrevious(one_line_diff(13, 22))
    );
    // run の compile_error から submit の compile_error は、変わっていない（30 件目は最後の 10 件として残る）。
    assert_eq!(
        code_of(&compressed, 30),
        &Code::DiffFromPrevious(one_line_diff(29, 30))
    );
    assert_eq!(code_of(&compressed, 31), &Code::Files(files(&code(31))));
}

/// 最後の提出は、最後の 10 件にも `status` の変化にも当たらなくても、全文で残す。
#[test]
fn last_submit_is_kept_in_full_even_outside_the_kept_ranges() {
    let mut events: Vec<Event> = (1..=10).map(|n| run(n, RunStatus::CompileError)).collect();
    events.push(submit(11, SubmitStatus::CompileError));
    events.extend((12..=40).map(|n| run(n, RunStatus::CompileError)));
    let compressed = compress_attempt_log(&log(events));
    let expected: Vec<usize> = [1, 2, 3, 4, 5, 11].into_iter().chain(31..=40).collect();
    assert_eq!(kept_numbers(&compressed), expected);
    assert_eq!(code_of(&compressed, 11), &Code::Files(files(&code(11))));
    assert_eq!(
        code_of(&compressed, 31),
        &Code::DiffFromPrevious(one_line_diff(11, 31))
    );
}

/// `stderr` は 1 イベントあたり 2,000 文字（バイトではなく文字）で切り詰める。
#[test]
fn stderr_is_truncated_to_2000_characters() {
    let long = "あ".repeat(STDERR_LIMIT_CHARS + 10);
    let exact = "e".repeat(STDERR_LIMIT_CHARS);
    let compressed = compress_attempt_log(&log(vec![
        run_with(at(3), code(1), RunStatus::CompileError, &long),
        run_with(at(4), code(2), RunStatus::CompileError, &exact),
        submit_with(at(5), code(3), SubmitStatus::Wrong, &long),
    ]));
    let results: Vec<(String, bool)> = compressed
        .events
        .iter()
        .map(|event| match event {
            CompressedEvent::Run { result, .. } => (result.stderr.clone(), result.stderr_truncated),
            CompressedEvent::Submit { result, .. } => {
                (result.stderr.clone(), result.stderr_truncated)
            }
            CompressedEvent::Chat { .. } => unreachable!(),
        })
        .collect();
    assert_eq!(
        results,
        vec![
            ("あ".repeat(STDERR_LIMIT_CHARS), true),
            (exact.clone(), false),
            ("あ".repeat(STDERR_LIMIT_CHARS), true),
        ]
    );
}

// --- 記録テンプレートと事実の値 ---

fn app_fields() -> AppFields {
    AppFields {
        record_id: "2026-10-31_ch04-04_01".into(),
        session_id: "20261031T130200_ch04-04".into(),
        lesson_id: "ch04-04".into(),
        kind: RecordKind::Lesson,
        title: "所有権のムーブ".into(),
        difficulty: None,
        primary_elements: vec!["ownership.move".into()],
        secondary_elements: vec!["fn.basic".into(), "string.basic".into()],
        started_at: "2026-10-31T13:02:00+09:00".into(),
        completed_at: "2026-10-31T13:25:00+09:00".into(),
        active_minutes: 18,
        run_count: 2,
        submit_count: 2,
        first_submit_passed: false,
        error_codes: vec!["E0382".into(), "E0599".into()],
        questions_asked: 1,
    }
}

const RECORD_TMPL: &str = include_str!(
    "../../../../documents/spec/learning-record-and-analysis/templates/record.md.tmpl"
);

const RECORD_PROMPT_TEXT: &str = include_str!("../../../../prompts/record.md");

/// テンプレートに埋めた事実の値は、frontmatter として読むと、アプリ管理フィールドと同じ値になる。
/// `title` に `"`・`:`・`\` が入っても同じ。本文の見出しには、タイトルがそのまま入る。
#[test]
fn filled_template_frontmatter_reads_back_as_the_app_fields() {
    let mut app = app_fields();
    app.title = "\"所有権\": ムーブ \\ #1".into();
    app.difficulty = Some(3);
    app.kind = RecordKind::Generated;
    let filled = fill_record_template(RECORD_TMPL, &app).unwrap();
    assert!(!filled.contains("{{"), "{filled}");

    let document = frontmatter::split(&filled).unwrap();
    let map = frontmatter::parse_yaml(document.frontmatter, document.frontmatter_line).unwrap();
    let fields = Fields::new(&map, &document);
    crate::records::check_schema_version(&fields).unwrap();
    assert_eq!(crate::records::parse_app_fields(&fields).unwrap(), app);
    assert!(
        document
            .body
            .contains("# \"所有権\": ムーブ \\ #1 学習記録"),
        "{}",
        document.body
    );
}

#[test]
fn facts_are_the_app_field_values() {
    let facts = render_facts(&app_fields());
    for line in [
        "record_id: \"2026-10-31_ch04-04_01\"",
        "title: \"所有権のムーブ\"",
        "difficulty: null",
        "primary_elements: [\"ownership.move\"]",
        "started_at: \"2026-10-31T13:02:00+09:00\"",
        "active_minutes: 18",
        "first_submit_passed: false",
        "error_codes: [\"E0382\", \"E0599\"]",
        "questions_asked: 1",
    ] {
        assert!(facts.contains(line), "{line} が無い: {facts}");
    }
}

// --- 既存の pattern ラベルと、要素の候補 ---

fn element(id: &str, related: &[&str], deprecated: bool) -> Element {
    Element {
        id: id.into(),
        chapter: "ch04".into(),
        name: format!("{id}の名前"),
        description: format!("{id}の説明"),
        related_errors: related.iter().map(|code| code.to_string()).collect(),
        deprecated,
    }
}

fn master() -> Vec<Element> {
    vec![
        element("ownership.move", &["E0382"], false),
        element("fn.basic", &[], false),
        element("string.basic", &["E0308"], false),
        element("borrow.shared", &["E0382", "E0502"], false),
        element("old.removed", &["E0382"], true),
    ]
}

fn stumble(element: &str, pattern: &str) -> Stumble {
    Stumble {
        element: element.into(),
        severity: Severity::Minor,
        pattern: pattern.into(),
        resolved: true,
    }
}

fn record_with(stumbles: Vec<Stumble>) -> Record {
    Record {
        app: app_fields(),
        ai: AiFields {
            outcome: Outcome::MinorStruggle,
            stumbles,
            smooth_elements: vec![],
        },
        body: "\n# 本文\n".into(),
    }
}

/// 既存の pattern ラベルは、このレッスンの主要素・副要素についてだけ、重複を除いて、出た順に集める。
#[test]
fn existing_patterns_are_collected_for_lesson_elements() {
    let records = vec![
        record_with(vec![
            stumble("ownership.move", "use_after_move"),
            stumble("borrow.shared", "shared_and_mut"),
        ]),
        record_with(vec![
            stumble("string.basic", "str_plus_str"),
            stumble("ownership.move", "move_in_loop"),
            stumble("ownership.move", "use_after_move"),
        ]),
    ];
    let lesson = ["ownership.move", "fn.basic", "string.basic"];
    let patterns = existing_patterns(&records, &lesson);
    assert_eq!(
        patterns,
        BTreeMap::from([
            (
                "ownership.move".to_string(),
                vec!["use_after_move".to_string(), "move_in_loop".to_string()]
            ),
            ("string.basic".to_string(), vec!["str_plus_str".to_string()]),
        ])
    );
    assert_eq!(
        render_existing_patterns(&patterns, &lesson, &master()),
        "- `ownership.move`（ownership.moveの名前）: `use_after_move`, `move_in_loop`\n\
         - `fn.basic`（fn.basicの名前）: なし\n\
         - `string.basic`（string.basicの名前）: `str_plus_str`"
    );
}

/// エラーコードごとに、`related_errors` にそのコードを持つ要素（廃止した要素を除く）を候補にする。
#[test]
fn error_candidates_come_from_related_errors() {
    let elements = master();
    let codes = vec!["E0382".to_string(), "E0599".to_string()];
    let candidates: Vec<(String, Vec<&str>)> = error_candidates(&codes, &elements)
        .into_iter()
        .map(|(code, found)| (code, found.iter().map(|e| e.id.as_str()).collect()))
        .collect();
    assert_eq!(
        candidates,
        vec![
            ("E0382".to_string(), vec!["ownership.move", "borrow.shared"]),
            ("E0599".to_string(), vec![]),
        ]
    );
    assert_eq!(
        render_error_candidates(&codes, &elements),
        "- E0382\n  - `ownership.move`（ownership.moveの名前）: ownership.moveの説明\n  \
         - `borrow.shared`（borrow.sharedの名前）: borrow.sharedの説明\n- E0599: 該当する要素なし"
    );
    assert_eq!(
        render_error_candidates(&[], &elements),
        "なし（試行ログにエラーコードが無い）"
    );
}

// --- 組み立てた入力 ---

fn lesson_info() -> LessonInfo {
    LessonInfo {
        language: Language::Rust,
        problem_md: "# 問題\n\nPROBLEM_MARKER を出力する。\n".into(),
        solution_files: files("fn main() { SOLUTION_MARKER(); }\n"),
        judge: ExerciseJudge::Stdout {
            cases: vec![crate::runner::judge::StdoutCase {
                name: "CASE_NAME_MARKER".into(),
                stdin: "STDIN_MARKER\n".into(),
                expected_stdout: "EXPECTED_MARKER\n".into(),
            }],
        },
    }
}

fn session_log() -> AttemptLog {
    log(vec![
        run(1, RunStatus::CompileError),
        chat("CHAT_QUESTION_MARKER"),
        submit(2, SubmitStatus::Passed),
    ])
}

/// 組み立てた入力に、テンプレート（事実の値を埋めたもの）、レッスン情報、既存の pattern ラベル、要素の候補、
/// 圧縮した試行ログ、事実の値がすべて入る。リポジトリの指示文とテンプレートを使う。
#[test]
fn input_contains_all_parts() {
    let records = vec![record_with(vec![stumble(
        "ownership.move",
        "PATTERN_MARKER",
    )])];
    let input = render_record_input(
        RECORD_PROMPT_TEXT,
        RECORD_TMPL,
        &lesson_info(),
        &master(),
        &records,
        &session_log(),
        &app_fields(),
    )
    .unwrap();

    let filled = fill_record_template(RECORD_TMPL, &app_fields()).unwrap();
    let compressed = fenced(
        "json",
        &serde_json::to_string_pretty(&compress_attempt_log(&session_log())).unwrap(),
    );
    for part in [
        // テンプレート（事実の値を埋めたもの）
        filled.as_str(),
        // レッスン情報
        "## タイトル\n\n所有権のムーブ",
        "## 言語\n\nRust",
        "## 主要素\n\n- `ownership.move`（ownership.moveの名前）: ownership.moveの説明",
        "- `string.basic`（string.basicの名前）: string.basicの説明",
        "PROBLEM_MARKER",
        "### src/main.rs\n\n```rust\nfn main() { SOLUTION_MARKER(); }\n```",
        "### CASE_NAME_MARKER",
        "STDIN_MARKER",
        "EXPECTED_MARKER",
        // 既存の pattern ラベル
        "- `ownership.move`（ownership.moveの名前）: `PATTERN_MARKER`",
        // 要素の候補
        "- E0382\n  - `ownership.move`",
        "- E0599: 該当する要素なし",
        // 事実の値
        "```yaml\nrecord_id: \"2026-10-31_ch04-04_01\"",
        "active_minutes: 18",
        // 圧縮した試行ログ
        compressed.as_str(),
        "CHAT_QUESTION_MARKER",
    ] {
        assert!(input.contains(part), "入力に次のものが無い:\n{part}");
    }
    // 指示文の `{{name}}` は、すべて置き換わっている。
    for name in [
        "record_template",
        "lesson_info",
        "existing_patterns",
        "error_candidates",
        "facts",
        "attempt_log",
    ] {
        assert!(!input.contains(&format!("{{{{{name}}}}}")), "{name}");
    }
    assert!(!input.contains("{{"));
}

/// test 方式のレッスンでは、隠しテストとテスト関数の表示名を渡す。
#[test]
fn test_mode_lesson_info_has_hidden_tests() {
    let lesson = LessonInfo {
        judge: ExerciseJudge::Test {
            target: "src/lib.rs".into(),
            judge_tests: "#[test]\nfn adds() { JUDGE_MARKER(); }\n".into(),
            case_labels: BTreeMap::from([("adds".to_string(), "足し算".to_string())]),
            min_learner_tests: None,
        },
        ..lesson_info()
    };
    let text = render_lesson_info(&lesson, &app_fields(), &master());
    assert!(
        text.contains("隠しテストを `src/lib.rs` に組み込み"),
        "{text}"
    );
    assert!(
        text.contains("```rust\n#[test]\nfn adds() { JUDGE_MARKER(); }\n```"),
        "{text}"
    );
    assert!(text.contains("- `adds`: 足し算"), "{text}");
}

/// C のレッスンでは、言語を C と渡し、要素・pattern ラベル・要素の候補を「なし」にする。模範解答は C のコードとして渡す。
#[test]
fn a_c_lesson_is_given_with_its_language_and_no_elements() {
    let lesson = LessonInfo {
        language: Language::C,
        solution_files: BTreeMap::from([(
            "main.c".to_string(),
            "int main(void) { return 0; }\n".to_string(),
        )]),
        ..lesson_info()
    };
    let app = AppFields {
        primary_elements: Vec::new(),
        secondary_elements: Vec::new(),
        error_codes: Vec::new(),
        ..app_fields()
    };
    let input = render_record_input(
        RECORD_PROMPT_TEXT,
        RECORD_TMPL,
        &lesson,
        &master(),
        &[record_with(vec![stumble(
            "ownership.move",
            "PATTERN_MARKER",
        )])],
        &session_log(),
        &app,
    )
    .unwrap();
    for part in [
        "# C のレッスン（「言語」が C）",
        "## 言語\n\nC\n",
        "## 主要素\n\nなし",
        "## 副要素\n\nなし",
        "### main.c\n\n```c\nint main(void) { return 0; }\n```",
        "# 要素ごとの既存の pattern ラベル\n\nなし",
        "# エラーコードから推定した要素の候補\n\nなし",
    ] {
        assert!(input.contains(part), "入力に次のものが無い:\n{part}");
    }
    assert!(!input.contains("PATTERN_MARKER"));
}

// --- ファイルから読んで組み立てる ---

fn write(path: &std::path::Path, text: &str) {
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, text).unwrap();
}

/// 教材 `content_root` に、`lessons` のレッスンを持つ章 1 つの `chapters.json` と、要素マスタ（[`master`]）を書く。
fn write_content(content_root: &std::path::Path, lessons: &[&str]) {
    write(
        &content_root.join("chapters.json"),
        &json!([{ "id": "ch04", "title": "所有権", "description": "説明", "lessons": lessons }])
            .to_string(),
    );
    let elements: Vec<serde_json::Value> = master()
        .iter()
        .map(|element| {
            json!({
                "id": element.id, "chapter": element.chapter, "name": element.name,
                "description": element.description, "related_errors": element.related_errors,
                "deprecated": element.deprecated,
            })
        })
        .collect();
    write(
        &content_root.join("elements.json"),
        &serde_json::to_string(&elements).unwrap(),
    );
}

/// 教材・指示文・テンプレート・`records/` を読んで組み立てる。指示文とテンプレートは、ビルドスクリプトが写した
/// もの（同梱するもの）を使う。
#[test]
fn build_reads_content_prompt_template_and_records() {
    let temp = tempfile::tempdir().unwrap();
    let content_root = temp.path().join("content");
    write_content(&content_root, &["ch04-04"]);
    let lesson_dir = content_root.join("lessons/ch04-04");
    write(
        &lesson_dir.join("lesson.json"),
        &json!({
            "id": "ch04-04", "chapter": "ch04", "kind": "lesson", "title": "所有権のムーブ",
            "primary_elements": ["ownership.move"], "secondary_elements": ["fn.basic", "string.basic"],
            "exercise": { "judge": { "mode": "stdout" } }
        })
        .to_string(),
    );
    write(&lesson_dir.join("exercise/problem.md"), "PROBLEM_MARKER\n");
    write(&lesson_dir.join("exercise/explanation.md"), "解説\n");
    write(
        &lesson_dir.join("exercise/solution/src/main.rs"),
        "fn main() { SOLUTION_MARKER(); }\n",
    );
    write(
        &lesson_dir.join("exercise/cases.json"),
        &json!([{ "name": "CASE_NAME_MARKER", "stdin": "", "expected_stdout": "x\n" }]).to_string(),
    );

    let data_dir = AppDataDir::new(temp.path().join("data"));
    let mut existing = record_with(vec![stumble("ownership.move", "PATTERN_MARKER")]);
    existing.app.record_id = "2026-10-30_ch04-04_01".into();
    write_record(&data_dir, &existing).unwrap();
    // 解析できない記録は、無視する。
    write(&temp.path().join("data/records/broken.md"), "壊れた記録");

    let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let input = build_record_input(
        &ContentDir::new(&content_root),
        &PromptDir::new(manifest.join("gen/bundled/prompts")),
        &TemplateDir::new(manifest.join("gen/bundled/templates")),
        &data_dir,
        &session_log(),
        &app_fields(),
    )
    .unwrap();
    for part in [
        "あなたは Rust 学習アプリ「Progrust」の学習記録係です。",
        "record_id: \"2026-10-31_ch04-04_01\"",
        "PROBLEM_MARKER",
        "SOLUTION_MARKER",
        "CASE_NAME_MARKER",
        "`PATTERN_MARKER`",
        "- `ownership.move`（ownership.moveの名前）: ownership.moveの説明",
        // elements.json の related_errors から、エラーコードの候補が出る。
        "- E0382\n  - `ownership.move`（ownership.moveの名前）: ownership.moveの説明\n  \
         - `borrow.shared`",
        "CHAT_QUESTION_MARKER",
    ] {
        assert!(input.contains(part), "入力に {part} が無い");
    }
}

/// 生成問題 `generation_id` を、学習者データ `data_root` に `status` で書く。問題文・模範解答・隠しテストには、
/// 確かめるための印を入れる。
fn write_generated(data_root: &std::path::Path, generation_id: &str, status: &str) {
    let dir = data_root.join(format!("generated/{generation_id}"));
    write(
        &dir.join("meta.json"),
        &json!({
            "schema_version": 1,
            "generation_id": generation_id,
            "status": status,
            "settings": { "focus_weak": false, "elements": ["ownership.move"], "difficulty": 4, "message": "" },
            "created_at": "2026-10-31T14:00:00+09:00",
            "ready_at": "2026-10-31T14:02:00+09:00",
            "title": "生成した問題",
            "summary": "概要",
            "error": null,
            "completion_count": 1,
            "last_completed_at": "2026-10-31T15:00:00+09:00",
            "last_passed_session_id": format!("20261031T143000_gen-{generation_id}"),
        })
        .to_string(),
    );
    write(
        &dir.join("lesson.json"),
        &json!({
            "id": format!("gen-{generation_id}"), "kind": "generated", "title": "生成した問題",
            "summary": "概要", "primary_elements": ["ownership.move"], "secondary_elements": ["fn.basic"],
            "exercise": {
                "layout": "bin", "judge": { "mode": "test", "target": "src/main.rs" },
                "dependencies": [], "readonly_files": [],
                "case_labels": { "keeps_owner": "GENERATED_CASE_LABEL_MARKER" }
            }
        })
        .to_string(),
    );
    write(
        &dir.join("exercise/problem.md"),
        "GENERATED_PROBLEM_MARKER\n",
    );
    write(&dir.join("exercise/explanation.md"), "解説\n");
    write(
        &dir.join("exercise/solution/src/main.rs"),
        "fn main() { GENERATED_SOLUTION_MARKER(); }\n",
    );
    write(
        &dir.join("exercise/judge_tests.rs"),
        "#[test]\nfn keeps_owner() { GENERATED_JUDGE_MARKER(); }\n",
    );
}

/// 生成問題の試行ログ（`kind: generated`、難易度 4）と、そのアプリ管理フィールド。
fn generated_session(generation_id: &str) -> (AttemptLog, AppFields) {
    let lesson_id = format!("gen-{generation_id}");
    let mut log = session_log();
    log.session_id = format!("20261031T143000_{lesson_id}");
    log.lesson_id = lesson_id.clone();
    log.kind = SessionKind::Generated;
    log.difficulty = Some(4);
    let mut app = app_fields();
    app.record_id = format!("2026-10-31_{lesson_id}_01");
    app.session_id = log.session_id.clone();
    app.lesson_id = lesson_id;
    app.kind = RecordKind::Generated;
    app.title = "生成した問題".into();
    app.difficulty = Some(4);
    app.secondary_elements = vec!["fn.basic".into()];
    (log, app)
}

/// 生成問題の試行ログでは、問題文・模範解答・テストケース（隠しテストと表示名）を、教材ではなく学習者データの
/// `generated/{generation_id}/` から読む。要素の説明は、教材の要素マスタから読む。`kind` は `generated`、`difficulty`
/// は試行ログの難易度になる。
#[test]
fn build_reads_a_generated_problem_from_the_learner_data() {
    let temp = tempfile::tempdir().unwrap();
    let content_root = temp.path().join("content");
    write_content(&content_root, &[]);
    let data_root = temp.path().join("data");
    write_generated(&data_root, "20261031T140000", "ready");
    let (log, app) = generated_session("20261031T140000");

    let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    let input = build_record_input(
        &ContentDir::new(&content_root),
        &PromptDir::new(manifest.join("gen/bundled/prompts")),
        &TemplateDir::new(manifest.join("gen/bundled/templates")),
        &AppDataDir::new(&data_root),
        &log,
        &app,
    )
    .unwrap();
    for part in [
        "GENERATED_PROBLEM_MARKER",
        "GENERATED_SOLUTION_MARKER",
        "GENERATED_JUDGE_MARKER",
        "- `keeps_owner`: GENERATED_CASE_LABEL_MARKER",
        "- `ownership.move`（ownership.moveの名前）: ownership.moveの説明",
        "kind: \"generated\"",
        "difficulty: 4",
        "record_id: \"2026-10-31_gen-20261031T140000_01\"",
    ] {
        assert!(input.contains(part), "入力に {part} が無い: {input}");
    }
}

/// 生成問題が無い（削除した）とき、開けない（`ready` でない）とき、`meta.json` が読み込めないときは、入力を作れず、
/// レッスンが無いエラーになる。
#[test]
fn build_fails_for_a_generated_problem_that_cannot_be_read() {
    let temp = tempfile::tempdir().unwrap();
    write_content(&temp.path().join("content"), &[]);
    let data_root = temp.path().join("data");
    write_generated(&data_root, "20261031T140001", "failed");
    write_generated(&data_root, "20261031T140002", "ready");
    write(
        &data_root.join("generated/20261031T140002/meta.json"),
        "壊れた JSON",
    );
    let manifest = std::path::Path::new(env!("CARGO_MANIFEST_DIR"));
    for generation_id in ["20261031T140000", "20261031T140001", "20261031T140002"] {
        let (log, app) = generated_session(generation_id);
        let result = build_record_input(
            &ContentDir::new(temp.path().join("content")),
            &PromptDir::new(manifest.join("gen/bundled/prompts")),
            &TemplateDir::new(manifest.join("gen/bundled/templates")),
            &AppDataDir::new(&data_root),
            &log,
            &app,
        );
        assert!(
            matches!(
                result,
                Err(RecordInputError::Content(
                    ContentError::LessonNotFound { .. }
                ))
            ),
            "{generation_id}: {result:?}"
        );
    }
}
