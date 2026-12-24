//! 教材のコードを、アプリと同じ方法でビルド・実行して出力を得るコマンドラインのプログラム
//! （`src/bin/progrust-run.rs`）の中身（spec/content-guidelines/run-tool.md、ADR 0353）。
//!
//! - 教材を作る AI エージェントが、動画に載せるコンパイラの出力・実行結果・メモリの検査の報告を、学習者がアプリで
//!   見るのと同じものとして得るために使う。`npm run content:run`（`tools/content-run/main.ts`）が起動する。
//! - C のコードは、アプリの実行（spec/exercise-runner/c-run.md）と同じ部品で、検査なしでビルドして動かし、続けて
//!   アプリの提出（spec/exercise-runner/c-submit.md）と同じ手順（[`judge_c_submission`]）で、渡した標準入力 1 件を
//!   仮のテストケースにしてメモリを検査する。仮のテストケースの期待する出力は、検査なしの実行の標準出力とする。
//! - Rust のコードは、アプリの実行（spec/exercise-runner/run.md）と同じ部品で `project/` を組み立ててビルドし、
//!   動かす。続けて `cargo fmt --check` と `cargo clippy` を動かす。許可クレートは使わない（`[dependencies]` は空）。
//! - 出力は、見出しで区切ったテキストにして標準出力に書く。ビルドの出力の ANSI エスケープは除く。
//! - 作業領域は、既定では `src-tauri/target/content-run/`（[`DEFAULT_WORKSPACE`]）。同時に 2 つ動かさないよう、
//!   作業領域のロックのファイルを取ってから動かす（ほかが動いていれば、終わるのを待つ）。
//! - プログラムは、Cargo の feature `content-check` を付けたときだけビルドする。アプリの `.app` には入れない。
//!
//! 引数:
//!
//! ```text
//! progrust-run --lang <c|rust> --file <ソースファイル> [--stdin <文字列> | --stdin-file <ファイル>]
//! progrust-run --lesson <レッスン ID> --block <code_blocks の ID> [--lang <c|rust>] [--stdin … | --stdin-file …]
//! 共通: [--workspace <作業領域のディレクトリ>] [--content <教材のディレクトリ>]
//! ```
//!
//! 終了コード: 結果を書いたときは 0（コンパイルエラー・実行時エラーなど、コードの結果によらない）。引数・ソース・
//! 標準入力のファイル・コードブロックの誤りは 2。動かせなかったとき（`clang`・`cargo`・rustfmt・Clippy が無い、
//! 作業領域に書けない、macOS でないのに C のコードを渡した、など）は 1。

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fmt::Write as _;
use std::fs::File;
use std::os::fd::AsRawFd;
use std::path::{Path, PathBuf};
use std::process::ExitCode;
use std::sync::{Arc, Mutex, PoisonError};

use super::RunnerDir;
use super::build::{
    BUILD_TIME_LIMIT, BuildCommand, BuildOutcome, BuildOutputKind, BuildSpec, BuildStatus, build,
};
use super::c_build::{CBuildKind, CBuildOutcome, CBuildSpec, c_build};
use super::c_judge::{CJudgeRequest, CJudged, judge_c_submission};
use super::c_project::assemble_c_project;
use super::c_run::{program_envs, signal_message};
use super::file_path::C_MAIN_FILE;
use super::judge::{CaseDetail, CaseLimits, CaseResult, CaseStatus, StdoutCase};
use super::process::{
    self, Limits, OutputChunk, OutputLimit, OutputStream, ProcessSpec, StdinMode, Termination,
    TimeoutOutput, collect_output,
};
use super::project::{PACKAGE_NAME, assemble_project, build_env};
use super::run::{RunResultStatus, process_limits, program_end};
use super::runs::RunLimits;
use super::sanitizer_report::{MemoryError, MemoryErrorKind};
use super::submit::NoHooks;
use super::workspace::{ProjectPlace, WorkspaceDir};
use crate::attempts::output::strip_ansi;
use crate::commands::error::CommandError;
use crate::content::Language;
use crate::environment::ClangSearch;

/// 既定の作業領域。`src-tauri/target/` の下の、このツール専用のディレクトリ（教材チェックツールの判定の
/// `content-check/` とは分ける）。
pub const DEFAULT_WORKSPACE: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/target/content-run");
/// 既定の教材のディレクトリ（リポジトリの `content/`）。
pub const DEFAULT_CONTENT: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../content");
/// リポジトリの `runner/`（同梱の許可クレートの定義と `Cargo.lock`）。
pub const REPOSITORY_RUNNER: &str = concat!(env!("CARGO_MANIFEST_DIR"), "/../runner");
/// 作業領域のロックのファイルの名前。
pub const LOCK_FILE: &str = "content-run.lock";
/// Rust のコードを置くファイル（`project/` からの相対パス）。
pub const RUST_MAIN_FILE: &str = "src/main.rs";
/// C のメモリの検査で使う、仮のテストケースの名前。
pub const PROBE_CASE_NAME: &str = "標準入力";

const USAGE: &str = "使い方:
  npm run content:run -- --lang c|rust --file <ソースファイル> [--stdin <文字列> | --stdin-file <ファイル>]
  npm run content:run -- --lesson <レッスン ID> --block <code_blocks の ID> [--stdin <文字列> | --stdin-file <ファイル>]";

