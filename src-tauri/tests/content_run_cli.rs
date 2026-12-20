//! 教材のコードをアプリと同じ方法でビルド・実行するプログラム（`src/bin/progrust-run.rs`。
//! spec/content-guidelines/run-tool.md、ADR 0353）を、実物の `cargo` で動かして確かめる。テストごとに、一時ディレクトリに
//! ソースと作業領域を作る。C のコードのテストは、実物の `clang` を使うので、macOS のときだけ実行する
//! （spec/non-functional/testing.md）。

use std::fs;
use std::path::Path;
use std::process::{Command, Output};

/// `args` でプログラムを動かす。作業領域は `workspace` にし、`cargo` はこのテストを動かしている `cargo` にする。
fn content_run(args: &[&str], workspace: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_progrust-run"))
        .args(args)
        .arg("--workspace")
        .arg(workspace)
        .env("CARGO", env!("CARGO"))
        .output()
        .unwrap()
}

fn stdout(output: &Output) -> String {
    String::from_utf8(output.stdout.clone()).unwrap()
}

fn stderr(output: &Output) -> String {
    String::from_utf8(output.stderr.clone()).unwrap()
}

/// `name` のファイルに `content` を書き、そのパスを返す。
fn source(dir: &Path, name: &str, content: &str) -> String {
    let path = dir.join(name);
    fs::write(&path, content).unwrap();
    path.to_str().unwrap().to_string()
}

/// コンパイルエラーのコードでも、結果を書いて 0 で終わる。ビルドの出力は、アプリと同じパッケージ名・パスで、
/// ANSI エスケープを含まない。実行と Clippy はしない。
#[test]
fn rust_compile_errors_are_reported_like_the_app() {
    let temp = tempfile::tempdir().unwrap();
    let file = source(
        temp.path(),
        "moved.rs",
        "fn main() {\n    let s1 = String::from(\"hi\");\n    let s2 = s1;\n    println!(\"{s1} {s2}\");\n}\n",
    );
    let output = content_run(
        &["--lang", "rust", "--file", &file],
        &temp.path().join("workspace"),
    );
    let report = stdout(&output);
    assert!(output.status.success(), "{}", stderr(&output));
    assert!(
        report.contains("error[E0382]: borrow of moved value: `s1`\n --> src/main.rs:4:16\n"),
        "{report}"
    );
    assert!(
        report.contains("could not compile `progrust_exercise`"),
        "{report}"
    );
    assert!(!report.contains('\u{1b}'), "{report}");
    assert!(
        report.contains("ビルドに失敗したので、実行していない"),
        "{report}"
    );
    assert!(report.contains("## 3. rustfmt --check"), "{report}");
    assert!(report.contains("結果: 差分なし"), "{report}");
    assert!(
        report.contains("ビルドに失敗したので、Clippy は動かしていない。"),
        "{report}"
    );
    // アプリと同じ作業領域の構成（project/ と、依存の無い演習のビルド先 target-std/）を使う。
    let workspace = temp.path().join("workspace");
    assert!(workspace.join("project/src/main.rs").is_file());
    assert!(workspace.join("target-std").is_dir());
}

/// panic するコードは、標準出力・panic のメッセージ・終了コード 101 を出す。rustfmt の差分と Clippy の警告も出す。
#[test]
fn rust_panics_format_differences_and_clippy_warnings_are_reported() {
    let temp = tempfile::tempdir().unwrap();
    let file = source(
        temp.path(),
        "panic.rs",
        "use std::io::Read;\n\nfn main(){\n    let mut input = String::new();\n    \
         std::io::stdin().read_to_string(&mut input).unwrap();\n    let v = vec![input.trim().len()];\n    \
         println!(\"len = {}\", v.len());\n    println!(\"{}\", v[3]);\n}\n",
    );
    let output = content_run(
        &["--lang", "rust", "--file", &file, "--stdin", "abc\n"],
        &temp.path().join("workspace"),
    );
    let report = stdout(&output);
    assert!(output.status.success(), "{}", stderr(&output));
    assert!(
        report.contains("標準入力: 4 バイトを書いてから閉じた"),
        "{report}"
    );
    assert!(
        report.contains("結果の状態: runtime_error\n終了コード: 101\n"),
        "{report}"
    );
    assert!(report.contains("--- 標準出力 ---\nlen = 1\n"), "{report}");
    // アプリと同じく RUST_BACKTRACE=0 で動かす。
    assert!(report.contains("panicked at src/main.rs:8:21:\nindex out of bounds: the len is 1 but the index is 3\nnote: run with `RUST_BACKTRACE=1`"), "{report}");
    assert!(report.contains("結果: 差分あり"), "{report}");
    assert!(report.contains("+fn main() {"), "{report}");
    assert!(report.contains("結果: 警告あり"), "{report}");
    assert!(report.contains("clippy::useless_vec"), "{report}");
}

