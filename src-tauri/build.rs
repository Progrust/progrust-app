#[path = "build/bundled_content.rs"]
mod bundled_content;

use std::path::Path;

fn main() {
    // 同梱する教材と許可クレートの定義と指示文とテンプレートと問題生成の文書を、`tauri.conf.json` の `bundle.resources` が指すディレクトリに写す。
    // `tauri_build::build()` が、開発時の起動のために、そのディレクトリを実行ファイルの隣へ写すので、先に行う。
    let manifest_dir = Path::new(env!("CARGO_MANIFEST_DIR"));
    let content = manifest_dir.join("../content");
    println!("cargo:rerun-if-changed={}", content.display());
    bundled_content::stage(&content, &manifest_dir.join(bundled_content::STAGING_DIR))
        .expect("同梱する教材を写せない");

    // 許可クレートの定義（`runner/`）も、同じように写す。
    let runner = manifest_dir.join("../runner");
    println!("cargo:rerun-if-changed={}", runner.display());
    bundled_content::stage_runner(
        &runner,
        &manifest_dir.join(bundled_content::RUNNER_STAGING_DIR),
    )
    .expect("同梱する許可クレートの定義を写せない");

    // 指示文（`prompts/`）も、同じように写す。
    let prompts = manifest_dir.join("../prompts");
    println!("cargo:rerun-if-changed={}", prompts.display());
    bundled_content::stage_prompts(
        &prompts,
        &manifest_dir.join(bundled_content::PROMPTS_STAGING_DIR),
    )
    .expect("同梱する指示文を写せない");

    // 学習記録・分析のテンプレートも、同じように、`.tmpl` を取った名前で写す。
    let templates = manifest_dir.join("../documents/spec/learning-record-and-analysis/templates");
    println!("cargo:rerun-if-changed={}", templates.display());
    bundled_content::stage_templates(
        &templates,
        &manifest_dir.join(bundled_content::TEMPLATES_STAGING_DIR),
    )
    .expect("同梱するテンプレートを写せない");

    // 問題生成の入力に使う 3 つの文書も、同じように写す。`documents/spec/` のほかの文書を変えたときに
    // ビルドスクリプトを実行し直さないように、写す文書だけを見張る。
    let spec = manifest_dir.join("../documents/spec");
    for (original, _) in bundled_content::GENERATION_RULE_FILES {
        println!("cargo:rerun-if-changed={}", spec.join(original).display());
    }
    bundled_content::stage_generation_rules(
        &spec,
        &manifest_dir.join(bundled_content::GENERATION_RULES_STAGING_DIR),
    )
    .expect("同梱する問題生成の文書を写せない");

    // 前のビルドで実行ファイルの隣に写したものを消し、`tauri_build::build()` に写し直させる。
    // Tauri のビルドは上書きして写すだけで、リポジトリから消したファイル（消したレッスンなど）を消さないため。
    let out_dir = std::path::PathBuf::from(std::env::var_os("OUT_DIR").expect("OUT_DIR が無い"));
    let profile_dir = bundled_content::profile_dir_from_out_dir(&out_dir)
        .expect("OUT_DIR から実行ファイルを置くディレクトリを求められない");
    bundled_content::remove_copied_resources(profile_dir)
        .expect("前のビルドで実行ファイルの隣に写したものを消せない");

    tauri_build::build()
}