/// 動かすコードの在りか。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SourceSpec {
    /// ソースファイル。C は `main.c`、Rust は `src/main.rs` として扱う。
    File(PathBuf),
    /// レッスンの台本（`video/script.json`）の `code_blocks` の 1 件。
    Block { lesson: String, block: String },
}

/// 標準入力に渡すもの。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum StdinSpec {
    /// 何も渡さない（起動の直後に閉じる）。
    None,
    /// 引数の文字列を、そのまま渡す。
    Text(String),
    /// ファイルの中身を、そのまま渡す。
    File(PathBuf),
}

/// 引数を読んだ結果。
#[derive(Debug, Clone)]
pub struct ContentRunArgs {
    /// `--lang`。`--file` では必ずある。`--block` では、ブロックの `language` と一致するかを確かめる。
    pub lang: Option<Language>,
    pub source: SourceSpec,
    pub stdin: StdinSpec,
    pub workspace: PathBuf,
    pub content: PathBuf,
}

/// 動かすコード。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Source {
    pub language: Language,
    /// ファイルに置く内容。
    pub code: String,
    /// 結果の先頭に出す、コードの在りか。
    pub label: String,
}

/// 動かすコードと、使うもの。
#[derive(Debug, Clone)]
pub struct ContentRunOptions {
    pub source: Source,
    /// 標準入力に渡す文字列。`None` は、何も渡さずに閉じる。
    pub stdin: Option<String>,
    pub workspace: WorkspaceDir,
    pub runner: RunnerDir,
    /// `cargo` のパス。Rust のコードを動かすときだけ使う。rustfmt と Clippy も、この `cargo` から動かす。
    pub cargo: PathBuf,
    /// `clang` を探すときの入力。C のコードを動かすときだけ探す。
    pub clang: ClangSearch,
}

/// 動かせなかった理由。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ContentRunError {
    /// 引数・ソース・標準入力のファイル・コードブロックの誤り。終了コード 2。
    Input(String),
    /// 動かせなかった（ツールが無い、作業領域に書けないなど）。終了コード 1。
    Tool(String),
}

impl ContentRunError {
    fn exit_code(&self) -> ExitCode {
        match self {
            Self::Input(_) => ExitCode::from(2),
            Self::Tool(_) => ExitCode::FAILURE,
        }
    }

    fn message(&self) -> &str {
        match self {
            Self::Input(message) | Self::Tool(message) => message,
        }
    }
}

/// プログラムの本体。`args` はプログラムの名前を除いた引数。
pub fn main(args: impl IntoIterator<Item = OsString>) -> ExitCode {
    let args = match parse_args(args) {
        Ok(args) => args,
        Err(message) => {
            eprintln!("{message}\n{USAGE}");
            return ExitCode::from(2);
        }
    };
    let result = prepare(&args).and_then(|options| {
        let _lock = lock_workspace(options.workspace.root())?;
        run(&options)
    });
    match result {
        Ok(report) => {
            print!("{report}");
            ExitCode::SUCCESS
        }
        Err(error) => {
            eprintln!("{}", error.message());
            if let ContentRunError::Input(_) = error {
                eprintln!("{USAGE}");
            }
            error.exit_code()
        }
    }
}

/// 引数を読む。`--workspace` が無いときは [`DEFAULT_WORKSPACE`]、`--content` が無いときは [`DEFAULT_CONTENT`] にする。
pub fn parse_args(args: impl IntoIterator<Item = OsString>) -> Result<ContentRunArgs, String> {
    let mut values: BTreeMap<&'static str, OsString> = BTreeMap::new();
    let names = [
        "--lang",
        "--file",
        "--lesson",
        "--block",
        "--stdin",
        "--stdin-file",
        "--workspace",
        "--content",
    ];
    let mut args = args.into_iter();
    while let Some(arg) = args.next() {
        let text = arg.to_string_lossy();
        let Some(name) = names.iter().copied().find(|name| *name == text) else {
            return Err(format!("知らない引数です: {text}"));
        };
        let value = args
            .next()
            .ok_or_else(|| format!("{name} の値がありません。"))?;
        if values.insert(name, value).is_some() {
            return Err(format!("{name} が 2 回あります。"));
        }
    }
    let text = |name: &str| values.get(name).map(|value| value.to_string_lossy());
    let lang = match text("--lang").as_deref() {
        None => None,
        Some("c") => Some(Language::C),
        Some("rust") => Some(Language::Rust),
        Some(other) => return Err(format!("--lang は c か rust にしてください: {other}")),
    };
    let source = match (values.get("--file"), text("--lesson"), text("--block")) {
        (Some(file), None, None) => {
            if lang.is_none() {
                return Err("--file には --lang を付けてください。".into());
            }
            SourceSpec::File(PathBuf::from(file))
        }
        (None, Some(lesson), Some(block)) => SourceSpec::Block {
            lesson: lesson.into_owned(),
            block: block.into_owned(),
        },
        (Some(_), _, _) => {
            return Err("--file と --lesson・--block は一緒に指定できません。".into());
        }
        (None, Some(_), None) => return Err("--lesson には --block を付けてください。".into()),
        (None, None, Some(_)) => return Err("--block には --lesson を付けてください。".into()),
        (None, None, None) => {
            return Err("--file か、--lesson と --block を指定してください。".into());
        }
    };
    let stdin = match (values.get("--stdin"), values.get("--stdin-file")) {
        (None, None) => StdinSpec::None,
        (Some(text), None) => StdinSpec::Text(
            text.clone()
                .into_string()
                .map_err(|_| "--stdin の文字列が UTF-8 ではありません。".to_string())?,
        ),
        (None, Some(file)) => StdinSpec::File(PathBuf::from(file)),
        (Some(_), Some(_)) => return Err("--stdin と --stdin-file は一緒に指定できません。".into()),
    };
    let path = |name: &str, default: &str| {
        values
            .get(name)
            .map_or_else(|| PathBuf::from(default), PathBuf::from)
    };
    Ok(ContentRunArgs {
        lang,
        source,
        stdin,
        workspace: path("--workspace", DEFAULT_WORKSPACE),
        content: path("--content", DEFAULT_CONTENT),
    })
}

