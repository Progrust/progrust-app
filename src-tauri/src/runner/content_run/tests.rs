//! 教材のコードを動かすプログラムの部品のテスト。引数、コードブロックの読み取り、結果の書き方、ロックを確かめる。
//! 実物の `cargo`・`clang` で動かすテストは `tests/content_run_cli.rs` にある。

use std::sync::mpsc;
use std::time::Duration;

use super::*;

fn args(list: &[&str]) -> Vec<OsString> {
    list.iter().map(OsString::from).collect()
}

#[test]
fn parses_a_file_with_its_language() {
    let parsed = parse_args(args(&[
        "--lang", "c", "--file", "a/main.c", "--stdin", "1 2\n",
    ]))
    .unwrap();
    assert_eq!(parsed.lang, Some(Language::C));
    assert_eq!(parsed.source, SourceSpec::File(PathBuf::from("a/main.c")));
    assert_eq!(parsed.stdin, StdinSpec::Text("1 2\n".into()));
    // 作業領域は、教材チェックツールの判定（content-check/）と分けた、target/ の下のディレクトリ。
    assert_eq!(
        parsed.workspace,
        Path::new(env!("CARGO_MANIFEST_DIR")).join("target/content-run")
    );
    assert_eq!(
        parsed.content,
        Path::new(env!("CARGO_MANIFEST_DIR")).join("../content")
    );
}

#[test]
fn parses_a_code_block_and_the_optional_paths() {
    let parsed = parse_args(args(&[
        "--lesson",
        "c01-01",
        "--block",
        "main",
        "--stdin-file",
        "in.txt",
        "--workspace",
        "/w",
        "--content",
        "/c",
    ]))
    .unwrap();
    assert_eq!(parsed.lang, None);
    assert_eq!(
        parsed.source,
        SourceSpec::Block {
            lesson: "c01-01".into(),
            block: "main".into()
        }
    );
    assert_eq!(parsed.stdin, StdinSpec::File(PathBuf::from("in.txt")));
    assert_eq!(parsed.workspace, Path::new("/w"));
    assert_eq!(parsed.content, Path::new("/c"));
    // --stdin も --stdin-file も無いときは、何も渡さない。
    let parsed = parse_args(args(&["--lang", "rust", "--file", "m.rs"])).unwrap();
    assert_eq!(parsed.stdin, StdinSpec::None);
}

#[test]
fn rejects_wrong_arguments() {
    for list in [
        &[][..],
        &["--file", "m.rs"],
        &["--lang", "go", "--file", "m.go"],
        &[
            "--lang", "rust", "--file", "m.rs", "--lesson", "l", "--block", "b",
        ],
        &["--lesson", "l"],
        &["--block", "b"],
        &[
            "--lang",
            "rust",
            "--file",
            "m.rs",
            "--stdin",
            "a",
            "--stdin-file",
            "f",
        ],
        &["--lang", "rust", "--file", "m.rs", "--file", "n.rs"],
        &["--lang", "rust", "--file"],
        &["--lang", "rust", "--file", "m.rs", "--verbose", "x"],
    ] {
        assert!(parse_args(args(list)).is_err(), "{list:?}");
    }
}

fn write(path: &Path, content: &str) {
    std::fs::create_dir_all(path.parent().unwrap()).unwrap();
    std::fs::write(path, content).unwrap();
}

/// 教材のディレクトリを作り、レッスン `l1` の台本に、いろいろなコードブロックを置く。
fn content_with_blocks() -> tempfile::TempDir {
    let temp = tempfile::tempdir().unwrap();
    write(
        &temp.path().join("lessons/l1/video/script.json"),
        r#"{
          "code_blocks": [
            { "id": "rs", "label": "src/main.rs", "language": "rust", "code": "fn main() {\n    println!(\"hi\");\n}" },
            { "id": "c", "language": "c", "start_line": 1, "code": "int main(void) {\n    return 0;\n}\n" },
            { "id": "out", "language": "text", "code": "hi" },
            { "id": "diff", "language": "rust", "diff": true, "code": " fn main() {\n+    f();\n }" },
            { "id": "part", "language": "c", "start_line": 5, "code": "    return 0;" }
          ],
          "scenes": [],
          "sentences": []
        }"#,
    );
    temp
}

