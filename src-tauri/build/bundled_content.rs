//! アプリに同梱する教材・許可クレートの定義・指示文・学習記録と分析のテンプレート・問題生成の入力に使う文書を選んで写す
//! （spec/architecture/data-locations.md「アプリ同梱データ（`{app_resources}`）」）。
//!
//! Tauri の `bundle.resources` には、ディレクトリの中の一部のファイルを除く指定が無い。
//! そこで、ビルドスクリプト（`build.rs`）が、リポジトリの `content/` から同梱するファイルだけを
//! [`STAGING_DIR`] に写し、`tauri.conf.json` の `bundle.resources` は、そのディレクトリを
//! `{app_resources}/content/` に入れる。`build.rs` と、テスト（`tests/bundled_content.rs`）から使う。

use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Component, Path, PathBuf};

/// 同梱する教材を写すディレクトリ。`src-tauri/` からの相対パスで、`tauri.conf.json` の
/// `bundle.resources` のキーと同じ。`src-tauri/gen/` は git に入れない。
pub const STAGING_DIR: &str = "gen/bundled/content/";

/// 許可クレートの定義（`runner/`）を写すディレクトリ。`STAGING_DIR` と同じく、`tauri.conf.json` の
/// `bundle.resources` のキーと同じ。
pub const RUNNER_STAGING_DIR: &str = "gen/bundled/runner/";

/// 指示文（`prompts/`）を写すディレクトリ。`STAGING_DIR` と同じく、`tauri.conf.json` の
/// `bundle.resources` のキーと同じ。
pub const PROMPTS_STAGING_DIR: &str = "gen/bundled/prompts/";

/// 学習記録・分析のテンプレートを写すディレクトリ。`STAGING_DIR` と同じく、`tauri.conf.json` の
/// `bundle.resources` のキーと同じ。
pub const TEMPLATES_STAGING_DIR: &str = "gen/bundled/templates/";

/// 問題生成の入力に使う文書を写すディレクトリ。`STAGING_DIR` と同じく、`tauri.conf.json` の
/// `bundle.resources` のキーと同じ。
pub const GENERATION_RULES_STAGING_DIR: &str = "gen/bundled/generation-rules/";

/// Tauri のビルドの処理（`tauri_build::build()`）が、開発時の起動のために、写したディレクトリを
/// 実行ファイルの隣に写すときの、ディレクトリの名前。`tauri.conf.json` の `bundle.resources` の値と同じ。
pub const COPIED_RESOURCE_DIRS: [&str; 5] = [
    "content",
    "runner",
    "prompts",
    "templates",
    "generation-rules",
];

/// ビルドスクリプトの `OUT_DIR` から、実行ファイルを置くディレクトリ（`target/debug` など）を求める。
/// Tauri のビルドの処理と同じく、`OUT_DIR`（`{実行ファイルを置くディレクトリ}/build/…/out`）を上にたどり、
/// `build` という名前のディレクトリの親を返す。
pub fn profile_dir_from_out_dir(out_dir: &Path) -> Option<&Path> {
    out_dir
        .ancestors()
        .find(|path| path.file_name().is_some_and(|name| name == "build"))
        .and_then(Path::parent)
}

/// 前のビルドで、Tauri のビルドの処理が実行ファイルの隣（`profile_dir`）に写したもの（[`COPIED_RESOURCE_DIRS`]）を消す。
///
/// Tauri のビルドの処理は、写したディレクトリのファイルを上書きして写すだけで、写したディレクトリから消えたファイルを
/// 実行ファイルの隣から消さない。そのままでは、リポジトリから消したレッスンが、開発時の起動のアプリに残る。
/// そこで、Tauri のビルドの処理の前に消し、写し直させる。無いディレクトリは飛ばす。
pub fn remove_copied_resources(profile_dir: &Path) -> io::Result<()> {
    for name in COPIED_RESOURCE_DIRS {
        match fs::remove_dir_all(profile_dir.join(name)) {
            Err(error) if error.kind() != io::ErrorKind::NotFound => return Err(error),
            _ => {}
        }
    }
    Ok(())
}

