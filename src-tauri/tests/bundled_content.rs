//! アプリに同梱する教材・許可クレートの定義・指示文・テンプレート・問題生成の文書（spec/architecture/data-locations.md
//! 「アプリ同梱データ（`{app_resources}`）」）を確かめる。
//! 同梱するファイルは、ビルドスクリプトが `build/bundled_content.rs` で選んで写す。

#[path = "../build/bundled_content.rs"]
mod bundled_content;

use std::collections::BTreeSet;
use std::fs;
use std::path::Path;

use serde_json::{Value, json};

/// 同梱するファイル。
const BUNDLED: [&str; 14] = [
    "chapters.json",
    "elements.json",
    "voice.json",
    "readings.json",
    "lessons/ch01-hello/lesson.json",
    "lessons/ch01-hello/video/script.json",
    "lessons/ch01-hello/video/voice/s1.m4a",
    "lessons/ch01-hello/video/voice/s2.m4a",
    "lessons/ch01-hello/exercise/problem.md",
    "lessons/ch01-hello/exercise/explanation.md",
    "lessons/ch01-hello/exercise/starter/src/main.rs",
    "lessons/ch01-hello/exercise/solution/src/main.rs",
    "lessons/ch01-hello/exercise/cases.json",
    "lessons/ch02-test/exercise/judge_tests.rs",
];

/// 同梱しないファイル（動画のコードと、動画が読み込む画像と、定型のセリフと、レッスンの設計メモと、
/// `.` で始まる名前のファイル）。
const NOT_BUNDLED: [&str; 13] = [
    "assets/common.png",
    "lessons/ch01-hello/assets/scene.png",
    "lessons/ch01-hello/video/index.tsx",
    "lessons/ch01-hello/video/scenes/Intro.tsx",
    "lessons/ch01-hello/video/timeline.ts",
    "lessons/ch01-hello/video/lesson.css",
    "lessons/ch01-hello/video/durations.json",
    "lessons/ch01-hello/video/cue-reference.json",
    "phrases.md",
    "lessons/ch01-hello/design.md",
    ".DS_Store",
    "lessons/ch01-hello/video/voice/.DS_Store",
    "lessons/.hidden/lesson.json",
];

fn write_files(root: &Path, files: &[&str]) {
    for file in files {
        let path = root.join(file);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(&path, format!("{file} の中身")).unwrap();
    }
}

/// `root` の下のファイルを、`root` からの相対パス（`/` 区切り）で集める。
fn list_files(root: &Path) -> BTreeSet<String> {
    fn walk(root: &Path, dir: &Path, files: &mut BTreeSet<String>) {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                walk(root, &path, files);
            } else {
                let relative = path.strip_prefix(root).unwrap();
                files.insert(relative.to_str().unwrap().replace('\\', "/"));
            }
        }
    }
    let mut files = BTreeSet::new();
    walk(root, root, &mut files);
    files
}

fn strings(files: &[&str]) -> BTreeSet<String> {
    files.iter().map(|file| file.to_string()).collect()
}

#[test]
fn stages_content_without_video_code_and_images() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("content");
    let dest = temp.path().join("staged");
    write_files(&source, &BUNDLED);
    write_files(&source, &NOT_BUNDLED);

    bundled_content::stage(&source, &dest).unwrap();

    assert_eq!(list_files(&dest), strings(&BUNDLED));
    for file in BUNDLED {
        assert_eq!(
            fs::read_to_string(dest.join(file)).unwrap(),
            format!("{file} の中身")
        );
    }
}

/// `content/lessons/` にレッスンが 1 つも無くても写せる。
#[test]
fn stages_content_without_lessons() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("content");
    let dest = temp.path().join("staged");
    write_files(&source, &["chapters.json", "elements.json"]);

    bundled_content::stage(&source, &dest).unwrap();

    assert_eq!(
        list_files(&dest),
        strings(&["chapters.json", "elements.json"])
    );
}

