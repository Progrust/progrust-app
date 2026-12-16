//! AI のジョブキュー（`jobs.json`。spec/claude-integration/job-queue.md）の型と読み書き、ジョブの登録、
//! 次に実行するジョブの選び方、状態の移り変わり、再実行の待ち、手動の再実行、起動時の整えと保持期間。
//!
//! - ジョブの実行は、[`executor`] が行う。実行する側が [`AppDataDir::pick_next_job`] で選び、終わったら
//!   [`AppDataDir::complete_job`]・[`AppDataDir::fail_job`]・[`AppDataDir::fail_job_without_retry`] で記録する。
//!   フロントエンドに渡す形とイベント `job_updated` は [`events`] にある。
//! - `jobs.json` が読み込めないときは `.broken-{日時}` を付けて退避し、ジョブの無い状態で作り直す
//!   （spec/architecture/data-locations.md「書き込みの規則」）。
//! - `jobs.json` の「読んで、変えて、書く」は [`UPDATE_LOCK`] で 1 つずつ行う。書き込みは、一時ファイルに書いてから
//!   リネームする（[`AppDataDir::write_json`]）。
//! - 日時は引数で受け取る（テストで時刻を決められるように）。`jobs.json` には、時差を付けた RFC 3339 の文字列
//!   （例: `2026-10-31T13:31:00+09:00`）で書く。
//! - 状態を変えた関数は、変わった後のジョブを返す（`job_updated` イベントを送るために使う）。

use std::fmt;
use std::sync::{Mutex, MutexGuard, PoisonError};

use chrono::{DateTime, Datelike, FixedOffset, SecondsFormat, TimeDelta, Timelike};
use serde::{Deserialize, Serialize};

use crate::claude::{ClaudeError, ErrorCategory};
use crate::commands::error::{CommandError, ErrorCode};
use crate::storage::{AppDataDir, StorageError};

pub mod events;
pub mod executor;
pub mod log;

/// `jobs.json` の、`{app_data_dir}` からの相対パス。
const JOBS_FILE: &str = "jobs.json";

/// `jobs.json` の `schema_version`。
pub const SCHEMA_VERSION: u64 = 1;

/// 再実行の間隔。`i` 番目は、`i + 1` 回目の失敗の後に待つ時間（30 秒、2 分、10 分）。
/// 最初の実行と、この数だけの再実行がすべて失敗したら `failed` にする（ADR 0290）。
const RETRY_DELAYS_SECONDS: [i64; 3] = [30, 2 * 60, 10 * 60];

/// `done` のジョブを残す日数。これを過ぎたら、起動時に消す。
const DONE_RETENTION_DAYS: i64 = 7;

/// `jobs.json` の「読んで、変えて、書く」を 1 つずつ行うためのロック。
/// ファイル単位のロックは読み書きの 1 回ずつしか守らないので、更新の全体はこれで直列化する。
static UPDATE_LOCK: Mutex<()> = Mutex::new(());

/// ジョブの種類。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobType {
    /// 学習記録の作成。
    Record,
    /// 分析ファイルの更新。
    Analysis,
    /// 分析ファイルの再構築。
    Rebuild,
    /// 演習問題の生成。
    Generate,
}

impl JobType {
    /// 実行順の優先度。大きいほど先に実行する（`generate` > `record` > `analysis` > `rebuild`。ADR 0033）。
    fn priority(self) -> u8 {
        match self {
            Self::Generate => 3,
            Self::Record => 2,
            Self::Analysis => 1,
            Self::Rebuild => 0,
        }
    }
}

/// ジョブの状態。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum JobStatus {
    Pending,
    Running,
    Done,
    Failed,
}

/// ジョブの失敗の分類（spec/architecture/commands/conventions.md「AI 呼び出しのエラー」の `category` に、
/// 出力不正を表す `invalid_output` を足したもの）。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum FailureCategory {
    NotLoggedIn,
    RateLimited,
    Timeout,
    Other,
    /// 出力不正（AI の出力が検証に通らなかった）。
    InvalidOutput,
}

