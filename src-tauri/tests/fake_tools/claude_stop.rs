//! テスト用の偽の `claude`（spec/non-functional/testing.md「偽の claude と偽の cargo」）の、`-p` の呼び出しを
//! 止めるまで終わらないようにし、そのプロセスの番号を読む手助け。
//!
//! 出力を決めずに、止めたときにプロセスが残らないことだけを確かめるテスト（ジョブを実行する仕組みのテスト）が使う。
//! 出力を決める手助け（`claude_print.rs`）を読み込むテストは、そちらの `set_hang`・`set_spawn_child`・
//! `process_record` を使う。`claude.rs` を `claude` の名前で読み込んだモジュールの隣に読み込む
//! （`claude.rs` の先頭の説明）。

use std::fs;

use super::claude::FakeClaude;

impl FakeClaude {
    /// `-p` の呼び出しで、同じプロセスグループに終了しない子のプロセスを 1 つ作り、終了せずに止まる（応答しない）。
    pub fn hang_with_child(&self) {
        self.write_beside("spawn-child", "");
        self.write_beside("hang", "");
    }

    /// `number` 回目（1 から数える）の `-p` の呼び出しの、`claude` の pid と、作った子の pid。まだ書いていない
    /// ときは `None`。
    pub fn hanging_pids(&self, number: usize) -> Option<(i32, i32)> {
        let dir = self.call_dir(number);
        // 偽の claude は、cwd-id を、pid・child-pid の後に書く。
        fs::read_to_string(dir.join("cwd-id")).ok()?;
        let read = |name: &str| -> Option<i32> {
            let text = fs::read_to_string(dir.join(name)).ok()?;
            Some(text.parse().expect("pid の記録の形が違う"))
        };
        Some((read("pid")?, read("child-pid")?))
    }
}