/// 写し直すと、変わったファイルを書き直し、消えたファイルと同梱しないファイルを消す。
#[test]
fn restaging_follows_changes_in_source() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("content");
    let dest = temp.path().join("staged");
    write_files(&source, &BUNDLED);
    bundled_content::stage(&source, &dest).unwrap();

    fs::write(source.join("chapters.json"), "変えた中身").unwrap();
    fs::remove_dir_all(source.join("lessons/ch02-test")).unwrap();
    fs::remove_file(source.join("lessons/ch01-hello/video/voice/s2.m4a")).unwrap();
    // 前に写したもののうち、同梱しないファイル（前の版で写したものなど）も消す。
    write_files(&dest, &["lessons/ch01-hello/video/index.tsx"]);

    bundled_content::stage(&source, &dest).unwrap();

    let expected: BTreeSet<String> = strings(&BUNDLED)
        .into_iter()
        .filter(|file| !file.starts_with("lessons/ch02-test/") && !file.ends_with("voice/s2.m4a"))
        .collect();
    assert_eq!(list_files(&dest), expected);
    assert_eq!(
        fs::read_to_string(dest.join("chapters.json")).unwrap(),
        "変えた中身"
    );
    assert!(
        !dest.join("lessons/ch02-test").exists(),
        "空になったディレクトリを消す"
    );
}

/// 中身が同じファイルは書き直さない（cargo がビルドスクリプトを実行し直し続けないように）。
#[test]
fn restaging_keeps_unchanged_files() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("content");
    let dest = temp.path().join("staged");
    write_files(&source, &BUNDLED);
    bundled_content::stage(&source, &dest).unwrap();
    let staged = dest.join("lessons/ch01-hello/lesson.json");
    let old_time = std::time::SystemTime::UNIX_EPOCH + std::time::Duration::from_secs(1_000_000);
    fs::File::options()
        .write(true)
        .open(&staged)
        .unwrap()
        .set_modified(old_time)
        .unwrap();

    bundled_content::stage(&source, &dest).unwrap();

    assert_eq!(fs::metadata(&staged).unwrap().modified().unwrap(), old_time);
}

fn tauri_conf() -> Value {
    serde_json::from_str(include_str!("../tauri.conf.json")).expect("tauri.conf.json を読めない")
}

/// `bundle.resources` は、写したディレクトリだけを `{app_resources}/content/`・`runner/`・`prompts/`・`templates/`・
/// `generation-rules/` に入れる。
#[test]
fn bundle_resources_point_to_staging_dir() {
    assert_eq!(
        tauri_conf()["bundle"]["resources"],
        json!({
            (bundled_content::STAGING_DIR): "content/",
            (bundled_content::RUNNER_STAGING_DIR): "runner/",
            (bundled_content::PROMPTS_STAGING_DIR): "prompts/",
            (bundled_content::TEMPLATES_STAGING_DIR): "templates/",
            (bundled_content::GENERATION_RULES_STAGING_DIR): "generation-rules/",
        })
    );
}

/// 実行ファイルの隣に写されるディレクトリの名前（[`bundled_content::COPIED_RESOURCE_DIRS`]）は、
/// `bundle.resources` の値と同じである。
#[test]
fn copied_resource_dirs_match_bundle_resources() {
    let conf = tauri_conf();
    let values: BTreeSet<String> = conf["bundle"]["resources"]
        .as_object()
        .unwrap()
        .values()
        .map(|value| value.as_str().unwrap().trim_end_matches('/').to_string())
        .collect();
    assert_eq!(values, strings(&bundled_content::COPIED_RESOURCE_DIRS));
}

