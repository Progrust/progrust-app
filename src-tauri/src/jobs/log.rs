//! ジョブの開始・終了・エラーと、ジョブの AI 呼び出しのエラーを、アプリのログに書く
//! （spec/non-functional/logging.md「記録する内容」）。
//!
//! - ジョブの行は `jobs` の領域に、ジョブの種類、ID、対象（`record` は試行セッションとレッスン、`analysis` は学習記録と
//!   レッスン、`generate` は `generation_id`）と一緒に書く。
//! - エラーのときは、`last_error` と同じ分類と詳細を書く（[`JobFailure::log_text`]。出力不正では、理由の 1 行目
//!   だけ）。
//! - AI 呼び出しのエラーと出力不正は、`claude` の領域にも、呼び出しの種類（`record ジョブ` など）と一緒に書く。

use chrono::NaiveDate;
use tauri::{AppHandle, Runtime};

use super::{FailureCategory, Job, JobFailure, JobStatus, JobType};
use crate::attempts::lesson_id_of;
use crate::logging::{self, Area, Level};

/// ジョブの種類の、`jobs.json` に書く値。
pub fn type_name(job_type: JobType) -> &'static str {
    match job_type {
        JobType::Record => "record",
        JobType::Analysis => "analysis",
        JobType::Rebuild => "rebuild",
        JobType::Generate => "generate",
    }
}

/// ジョブを見分けるもの（`job_id: …, session_id: …, lesson_id: …`）。括弧に入れて書く。
pub fn job_context(job: &Job) -> String {
    let mut items = vec![format!("job_id: {}", job.job_id)];
    match job.job_type {
        JobType::Record => {
            if let Some(session_id) = job.session_id.as_deref() {
                items.push(format!("session_id: {session_id}"));
                if let Some(lesson_id) = lesson_id_of(session_id) {
                    items.push(format!("lesson_id: {lesson_id}"));
                }
            }
        }
        JobType::Analysis => {
            if let Some(record_id) = job.record_id.as_deref() {
                items.push(format!("record_id: {record_id}"));
                if let Some(lesson_id) = lesson_id_of_record(record_id) {
                    items.push(format!("lesson_id: {lesson_id}"));
                }
            }
        }
        JobType::Generate => {
            if let Some(generation_id) = job.generation_id.as_deref() {
                items.push(format!("generation_id: {generation_id}"));
            }
        }
        JobType::Rebuild => {}
    }
    items.join(", ")
}

/// `record_id`（`{YYYY-MM-DD}_{lesson_id}_{連番2桁}`）の `lesson_id` の部分。形に合わないときは `None`。
fn lesson_id_of_record(record_id: &str) -> Option<&str> {
    let (date, rest) = record_id.split_at_checked(10)?;
    NaiveDate::parse_from_str(date, "%Y-%m-%d").ok()?;
    let (lesson_id, number) = rest.strip_prefix('_')?.rsplit_once('_')?;
    let is_number = number.len() == 2 && number.bytes().all(|b| b.is_ascii_digit());
    (is_number && !lesson_id.is_empty()).then_some(lesson_id)
}

/// ジョブ `job` を実行し始めたときの行。
pub fn started_line(job: &Job) -> String {
    format!(
        "{} ジョブを開始した（{}）",
        type_name(job.job_type),
        job_context(job)
    )
}

/// ジョブを実行し始めたことを書く。
pub(super) fn record_started<R: Runtime>(app: &AppHandle<R>, job: &Job) {
    logging::log(app, Level::Info, Area::Jobs, &started_line(job));
}

/// 実行し終えたジョブの、`jobs.json` に書いた後の状態の行（レベルと本文）。
///
/// - `changed`: 書いた後のジョブ。`jobs.json` から消したときは `None`。
/// - `failure`: 処理が失敗したときの失敗。成功したとき、止めたときは `None`。
/// - `stopped`: 止めて戻した・消したか。
pub fn finished_line(
    job: &Job,
    changed: Option<&Job>,
    failure: Option<&JobFailure>,
    stopped: bool,
) -> (Level, String) {
    let name = type_name(job.job_type);
    let context = job_context(job);
    let Some(changed) = changed else {
        return (
            Level::Info,
            format!("{name} ジョブを止めて、jobs.json から消した（{context}）"),
        );
    };
    match (changed.status, failure) {
        (JobStatus::Done, _) => (
            Level::Info,
            format!("{name} ジョブが終わった（結果: done, {context}）"),
        ),
        (JobStatus::Pending, _) if stopped => (
            Level::Info,
            format!("{name} ジョブを止めて、pending に戻した（{context}）"),
        ),
        (JobStatus::Pending, Some(failure)) => (
            Level::Warn,
            format!(
                "{name} ジョブが失敗した。再実行を待つ（{context}, attempts: {}, next_attempt_at: {}）: {}",
                changed.attempts,
                changed.next_attempt_at.as_deref().unwrap_or("null"),
                failure.log_text()
            ),
        ),
        (JobStatus::Failed, Some(failure)) => (
            Level::Error,
            format!(
                "{name} ジョブが失敗し、failed になった（{context}, attempts: {}）: {}",
                changed.attempts,
                failure.log_text()
            ),
        ),
        // 書いた後のジョブは、done・pending・failed のどれかで、失敗のときは失敗がある。ここには来ない。
        (status, _) => (
            Level::Info,
            format!("{name} ジョブの結果を書いた（{context}, status: {status:?}）"),
        ),
    }
}

