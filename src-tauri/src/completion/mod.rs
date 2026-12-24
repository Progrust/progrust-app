//! 提出で正解したときのレッスンの完了（spec/lesson-flow/completion.md）と、正解した試行セッションの終了
//! （spec/learning-record-and-analysis/attempt-log.md「試行セッションのライフサイクル」）、前回の正解コードの取り出し
//! （spec/lesson-flow/drafts.md「前回の正解コードを見る」）。
//!
//! - 正解の記録は [`AppDataDir::record_pass`]。提出のコマンドが、`submit` イベントを追記した後に呼ぶ。
//! - セッションの終了は、画面の操作（`end_session`）では [`end_passed_session_of_app`]、アプリの終了と起動時の救済
//!   では [`end_all_passed_sessions_of_app`]。どちらも、`ended_at` を書く前に、レッスンと生成問題の記録ジョブ
//!   を登録し（同じセッションの記録ジョブが既にあれば登録されない。ADR 0291）、下書きを消す。登録に失敗した
//!   ときは `ended_at` を書かず、次の機会（次の画面の操作、アプリの終了、次の起動）に、もう一度終える。
//! - 生成問題（`gen-{generation_id}`）の完了の項目と前回の正解コードの試行セッションは、`progress.json` ではなく、
//!   生成問題の `meta.json` にある（spec/lesson-flow/progress.md、spec/exercise-generation/storage.md）。
//! - C のレッスンを学習記録の対象にする前に終えた、C の試行セッションの記録ジョブを 1 度だけ補う処理は、[`backfill`]。
//! - 教材とジョブの登録を引数で受け取る [`AppDataDir::end_passed_session`]・[`AppDataDir::end_all_passed_sessions`]
//!   は、Tauri の実行時に頼らずに呼べる。

use std::collections::BTreeMap;
use std::fmt;

use serde::Serialize;
use tauri::{AppHandle, Manager, Runtime};

use crate::attempts::AttemptLog;
use crate::commands::error::CommandError;
use crate::content::{ContentDir, ContentError, is_generated_lesson_id};
use crate::generation::{GenerationStatus, generation_id_of};
use crate::jobs::executor::{NewJob, register_job};
use crate::progress::{LessonProgress, now_string};
use crate::storage::{AppDataDir, StorageError};

pub mod backfill;

/// `get_passed_code` の戻り値。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct PassedCode {
    /// 最後に正解した試行セッションの ID（`last_passed_session_id`）。
    pub session_id: String,
    /// 正解した `submit` イベントの `at`。
    pub submitted_at: String,
    /// 正解した `submit` イベントのファイル。
    pub files: BTreeMap<String, String>,
}

/// [`AppDataDir::end_all_passed_sessions`] の結果。
#[derive(Debug, Default)]
pub struct EndedSessions {
    /// 終えたセッションの ID。
    pub ended: Vec<String>,
    /// 終えられなかったときの失敗。1 つのセッションで失敗しても、残りのセッションは終える。
    pub errors: Vec<EndSessionError>,
}

/// 試行セッションを終えられなかった理由。終えられなかったセッションには、`ended_at` を書いていない。
#[derive(Debug)]
pub enum EndSessionError {
    /// 試行ログ・下書き・`jobs.json` を読み書きできなかった（記録ジョブを登録できなかった、を含む）。
    Storage(StorageError),
    /// 教材を読めず、レッスンが教材にあるかを決められなかった。
    Content(ContentError),
}

impl From<StorageError> for EndSessionError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl From<ContentError> for EndSessionError {
    fn from(error: ContentError) -> Self {
        Self::Content(error)
    }
}

impl fmt::Display for EndSessionError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Storage(error) => write!(f, "{error}"),
            Self::Content(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for EndSessionError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Storage(error) => Some(error),
            Self::Content(error) => Some(error),
        }
    }
}

impl From<EndSessionError> for CommandError {
    fn from(error: EndSessionError) -> Self {
        match error {
            EndSessionError::Storage(error) => error.into(),
            EndSessionError::Content(error) => error.into(),
        }
    }
}

/// 画面の操作（`end_session`）で、レッスン `lesson_id` の正解済みの未完了のセッションを終える。アプリの状態に置いた
/// [`AppDataDir`] と [`ContentDir`] を使い、記録ジョブは [`register_job`] で登録する（新しく登録したら `job_updated` を
/// 送り、ジョブを実行するスレッドを起こす）。終えたセッションの ID を返す。
pub fn end_passed_session_of_app<R: Runtime>(
    app: &AppHandle<R>,
    lesson_id: &str,
) -> Result<Option<String>, EndSessionError> {
    let data_dir = app.state::<AppDataDir>();
    let content = app.state::<ContentDir>();
    data_dir.end_passed_session(&content, lesson_id, |session_id| {
        register_job(app, NewJob::Record { session_id }).map(|_| ())
    })
}