/// `OUT_DIR` から、実行ファイルを置くディレクトリを求める（stable の cargo の形と、新しい nightly の cargo の形）。
#[test]
fn profile_dir_is_found_from_out_dir() {
    for out_dir in [
        "/app/src-tauri/target/debug/build/progrust-63ba68eead531e35/out",
        "/app/src-tauri/target/debug/build/progrust/63ba68eead531e35/out",
    ] {
        assert_eq!(
            bundled_content::profile_dir_from_out_dir(Path::new(out_dir)),
            Some(Path::new("/app/src-tauri/target/debug")),
            "{out_dir}"
        );
    }
    assert_eq!(
        bundled_content::profile_dir_from_out_dir(Path::new("/app/out")),
        None
    );
}

/// 前のビルドで実行ファイルの隣に写したディレクトリを消し、実行ファイルなど、ほかのものは残す。
/// 無いディレクトリがあっても失敗しない。
#[test]
fn removes_resources_copied_by_previous_build() {
    let temp = tempfile::tempdir().unwrap();
    let profile_dir = temp.path();
    write_files(
        profile_dir,
        &[
            "progrust",
            "build/progrust-1234/out/file",
            "content/chapters.json",
            "content/lessons/old-lesson/lesson.json",
            "runner/Cargo.lock",
            "prompts/record.md",
            "templates/record.md",
        ],
    );

    bundled_content::remove_copied_resources(profile_dir).unwrap();

    assert_eq!(
        list_files(profile_dir),
        strings(&["progrust", "build/progrust-1234/out/file"])
    );
}

/// 開発時の起動で実行ファイルの隣に写された教材は、写したディレクトリの中身と同じである
/// （リポジトリから消したレッスンが残らない）。
#[test]
fn content_copied_next_to_executable_matches_staging_dir() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let profile_dir = Path::new(env!("CARGO_BIN_EXE_progrust")).parent().unwrap();
    assert_eq!(
        list_files(&profile_dir.join("content")),
        list_files(&manifest_dir.join(bundled_content::STAGING_DIR))
    );
}

/// ビルドスクリプトが、リポジトリの `content/` から写したものと、写したディレクトリの中身が同じである。
#[test]
fn staging_dir_matches_repository_content() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let temp = tempfile::tempdir().unwrap();
    bundled_content::stage(&manifest_dir.join("../content"), temp.path()).unwrap();
    assert_eq!(
        list_files(&manifest_dir.join(bundled_content::STAGING_DIR)),
        list_files(temp.path())
    );
}

/// 同梱する `runner/` のファイル。
const RUNNER: [&str; 2] = ["allowed-crates.toml", "Cargo.lock"];

/// `runner/` からは、`allowed-crates.toml` と `Cargo.lock` だけを写し、ほかのファイルは写さない。
#[test]
fn stages_runner_files_only() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("runner");
    let dest = temp.path().join("staged");
    write_files(&source, &RUNNER);
    write_files(&source, &["memo.md", ".DS_Store"]);
    write_files(&dest, &["old.txt"]);

    bundled_content::stage_runner(&source, &dest).unwrap();

    assert_eq!(list_files(&dest), strings(&RUNNER));
    assert_eq!(
        fs::read_to_string(dest.join("Cargo.lock")).unwrap(),
        "Cargo.lock の中身"
    );
}

/// 写したディレクトリと、開発時の起動で実行ファイルの隣に写されたものに、
/// リポジトリの `runner/` の 2 つのファイルが入っている。
#[test]
fn runner_files_are_staged_and_copied_next_to_executable() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let repository = manifest_dir.join("../runner");
    // アプリの実行ファイル（`progrust`）の隣が、Tauri のビルドが資料を写す場所になる。
    let profile_dir = Path::new(env!("CARGO_BIN_EXE_progrust"))
        .parent()
        .unwrap()
        .to_path_buf();
    for dir in [
        manifest_dir.join(bundled_content::RUNNER_STAGING_DIR),
        profile_dir.join("runner"),
    ] {
        assert_eq!(list_files(&dir), strings(&RUNNER), "{}", dir.display());
        for file in RUNNER {
            assert_eq!(
                fs::read(dir.join(file)).unwrap(),
                fs::read(repository.join(file)).unwrap(),
                "{}",
                dir.join(file).display()
            );
        }
    }
}