/// `runner/` から同梱するファイル。
pub const RUNNER_FILES: [&str; 2] = ["allowed-crates.toml", "Cargo.lock"];

/// 同梱するテンプレートの、原本（`documents/spec/learning-record-and-analysis/templates/`）のファイル名と、
/// 同梱するときのファイル名（`.tmpl` を取った名前。ADR 0084）。
pub const TEMPLATE_FILES: [(&str, &str); 2] = [
    ("record.md.tmpl", "record.md"),
    ("analysis.md.tmpl", "analysis.md"),
];

/// 問題生成の入力に使う文書の、原本（`documents/spec/` からの相対パス）と、同梱するときのファイル名
/// （spec/architecture/data-locations.md「アプリ同梱データ（`{app_resources}`）」、ADR 0316）。
pub const GENERATION_RULE_FILES: [(&str, &str); 3] = [
    ("content-guidelines/exercise.md", "exercise.md"),
    ("content-guidelines/practice.md", "practice.md"),
    (
        "curriculum/exercise-constraints.md",
        "exercise-constraints.md",
    ),
];

/// `content/` からの相対パスのファイルを、同梱するかどうか。
///
/// 動画のコード（`lessons/{lesson_id}/video/` のうち `script.json` と `voice/` 以外のファイル）と、
/// 動画が読み込む画像（`assets/` と `lessons/{lesson_id}/assets/`）は同梱しない。
/// 教材を作るためだけのファイル（定型のセリフの `phrases.md` と、レッスンの設計メモの
/// `lessons/{lesson_id}/design.md`）も、アプリが使わないので同梱しない。
/// `.` で始まる名前のファイルとディレクトリ（`.DS_Store` など）も、教材ではないので同梱しない。
pub fn is_bundled(relative: &Path) -> bool {
    let mut names = Vec::new();
    for component in relative.components() {
        let Component::Normal(name) = component else {
            return false;
        };
        let Some(name) = name.to_str() else {
            return false;
        };
        if name.starts_with('.') {
            return false;
        }
        names.push(name);
    }
    match names.as_slice() {
        [] | ["assets", ..] | ["phrases.md"] => false,
        ["lessons", _, "assets", ..] | ["lessons", _, "design.md"] => false,
        ["lessons", _, "video", "script.json"] => true,
        ["lessons", _, "video", "voice", _, ..] => true,
        ["lessons", _, "video", ..] => false,
        _ => true,
    }
}

/// `source`（リポジトリの `content/`）から同梱するファイルを選び、`dest` に同じ構成で写す。
///
/// 中身が同じファイルは書き直さない（ファイルの更新時刻が変わると、cargo がビルドスクリプトを
/// 実行し直すため）。`source` から消えたファイルと、同梱しなくなったファイルは、`dest` から消す。
pub fn stage(source: &Path, dest: &Path) -> io::Result<()> {
    let mut files = BTreeSet::new();
    collect(source, Path::new(""), &mut files)?;

    fs::create_dir_all(dest)?;
    for relative in &files {
        copy_if_changed(&source.join(relative), &dest.join(relative))?;
    }
    remove_unlisted(dest, Path::new(""), &files)?;
    Ok(())
}

/// `source`（リポジトリの `runner/`）から [`RUNNER_FILES`] だけを `dest` に写す。
/// 写し方は [`stage`] と同じで、`dest` にある、それ以外のファイルは消す。
pub fn stage_runner(source: &Path, dest: &Path) -> io::Result<()> {
    fs::create_dir_all(dest)?;
    let files: BTreeSet<PathBuf> = RUNNER_FILES.iter().map(PathBuf::from).collect();
    for relative in &files {
        copy_if_changed(&source.join(relative), &dest.join(relative))?;
    }
    remove_unlisted(dest, Path::new(""), &files)
}

/// `prompts/` の直下のファイル名 `name` を、同梱するかどうか（spec/architecture/data-locations.md
/// 「アプリ同梱データ（`{app_resources}`）」）。拡張子が `.md` のファイルだけを同梱する。
/// `.` で始まる名前のファイル（`.DS_Store` など）は同梱しない。
pub fn is_bundled_prompt(name: &str) -> bool {
    !name.starts_with('.') && name.len() > ".md".len() && name.ends_with(".md")
}

