//! テスト用の偽の `claude`（spec/non-functional/testing.md「偽の claude と偽の cargo」）の、ジョブの呼び出し
//! （`--include-partial-messages` を付けない `-p`）の出力と、呼び出しごとに出力と動きを変える手助け。
//!
//! `claude.rs` を `claude` の名前で読み込んだモジュールの隣に読み込む（`claude.rs` の先頭の説明）。

use serde_json::{Value, json};

use super::claude::FakeClaude;

impl FakeClaude {
    /// `number` 回目（1 から数える。`--version` の呼び出しも数える）の呼び出しでだけ、`-p` の呼び出しで標準出力に
    /// 書く内容を `stdout` にする。ほかの呼び出しは、番号を付けないファイルのとおりに動く。
    pub fn set_stdout_for_call(&self, number: usize, stdout: &str) {
        self.write_beside(&format!("stdout.{number}"), stdout);
    }

    /// `number` 回目の呼び出しでだけ、`-p` の呼び出しで、標準出力と標準エラー出力を書いた後、終了せずに止まる。
    pub fn set_hang_for_call(&self, number: usize) {
        self.write_beside(&format!("hang.{number}"), "");
    }
}

/// ジョブの呼び出しで、`text` を結果（最後の `result` の行の `result`）として成功で終わる stream-json の出力
/// （spec/claude-integration/invocation.md「出力形式」）。行の種類と順は、`claude_print.rs` の `stream_json` と同じく
/// 実物に合わせ、アプリが読む項目と、行を見分ける項目だけを入れる。
pub fn job_result(text: &str) -> String {
    const SESSION_ID: &str = "00000000-0000-4000-8000-000000000000";
    let lines: [Value; 3] = [
        json!({ "type": "system", "subtype": "init", "session_id": SESSION_ID }),
        json!({
            "type": "assistant",
            "message": {
                "model": "claude-opus-5-5",
                "role": "assistant",
                "content": [{ "type": "text", "text": text }],
            },
            "parent_tool_use_id": null,
            "session_id": SESSION_ID,
        }),
        json!({
            "type": "result",
            "subtype": "success",
            "is_error": false,
            "result": text,
            "api_error_status": null,
            "terminal_reason": "completed",
            "num_turns": 1,
            "session_id": SESSION_ID,
        }),
    ];
    lines.iter().map(|line| format!("{line}\n")).collect()
}