/// 引数から、動かすコードと使うものを決める。`cargo` は、環境変数 `CARGO` があればそれを使い、無いときは、
/// このプログラムをビルドした `cargo` を使う。`clang` は、アプリの検出と同じ順（`PATH` → `/usr/bin`）に探す。
/// アプリの設定（`tool_paths`）は読まない。
pub fn prepare(args: &ContentRunArgs) -> Result<ContentRunOptions, ContentRunError> {
    let source = resolve_source(args)?;
    let stdin = match &args.stdin {
        StdinSpec::None => None,
        StdinSpec::Text(text) => Some(text.clone()),
        StdinSpec::File(path) => Some(std::fs::read_to_string(path).map_err(|error| {
            ContentRunError::Input(format!(
                "標準入力のファイルを読めません: {}: {error}",
                path.display()
            ))
        })?),
    };
    let cargo = std::env::var_os("CARGO")
        .map(PathBuf::from)
        .unwrap_or_else(|| PathBuf::from(env!("CARGO")));
    Ok(ContentRunOptions {
        source,
        stdin,
        workspace: WorkspaceDir::new(&args.workspace),
        runner: RunnerDir::new(REPOSITORY_RUNNER),
        cargo,
        clang: ClangSearch::from_process(None),
    })
}

/// 動かすコードを読む。
pub fn resolve_source(args: &ContentRunArgs) -> Result<Source, ContentRunError> {
    match &args.source {
        SourceSpec::File(path) => {
            let code = std::fs::read_to_string(path).map_err(|error| {
                ContentRunError::Input(format!(
                    "ソースファイルを読めません: {}: {error}",
                    path.display()
                ))
            })?;
            Ok(Source {
                // --file には --lang が必ずある（parse_args）。
                language: args.lang.unwrap_or_default(),
                code,
                label: format!("ファイル {}", path.display()),
            })
        }
        SourceSpec::Block { lesson, block } => {
            read_code_block(&args.content, lesson, block, args.lang)
        }
    }
}

/// 教材のディレクトリ `content` の、レッスン `lesson` の `video/script.json` の `code_blocks` から、ID が `block` の
/// コードを読む。言語はブロックの `language` から決め、`lang` があれば一致するかを確かめる。Diff のブロック、
/// `start_line` が 1 以外のブロック、`rust`・`c` 以外のブロックは動かせない。ファイルに置く内容は、`code` の
/// 末尾に改行が無ければ足したものとする。
pub fn read_code_block(
    content: &Path,
    lesson: &str,
    block: &str,
    lang: Option<Language>,
) -> Result<Source, ContentRunError> {
    let input = |message: String| ContentRunError::Input(message);
    const USE_FILE: &str = "全体のソースをファイルに置いて、--file で動かしてください。";
    if lesson.is_empty() || lesson == "." || lesson == ".." || lesson.contains(['/', '\\']) {
        return Err(input(format!("レッスン ID の形が誤っています: {lesson}")));
    }
    let path = content
        .join("lessons")
        .join(lesson)
        .join("video")
        .join("script.json");
    let text = std::fs::read_to_string(&path)
        .map_err(|error| input(format!("台本を読めません: {}: {error}", path.display())))?;
    let script: serde_json::Value = serde_json::from_str(&text).map_err(|error| {
        input(format!(
            "台本を JSON として読めません: {}: {error}",
            path.display()
        ))
    })?;
    let found = script
        .get("code_blocks")
        .and_then(serde_json::Value::as_array)
        .and_then(|blocks| {
            blocks
                .iter()
                .find(|entry| entry.get("id").and_then(serde_json::Value::as_str) == Some(block))
        })
        .ok_or_else(|| {
            input(format!(
                "{} の code_blocks に、ID が {block} のコードブロックがありません。",
                path.display()
            ))
        })?;
    let what = format!("レッスン {lesson} のコードブロック {block}");
    let language = match found.get("language").and_then(serde_json::Value::as_str) {
        Some("c") => Language::C,
        Some("rust") => Language::Rust,
        other => {
            return Err(input(format!(
                "{what} の language が {} なので、動かせません。動かせるのは rust と c だけです。",
                other.unwrap_or("（無い）")
            )));
        }
    };
    if let Some(lang) = lang
        && lang != language
    {
        return Err(input(format!(
            "--lang が {} ですが、{what} の language は {} です。",
            language_name(lang),
            language_name(language)
        )));
    }
    if found.get("diff").and_then(serde_json::Value::as_bool) == Some(true) {
        return Err(input(format!(
            "{what} は Diff（diff: true）なので、そのままでは動かせません。{USE_FILE}"
        )));
    }
    if let Some(start_line) = found.get("start_line")
        && start_line.as_u64() != Some(1)
    {
        return Err(input(format!(
            "{what} はファイルの途中（start_line: {start_line}）から載せたものなので、そのままでは動かせません。\
             {USE_FILE}"
        )));
    }
    let mut code = found
        .get("code")
        .and_then(serde_json::Value::as_str)
        .ok_or_else(|| input(format!("{what} に code がありません。")))?
        .to_string();
    if !code.is_empty() && !code.ends_with('\n') {
        code.push('\n');
    }
    Ok(Source {
        language,
        code,
        label: format!("{what}（{}）", path.display()),
    })
}