/// `source`（リポジトリの `prompts/`）の直下の、同梱するファイル（[`is_bundled_prompt`]）だけを `dest` に写す。
/// サブディレクトリの中は写さない。写し方は [`stage`] と同じで、`dest` にある、それ以外のファイルは消す。
pub fn stage_prompts(source: &Path, dest: &Path) -> io::Result<()> {
    let mut files = BTreeSet::new();
    for entry in fs::read_dir(source)? {
        let entry = entry?;
        if !entry.file_type()?.is_file() {
            continue;
        }
        if let Some(name) = entry.file_name().to_str()
            && is_bundled_prompt(name)
        {
            files.insert(PathBuf::from(name));
        }
    }

    fs::create_dir_all(dest)?;
    for relative in &files {
        copy_if_changed(&source.join(relative), &dest.join(relative))?;
    }
    remove_unlisted(dest, Path::new(""), &files)
}

/// `source`（リポジトリの `documents/spec/learning-record-and-analysis/templates/`）から、[`TEMPLATE_FILES`] の
/// テンプレートだけを、`.tmpl` を取った名前で `dest` に写す。写し方は [`stage`] と同じで、`dest` にある、
/// それ以外のファイルは消す。
pub fn stage_templates(source: &Path, dest: &Path) -> io::Result<()> {
    fs::create_dir_all(dest)?;
    let mut files = BTreeSet::new();
    for (original, bundled) in TEMPLATE_FILES {
        copy_if_changed(&source.join(original), &dest.join(bundled))?;
        files.insert(PathBuf::from(bundled));
    }
    remove_unlisted(dest, Path::new(""), &files)
}

/// `source`（リポジトリの `documents/spec/`）から、[`GENERATION_RULE_FILES`] の文書だけを、同梱するときのファイル名で
/// `dest` に写す。写し方は [`stage`] と同じで、`dest` にある、それ以外のファイルは消す。
pub fn stage_generation_rules(source: &Path, dest: &Path) -> io::Result<()> {
    fs::create_dir_all(dest)?;
    let mut files = BTreeSet::new();
    for (original, bundled) in GENERATION_RULE_FILES {
        copy_if_changed(&source.join(original), &dest.join(bundled))?;
        files.insert(PathBuf::from(bundled));
    }
    remove_unlisted(dest, Path::new(""), &files)
}

/// `from` を `to` に写す。`to` が既に同じ中身なら書き直さない。
fn copy_if_changed(from: &Path, to: &Path) -> io::Result<()> {
    let content = fs::read(from)?;
    if fs::read(to).is_ok_and(|existing| existing == content) {
        return Ok(());
    }
    if let Some(parent) = to.parent() {
        fs::create_dir_all(parent)?;
    }
    fs::write(to, content)
}

/// `source` の下の同梱するファイルを、`source` からの相対パスで集める。
fn collect(source: &Path, relative: &Path, files: &mut BTreeSet<PathBuf>) -> io::Result<()> {
    let mut entries = fs::read_dir(source.join(relative))?.collect::<Result<Vec<_>, _>>()?;
    entries.sort_by_key(|entry| entry.file_name());
    for entry in entries {
        let path = relative.join(entry.file_name());
        if entry.path().is_dir() {
            collect(source, &path, files)?;
        } else if is_bundled(&path) {
            files.insert(path);
        }
    }
    Ok(())
}

/// `dest` の下の、`files` に無いファイルと、空になったディレクトリを消す。
fn remove_unlisted(dest: &Path, relative: &Path, files: &BTreeSet<PathBuf>) -> io::Result<()> {
    for entry in fs::read_dir(dest.join(relative))? {
        let entry = entry?;
        let path = relative.join(entry.file_name());
        if entry.file_type()?.is_dir() {
            remove_unlisted(dest, &path, files)?;
            if fs::read_dir(entry.path())?.next().is_none() {
                fs::remove_dir(entry.path())?;
            }
        } else if !files.contains(&path) {
            fs::remove_file(entry.path())?;
        }
    }
    Ok(())
}