/// アプリの終了のときと、アプリの起動のとき（異常終了の救済）に、正解済みで終わっていないセッションを、すべて終える。
/// アプリの状態に置いた [`AppDataDir`] と [`ContentDir`] を使い、記録ジョブは [`register_job`] で登録する。
/// どちらかが置かれていないときは、何もしない。起動のときは、この 2 つを置いた後に呼ぶ。
pub fn end_all_passed_sessions_of_app<R: Runtime>(app: &AppHandle<R>) -> EndedSessions {
    let (Some(data_dir), Some(content)) =
        (app.try_state::<AppDataDir>(), app.try_state::<ContentDir>())
    else {
        return EndedSessions::default();
    };
    data_dir.end_all_passed_sessions(&content, |session_id| {
        register_job(app, NewJob::Record { session_id }).map(|_| ())
    })
}

/// レッスン `lesson_id` の試行セッションを終えるときに、記録ジョブを登録するか。教材にあるレッスンなら、言語によらず登録する
/// （ADR 0374）。教材に無いレッスン（教材の更新で消えた）は、学習記録を作れないので登録しない（ADR 0304）。
/// 教材を読めないときは、決められないので失敗を返す（セッションを終えずに、次の機会にやり直す）。
///
/// 生成問題（`gen-{generation_id}`）は、教材ではなく学習者データの `meta.json` で決める。開ける（`ready` の）生成問題
/// なら登録する。削除した生成問題（`meta.json` が無いか読み込めない）は、教材に無いレッスンと同じく登録しない
/// （ADR 0313）。`meta.json` をファイルとして読めない（読み込みの権限が無いなど）ときは、失敗を返す。
fn records_lesson(
    content: &ContentDir,
    data_dir: &AppDataDir,
    lesson_id: &str,
) -> Result<bool, EndSessionError> {
    if is_generated_lesson_id(lesson_id) {
        let Some(generation_id) = generation_id_of(lesson_id) else {
            return Ok(false);
        };
        let meta = data_dir.read_generation_meta(generation_id)?;
        return Ok(meta.is_some_and(|meta| meta.status == GenerationStatus::Ready));
    }
    match content.lesson_language(lesson_id) {
        Ok(_) => Ok(true),
        Err(ContentError::LessonNotFound { .. }) => Ok(false),
        Err(error) => Err(error.into()),
    }
}

impl AppDataDir {
    /// 提出で正解したときに呼ぶ。試行ログ `session_id` に `passed_at` を `at` で書き（既にあれば最初の日時を残す）、
    /// `progress.json` のレッスン `lesson_id` を完了にして、更新した後の進捗を返す。
    /// 試行ログが無いときは、どちらも書かずに `None` を返す。
    ///
    /// 生成問題（`gen-{generation_id}`）の進捗は `progress.json` ではなく `meta.json` にある
    /// （spec/lesson-flow/progress.md）ので、`passed_at` を書いた後、`meta.json` の `completion_count`・
    /// `last_completed_at`・`last_passed_session_id` を、`progress.json` の同名の項目と同じ決まりで更新する。
    /// `progress.json` は変えずに `None` を返す（`run_finished` の `progress` は `null`。
    /// spec/architecture/commands/run.md）。`meta.json` が無いか読み込めないとき（提出の後に削除したときなど）は、
    /// `meta.json` を書かない。
    pub fn record_pass(
        &self,
        lesson_id: &str,
        session_id: &str,
        at: &str,
    ) -> Result<Option<LessonProgress>, StorageError> {
        if self.mark_session_passed(session_id, at)?.is_none() {
            return Ok(None);
        }
        if is_generated_lesson_id(lesson_id) {
            if let Some(generation_id) = generation_id_of(lesson_id) {
                self.record_generated_pass(generation_id, session_id, at)?;
            }
            return Ok(None);
        }
        let progress = self
            .update_progress(|progress| progress.record_pass(lesson_id, session_id, at).clone())?;
        Ok(Some(progress))
    }

