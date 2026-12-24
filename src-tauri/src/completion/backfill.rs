//! C のレッスンを学習記録の対象にする前に終えた、C のレッスンの試行セッションの記録ジョブを、1 度だけ補う
//! （spec/learning-record-and-analysis/attempt-log.md「C のレッスンの過去の試行セッション」、ADR 0374）。
//!
//! - アプリの起動のとき、[`super::end_all_passed_sessions_of_app`] の前に呼ぶ。補う記録ジョブは、これから登録する
//!   記録ジョブより古いセッションのものなので、先に登録する。
//! - 済んだら `{app_data_dir}/c-record-backfill.json` を書き、次の起動からは何もしない。学習記録を手で消しても、
//!   作り直さない。1 件でも登録できなかったときと、教材や試行ログを読めなかったときは書かず、次の起動でやり直す。
//!   やり直しても、記録ジョブか学習記録のあるセッションには登録しないので、重ならない。

use chrono::DateTime;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Manager, Runtime};

use super::EndSessionError;
use crate::attempts::{ATTEMPTS_DIR, AttemptLog, lesson_id_of};
use crate::content::{ContentDir, ContentError, Language};
use crate::jobs::JobType;
use crate::jobs::executor::{NewJob, register_job};
use crate::progress::now_string;
use crate::records::RECORDS_DIR;
use crate::storage::{AppDataDir, StorageError};

/// 補い終えたことを書くファイルの、`{app_data_dir}` からの相対パス。
const BACKFILL_FILE: &str = "c-record-backfill.json";

/// `c-record-backfill.json` の `schema_version`。
const SCHEMA_VERSION: u64 = 1;

/// `c-record-backfill.json` の中身。
#[derive(Debug, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
struct Backfill {
    schema_version: u64,
    /// 補い終えた日時。
    completed_at: String,
}

/// 補った結果。
#[derive(Debug, Default)]
pub struct BackfilledSessions {
    /// 記録ジョブを登録したセッションの ID（登録した順）。
    pub registered: Vec<String>,
    /// 補えなかったときの失敗。1 件でもあれば、次の起動でやり直す。
    pub errors: Vec<EndSessionError>,
}

/// アプリの起動のときに呼ぶ。アプリの状態に置いた [`AppDataDir`] と [`ContentDir`] を使い、記録ジョブは
/// [`register_job`] で登録する。どちらかが置かれていないときは、何もしない。
pub fn backfill_c_records_of_app<R: Runtime>(app: &AppHandle<R>) -> BackfilledSessions {
    let (Some(data_dir), Some(content)) =
        (app.try_state::<AppDataDir>(), app.try_state::<ContentDir>())
    else {
        return BackfilledSessions::default();
    };
    data_dir.backfill_c_records(&content, |session_id| {
        register_job(app, NewJob::Record { session_id }).map(|_| ())
    })
}

impl AppDataDir {
    /// C のレッスンの、正解して終わっている（`passed_at` と `ended_at` がある）試行セッションのうち、学習記録も
    /// 記録ジョブも無いものの記録ジョブを、正解した日時の古い順に登録する。1 度済んだら、何もしない。
    pub fn backfill_c_records(
        &self,
        content: &ContentDir,
        mut register_record_job: impl FnMut(&str) -> Result<(), StorageError>,
    ) -> BackfilledSessions {
        let mut result = BackfilledSessions::default();
        match self.read_optional_versioned_json::<Backfill>(BACKFILL_FILE, SCHEMA_VERSION) {
            Ok(loaded) if loaded.value.is_some() => return result,
            Ok(_) => {}
            Err(error) => {
                result.errors.push(error.into());
                return result;
            }
        }

        let sessions = match self.c_sessions_without_records(content, &mut result.errors) {
            Ok(sessions) => sessions,
            Err(error) => {
                result.errors.push(error);
                return result;
            }
        };
        for session_id in sessions {
            match register_record_job(&session_id) {
                Ok(()) => result.registered.push(session_id),
                Err(error) => result.errors.push(error.into()),
            }
        }
        if result.errors.is_empty() {
            let done = Backfill {
                schema_version: SCHEMA_VERSION,
                completed_at: now_string(),
            };
            if let Err(error) = self.write_json(BACKFILL_FILE, &done) {
                result.errors.push(error.into());
            }
        }
        result
    }

    /// 補うセッションの ID を、正解した日時の古い順に返す。1 件だけ読めなかった試行ログの失敗は、`errors` に入れて
    /// 残りを続ける。
    fn c_sessions_without_records(
        &self,
        content: &ContentDir,
        errors: &mut Vec<EndSessionError>,
    ) -> Result<Vec<String>, EndSessionError> {
        let mut sessions: Vec<AttemptLog> = Vec::new();
        for session_id in self.list_json_stems(ATTEMPTS_DIR)? {
            let Some(lesson_id) = lesson_id_of(&session_id) else {
                continue;
            };
            // 教材に無いレッスン（生成問題を含む）は、対象にしない。
            match content.lesson_language(lesson_id) {
                Ok(Language::C) => {}
                Ok(Language::Rust) | Err(ContentError::LessonNotFound { .. }) => continue,
                Err(error) => return Err(error.into()),
            }
            match self.read_attempt_log(&session_id) {
                Ok(Some(log)) if log.passed_at.is_some() && log.ended_at.is_some() => {
                    sessions.push(log);
                }
                Ok(_) => {}
                Err(error) => errors.push(error.into()),
            }
        }
        if sessions.is_empty() {
            return Ok(Vec::new());
        }

        let jobs = self.read_jobs()?.jobs;
        // 学習記録は、解析せずに、書いてある `session_id` で探す。解析できない学習記録があるセッションにも、もう
        // 1 つ作らないためである。
        let mut records: Vec<String> = Vec::new();
        for file_name in self.list_file_names(RECORDS_DIR, ".md")? {
            if let Some(bytes) = self.read_bytes(format!("{RECORDS_DIR}/{file_name}"))? {
                records.push(String::from_utf8_lossy(&bytes).into_owned());
            }
        }
        sessions.retain(|log| {
            let has_job = jobs.iter().any(|job| {
                job.job_type == JobType::Record
                    && job.session_id.as_deref() == Some(log.session_id.as_str())
            });
            !has_job && !records.iter().any(|text| text.contains(&log.session_id))
        });
        sessions.sort_by_cached_key(|log| {
            let passed_at = log.passed_at.as_deref().unwrap_or_default();
            (
                DateTime::parse_from_rfc3339(passed_at).ok(),
                log.session_id.clone(),
            )
        });
        Ok(sessions.into_iter().map(|log| log.session_id).collect())
    }
}