impl FailureCategory {
    /// `jobs.json` に書く値（`not_logged_in` など）。
    pub fn as_str(self) -> &'static str {
        match self {
            Self::NotLoggedIn => "not_logged_in",
            Self::RateLimited => "rate_limited",
            Self::Timeout => "timeout",
            Self::Other => "other",
            Self::InvalidOutput => "invalid_output",
        }
    }
}

/// ジョブが最後に失敗したときのエラー（`last_error`）。形は [`ClaudeError`] と同じで、分類に
/// [`FailureCategory::InvalidOutput`] がある。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JobFailure {
    pub category: FailureCategory,
    /// `other` と `invalid_output` の詳細。`invalid_output` では、検証に通らなかった理由。ほかの分類では `None`。
    pub detail: Option<String>,
}

impl JobFailure {
    /// 出力不正。`reason` は、検証に通らなかった理由。
    ///
    /// アプリのログには、`reason` の 1 行目だけを書く（[`JobFailure::log_text`]）。1 行目には、AI の出力の値（本文、
    /// コード、要素 ID などの項目の値）と、ビルドの出力・プログラムの出力を入れない。それらを理由に添えるときは、
    /// 2 行目から書く（ADR 0337）。
    pub fn invalid_output(reason: impl Into<String>) -> Self {
        Self {
            category: FailureCategory::InvalidOutput,
            detail: Some(reason.into()),
        }
    }

    /// AI の応答によらない失敗（`claude` を起動できなかったなど）。
    pub fn other(detail: impl Into<String>) -> Self {
        Self {
            category: FailureCategory::Other,
            detail: Some(detail.into()),
        }
    }

    /// 失敗の理由を 1 つの文にする（generate ジョブが `failed` になったときに、生成問題の `meta.json` の `error` に
    /// 書く。ADR 0322）。詳細（`detail`）があれば詳細、無ければ、分類ごとの表示の文
    /// （spec/claude-integration/errors.md「分類」）。
    pub fn reason(&self) -> String {
        if let Some(detail) = self
            .detail
            .as_deref()
            .map(str::trim)
            .filter(|detail| !detail.is_empty())
        {
            return detail.to_string();
        }
        match self.category {
            FailureCategory::NotLoggedIn => "ターミナルで `claude` を起動してログインしてください",
            FailureCategory::RateLimited => {
                "Claude の利用上限に達しました。時間をおいて再試行してください"
            }
            FailureCategory::Timeout => "応答がありませんでした",
            FailureCategory::Other => "AI の呼び出しに失敗しました",
            FailureCategory::InvalidOutput => "生成した問題が検証に通りませんでした",
        }
        .to_string()
    }

    /// アプリのログ（spec/non-functional/logging.md）に書く、分類と詳細（`分類: other, 詳細: …`）。詳細が無いか空の
    /// ときは、分類だけ。
    ///
    /// 出力不正では、詳細（検証に通らなかった理由）の 1 行目だけを書く。2 行目からは、生成した問題のビルドの出力や
    /// 判定の詳細、AI の出力の値で、AI の出力とビルド・プログラムの出力は記録しないからである（ADR 0337）。
    pub fn log_text(&self) -> String {
        let detail = self.detail.as_deref().map(str::trim);
        let detail = match self.category {
            FailureCategory::InvalidOutput => detail.and_then(|detail| detail.lines().next()),
            _ => detail,
        }
        .map(str::trim)
        .filter(|detail| !detail.is_empty());
        match detail {
            Some(detail) => format!("分類: {}, 詳細: {detail}", self.category.as_str()),
            None => format!("分類: {}", self.category.as_str()),
        }
    }
}

impl From<ClaudeError> for JobFailure {
    fn from(error: ClaudeError) -> Self {
        let category = match error.category {
            ErrorCategory::NotLoggedIn => FailureCategory::NotLoggedIn,
            ErrorCategory::RateLimited => FailureCategory::RateLimited,
            ErrorCategory::Timeout => FailureCategory::Timeout,
            ErrorCategory::Other => FailureCategory::Other,
        };
        Self {
            category,
            detail: error.detail,
        }
    }
}