#[test]
fn reads_rust_and_c_blocks_and_adds_the_last_newline() {
    let content = content_with_blocks();
    let rust = read_code_block(content.path(), "l1", "rs", None).unwrap();
    assert_eq!(rust.language, Language::Rust);
    // 台本の code は末尾に改行が無いので、ファイルに置くときに足す（rustfmt の差分にしないため）。
    assert_eq!(rust.code, "fn main() {\n    println!(\"hi\");\n}\n");
    assert!(
        rust.label.contains("レッスン l1 のコードブロック rs"),
        "{}",
        rust.label
    );

    let c = read_code_block(content.path(), "l1", "c", Some(Language::C)).unwrap();
    assert_eq!(c.language, Language::C);
    // 改行で終わっているものは、そのまま。
    assert_eq!(c.code, "int main(void) {\n    return 0;\n}\n");
}

#[test]
fn rejects_blocks_that_cannot_run_as_they_are() {
    let content = content_with_blocks();
    let message = |block: &str, lang: Option<Language>| match read_code_block(
        content.path(),
        "l1",
        block,
        lang,
    )
    .unwrap_err()
    {
        ContentRunError::Input(message) => message,
        ContentRunError::Tool(message) => panic!("引数の誤りにならない: {message}"),
    };
    // rust・c 以外のブロック。
    assert!(message("out", None).contains("text"));
    // Diff のブロックと、ファイルの途中から載せたブロックは、全体のソースを --file で動かすよう伝える。
    for block in ["diff", "part"] {
        assert!(message(block, None).contains("--file"), "{block}");
    }
    // --lang とブロックの language が違う。
    assert!(message("rs", Some(Language::C)).contains("--lang"));
    // 台本に無いブロック。
    assert!(message("none", None).contains("none"));
}

#[test]
fn rejects_missing_scripts_and_odd_lesson_ids() {
    let content = content_with_blocks();
    for lesson in ["l2", "", "..", "l1/../l1", "."] {
        assert!(
            matches!(
                read_code_block(content.path(), lesson, "rs", None),
                Err(ContentRunError::Input(_))
            ),
            "{lesson:?}"
        );
    }
}

#[test]
fn source_files_that_cannot_be_read_are_input_errors() {
    let temp = tempfile::tempdir().unwrap();
    let parsed = ContentRunArgs {
        lang: Some(Language::Rust),
        source: SourceSpec::File(temp.path().join("none.rs")),
        stdin: StdinSpec::None,
        workspace: temp.path().join("w"),
        content: temp.path().to_path_buf(),
    };
    assert!(matches!(prepare(&parsed), Err(ContentRunError::Input(_))));

    write(&temp.path().join("main.rs"), "fn main() {}\n");
    let parsed = ContentRunArgs {
        source: SourceSpec::File(temp.path().join("main.rs")),
        stdin: StdinSpec::File(temp.path().join("none.txt")),
        ..parsed
    };
    assert!(matches!(prepare(&parsed), Err(ContentRunError::Input(_))));

    write(&temp.path().join("in.txt"), "3\n");
    let parsed = ContentRunArgs {
        stdin: StdinSpec::File(temp.path().join("in.txt")),
        ..parsed
    };
    let options = prepare(&parsed).unwrap();
    assert_eq!(options.stdin.as_deref(), Some("3\n"));
    assert_eq!(options.source.code, "fn main() {}\n");
    assert_eq!(options.workspace.root(), temp.path().join("w"));
}

