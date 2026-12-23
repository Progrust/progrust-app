//! 本番ビルドの設定（`Cargo.toml` の `[profile.release]`。spec/architecture/development-environment.md
//! 「開発で使うコマンド」、ADR 0369）を確かめる。

use std::fs;
use std::path::Path;

/// `panic = "abort"` にすると、取り消された音声の読み込みに wry が答えたときの例外と、アプリの `catch_unwind` を
/// 受け止められず、アプリが落ちる。
#[test]
fn the_release_build_unwinds_on_panic() {
    let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("Cargo.toml");
    let manifest: toml::Table = fs::read_to_string(path).unwrap().parse().unwrap();
    let panic = manifest["profile"]["release"].get("panic");
    assert!(
        panic.is_none_or(|value| value.as_str() == Some("unwind")),
        "[profile.release] の panic は unwind のままにする: {panic:?}"
    );
}