/// ジョブ 1 件。どの項目も省かずに書く（`null` の項目も書く）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Job {
    /// `job_{登録した日時 YYYYMMDDTHHMMSS}_{連番 3 桁}`。
    pub job_id: String,
    #[serde(rename = "type")]
    pub job_type: JobType,
    /// `record` の対象の試行セッション。
    pub session_id: Option<String>,
    /// `analysis` の対象の学習記録。
    pub record_id: Option<String>,
    /// `generate` の対象の生成問題。
    pub generation_id: Option<String>,
    pub status: JobStatus,
    /// 失敗した回数。手動の再実行で `0` に戻す。
    pub attempts: u32,
    /// 再実行を待っているときの、次に実行してよい日時。待っていないときは `None`。
    pub next_attempt_at: Option<String>,
    /// 最後に失敗したときのエラー。失敗していなければ `None`。
    pub last_error: Option<JobFailure>,
    pub created_at: String,
    pub updated_at: String,
}

impl Job {
    /// 実行中のこのジョブが、いま失敗すると、再実行を使い切って `failed` になるか（[`AppDataDir::fail_job`] が
    /// `failed` にするか）。
    pub fn is_last_attempt(&self) -> bool {
        retry_delay(self.attempts.saturating_add(1)).is_none()
    }
}

/// `attempts` 回目の失敗の後に、再実行まで待つ秒数。再実行が残っていなければ `None`（ADR 0290）。
fn retry_delay(attempts: u32) -> Option<i64> {
    let index = usize::try_from(attempts.checked_sub(1)?).ok()?;
    RETRY_DELAYS_SECONDS.get(index).copied()
}

/// `jobs.json` の全体。`jobs` は登録した順に並ぶ。
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct JobsFile {
    pub schema_version: u64,
    pub jobs: Vec<Job>,
}

impl Default for JobsFile {
    /// `jobs.json` が無いときと、読み込めずに作り直したときの初期状態（ジョブが無い）。
    fn default() -> Self {
        Self {
            schema_version: SCHEMA_VERSION,
            jobs: Vec::new(),
        }
    }
}

/// [`AppDataDir::register_record_job`] などの結果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Registered {
    /// 登録したジョブ。登録しなかったときは、既にあったジョブ。
    pub job: Job,
    /// 新しく登録したときは `true`。既にあるジョブを返したときは `false`。
    pub created: bool,
}

/// 手動の再実行（`retry_job`）が失敗した理由。
#[derive(Debug)]
pub enum RetryJobError {
    /// そのジョブが無い（コマンドのエラー `not_found`）。
    NotFound,
    /// ジョブの状態が `failed` でない（コマンドのエラー `invalid_state`）。
    NotFailed,
    /// ジョブの種類が `generate`（コマンドのエラー `invalid_state`）。生成の失敗は生成問題一覧で扱い、手動の再実行の
    /// 対象にしない（spec/claude-integration/job-queue.md「手動の再実行」、ADR 0310）。
    Generate,
    /// `jobs.json` の読み書きに失敗した。
    Storage(StorageError),
}

impl From<StorageError> for RetryJobError {
    fn from(error: StorageError) -> Self {
        Self::Storage(error)
    }
}

impl fmt::Display for RetryJobError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::NotFound => write!(f, "ジョブが無い"),
            Self::NotFailed => write!(f, "ジョブの状態が failed でない"),
            Self::Generate => write!(f, "generate のジョブは再実行しない"),
            Self::Storage(error) => write!(f, "{error}"),
        }
    }
}

impl std::error::Error for RetryJobError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        match self {
            Self::Storage(error) => Some(error),
            Self::NotFound | Self::NotFailed | Self::Generate => None,
        }
    }
}