fn language_name(language: Language) -> &'static str {
    match language {
        Language::C => "c",
        Language::Rust => "rust",
    }
}

/// 作業領域のロック。持っている間、同じロックのファイルを取るほかのプログラム（`progrust-run` どうし、
/// `progrust-judge` どうし）は、同じ作業領域を使わずに待つ。落とすと外れる。
pub struct WorkspaceLock {
    _file: File,
}

/// 作業領域 `root` を作り、`progrust-run` のロックのファイル（[`LOCK_FILE`]）を取る。ほかが持っているときは、
/// 標準エラー出力に知らせてから、外れるまで待つ。
pub fn lock_workspace(root: &Path) -> Result<WorkspaceLock, ContentRunError> {
    lock_workspace_file(root, LOCK_FILE, "content:run").map_err(ContentRunError::Tool)
}

/// 作業領域 `root` を作り、その中のロックのファイル `file_name` を取る。ほかが持っているときは、標準エラー出力に
/// 「ほかの {holder} が作業領域を使っている」ことを知らせてから、外れるまで待つ。失敗したときは、その説明を返す。
pub fn lock_workspace_file(
    root: &Path,
    file_name: &str,
    holder: &str,
) -> Result<WorkspaceLock, String> {
    let tool = |what: &str, error: std::io::Error| format!("{what}: {}: {error}", root.display());
    std::fs::create_dir_all(root).map_err(|error| tool("作業領域を作れません", error))?;
    let file = File::options()
        .create(true)
        .truncate(false)
        .write(true)
        .open(root.join(file_name))
        .map_err(|error| tool("作業領域のロックのファイルを開けません", error))?;
    let fd = file.as_raw_fd();
    // SAFETY: `fd` は、この関数が持つ開いたファイルのもの。flock はファイル記述子を読むだけで、メモリに触れない。
    if unsafe { libc::flock(fd, libc::LOCK_EX | libc::LOCK_NB) } != 0 {
        let error = std::io::Error::last_os_error();
        if error.raw_os_error() != Some(libc::EWOULDBLOCK) {
            return Err(tool("作業領域のロックを取れません", error));
        }
        eprintln!("ほかの {holder} が作業領域を使っているので、終わるのを待ちます。");
        // SAFETY: 上と同じ。
        if unsafe { libc::flock(fd, libc::LOCK_EX) } != 0 {
            return Err(tool(
                "作業領域のロックを取れません",
                std::io::Error::last_os_error(),
            ));
        }
    }
    Ok(WorkspaceLock { _file: file })
}

/// コードをビルド・実行して、結果のテキストを返す。
pub fn run(options: &ContentRunOptions) -> Result<String, ContentRunError> {
    let mut report = String::new();
    let _ = writeln!(
        report,
        "# content:run の結果\n言語: {}\nコード: {}\n標準入力: {}",
        match options.source.language {
            Language::C => "C",
            Language::Rust => "Rust",
        },
        options.source.label,
        match &options.stdin {
            None => "なし（起動の直後に閉じた）".to_string(),
            Some(text) => format!("{} バイトを書いてから閉じた", text.len()),
        }
    );
    match options.source.language {
        Language::C => run_c(options, &mut report)?,
        Language::Rust => run_rust(options, &mut report)?,
    }
    Ok(report)
}

// ---- C ----