/// 正しいコードは、Clippy の警告なし・rustfmt の差分なしと出す。コードブロックを --lesson・--block で指定できる。
#[test]
fn rust_code_blocks_run_from_the_script() {
    let temp = tempfile::tempdir().unwrap();
    let content = temp.path().join("content");
    let script = content.join("lessons/ch01-01/video/script.json");
    fs::create_dir_all(script.parent().unwrap()).unwrap();
    fs::write(
        &script,
        r#"{ "code_blocks": [
              { "id": "main", "label": "src/main.rs", "language": "rust",
                "code": "fn main() {\n    println!(\"hi\");\n}" },
              { "id": "part", "language": "rust", "start_line": 2, "code": "    println!(\"hi\");" }
           ], "scenes": [], "sentences": [] }"#,
    )
    .unwrap();
    let content = content.to_str().unwrap();
    let workspace = temp.path().join("workspace");
    let output = content_run(
        &[
            "--lesson",
            "ch01-01",
            "--block",
            "main",
            "--content",
            content,
        ],
        &workspace,
    );
    let report = stdout(&output);
    assert!(output.status.success(), "{}", stderr(&output));
    assert!(report.contains("言語: Rust\n"), "{report}");
    assert!(
        report.contains("結果の状態: success\n終了コード: 0\n"),
        "{report}"
    );
    assert!(report.contains("--- 標準出力 ---\nhi\n"), "{report}");
    assert!(report.contains("結果: 差分なし"), "{report}");
    assert!(report.contains("結果: 警告なし"), "{report}");

    // ファイルの途中だけを載せたブロックは、引数の誤り（2）にして、--file で動かすよう伝える。
    let output = content_run(
        &[
            "--lesson",
            "ch01-01",
            "--block",
            "part",
            "--content",
            content,
        ],
        &workspace,
    );
    assert_eq!(output.status.code(), Some(2));
    assert!(stderr(&output).contains("--file"), "{}", stderr(&output));
    assert!(output.stdout.is_empty());
}

/// 道具の誤りは 0 以外で終わる。引数・ファイルの誤りは 2、動かせないとき（cargo が無いなど）は 1。
#[test]
fn tool_errors_exit_with_non_zero_codes() {
    let temp = tempfile::tempdir().unwrap();
    let workspace = temp.path().join("workspace");
    let missing = temp.path().join("none.rs");
    for args in [
        vec!["--lang", "rust"],
        vec!["--file", "x.rs"],
        vec!["--lang", "rust", "--file", missing.to_str().unwrap()],
    ] {
        let output = content_run(&args, &workspace);
        assert_eq!(output.status.code(), Some(2), "{args:?}");
        assert!(output.stdout.is_empty(), "{args:?}");
    }

    let file = source(temp.path(), "main.rs", "fn main() {}\n");
    let output = Command::new(env!("CARGO_BIN_EXE_progrust-run"))
        .args(["--lang", "rust", "--file", &file, "--workspace"])
        .arg(&workspace)
        .env("CARGO", temp.path().join("no-cargo"))
        .output()
        .unwrap();
    assert_eq!(output.status.code(), Some(1));
    assert!(
        stderr(&output).contains("cargo を起動できません"),
        "{}",
        stderr(&output)
    );
    assert!(output.stdout.is_empty());
}

/// rustfmt か Clippy が入っていないときは、コードの結果と取り違えずに、動かせなかったこと（1）にする。
/// 偽の `cargo`（`fmt` か `clippy` だけが、rustup の代理と同じく終了コード 1 で失敗し、ほかは本物に渡す sh）で確かめる。
#[test]
fn missing_rustfmt_or_clippy_is_a_tool_error() {
    use std::os::unix::fs::PermissionsExt;

    for (subcommand, component) in [("fmt", "rustfmt"), ("clippy", "clippy")] {
        let temp = tempfile::tempdir().unwrap();
        let fake = temp.path().join("cargo");
        fs::write(
            &fake,
            format!(
                "#!/bin/sh\nif [ \"$1\" = {subcommand} ]; then\n  \
                 echo \"error: 'cargo-{subcommand}' is not installed for the toolchain\" >&2\n  exit 1\nfi\n\
                 exec '{}' \"$@\"\n",
                env!("CARGO")
            ),
        )
        .unwrap();
        fs::set_permissions(&fake, fs::Permissions::from_mode(0o755)).unwrap();
        let file = source(temp.path(), "main.rs", "fn main() {}\n");
        let output = Command::new(env!("CARGO_BIN_EXE_progrust-run"))
            .args(["--lang", "rust", "--file", &file, "--workspace"])
            .arg(temp.path().join("workspace"))
            .env("CARGO", &fake)
            .output()
            .unwrap();
        assert_eq!(output.status.code(), Some(1), "{subcommand}");
        assert!(
            stderr(&output).contains(&format!("rustup component add {component}")),
            "{}",
            stderr(&output)
        );
        assert!(output.stdout.is_empty(), "{subcommand}");
    }
}

/// macOS でないときは、C のコードを動かさずに 1 で終わる。
#[cfg(not(target_os = "macos"))]
#[test]
fn c_code_needs_macos() {
    let temp = tempfile::tempdir().unwrap();
    let file = source(temp.path(), "main.c", "int main(void) { return 0; }\n");
    let output = content_run(&["--lang", "c", "--file", &file], &temp.path().join("w"));
    assert_eq!(output.status.code(), Some(1));
    assert!(stderr(&output).contains("macOS"), "{}", stderr(&output));
}