impl From<RetryJobError> for CommandError {
    fn from(error: RetryJobError) -> Self {
        match error {
            RetryJobError::NotFound => CommandError {
                code: ErrorCode::NotFound,
                message: "ジョブが見つかりません。".into(),
                detail: None,
            },
            RetryJobError::NotFailed => CommandError {
                code: ErrorCode::InvalidState,
                message: "失敗したジョブだけを再実行できます。".into(),
                detail: None,
            },
            RetryJobError::Generate => CommandError {
                code: ErrorCode::InvalidState,
                message:
                    "問題の生成は再実行できません。生成問題一覧の「再生成」で作り直してください。"
                        .into(),
                detail: None,
            },
            RetryJobError::Storage(error) => error.into(),
        }
    }
}

/// 日時を、`jobs.json` に書く形（RFC 3339、秒まで。例: `2026-10-31T13:31:00+09:00`）にする。
fn timestamp(at: &DateTime<FixedOffset>) -> String {
    at.to_rfc3339_opts(SecondsFormat::Secs, false)
}

/// `jobs.json` の日時を読む。読めないときは `None`。
fn parse_timestamp(value: &str) -> Option<DateTime<FixedOffset>> {
    DateTime::parse_from_rfc3339(value).ok()
}

/// 日時の `YYYYMMDDTHHMMSS`。
fn stamp(at: &DateTime<FixedOffset>) -> String {
    format!(
        "{:04}{:02}{:02}T{:02}{:02}{:02}",
        at.year(),
        at.month(),
        at.day(),
        at.hour(),
        at.minute(),
        at.second()
    )
}

impl JobsFile {
    /// `now` に登録するジョブの `job_id`。同じ秒に登録したジョブの連番の最大に 1 を足す（001 から数える）。
    fn next_job_id(&self, now: &DateTime<FixedOffset>) -> String {
        let prefix = format!("job_{}_", stamp(now));
        let last = self
            .jobs
            .iter()
            .filter_map(|job| job.job_id.strip_prefix(&prefix)?.parse::<u32>().ok())
            .max()
            .unwrap_or(0);
        format!("{prefix}{:03}", last + 1)
    }

    /// `pending` のジョブを登録し、登録したジョブを返す。
    fn push_new(
        &mut self,
        job_type: JobType,
        session_id: Option<String>,
        record_id: Option<String>,
        generation_id: Option<String>,
        now: &DateTime<FixedOffset>,
    ) -> Job {
        let at = timestamp(now);
        let job = Job {
            job_id: self.next_job_id(now),
            job_type,
            session_id,
            record_id,
            generation_id,
            status: JobStatus::Pending,
            attempts: 0,
            next_attempt_at: None,
            last_error: None,
            created_at: at.clone(),
            updated_at: at,
        };
        self.jobs.push(job.clone());
        job
    }

    fn find_mut(&mut self, job_id: &str) -> Option<&mut Job> {
        self.jobs.iter_mut().find(|job| job.job_id == job_id)
    }

    /// `job_id` の `running` のジョブを `change` で変え、`updated_at` を `now` にして、変わった後のジョブを返す。
    /// ジョブが無いときと、`running` でないときは、何もせずに `None` を返す。
    fn change_running(
        &mut self,
        job_id: &str,
        now: &DateTime<FixedOffset>,
        change: impl FnOnce(&mut Job),
    ) -> Option<Job> {
        let job = self
            .find_mut(job_id)
            .filter(|job| job.status == JobStatus::Running)?;
        change(job);
        job.updated_at = timestamp(now);
        Some(job.clone())
    }
}

/// `pending` のジョブが、`now` に実行してよいか（`next_attempt_at` が `null` か、その日時を過ぎた）。
/// `next_attempt_at` が日時として読めないときは、待ち続けないように、実行してよいものとする。
fn is_due(job: &Job, now: &DateTime<FixedOffset>) -> bool {
    match job.next_attempt_at.as_deref() {
        None => true,
        Some(value) => parse_timestamp(value).is_none_or(|at| at <= *now),
    }
}