/// C のコード（spec/content-guidelines/run-tool.md「C のコード」）。
fn run_c(options: &ContentRunOptions, report: &mut String) -> Result<(), ContentRunError> {
    if !cfg!(target_os = "macos") {
        return Err(ContentRunError::Tool(
            "C のコードは macOS でだけ動かせます（メモリの検査にアプリと同じ macOS の仕組みを使うため）。".into(),
        ));
    }
    let clang = options.clang.detect().ok_or_else(|| {
        ContentRunError::Tool(
            "C のコンパイラ（clang）が PATH と /usr/bin に見つからないので、C のコードを動かせません。".into(),
        )
    })?;
    let files = BTreeMap::from([(C_MAIN_FILE.to_string(), options.source.code.clone())]);
    let workspace = &options.workspace;
    assemble_c_project(workspace, &files).map_err(|error| {
        ContentRunError::Tool(format!("作業領域に main.c を置けません: {error}"))
    })?;

    // 1. 検査なしのビルド（アプリの実行と同じ）。
    let project_dir = workspace.c_project();
    let built = c_build(CBuildSpec::new(
        &clang.path,
        &project_dir,
        CBuildKind::Unchecked,
    ))
    .map_err(|error| ContentRunError::Tool(format!("clang を起動できません: {error}")))?;
    heading(
        report,
        "1. ビルドの出力（検査なし。アプリの「実行」と同じビルド）",
    );
    line(
        report,
        &format!(
            "コマンド: {} {}",
            clang.path.display(),
            CBuildKind::Unchecked.args().join(" ")
        ),
    );
    line(
        report,
        &format!("結果: {}", build_status_text(built.status)),
    );
    text_block(report, "出力", &c_build_text(&built));

    if built.status != BuildStatus::Succeeded {
        heading(report, "2. 実行結果（アプリの「実行」と同じ）");
        line(
            report,
            "ビルドに失敗したので、実行していない（アプリの結果の状態は compile_error）。",
        );
        heading(report, "3. メモリの検査（アプリの「提出」と同じ）");
        line(
            report,
            "ビルドに失敗したので、検査していない（アプリの提出の結果も compile_error）。",
        );
        return Ok(());
    }

    // 2. 検査なしの実行（アプリの実行と同じ）。
    let limits = RunLimits::default();
    let mut spec = ProcessSpec::new(
        project_dir.join(CBuildKind::Unchecked.output_file()),
        &project_dir,
        process_limits(&limits),
    );
    spec.stdin = stdin_mode(options);
    spec.on_timeout = TimeoutOutput::Discard;
    spec.envs = program_envs();
    let program = run_program(spec)?;
    let mut ended = program_end(&program.termination, &limits);
    if let Termination::Signaled(signal) = program.termination {
        ended.notice = Some(signal_message(signal));
    }
    heading(report, "2. 実行結果（アプリの「実行」と同じ）");
    program_report(
        report,
        &program,
        ended.status,
        ended.exit_code,
        ended.notice.as_deref(),
    );

    // 3. メモリの検査（アプリの提出と同じ）。期待する出力は、2 の標準出力とする。
    let stdout = program.stdout();
    heading(report, "3. メモリの検査（アプリの「提出」と同じ）");
    line(
        report,
        &format!(
            "仮のテストケース「{PROBE_CASE_NAME}」: 標準入力は 2 と同じ、期待する出力は 2 の標準出力とした。"
        ),
    );
    let cases = [StdoutCase {
        name: PROBE_CASE_NAME.into(),
        stdin: options.stdin.clone().unwrap_or_default(),
        expected_stdout: stdout,
    }];
    let request = CJudgeRequest {
        workspace,
        clang: &clang.path,
        files: &files,
        cases: &cases,
        build_time: BUILD_TIME_LIMIT,
        limits: CaseLimits::default(),
    };
    match judge_c_submission(&request, &NoHooks).map_err(command_failure)? {
        CJudged::CompileError { shown } => {
            line(
                report,
                "結果の状態: compile_error（検査つきのビルドに失敗した）",
            );
            let output: String = shown
                .iter()
                .filter(|shown| shown.kind == CBuildKind::Checked)
                .map(|shown| c_build_text(&shown.outcome))
                .collect();
            text_block(report, "検査つきのビルドの出力", &output);
        }
        CJudged::Done { result, .. } => {
            let case = result
                .cases
                .first()
                .ok_or_else(|| ContentRunError::Tool("メモリの検査の結果がありません。".into()))?;
            case_report(report, case);
        }
        // 止める操作が無いので、ここには来ない。
        CJudged::Stopped => {
            return Err(ContentRunError::Tool(
                "メモリの検査が途中で止まりました。".into(),
            ));
        }
    }
    Ok(())
}

/// 仮のテストケースの結果（c-submit.md「判定結果」「画面に表示する内容」）。
fn case_report(report: &mut String, case: &CaseResult) {
    line(
        report,
        &format!("結果の状態: {}", case_status_name(case.status)),
    );
    match (&case.status, &case.detail) {
        (CaseStatus::Pass, _) => line(
            report,
            "メモリの誤りは報告されなかった（検査つきの実行と、メモリリークの検査の両方を行った）。",
        ),
        (_, Some(CaseDetail::Memory(error))) => {
            line(
                report,
                &format!("アプリの見出し: {}", memory_error_heading(error)),
            );
            line(report, &format!("kind: {}", error.kind.as_str()));
            line(
                report,
                &format!("location: {}", error.location.as_deref().unwrap_or("null")),
            );
            if error.kind != MemoryErrorKind::Leak {
                line(
                    report,
                    "メモリリークの検査はしていない（アプリの提出と同じく、検査つきの実行が通ったときだけ行う）。",
                );
            }
            note_block(report, "report", &error.report);
        }
        (
            _,
            Some(CaseDetail::Output {
                expected, actual, ..
            }),
        ) => {
            line(
                report,
                "検査つきの実行の標準出力が、2 の標準出力と違った（または 64 KB を超えた）。アプリの提出では fail に\
                 なり、メモリリークの検査はしない。",
            );
            text_block(report, "期待する出力（2 の標準出力）", expected);
            text_block(report, "検査つきの実行の標準出力", actual);
        }
        (_, Some(CaseDetail::Stderr(stderr))) => {
            line(
                report,
                "検査つきの実行か、メモリリークの検査の起動で起きた。detail は、標準エラー出力の先頭と、アプリが足す行。",
            );
            text_block(report, "detail", stderr);
        }
        (_, detail) => note_block(report, "detail", &format!("{detail:?}")),
    }
}