/// 誤りの種類の日本語の名前は、仕様（c-submit.md「誤りの種類」）の表と同じ。
#[test]
fn memory_error_kind_names_follow_the_spec_table() {
    let spec = std::fs::read_to_string(concat!(
        env!("CARGO_MANIFEST_DIR"),
        "/../documents/spec/exercise-runner/c-submit.md"
    ))
    .unwrap();
    let table: Vec<(String, String)> = spec
        .split("**誤りの種類**")
        .nth(1)
        .unwrap()
        .lines()
        .filter_map(|line| {
            let cells: Vec<&str> = line.split('|').map(str::trim).collect();
            let kind = cells.get(1)?.strip_prefix('`')?.strip_suffix('`')?;
            Some((kind.to_string(), cells.get(2)?.to_string()))
        })
        // 見出しの行（`kind` と「日本語の名前」）を除く。
        .filter(|(kind, _)| kind != "kind")
        .collect();
    let kinds = [
        MemoryErrorKind::UseAfterFree,
        MemoryErrorKind::DoubleFree,
        MemoryErrorKind::OutOfBounds,
        MemoryErrorKind::UseAfterReturn,
        MemoryErrorKind::InvalidFree,
        MemoryErrorKind::InvalidAccess,
        MemoryErrorKind::UndefinedBehavior,
        MemoryErrorKind::StackOverflow,
        MemoryErrorKind::Leak,
        MemoryErrorKind::Other,
    ];
    let ours: Vec<(String, String)> = kinds
        .iter()
        .map(|kind| {
            (
                kind.as_str().to_string(),
                memory_error_kind_name(*kind).to_string(),
            )
        })
        .collect();
    assert_eq!(ours, table);
}

#[test]
fn memory_error_headings_are_the_name_and_the_location() {
    let error = |location: Option<&str>| MemoryError {
        kind: MemoryErrorKind::UseAfterFree,
        location: location.map(str::to_string),
        report: String::new(),
    };
    assert_eq!(
        memory_error_heading(&error(Some("main.c:10"))),
        "解放後の使用（main.c:10）"
    );
    assert_eq!(memory_error_heading(&error(None)), "解放後の使用");
}

#[test]
fn blocks_show_empty_text_and_a_missing_last_newline() {
    let mut report = String::new();
    text_block(&mut report, "標準出力", "");
    text_block(&mut report, "標準出力", "a\n");
    text_block(&mut report, "標準出力", "b");
    note_block(&mut report, "知らせ", "c");
    assert_eq!(
        report,
        "--- 標準出力 ---\n（なし）\n--- 標準出力 ---\na\n--- 標準出力 ---\nb\n（末尾に改行なし）\n\
         --- 知らせ ---\nc\n"
    );
}

#[test]
fn case_reports_show_what_the_app_shows() {
    let report_of = |status, detail| {
        let mut report = String::new();
        case_report(
            &mut report,
            &CaseResult {
                name: PROBE_CASE_NAME.into(),
                status,
                detail,
            },
        );
        report
    };
    let out_of_bounds = report_of(
        CaseStatus::MemoryError,
        Some(CaseDetail::Memory(MemoryError {
            kind: MemoryErrorKind::OutOfBounds,
            location: Some("main.c:7".into()),
            report: "==1==ERROR: AddressSanitizer: heap-buffer-overflow".into(),
        })),
    );
    assert!(
        out_of_bounds.contains("結果の状態: memory_error\n"),
        "{out_of_bounds}"
    );
    assert!(out_of_bounds.contains("アプリの見出し: 範囲外アクセス（main.c:7）\n"));
    assert!(out_of_bounds.contains("kind: out_of_bounds\nlocation: main.c:7\n"));
    assert!(out_of_bounds.contains("メモリリークの検査はしていない"));
    assert!(
        out_of_bounds
            .ends_with("--- report ---\n==1==ERROR: AddressSanitizer: heap-buffer-overflow\n")
    );

    let leak = report_of(
        CaseStatus::MemoryError,
        Some(CaseDetail::Memory(MemoryError {
            kind: MemoryErrorKind::Leak,
            location: None,
            report: "解放されていない領域が 1 件あります（合計 16 バイト）。".into(),
        })),
    );
    assert!(leak.contains("アプリの見出し: メモリリーク\n"), "{leak}");
    assert!(leak.contains("location: null\n"));
    assert!(!leak.contains("メモリリークの検査はしていない"));

    let fail = report_of(
        CaseStatus::Fail,
        Some(CaseDetail::Output {
            input: String::new(),
            expected: "1\n".into(),
            actual: "2\n".into(),
        }),
    );
    assert!(fail.contains("結果の状態: fail\n"), "{fail}");
    assert!(fail.contains("--- 期待する出力（2 の標準出力） ---\n1\n"));
    assert!(fail.contains("--- 検査つきの実行の標準出力 ---\n2\n"));

    let pass = report_of(CaseStatus::Pass, None);
    assert!(pass.starts_with("結果の状態: pass\n"), "{pass}");
}