/// `done` のジョブが、`now` には保持期間（7 日）を過ぎているか。`done` になった日時は `updated_at` である
/// （`done` のジョブは、その後に変えない）。`updated_at` が日時として読めないときは、過ぎていないものとする。
fn is_expired_done(job: &Job, now: &DateTime<FixedOffset>) -> bool {
    job.status == JobStatus::Done
        && parse_timestamp(&job.updated_at)
            .is_some_and(|done_at| *now - done_at > TimeDelta::days(DONE_RETENTION_DAYS))
}

fn lock_update() -> MutexGuard<'static, ()> {
    UPDATE_LOCK.lock().unwrap_or_else(PoisonError::into_inner)
}

impl AppDataDir {
    /// `jobs.json` を読む。ファイルが無いときは、ジョブの無い状態を返す（ファイルは作らない）。
    /// 読み込めないときは、`.broken-{日時}` を付けて退避し、ジョブの無い状態で作り直す。
    pub fn read_jobs(&self) -> Result<JobsFile, StorageError> {
        Ok(self
            .read_versioned_json(JOBS_FILE, SCHEMA_VERSION, JobsFile::default)?
            .value)
    }

    /// `jobs.json` を読んで `change` で変え、変わったときだけ書く。全体を [`UPDATE_LOCK`] の中で行う。
    pub(crate) fn update_jobs<T>(
        &self,
        change: impl FnOnce(&mut JobsFile) -> T,
    ) -> Result<T, StorageError> {
        let _guard = lock_update();
        let mut file = self.read_jobs()?;
        let before = file.clone();
        let result = change(&mut file);
        if file != before {
            self.write_json(JOBS_FILE, &file)?;
        }
        Ok(result)
    }

