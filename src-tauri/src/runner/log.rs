//! 実行・テスト実行・提出と、生成問題の検証の判定の、開始・終了と結果の状態を、アプリのログの `runner` の領域に書く
//! ための行（spec/non-functional/logging.md「記録する内容」のビルド・実行、ADR 0333）。
//!
//! - 開始の行は `{種類}を開始した（…）`、終了の行は `{種類}が終わった（…, 結果: …, かかった時間: … 秒）` にする。
//!   種類は `実行`・`テスト実行`・`提出`・`生成問題の検証の判定` のどれかである。括弧の中には、レッスン ID
//!   （生成問題は `gen-{generation_id}`）と言語を入れる。実行・提出では、要求の ID も入れる。
//! - 結果は、実行・テスト実行では `run.status`、提出では `submit.status` の値にする。アプリの側の失敗で終わったときは
//!   `error（code: …）` にし、エラーの `code` だけを書く。エラーの `message`・`detail` は書かない。
//! - コンパイラの診断、cargo・clang の出力、プログラムの出力、標準入力、判定結果の `detail`、メモリの検査の報告は、
//!   学習者のコードを含みうるので、書かない（spec/non-functional/logging.md「記録しない内容」）。ここで作る行には、
//!   ID、言語、状態の名前、件数、時間だけを入れる。

use std::time::{Duration, Instant};

use serde::Serialize;

use super::run::RunEvents;
use super::runs::ActiveRun;
use crate::commands::error::CommandError;
use crate::content::Language;
use crate::logging::Level;

/// 言語の名前（`rust`・`c`）。
pub fn language_name(language: Language) -> &'static str {
    match language {
        Language::Rust => "rust",
        Language::C => "c",
    }
}

/// serde で書き出したときの名前（`compile_error` など）。文字列にならないときは空。
pub fn serde_name(value: &impl Serialize) -> String {
    serde_json::to_value(value)
        .ok()
        .and_then(|value| value.as_str().map(str::to_string))
        .unwrap_or_default()
}

/// アプリの側の失敗の、結果の欄（`error（code: internal）`）。`code` だけを書く。
pub fn error_result(error: &CommandError) -> String {
    format!("error（code: {}）", serde_name(&error.code))
}

/// 開始の行の本文。`context` は括弧の中に入れる（`request_id: …, lesson_id: …, 言語: rust` など）。
pub fn started_line(what: &str, context: &str) -> String {
    format!("{what}を開始した（{context}）")
}

/// 終了の行の本文。かかった時間は、ミリ秒までの秒で書く。
pub fn finished_line(what: &str, context: &str, result: &str, elapsed: Duration) -> String {
    format!(
        "{what}が終わった（{context}, 結果: {result}, かかった時間: {:.3} 秒）",
        elapsed.as_secs_f64()
    )
}

/// 実行・テスト実行・提出の、開始と終了の行を書く。[`RunLog::start`] で開始の行を書き、終わったら
/// [`RunLog::finish`] で終了の行を書く。
pub(super) struct RunLog {
    what: &'static str,
    context: String,
    started: Instant,
}

impl RunLog {
    /// 開始の行を書く。`what` は `実行`・`テスト実行`・`提出` のどれか。
    pub(super) fn start(
        events: &dyn RunEvents,
        what: &'static str,
        active: &ActiveRun,
        language: Language,
    ) -> Self {
        let context = format!(
            "request_id: {}, lesson_id: {}, 言語: {}",
            active.request_id(),
            active.lesson_id(),
            language_name(language)
        );
        events.log(Level::Info, &started_line(what, &context));
        Self {
            what,
            context,
            started: Instant::now(),
        }
    }

    /// 終了の行を書く。`result` は結果の欄。アプリの終了で止めたときは、そのことを結果の欄に添える。
    pub(super) fn finish(
        self,
        events: &dyn RunEvents,
        level: Level,
        result: &str,
        stopped_for_app_exit: bool,
    ) {
        let result = if stopped_for_app_exit {
            format!("{result}（アプリの終了で止めた）")
        } else {
            result.to_string()
        };
        events.log(
            level,
            &finished_line(self.what, &self.context, &result, self.started.elapsed()),
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::commands::error::ErrorCode;
    use crate::runner::run::RunResultStatus;
    use crate::runner::submit::SubmitResultStatus;

    #[test]
    fn statuses_and_error_codes_are_written_with_their_serde_names() {
        assert_eq!(serde_name(&RunResultStatus::CompileError), "compile_error");
        assert_eq!(
            serde_name(&RunResultStatus::CratesUnavailable),
            "crates_unavailable"
        );
        assert_eq!(serde_name(&SubmitResultStatus::Passed), "passed");
        let error = CommandError {
            code: ErrorCode::Internal,
            message: "メッセージ".into(),
            detail: Some("詳細".into()),
        };
        // message と detail は書かない。
        assert_eq!(error_result(&error), "error（code: internal）");
    }

    #[test]
    fn lines_have_the_kind_the_context_the_result_and_the_elapsed_time() {
        let context = "request_id: r1, lesson_id: ch01-01, 言語: rust";
        assert_eq!(
            started_line("実行", context),
            "実行を開始した（request_id: r1, lesson_id: ch01-01, 言語: rust）"
        );
        assert_eq!(
            finished_line("提出", context, "wrong", Duration::from_millis(1234)),
            "提出が終わった（request_id: r1, lesson_id: ch01-01, 言語: rust, 結果: wrong, かかった時間: 1.234 秒）"
        );
        assert_eq!(language_name(Language::C), "c");
        assert_eq!(language_name(Language::Rust), "rust");
    }
}