/// 誤りの種類の日本語の名前（c-submit.md「誤りの種類」）。
pub fn memory_error_kind_name(kind: MemoryErrorKind) -> &'static str {
    match kind {
        MemoryErrorKind::UseAfterFree => "解放後の使用",
        MemoryErrorKind::DoubleFree => "二重解放",
        MemoryErrorKind::OutOfBounds => "範囲外アクセス",
        MemoryErrorKind::UseAfterReturn => "戻った関数のローカル変数の使用",
        MemoryErrorKind::InvalidFree => "確保していない領域の解放",
        MemoryErrorKind::InvalidAccess => "NULL や無効なアドレスへのアクセス",
        MemoryErrorKind::UndefinedBehavior => "未定義動作",
        MemoryErrorKind::StackOverflow => "スタックのあふれ",
        MemoryErrorKind::Leak => "メモリリーク",
        MemoryErrorKind::Other => "そのほかのメモリの誤り",
    }
}

/// アプリが `memory_error` の `detail` の見出しにする文（c-submit.md「画面に表示する内容」）。
pub fn memory_error_heading(error: &MemoryError) -> String {
    let name = memory_error_kind_name(error.kind);
    match &error.location {
        Some(location) => format!("{name}（{location}）"),
        None => name.to_string(),
    }
}

fn case_status_name(status: CaseStatus) -> &'static str {
    match status {
        CaseStatus::Pass => "pass",
        CaseStatus::Fail => "fail",
        CaseStatus::Timeout => "timeout",
        CaseStatus::RuntimeError => "runtime_error",
        CaseStatus::MemoryError => "memory_error",
    }
}

/// `clang` の出力（標準出力と標準エラー出力を受け取った順）と、アプリの知らせ（タイムアウトの旨）を、ANSI
/// エスケープを除いて連結する。
fn c_build_text(built: &CBuildOutcome) -> String {
    built
        .output
        .iter()
        .map(|piece| strip_ansi(&piece.text))
        .collect()
}

fn command_failure(error: CommandError) -> ContentRunError {
    ContentRunError::Tool(match error.detail {
        Some(detail) => format!("{}（{detail}）", error.message),
        None => error.message,
    })
}

// ---- Rust ----