/// 同梱する指示文（spec/claude-integration/prompts.md）。
const PROMPTS: [&str; 5] = [
    "chat-video.md",
    "chat-explanation.md",
    "record.md",
    "generate.md",
    "generate-fix.md",
];

/// `prompts/` からは、直下の `.md` のファイルだけを写す。サブディレクトリの中と、`.md` 以外のファイルと、
/// `.` で始まる名前のファイルは写さない。前に写した、いまは無いファイルは消す。
#[test]
fn stages_prompt_markdown_files_only() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("prompts");
    let dest = temp.path().join("staged");
    write_files(&source, &PROMPTS);
    write_files(
        &source,
        &[
            "memo.txt",
            ".DS_Store",
            ".hidden.md",
            "drafts/chat-video.md",
            ".md",
        ],
    );
    write_files(&dest, &["old.md", "drafts/old.md"]);

    bundled_content::stage_prompts(&source, &dest).unwrap();

    assert_eq!(list_files(&dest), strings(&PROMPTS));
    assert!(
        !dest.join("drafts").exists(),
        "空になったディレクトリを消す"
    );
    assert_eq!(
        fs::read_to_string(dest.join("chat-video.md")).unwrap(),
        "chat-video.md の中身"
    );
}

/// 写したディレクトリと、開発時の起動で実行ファイルの隣に写されたもの（本番ビルドで
/// `{app_resources}/prompts/` に入るものと同じ）に、リポジトリの `prompts/` の
/// `chat-video.md`・`chat-explanation.md`・`record.md`・`generate.md`・`generate-fix.md` が入っている。
#[test]
fn prompt_files_are_staged_and_copied_next_to_executable() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let repository = manifest_dir.join("../prompts");
    let profile_dir = Path::new(env!("CARGO_BIN_EXE_progrust"))
        .parent()
        .unwrap()
        .to_path_buf();
    for dir in [
        manifest_dir.join(bundled_content::PROMPTS_STAGING_DIR),
        profile_dir.join("prompts"),
    ] {
        let files = list_files(&dir);
        for file in PROMPTS {
            assert!(files.contains(file), "{} に {file} が無い", dir.display());
            assert_eq!(
                fs::read(dir.join(file)).unwrap(),
                fs::read(repository.join(file)).unwrap(),
                "{}",
                dir.join(file).display()
            );
        }
    }
}

/// ビルドスクリプトが、リポジトリの `prompts/` から写したものと、写したディレクトリの中身が同じである。
#[test]
fn prompts_staging_dir_matches_repository_prompts() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let temp = tempfile::tempdir().unwrap();
    bundled_content::stage_prompts(&manifest_dir.join("../prompts"), temp.path()).unwrap();
    assert_eq!(
        list_files(&manifest_dir.join(bundled_content::PROMPTS_STAGING_DIR)),
        list_files(temp.path())
    );
}

/// 同梱するテンプレート（`.tmpl` を取った名前。spec/architecture/data-locations.md「アプリ同梱データ（`{app_resources}`）」）。
const TEMPLATES: [&str; 2] = ["record.md", "analysis.md"];

/// テンプレートは、`record.md.tmpl` と `analysis.md.tmpl` だけを、`.tmpl` を取った名前で写す。ほかのファイルは写さず、
/// 前に写した、いまは無いファイルは消す。
#[test]
fn stages_templates_without_tmpl_suffix() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("templates");
    let dest = temp.path().join("staged");
    write_files(
        &source,
        &["record.md.tmpl", "analysis.md.tmpl", "memo.md", ".DS_Store"],
    );
    write_files(&dest, &["old.md", "record.md.tmpl"]);

    bundled_content::stage_templates(&source, &dest).unwrap();

    assert_eq!(list_files(&dest), strings(&TEMPLATES));
    assert_eq!(
        fs::read_to_string(dest.join("record.md")).unwrap(),
        "record.md.tmpl の中身"
    );
    assert_eq!(
        fs::read_to_string(dest.join("analysis.md")).unwrap(),
        "analysis.md.tmpl の中身"
    );
}