/// 実物の `clang` で、C のコードを動かす。
#[cfg(target_os = "macos")]
mod macos {
    use super::*;

    fn run_c(code: &str, stdin: Option<&str>) -> String {
        let temp = tempfile::tempdir().unwrap();
        let file = source(temp.path(), "main.c", code);
        let mut args = vec!["--lang", "c", "--file", &file];
        if let Some(stdin) = stdin {
            args.extend(["--stdin", stdin]);
        }
        let output = content_run(&args, &temp.path().join("workspace"));
        assert!(output.status.success(), "{}", stderr(&output));
        stdout(&output)
    }

    /// 警告は、アプリと同じオプションの clang の診断として、ANSI エスケープを除いて出す。正しいコードは、メモリの
    /// 検査（検査つきの実行とメモリリークの検査）を通る。
    #[test]
    fn warnings_and_a_clean_memory_check() {
        let report = run_c(
            "#include <stdio.h>\n\nint main(void) {\n    int unused = 3;\n    int n;\n    \
             if (scanf(\"%d\", &n) != 1) {\n        return 1;\n    }\n    printf(\"%d\\n\", n * 2);\n    return 0;\n}\n",
            Some("21\n"),
        );
        assert!(
            report.contains("-std=c17 -g -O0 -Wall -Wextra -fcolor-diagnostics -o main main.c"),
            "{report}"
        );
        assert!(
            report.contains("main.c:4:9: warning: unused variable 'unused' [-Wunused-variable]\n"),
            "{report}"
        );
        assert!(!report.contains('\u{1b}'), "{report}");
        assert!(
            report.contains("結果の状態: success\n終了コード: 0\n"),
            "{report}"
        );
        assert!(report.contains("--- 標準出力 ---\n42\n"), "{report}");
        assert!(report.contains("結果の状態: pass\n"), "{report}");
    }

    /// 範囲外アクセスは、実行では見つからず、メモリの検査で、アプリと同じ kind・location・report になる。
    #[test]
    fn out_of_bounds_access_is_found_by_the_memory_check() {
        let report = run_c(
            "#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    int *a = malloc(sizeof(int) * 3);\n    \
             for (int i = 0; i <= 3; i++) {\n        a[i] = i;\n    }\n    printf(\"%d\\n\", a[0]);\n    free(a);\n    return 0;\n}\n",
            None,
        );
        assert!(report.contains("標準入力: なし"), "{report}");
        assert!(report.contains("結果の状態: memory_error\n"), "{report}");
        assert!(
            report.contains("アプリの見出し: 範囲外アクセス（main.c:7）\n"),
            "{report}"
        );
        assert!(
            report.contains("kind: out_of_bounds\nlocation: main.c:7\n"),
            "{report}"
        );
        assert!(
            report.contains("SUMMARY: AddressSanitizer: heap-buffer-overflow"),
            "{report}"
        );
    }

    /// メモリリークは、検査つきの実行が通った後の、メモリリークの検査で見つかる。
    #[test]
    fn leaks_are_found_after_the_checked_run() {
        let report = run_c(
            "#include <stdio.h>\n#include <stdlib.h>\n\nint main(void) {\n    int *a = malloc(sizeof(int) * 4);\n    \
             a[0] = 1;\n    printf(\"%d\\n\", a[0]);\n    return 0;\n}\n",
            None,
        );
        assert!(
            report.contains("アプリの見出し: メモリリーク\n"),
            "{report}"
        );
        assert!(
            report.contains("解放されていない領域が 1 件あります（合計 16 バイト）。"),
            "{report}"
        );
    }

    /// シグナルで終わったときは、アプリと同じ 1 行を知らせに出す。
    #[test]
    fn signals_add_the_app_line() {
        let report = run_c(
            "#include <stddef.h>\n\nint main(void) {\n    int *p = NULL;\n    *p = 1;\n    return 0;\n}\n",
            None,
        );
        assert!(
            report.contains("結果の状態: runtime_error\n終了コード: なし（シグナルで終了）\n"),
            "{report}"
        );
        assert!(
            report.contains("シグナル SIGSEGV で終了しました（不正なメモリアクセス）\n"),
            "{report}"
        );
        assert!(
            report.contains("アプリの見出し: NULL や無効なアドレスへのアクセス（main.c:5）"),
            "{report}"
        );
    }

    /// コンパイルエラーのときは、実行もメモリの検査もしない。
    #[test]
    fn compile_errors_skip_running() {
        let report = run_c("int main(void) {\n    return x;\n}\n", None);
        assert!(
            report.contains("main.c:2:12: error: use of undeclared identifier 'x'"),
            "{report}"
        );
        assert!(
            report.contains("ビルドに失敗したので、実行していない"),
            "{report}"
        );
        assert!(
            report.contains("ビルドに失敗したので、検査していない"),
            "{report}"
        );
    }
}