/// C のコードで `clang` が見つからないときは、動かさずに失敗する（macOS でないときは、macOS でないことで失敗する）。
#[test]
fn c_code_fails_without_clang() {
    let temp = tempfile::tempdir().unwrap();
    let options = ContentRunOptions {
        source: Source {
            language: Language::C,
            code: "int main(void) { return 0; }\n".into(),
            label: "main.c".into(),
        },
        stdin: None,
        workspace: WorkspaceDir::new(temp.path().join("w")),
        runner: RunnerDir::new(REPOSITORY_RUNNER),
        cargo: temp.path().join("no-cargo"),
        clang: ClangSearch::nowhere(),
    };
    let error = run(&options).unwrap_err();
    assert!(matches!(error, ContentRunError::Tool(_)), "{error:?}");
    let expected = if cfg!(target_os = "macos") {
        "clang"
    } else {
        "macOS"
    };
    assert!(error.message().contains(expected), "{error:?}");
    assert!(!temp.path().join("w/c-project").exists());
}

/// ほかが作業領域のロックを持っている間は、外れるまで待つ。
#[test]
fn the_workspace_lock_waits_for_the_other_holder() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("w");
    let held = lock_workspace(&root).unwrap();
    assert!(root.join(LOCK_FILE).is_file());
    let (sender, receiver) = mpsc::channel();
    let waiter = {
        let root = root.clone();
        std::thread::spawn(move || {
            let lock = lock_workspace(&root);
            sender.send(()).unwrap();
            lock.map(drop)
        })
    };
    assert!(receiver.recv_timeout(Duration::from_millis(300)).is_err());
    drop(held);
    receiver.recv_timeout(Duration::from_secs(10)).unwrap();
    waiter.join().unwrap().unwrap();
}

/// ロックのファイルの名前が違えば、同じ作業領域でも待たない。同じ名前なら、外れるまで待つ。
#[test]
fn workspace_locks_with_other_file_names_do_not_wait() {
    let temp = tempfile::tempdir().unwrap();
    let root = temp.path().join("w");
    let held = lock_workspace_file(&root, "a.lock", "a").unwrap();
    let other = lock_workspace_file(&root, "b.lock", "b").unwrap();
    assert!(root.join("a.lock").is_file() && root.join("b.lock").is_file());
    let (sender, receiver) = mpsc::channel();
    let waiter = {
        let root = root.clone();
        std::thread::spawn(move || {
            let lock = lock_workspace_file(&root, "a.lock", "a");
            sender.send(()).unwrap();
            lock.map(drop)
        })
    };
    assert!(receiver.recv_timeout(Duration::from_millis(300)).is_err());
    drop(held);
    receiver.recv_timeout(Duration::from_secs(10)).unwrap();
    waiter.join().unwrap().unwrap();
    drop(other);
}