/// 写したディレクトリと、開発時の起動で実行ファイルの隣に写されたもの（本番ビルドで
/// `{app_resources}/templates/` に入るものと同じ）に、リポジトリのテンプレートが `.tmpl` を取った名前で入っている。
#[test]
fn templates_are_staged_and_copied_next_to_executable() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let repository = manifest_dir.join("../documents/spec/learning-record-and-analysis/templates");
    let profile_dir = Path::new(env!("CARGO_BIN_EXE_progrust"))
        .parent()
        .unwrap()
        .to_path_buf();
    for dir in [
        manifest_dir.join(bundled_content::TEMPLATES_STAGING_DIR),
        profile_dir.join("templates"),
    ] {
        assert_eq!(list_files(&dir), strings(&TEMPLATES), "{}", dir.display());
        for file in TEMPLATES {
            assert_eq!(
                fs::read(dir.join(file)).unwrap(),
                fs::read(repository.join(format!("{file}.tmpl"))).unwrap(),
                "{}",
                dir.join(file).display()
            );
        }
    }
}

/// 同梱する問題生成の文書（spec/architecture/data-locations.md「アプリ同梱データ（`{app_resources}`）」）。
const GENERATION_RULES: [&str; 3] = ["exercise.md", "practice.md", "exercise-constraints.md"];

/// 問題生成の文書は、`documents/spec/` の 3 つの文書だけを、ファイル名だけにして写す。同じディレクトリのほかの文書
/// （C の章の教材の作成ルールなど）は写さず、前に写した、いまは無いファイルは消す。
#[test]
fn stages_generation_rules_only() {
    let temp = tempfile::tempdir().unwrap();
    let source = temp.path().join("spec");
    let dest = temp.path().join("staged");
    write_files(
        &source,
        &[
            "content-guidelines/exercise.md",
            "content-guidelines/practice.md",
            "content-guidelines/c-lessons.md",
            "content-guidelines/.DS_Store",
            "curriculum/exercise-constraints.md",
            "curriculum/index.md",
        ],
    );
    write_files(&dest, &["old.md", "content-guidelines/exercise.md"]);

    bundled_content::stage_generation_rules(&source, &dest).unwrap();

    assert_eq!(list_files(&dest), strings(&GENERATION_RULES));
    assert_eq!(
        fs::read_to_string(dest.join("exercise-constraints.md")).unwrap(),
        "curriculum/exercise-constraints.md の中身"
    );
    assert_eq!(
        fs::read_to_string(dest.join("practice.md")).unwrap(),
        "content-guidelines/practice.md の中身"
    );
}

/// 写したディレクトリと、開発時の起動で実行ファイルの隣に写されたもの（本番ビルドで
/// `{app_resources}/generation-rules/` に入るものと同じ）に、リポジトリの 3 つの文書が入っている。
#[test]
fn generation_rules_are_staged_and_copied_next_to_executable() {
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let spec = manifest_dir.join("../documents/spec");
    let profile_dir = Path::new(env!("CARGO_BIN_EXE_progrust"))
        .parent()
        .unwrap()
        .to_path_buf();
    for dir in [
        manifest_dir.join(bundled_content::GENERATION_RULES_STAGING_DIR),
        profile_dir.join("generation-rules"),
    ] {
        assert_eq!(
            list_files(&dir),
            strings(&GENERATION_RULES),
            "{}",
            dir.display()
        );
        for (original, bundled) in bundled_content::GENERATION_RULE_FILES {
            assert_eq!(
                fs::read(dir.join(bundled)).unwrap(),
                fs::read(spec.join(original)).unwrap(),
                "{}",
                dir.join(bundled).display()
            );
        }
    }
}