    /// 試行セッション `session_id` の記録ジョブを登録する。同じ `session_id` の記録ジョブが既にあるときは
    /// （状態を問わない）、登録せずに、既にあるジョブを返す（ADR 0291）。
    pub fn register_record_job(
        &self,
        session_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Registered, StorageError> {
        self.update_jobs(|file| {
            let existing = file.jobs.iter().find(|job| {
                job.job_type == JobType::Record && job.session_id.as_deref() == Some(session_id)
            });
            if let Some(job) = existing {
                return Registered {
                    job: job.clone(),
                    created: false,
                };
            }
            Registered {
                job: file.push_new(
                    JobType::Record,
                    Some(session_id.to_string()),
                    None,
                    None,
                    &now,
                ),
                created: true,
            }
        })
    }

    /// 学習記録 `record_id` の分析ジョブを登録し、登録したジョブを返す。
    pub fn register_analysis_job(
        &self,
        record_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Registered, StorageError> {
        self.update_jobs(|file| Registered {
            job: file.push_new(
                JobType::Analysis,
                None,
                Some(record_id.to_string()),
                None,
                &now,
            ),
            created: true,
        })
    }

    /// 分析ファイルの再構築のジョブを登録し、登録したジョブを返す。`pending` の再構築のジョブが既にあるときは
    /// （再実行を待っているものを含む）、登録せずに、既にあるジョブを返す
    /// （spec/architecture/commands/learning-record.md「rebuild_analysis」）。
    pub fn register_rebuild_job(
        &self,
        now: DateTime<FixedOffset>,
    ) -> Result<Registered, StorageError> {
        self.update_jobs(|file| {
            let existing = file
                .jobs
                .iter()
                .find(|job| job.job_type == JobType::Rebuild && job.status == JobStatus::Pending);
            if let Some(job) = existing {
                return Registered {
                    job: job.clone(),
                    created: false,
                };
            }
            Registered {
                job: file.push_new(JobType::Rebuild, None, None, None, &now),
                created: true,
            }
        })
    }

    /// 生成問題 `generation_id` の generate ジョブを登録し、登録したジョブを返す。生成問題の `meta.json` は、
    /// 呼ぶ側が先に作っておく（spec/exercise-generation/flow.md）。
    pub fn register_generate_job(
        &self,
        generation_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Registered, StorageError> {
        self.update_jobs(|file| Registered {
            job: file.push_new(
                JobType::Generate,
                None,
                None,
                Some(generation_id.to_string()),
                &now,
            ),
            created: true,
        })
    }

    /// 次に実行するジョブを選び、`running` にして返す。
    ///
    /// - `running` のジョブがあるときは、何も選ばない（1 件ずつ直列に実行する。ADR 0024）。
    /// - そうでなければ、種類が `runnable` にある `pending` のジョブのうち、`next_attempt_at` が `null` か、
    ///   `now` にはその日時になった（過ぎた）ものから、優先度（`generate` > `record` > `analysis` > `rebuild`）の
    ///   高いもの、同じ優先度では登録の古いもの（`jobs` の前にあるもの）を選ぶ。
    /// - 選んだジョブは、`next_attempt_at` を `null` にする（もう待っていない）。`attempts` は変えない。
    /// - 選べるジョブが無いときは `None`。
    pub fn pick_next_job(
        &self,
        now: DateTime<FixedOffset>,
        runnable: &[JobType],
    ) -> Result<Option<Job>, StorageError> {
        self.update_jobs(|file| {
            if file.jobs.iter().any(|job| job.status == JobStatus::Running) {
                return None;
            }
            let (index, _) = file
                .jobs
                .iter()
                .enumerate()
                .filter(|(_, job)| {
                    job.status == JobStatus::Pending
                        && runnable.contains(&job.job_type)
                        && is_due(job, &now)
                })
                // 優先度の高いもの。同じ優先度では、前にあるもの（`max_by_key` は最後の最大を返すので、位置を逆に比べる）。
                .max_by_key(|(index, job)| (job.job_type.priority(), std::cmp::Reverse(*index)))?;
            let job = &mut file.jobs[index];
            job.status = JobStatus::Running;
            job.next_attempt_at = None;
            job.updated_at = timestamp(&now);
            Some(job.clone())
        })
    }

    /// `running` のジョブ `job_id` が成功した。`done` にして返す。
    /// ジョブが無いときと、`running` でないときは、何もせずに `None` を返す。
    pub fn complete_job(
        &self,
        job_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Option<Job>, StorageError> {
        self.update_jobs(|file| {
            file.change_running(job_id, &now, |job| {
                job.status = JobStatus::Done;
                job.next_attempt_at = None;
            })
        })
    }

    /// `running` のジョブ `job_id` が `error` で失敗した。`attempts` を 1 増やし、`last_error` を `error` にする。
    /// 再実行が残っていれば（`attempts` が 3 以下）、`pending` に戻して、`next_attempt_at` を `now` の 30 秒・2 分・
    /// 10 分後にする。残っていなければ `failed` にし、`next_attempt_at` を `null` にする（ADR 0290）。
    /// 変わった後のジョブを返す。ジョブが無いときと、`running` でないときは、何もせずに `None` を返す。
    pub fn fail_job(
        &self,
        job_id: &str,
        error: JobFailure,
        now: DateTime<FixedOffset>,
    ) -> Result<Option<Job>, StorageError> {
        self.fail_running_job(job_id, error, true, now)
    }

    /// `running` のジョブ `job_id` が、再実行しない失敗（`error`）で終わった。再実行が残っていても、待たずに
    /// `failed` にする（`attempts` を 1 増やし、`last_error` を `error`、`next_attempt_at` を `null` にする）。
    /// 変わった後のジョブを返す。ジョブが無いときと、`running` でないときは、何もせずに `None` を返す。
    pub fn fail_job_without_retry(
        &self,
        job_id: &str,
        error: JobFailure,
        now: DateTime<FixedOffset>,
    ) -> Result<Option<Job>, StorageError> {
        self.fail_running_job(job_id, error, false, now)
    }

    /// [`AppDataDir::fail_job`] と [`AppDataDir::fail_job_without_retry`] の本体。`retry` が `false` なら、再実行を
    /// 待たずに `failed` にする。
    fn fail_running_job(
        &self,
        job_id: &str,
        error: JobFailure,
        retry: bool,
        now: DateTime<FixedOffset>,
    ) -> Result<Option<Job>, StorageError> {
        self.update_jobs(|file| {
            file.change_running(job_id, &now, |job| {
                job.attempts = job.attempts.saturating_add(1);
                job.last_error = Some(error);
                let delay = if retry {
                    retry_delay(job.attempts)
                } else {
                    None
                };
                match delay {
                    Some(seconds) => {
                        job.status = JobStatus::Pending;
                        job.next_attempt_at = Some(timestamp(&(now + TimeDelta::seconds(seconds))));
                    }
                    None => {
                        job.status = JobStatus::Failed;
                        job.next_attempt_at = None;
                    }
                }
            })
        })
    }

    /// 止めた `running` のジョブ `job_id` を、`attempts` を増やさずに `pending` に戻す（`next_attempt_at` は `null`）。
    /// 戻した後のジョブを返す。ジョブが無いときと、`running` でないときは、何もせずに `None` を返す。
    pub fn requeue_stopped_job(
        &self,
        job_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Option<Job>, StorageError> {
        self.update_jobs(|file| {
            file.change_running(job_id, &now, |job| {
                job.status = JobStatus::Pending;
                job.next_attempt_at = None;
            })
        })
    }

    /// ジョブ `job_id` を消し、消したジョブを返す。ジョブが無いときは `None`。
    pub fn remove_job(&self, job_id: &str) -> Result<Option<Job>, StorageError> {
        self.update_jobs(|file| {
            let index = file.jobs.iter().position(|job| job.job_id == job_id)?;
            Some(file.jobs.remove(index))
        })
    }

    /// 手動の再実行（`retry_job`）。`failed` のジョブ `job_id` を `pending` に戻し、`attempts` を `0`、
    /// `next_attempt_at` を `null` にして返す。`last_error` は残す（最後に失敗したときのエラー）。
    /// `generate` のジョブは、状態によらず [`RetryJobError::Generate`] にし、変えない（ADR 0310）。
    pub fn retry_failed_job(
        &self,
        job_id: &str,
        now: DateTime<FixedOffset>,
    ) -> Result<Job, RetryJobError> {
        self.update_jobs(|file| {
            let job = file.find_mut(job_id).ok_or(RetryJobError::NotFound)?;
            if job.job_type == JobType::Generate {
                return Err(RetryJobError::Generate);
            }
            if job.status != JobStatus::Failed {
                return Err(RetryJobError::NotFailed);
            }
            job.status = JobStatus::Pending;
            job.attempts = 0;
            job.next_attempt_at = None;
            job.updated_at = timestamp(&now);
            Ok(job.clone())
        })?
    }

    /// `jobs.json` を消す（学習履歴をすべてリセットするとき）。ほかの「読んで、変えて、書く」と重ならないように、
    /// [`UPDATE_LOCK`] の中で行う。この後は、ジョブの無い状態から続ける（ファイルは、次にジョブを登録したときに作る）。
    /// ファイルが無いときは、何もしない。
    pub fn remove_jobs(&self) -> Result<(), StorageError> {
        let _guard = lock_update();
        self.remove_file(JOBS_FILE)
    }

    /// 起動時の整え。`running` のまま残っているジョブを `pending` に戻し（`attempts` と `next_attempt_at` は
    /// 変えない）、`done` になってから 7 日を過ぎたジョブを消す。`failed` のジョブは残す。
    /// `pending` に戻したジョブを、戻した後の形で返す。
    pub fn prepare_jobs_on_startup(
        &self,
        now: DateTime<FixedOffset>,
    ) -> Result<Vec<Job>, StorageError> {
        self.update_jobs(|file| {
            file.jobs.retain(|job| !is_expired_done(job, &now));
            let mut requeued = Vec::new();
            for job in &mut file.jobs {
                if job.status == JobStatus::Running {
                    job.status = JobStatus::Pending;
                    job.updated_at = timestamp(&now);
                    requeued.push(job.clone());
                }
            }
            requeued
        })
    }
}

#[cfg(test)]
mod tests;