/// Rust のコード（spec/content-guidelines/run-tool.md「Rust のコード」）。
fn run_rust(options: &ContentRunOptions, report: &mut String) -> Result<(), ContentRunError> {
    let workspace = &options.workspace;
    let files = BTreeMap::from([(RUST_MAIN_FILE.to_string(), options.source.code.clone())]);
    assemble_project(
        workspace,
        ProjectPlace::Learner,
        &options.runner,
        &[],
        &files,
    )
    .map_err(|error| {
        ContentRunError::Tool(format!("作業領域に project/ を組み立てられません: {error}"))
    })?;
    let project_dir = workspace.project();
    // rustfmt と Clippy が入っているかを、先に確かめる。入っていないときの失敗を、コードの結果（整形できない、
    // Clippy の失敗）と取り違えないため。
    require_cargo_subcommand(&options.cargo, &project_dir, "fmt", "rustfmt")?;
    require_cargo_subcommand(&options.cargo, &project_dir, "clippy", "clippy")?;
    let envs = build_env(workspace, ProjectPlace::Learner, &[]);

    // 1. ビルド（アプリの実行と同じ）。
    let built = build(BuildSpec::new(
        &options.cargo,
        &project_dir,
        BuildCommand::Build,
        envs.clone(),
    ))
    .map_err(|error| {
        ContentRunError::Tool(format!(
            "cargo を起動できません: {}: {error}",
            options.cargo.display()
        ))
    })?;
    heading(report, "1. ビルドの出力（アプリの「実行」と同じビルド）");
    line(
        report,
        &format!(
            "コマンド: cargo {}（パッケージ名 {PACKAGE_NAME}、edition 2024、依存なし。ANSI エスケープは除いた）",
            BuildCommand::Build.args().join(" ")
        ),
    );
    line(
        report,
        &format!("結果: {}", build_status_text(built.status)),
    );
    text_block(report, "出力", &rust_build_text(&built));

    // 2. 実行（アプリの実行と同じ）。
    heading(report, "2. 実行結果（アプリの「実行」と同じ）");
    if built.status == BuildStatus::Succeeded {
        let executable = built.main_executable().ok_or_else(|| {
            ContentRunError::Tool("ビルドの出力に src/main.rs の実行ファイルがありません。".into())
        })?;
        let limits = RunLimits::default();
        let mut spec = ProcessSpec::new(executable, &project_dir, process_limits(&limits));
        spec.stdin = stdin_mode(options);
        spec.envs = envs
            .iter()
            .map(|(key, value)| (OsString::from(key), value.clone()))
            .collect();
        spec.on_timeout = TimeoutOutput::Discard;
        let program = run_program(spec)?;
        let ended = program_end(&program.termination, &limits);
        program_report(
            report,
            &program,
            ended.status,
            ended.exit_code,
            ended.notice.as_deref(),
        );
    } else {
        line(
            report,
            "ビルドに失敗したので、実行していない（アプリの結果の状態は compile_error）。",
        );
    }

    // 3. rustfmt。
    heading(report, "3. rustfmt --check（既定の書式との差分）");
    let mut fmt = ProcessSpec::new(
        &options.cargo,
        &project_dir,
        Limits {
            time: BUILD_TIME_LIMIT,
            output: OutputLimit::Total(usize::MAX),
        },
    );
    fmt.args = ["fmt", "--check"].iter().map(OsString::from).collect();
    fmt.on_timeout = TimeoutOutput::Deliver;
    let formatted = collect_output(fmt)
        .map_err(|error| ContentRunError::Tool(format!("cargo fmt を起動できません: {error}")))?;
    line(report, "コマンド: cargo fmt --check");
    let fmt_output = format!("{}{}", formatted.stdout, formatted.stderr);
    match formatted.termination {
        Termination::Exited(0) => line(report, "結果: 差分なし（既定の書式どおり）"),
        Termination::Exited(1) if formatted.stdout.contains("Diff in ") => {
            line(
                report,
                "結果: 差分あり（- が今のコード、+ が rustfmt の書式）",
            );
            text_block(report, "出力", &fmt_output);
        }
        Termination::Exited(1) => {
            line(
                report,
                "結果: 整形できなかった（終了コード 1。構文の誤りなど）",
            );
            text_block(report, "出力", &fmt_output);
        }
        Termination::TimedOut => {
            return Err(ContentRunError::Tool(format!(
                "cargo fmt が {} 秒で終わりませんでした。",
                BUILD_TIME_LIMIT.as_secs()
            )));
        }
        other => {
            return Err(ContentRunError::Tool(format!(
                "cargo fmt がふつうに終わりませんでした（{other:?}）: {}",
                fmt_output.trim_end()
            )));
        }
    }

    // 4. Clippy。
    heading(report, "4. Clippy の警告（既定の lint）");
    if built.status != BuildStatus::Succeeded {
        line(report, "ビルドに失敗したので、Clippy は動かしていない。");
        return Ok(());
    }
    let checked = build(BuildSpec::new(
        &options.cargo,
        &project_dir,
        BuildCommand::Clippy,
        envs,
    ))
    .map_err(|error| ContentRunError::Tool(format!("cargo clippy を起動できません: {error}")))?;
    line(
        report,
        &format!(
            "コマンド: cargo {}（rustc の警告も、ビルドと同じく出る。ANSI エスケープは除いた）",
            BuildCommand::Clippy.args().join(" ")
        ),
    );
    let has_warnings = checked
        .output
        .iter()
        .any(|piece| piece.kind == BuildOutputKind::CompilerMessage);
    match checked.status {
        BuildStatus::Succeeded if !has_warnings => line(report, "結果: 警告なし"),
        BuildStatus::Succeeded => {
            line(report, "結果: 警告あり");
            text_block(report, "出力", &rust_build_text(&checked));
        }
        status => {
            line(
                report,
                &format!(
                    "結果: エラーあり（既定でエラーになる lint など。{}）",
                    build_status_text(status)
                ),
            );
            text_block(report, "出力", &rust_build_text(&checked));
        }
    }
    Ok(())
}

/// `cargo {subcommand} --version` が成功するかを確かめる。失敗したら、`component` を入れるよう伝えて失敗する。
fn require_cargo_subcommand(
    cargo: &Path,
    dir: &Path,
    subcommand: &str,
    component: &str,
) -> Result<(), ContentRunError> {
    let mut spec = ProcessSpec::new(
        cargo,
        dir,
        Limits {
            time: BUILD_TIME_LIMIT,
            output: OutputLimit::Total(usize::MAX),
        },
    );
    spec.args = [subcommand, "--version"]
        .iter()
        .map(OsString::from)
        .collect();
    let version = collect_output(spec).map_err(|error| {
        ContentRunError::Tool(format!(
            "cargo を起動できません: {}: {error}",
            cargo.display()
        ))
    })?;
    if version.termination == Termination::Exited(0) {
        return Ok(());
    }
    Err(ContentRunError::Tool(format!(
        "cargo {subcommand} を動かせません（{component} が入っていないなら `rustup component add {component}`）: {}",
        format!("{}{}", version.stdout, version.stderr).trim_end()
    )))
}

/// ビルドの出力（コンパイラの診断と cargo 自身の標準エラー出力を受け取った順に、最後にアプリの知らせ）を、ANSI
/// エスケープを除いて連結する（run.md「ビルドの出力の表示」）。
fn rust_build_text(built: &BuildOutcome) -> String {
    built
        .output
        .iter()
        .map(|piece| strip_ansi(&piece.text))
        .collect()
}

// ---- 共通 ----

/// 動かし終えたプログラム。
struct ProgramRun {
    termination: Termination,
    /// 受け取った出力。受け取った順に並び、同じ種類の続く断片は 1 つにまとめる。
    chunks: Vec<OutputChunk>,
}