/// 実行し終えたジョブの状態を書く（[`finished_line`]）。出力不正で失敗したときは、`claude` の領域にも書く。
pub(super) fn record_finished<R: Runtime>(
    app: &AppHandle<R>,
    job: &Job,
    changed: Option<&Job>,
    failure: Option<&JobFailure>,
    stopped: bool,
) {
    if !stopped
        && let Some(failure) = failure
        && failure.category == FailureCategory::InvalidOutput
    {
        logging::record_claude_error(app, &call_name(job.job_type), &job_context(job), failure);
    }
    let (level, message) = finished_line(job, changed, failure, stopped);
    logging::log(app, level, Area::Jobs, &message);
}

/// `claude` の領域に書く、ジョブの呼び出しの種類（`record ジョブ` など）。
pub fn call_name(job_type: JobType) -> String {
    format!("{} ジョブ", type_name(job_type))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn job(job_type: JobType) -> Job {
        Job {
            job_id: "job_20261031T133100_001".into(),
            job_type,
            session_id: None,
            record_id: None,
            generation_id: None,
            status: JobStatus::Running,
            attempts: 0,
            next_attempt_at: None,
            last_error: None,
            created_at: "2026-10-31T13:31:00+09:00".into(),
            updated_at: "2026-10-31T13:31:00+09:00".into(),
        }
    }

    /// 対象は、record は試行セッションとレッスン、analysis は学習記録とレッスン、generate は `generation_id`。
    #[test]
    fn the_target_of_each_type() {
        let mut record = job(JobType::Record);
        record.session_id = Some("20261031T130000_ch04-04".into());
        assert_eq!(
            started_line(&record),
            "record ジョブを開始した（job_id: job_20261031T133100_001, session_id: 20261031T130000_ch04-04, lesson_id: ch04-04）"
        );
        let mut analysis = job(JobType::Analysis);
        analysis.record_id = Some("2026-10-31_gen-20261031T120000-2_01".into());
        assert_eq!(
            job_context(&analysis),
            "job_id: job_20261031T133100_001, record_id: 2026-10-31_gen-20261031T120000-2_01, lesson_id: gen-20261031T120000-2"
        );
        let mut generate = job(JobType::Generate);
        generate.generation_id = Some("20261031T120000".into());
        assert_eq!(
            job_context(&generate),
            "job_id: job_20261031T133100_001, generation_id: 20261031T120000"
        );
        assert_eq!(
            job_context(&job(JobType::Rebuild)),
            "job_id: job_20261031T133100_001"
        );
    }

    /// 形に合わない試行セッション・学習記録の ID からは、レッスン ID を書かない。
    #[test]
    fn lesson_ids_are_written_only_for_ids_in_shape() {
        assert_eq!(
            lesson_id_of_record("2026-10-31_ch01-01_01"),
            Some("ch01-01")
        );
        for record_id in [
            "",
            "2026-10-31",
            "2026-10-31_ch01-01",
            "2026-10-31_ch01-01_1",
            "2026-10-31__01",
            "2026-13-31_ch01-01_01",
            "x026-10-31_ch01-01_01",
            "2026-10-31-ch01-01_01",
            "２０２６-10-31_ch01-01_01",
        ] {
            assert_eq!(lesson_id_of_record(record_id), None, "{record_id}");
        }
        let mut record = job(JobType::Record);
        record.session_id = Some("壊れた".into());
        assert_eq!(
            job_context(&record),
            "job_id: job_20261031T133100_001, session_id: 壊れた"
        );
    }

    /// 終わったときは done、失敗して再実行を待つときは WARN、failed になったときは ERROR で、分類と詳細を書く。
    #[test]
    fn finished_lines() {
        let mut record = job(JobType::Record);
        record.session_id = Some("20261031T130000_ch01-01".into());
        let context = "job_id: job_20261031T133100_001, session_id: 20261031T130000_ch01-01, lesson_id: ch01-01";

        let mut done = record.clone();
        done.status = JobStatus::Done;
        assert_eq!(
            finished_line(&record, Some(&done), None, false),
            (
                Level::Info,
                format!("record ジョブが終わった（結果: done, {context}）")
            )
        );

        let failure = JobFailure::other("API Error: 500\n\n標準エラー出力:\nwarning");
        let mut waiting = record.clone();
        waiting.status = JobStatus::Pending;
        waiting.attempts = 1;
        waiting.next_attempt_at = Some("2026-10-31T13:32:00+09:00".into());
        assert_eq!(
            finished_line(&record, Some(&waiting), Some(&failure), false),
            (
                Level::Warn,
                format!(
                    "record ジョブが失敗した。再実行を待つ（{context}, attempts: 1, next_attempt_at: 2026-10-31T13:32:00+09:00）: 分類: other, 詳細: API Error: 500\n\n標準エラー出力:\nwarning"
                )
            )
        );

        let mut failed = record.clone();
        failed.status = JobStatus::Failed;
        failed.attempts = 4;
        let timeout = JobFailure {
            category: FailureCategory::Timeout,
            detail: None,
        };
        assert_eq!(
            finished_line(&record, Some(&failed), Some(&timeout), false),
            (
                Level::Error,
                format!(
                    "record ジョブが失敗し、failed になった（{context}, attempts: 4）: 分類: timeout"
                )
            )
        );
    }

    /// 出力不正は、理由の 1 行目だけを書く。ほかの分類は、詳細をすべて書く。詳細の無い分類は、分類だけ。
    #[test]
    fn failure_texts() {
        let invalid = JobFailure::invalid_output(
            "修正を 2 回依頼しても、生成した問題が検証に通りませんでした。\n- 検証の 7: 模範解答の…\n  error[E0308]: CODE",
        );
        assert_eq!(
            invalid.log_text(),
            "分類: invalid_output, 詳細: 修正を 2 回依頼しても、生成した問題が検証に通りませんでした。"
        );
        assert_eq!(
            logging::claude_error_line("generate ジョブ", "job_id: j", &invalid),
            "generate ジョブの AI の出力が検証に通らなかった（job_id: j）: 分類: invalid_output, 詳細: 修正を 2 回依頼しても、生成した問題が検証に通りませんでした。"
        );
        let other = JobFailure::other("API Error\n\n標準エラー出力:\nwarning");
        assert_eq!(
            other.log_text(),
            "分類: other, 詳細: API Error\n\n標準エラー出力:\nwarning"
        );
        assert_eq!(
            logging::claude_error_line("質疑応答", "request_id: q1", &other),
            "質疑応答の AI 呼び出しがエラーになった（request_id: q1）: 分類: other, 詳細: API Error\n\n標準エラー出力:\nwarning"
        );
        for (category, name) in [
            (FailureCategory::NotLoggedIn, "not_logged_in"),
            (FailureCategory::RateLimited, "rate_limited"),
            (FailureCategory::Timeout, "timeout"),
        ] {
            let failure = JobFailure {
                category,
                detail: None,
            };
            assert_eq!(failure.log_text(), format!("分類: {name}"));
        }
        assert_eq!(JobFailure::other("  ").log_text(), "分類: other");
    }

    /// 止めたジョブは、戻したか消したかを書く。
    #[test]
    fn stopped_lines() {
        let rebuild = job(JobType::Rebuild);
        let mut requeued = rebuild.clone();
        requeued.status = JobStatus::Pending;
        assert_eq!(
            finished_line(&rebuild, Some(&requeued), None, true),
            (
                Level::Info,
                "rebuild ジョブを止めて、pending に戻した（job_id: job_20261031T133100_001）"
                    .to_string()
            )
        );
        // 止めて戻したときは、処理が失敗していても、失敗としては書かない（attempts を増やさない）。
        let failure = JobFailure::other("止めたので失敗した");
        assert_eq!(
            finished_line(&rebuild, Some(&requeued), Some(&failure), true).0,
            Level::Info
        );
        assert_eq!(
            finished_line(&rebuild, None, None, true),
            (
                Level::Info,
                "rebuild ジョブを止めて、jobs.json から消した（job_id: job_20261031T133100_001）"
                    .to_string()
            )
        );
    }
}