    /// 画面の操作（`end_session`）で呼ぶ。レッスン `lesson_id` の未完了のセッションが正解済みなら終え
    /// （教材に無いレッスンと削除した生成問題でなければ `register_record_job` で記録ジョブを登録し、そのレッスンの下書きを消し、
    /// `ended_at` を書く）、終えたセッションの ID を返す。正解していないときと、未完了のセッションが無いときは、
    /// 何もせずに `None` を返す。
    ///
    /// `content` は、レッスンが教材にあるかを確かめるための教材。`register_record_job` は、試行セッションの ID を受け取り、
    /// その記録ジョブを登録する（同じセッションの記録ジョブが既にあれば、登録せずに成功とする）。
    pub fn end_passed_session(
        &self,
        content: &ContentDir,
        lesson_id: &str,
        mut register_record_job: impl FnMut(&str) -> Result<(), StorageError>,
    ) -> Result<Option<String>, EndSessionError> {
        let now = now_string();
        let records = records_lesson(content, self, lesson_id)?;
        let ended = self.end_passed_session_of_lesson(lesson_id, &now, |log| {
            self.before_ending(log, records, &mut register_record_job)
        })?;
        Ok(ended.map(|log| log.session_id))
    }

    /// アプリの終了のときと、アプリの起動のとき（異常終了の救済）に呼ぶ。正解済みで終わっていないセッションを、
    /// すべて終える（教材に無いレッスンと削除した生成問題でなければ記録ジョブを登録し、下書きを消し、`ended_at` を書く）。引数は
    /// [`AppDataDir::end_passed_session`] と同じ。
    pub fn end_all_passed_sessions(
        &self,
        content: &ContentDir,
        mut register_record_job: impl FnMut(&str) -> Result<(), StorageError>,
    ) -> EndedSessions {
        let mut result = EndedSessions::default();
        let sessions = match self.unfinished_sessions() {
            Ok(sessions) => sessions,
            Err(error) => {
                result.errors.push(error.into());
                return result;
            }
        };
        let now = now_string();
        for session in sessions.iter().filter(|log| log.passed_at.is_some()) {
            let records = match records_lesson(content, self, &session.lesson_id) {
                Ok(records) => records,
                Err(error) => {
                    result.errors.push(error);
                    continue;
                }
            };
            match self.end_passed_session_by_id(&session.session_id, &now, |log| {
                self.before_ending(log, records, &mut register_record_job)
            }) {
                Ok(Some(log)) => result.ended.push(log.session_id),
                Ok(None) => {}
                Err(error) => result.errors.push(error.into()),
            }
        }
        result
    }

    /// 前回の正解コード（`last_passed_session_id` の試行ログの、正解した `submit` イベント）を返す。
    /// `last_passed_session_id` は、レッスンでは `progress.json`、生成問題（`gen-{generation_id}`）では `meta.json` から
    /// 読む。`last_passed_session_id` が無いとき（生成問題の `meta.json` が無いか読み込めないときを含む）、その試行ログが
    /// 無いとき、試行ログに正解した `submit` イベントが無いときは `None`。
    pub fn passed_code(&self, lesson_id: &str) -> Result<Option<PassedCode>, StorageError> {
        let last_passed_session_id = if is_generated_lesson_id(lesson_id) {
            match generation_id_of(lesson_id) {
                Some(generation_id) => self
                    .read_generation_meta(generation_id)?
                    .and_then(|meta| meta.last_passed_session_id),
                None => None,
            }
        } else {
            self.read_progress()?
                .lessons
                .get(lesson_id)
                .and_then(|entry| entry.last_passed_session_id.clone())
        };
        let Some(session_id) = last_passed_session_id else {
            return Ok(None);
        };
        let Some(log) = self.read_attempt_log(&session_id)? else {
            return Ok(None);
        };
        Ok(log.passed_submit().map(|submit| PassedCode {
            session_id: session_id.clone(),
            submitted_at: submit.at.clone(),
            files: submit.files.clone(),
        }))
    }

    /// セッションの `ended_at` を書く直前に行うこと。`records` が `true`（教材にあるレッスンと、削除していない生成問題）
    /// なら、記録ジョブを `register_record_job` で登録し、それから下書きを消す。どちらかに失敗したら、`ended_at` を
    /// 書かない。
    ///
    /// どちらも `ended_at` より先に行う。行った後、`ended_at` を書く前にアプリが止まっても、次の起動時の救済で、
    /// もう一度終える（記録ジョブは、同じセッションのものが既にあれば登録されないので重ならない。ADR 0291）。
    /// 逆の順では、`ended_at` を書いた後に止まると、記録ジョブが抜け、下書きが残り続ける。
    fn before_ending(
        &self,
        log: &AttemptLog,
        records: bool,
        register_record_job: &mut impl FnMut(&str) -> Result<(), StorageError>,
    ) -> Result<(), StorageError> {
        if records {
            register_record_job(&log.session_id)?;
        }
        self.delete_draft(&log.lesson_id)
    }
}