impl ProgramRun {
    fn stream(&self, stream: OutputStream) -> String {
        self.chunks
            .iter()
            .filter(|chunk| chunk.stream == stream)
            .map(|chunk| chunk.text.as_str())
            .collect()
    }

    fn stdout(&self) -> String {
        self.stream(OutputStream::Stdout)
    }
}

/// プログラムを `spec` のとおりに動かし、出力を受け取った順に集める（アプリの実行と同じ部品）。
fn run_program(spec: ProcessSpec) -> Result<ProgramRun, ContentRunError> {
    let chunks = Arc::new(Mutex::new(Vec::<OutputChunk>::new()));
    let process = {
        let chunks = Arc::clone(&chunks);
        process::spawn(spec, move |received| {
            let mut chunks = chunks.lock().unwrap_or_else(PoisonError::into_inner);
            for chunk in received {
                match chunks.last_mut() {
                    Some(last) if last.stream == chunk.stream => last.text.push_str(&chunk.text),
                    _ => chunks.push(chunk),
                }
            }
        })
        .map_err(|error| ContentRunError::Tool(format!("プログラムを起動できません: {error}")))?
    };
    let termination = process.wait().map_err(|error| {
        ContentRunError::Tool(format!("プログラムの終わりを受け取れません: {error}"))
    })?;
    let chunks = std::mem::take(&mut *chunks.lock().unwrap_or_else(PoisonError::into_inner));
    Ok(ProgramRun {
        termination,
        chunks,
    })
}

/// 実行結果の節（結果の状態、終了コード、コンソール、標準出力、標準エラー出力、アプリの知らせ）。
fn program_report(
    report: &mut String,
    program: &ProgramRun,
    status: RunResultStatus,
    exit_code: Option<i32>,
    notice: Option<&str>,
) {
    line(report, &format!("結果の状態: {}", run_status_name(status)));
    line(
        report,
        &format!(
            "終了コード: {}",
            match (exit_code, program.termination) {
                (Some(code), _) => code.to_string(),
                (None, Termination::Signaled(_)) => "なし（シグナルで終了）".to_string(),
                (None, _) => "なし（アプリが止めた）".to_string(),
            }
        ),
    );
    let console: String = program
        .chunks
        .iter()
        .map(|chunk| chunk.text.as_str())
        .collect();
    text_block(
        report,
        "コンソール（標準出力と標準エラー出力を受け取った順）",
        &console,
    );
    text_block(report, "標準出力", &program.stdout());
    text_block(
        report,
        "標準エラー出力",
        &program.stream(OutputStream::Stderr),
    );
    note_block(
        report,
        "アプリの知らせ（コンソールで出力の後に出る行）",
        notice.unwrap_or(""),
    );
}

fn run_status_name(status: RunResultStatus) -> &'static str {
    match status {
        RunResultStatus::Success => "success",
        RunResultStatus::CompileError => "compile_error",
        RunResultStatus::RuntimeError => "runtime_error",
        RunResultStatus::Timeout => "timeout",
        RunResultStatus::Stopped => "stopped",
        RunResultStatus::CratesUnavailable => "crates_unavailable",
    }
}

fn build_status_text(status: BuildStatus) -> String {
    match status {
        BuildStatus::Succeeded => "成功".into(),
        BuildStatus::Failed {
            exit_code: Some(code),
        } => format!("失敗（終了コード {code}）"),
        BuildStatus::Failed { exit_code: None } => "失敗（シグナルで終了）".into(),
        BuildStatus::TimedOut => format!(
            "失敗（ビルド時間の制限 {} 秒を超えた）",
            BUILD_TIME_LIMIT.as_secs()
        ),
        BuildStatus::Stopped => "止めた".into(),
    }
}

fn stdin_mode(options: &ContentRunOptions) -> StdinMode {
    match &options.stdin {
        None => StdinMode::Closed,
        Some(text) => StdinMode::Input(text.clone().into_bytes()),
    }
}

fn heading(report: &mut String, title: &str) {
    let _ = writeln!(report, "\n## {title}");
}

fn line(report: &mut String, text: &str) {
    let _ = writeln!(report, "{text}");
}

/// コンパイラやプログラムの出力を、区切りの行の後にそのまま書く。空なら「（なし）」と書く。末尾に改行が無ければ、
/// 改行を足し、その旨の行を続ける（`printf` の改行の有無が分かるように）。
fn text_block(report: &mut String, title: &str, text: &str) {
    write_block(report, title, text, true);
}

/// アプリが組み立てた文（知らせの行、`report`、`detail`）を、区切りの行の後に書く。末尾に改行が無ければ足す。
fn note_block(report: &mut String, title: &str, text: &str) {
    write_block(report, title, text, false);
}

fn write_block(report: &mut String, title: &str, text: &str, mark_missing_newline: bool) {
    let _ = writeln!(report, "--- {title} ---");
    if text.is_empty() {
        line(report, "（なし）");
    } else if text.ends_with('\n') {
        report.push_str(text);
    } else if mark_missing_newline {
        let _ = writeln!(report, "{text}\n（末尾に改行なし）");
    } else {
        line(report, text);
    }
}

#[cfg(test)]
mod tests;
