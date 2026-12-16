//! 登録されたジョブを、画面の操作を止めずに、別のスレッドで 1 件ずつ実行する仕組み
//! （spec/claude-integration/job-queue.md、spec/claude-integration/unavailable.md、ADR 0024、ADR 0290）。
//!
//! - ジョブの種類ごとの処理（記録・分析・再構築・生成）は、[`JobHandler`] として [`JobHandlers`] に差し込む。
//!   処理が差し込まれていない種類のジョブは、選ばずに `pending` のまま残す。
//! - 実行のスレッドは、ジョブの登録（[`register_job`]）、手動の再実行（`retry_job`）、環境の更新
//!   （`environment_updated` を送るところ）、再実行を待つジョブの `next_attempt_at` の時刻で起きる。何もすることが
//!   無い間は待つ。
//! - `claude` が見つからない間は、ジョブを選ばない（`pending` のまま残し、`attempts` を増やさない）。
//! - 実行中のジョブは、[`JobExecutor::stop_running_job`] で止められる。処理が [`JobContext::run_claude`] で呼んだ
//!   `claude` を止め、プロセスが終わり、止めたジョブを `pending` に戻すか消してから戻る。種類で絞って止める
//!   [`JobExecutor::stop_running_job_of`]（リセット）と、生成問題で絞って止める
//!   [`JobExecutor::stop_running_generate_job`]（生成問題の削除。ADR 0312）もある。
//! - [`JobExecutor::pause`] の戻り値を持つ間は、新しいジョブを選ばない（リセットで、止めてから消し終えるまで。
//!   spec/screens/settings-screen.md「リセット操作」）。戻り値を捨てると、実行のスレッドを起こして、続ける。
//! - アプリの終了では、[`stop_jobs_on_exit`] で、実行中の `claude` を止める。ジョブは `running` のまま残す（次の起動の
//!   整えで `pending` に戻る）。
//! - 時刻は [`Clock`] から得る。テストでは、時刻を差し替える。
//! - 実行のスレッドは、ジョブを選ぶ前に、起動時の整え（[`AppDataDir::prepare_jobs_on_startup`] と、
//!   [`AppDataDir::fail_interrupted_generations`]）を行う。
//! - generate ジョブが `failed` になるときは、その生成問題の `meta.json` を、`jobs.json` を書く前に `failed` に
//!   する（ADR 0322）。
//! - `jobs.json` を読み書きできないときは、[`STORAGE_RETRY_WAIT`] の後か、起こされたときに、やり直す。処理の結果を
//!   書けなかったときは、書けるまで、次のジョブを選ばない（`jobs.json` に `running` のジョブが残ると、どのジョブも
//!   選べなくなるため）。

use std::collections::HashMap;
use std::panic::{AssertUnwindSafe, catch_unwind};
use std::sync::{Arc, Condvar, Mutex, MutexGuard, PoisonError};
use std::thread;
use std::time::{Duration, Instant};

use chrono::{DateTime, FixedOffset, Local};
use tauri::{AppHandle, Manager, Runtime};

use super::events::{emit_job_updated, in_order};
use super::log::{call_name, job_context, record_finished, record_started};
use super::{Job, JobFailure, JobStatus, JobType, JobsFile, Registered, is_due, parse_timestamp};
use crate::claude::{Canceller, ClaudeCall, ClaudeError, ClaudeOutcome};
use crate::environment::{ClaudeTool, Environment};
use crate::generation::FailGenerating;
use crate::logging;
use crate::storage::{AppDataDir, StorageError};

/// アプリを終了するときに、止めた `claude` が終わるのを待つ最長の時間。SIGTERM から SIGKILL までの 3 秒に、
/// 余裕を足す（質疑応答と同じ）。
const APP_EXIT_WAIT: Duration = Duration::from_secs(crate::claude::call::STOP_GRACE.as_secs() + 2);

/// `jobs.json` を読み書きできなかったときに、もう一度試すまで待つ時間。
const STORAGE_RETRY_WAIT: Duration = Duration::from_secs(60);

/// いまの時刻を返すもの。アプリでは [`SystemClock`]。テストでは、進め方を決められるものに差し替える。
pub trait Clock: Send + Sync + 'static {
    /// いまの時刻（時差付き）。
    fn now(&self) -> DateTime<FixedOffset>;
}

/// OS の時計の、現地時刻。
#[derive(Debug, Clone, Copy, Default)]
pub struct SystemClock;

impl Clock for SystemClock {
    fn now(&self) -> DateTime<FixedOffset> {
        Local::now().fixed_offset()
    }
}

/// ジョブの処理の結果。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum JobOutcome {
    /// 成功した（`done` にする）。
    Done,
    /// 失敗した（再実行を待つか、`failed` にする）。値は `last_error` に書く。
    Failed(JobFailure),
    /// 失敗したが、再実行しない（再実行が残っていても、すぐに `failed` にする）。値は `last_error` に書く。
    /// 何度やり直しても同じ結果になる失敗（検証に通らないまま修正を使い切ったなど）に使う。
    FailedWithoutRetry(JobFailure),
    /// [`JobExecutor::stop_running_job`] などで止められた。
    Stopped,
}

/// ジョブの種類ごとの処理。実行のスレッドで呼ぶ。
pub trait JobHandler<R: Runtime>: Send + Sync + 'static {
    /// ジョブ `job` を処理する。`claude` は [`JobContext::run_claude`] で呼ぶ（止められるように）。
    /// `claude` を呼ばずに時間のかかる処理では、ときどき [`JobContext::is_stopped`] を見て、止められたら
    /// [`JobOutcome::Stopped`] を返す。
    fn run(&self, app: &AppHandle<R>, job: &Job, context: &JobContext) -> JobOutcome;
}

/// 種類ごとの処理の一覧。
pub struct JobHandlers<R: Runtime> {
    handlers: HashMap<JobType, Arc<dyn JobHandler<R>>>,
}

impl<R: Runtime> Default for JobHandlers<R> {
    fn default() -> Self {
        Self {
            handlers: HashMap::new(),
        }
    }
}

impl<R: Runtime> JobHandlers<R> {
    /// 処理の無い一覧。
    pub fn new() -> Self {
        Self::default()
    }

    /// 種類 `job_type` の処理を `handler` にする。
    pub fn with(mut self, job_type: JobType, handler: impl JobHandler<R>) -> Self {
        self.handlers.insert(job_type, Arc::new(handler));
        self
    }

    /// 処理が差し込まれた種類。
    fn runnable(&self) -> Vec<JobType> {
        self.handlers.keys().copied().collect()
    }
}

/// 実行中のジョブを止めた後の扱い。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum StopDisposition {
    /// `attempts` を増やさずに `pending` に戻す。処理が止まる前に成功していたら、`done` にする。
    Requeue,
    /// `jobs.json` から消す。
    Discard,
}

/// 実行中のジョブを止めた理由。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum StopRequest {
    /// [`JobExecutor::stop_running_job`] で止めた。
    Stop(StopDisposition),
    /// アプリを終了する。`jobs.json` を変えない。
    AppExit,
}

/// 実行中のジョブ。
struct Running {
    /// 実行の番号。止めたジョブを `pending` に戻すと、同じジョブがすぐにまた選ばれるので、ジョブの ID ではなく、
    /// これで 1 回の実行を見分ける。
    run: u64,
    job_id: String,
    job_type: JobType,
    /// generate ジョブの対象の生成問題。ほかの種類は `None`。
    generation_id: Option<String>,
    /// 止めると決めた理由。止めていなければ `None`。
    stop: Option<StopRequest>,
    /// 処理がいま呼んでいる `claude` を止めるもの。呼んでいなければ `None`。
    canceller: Option<Canceller>,
}

#[derive(Default)]
struct State {
    /// 実行のスレッドを起こす求めがある。スレッドは、ジョブを選ぶ前に `false` に戻す。
    woken: bool,
    /// アプリを終了するところ。新しいジョブを始めない。
    exiting: bool,
    /// [`JobExecutor::pause`] の戻り値で、新しいジョブを始めないように求めている数。`0` でなければ、ジョブを選ばない。
    paused: usize,
    running: Option<Running>,
    /// 最後に始めた実行の番号。
    last_run: u64,
}

struct Shared {
    state: Mutex<State>,
    /// 起こす求めと、実行中のジョブが終わったことを知らせる。
    changed: Condvar,
    clock: Arc<dyn Clock>,
}

/// ジョブを実行する仕組みの状態。アプリの状態に置く（[`start_executor`]）。複製は同じ状態を指す。
#[derive(Clone)]
pub struct JobExecutor {
    shared: Arc<Shared>,
}

impl JobExecutor {
    fn new(clock: Arc<dyn Clock>) -> Self {
        Self {
            shared: Arc::new(Shared {
                state: Mutex::new(State::default()),
                changed: Condvar::new(),
                clock,
            }),
        }
    }

    fn lock(&self) -> MutexGuard<'_, State> {
        // ロックを持つ間に状態を書き換え終わり、途中の状態にならないので、毒されていても使う。
        self.shared
            .state
            .lock()
            .unwrap_or_else(PoisonError::into_inner)
    }

    fn wait<'a>(&self, state: MutexGuard<'a, State>, timeout: Duration) -> MutexGuard<'a, State> {
        self.shared
            .changed
            .wait_timeout(state, timeout)
            .unwrap_or_else(PoisonError::into_inner)
            .0
    }

    /// いまの時刻。
    pub fn now(&self) -> DateTime<FixedOffset> {
        self.shared.clock.now()
    }

    /// 実行のスレッドを起こす。ジョブを選び直し、再実行を待つ時刻を計り直す。
    pub fn wake(&self) {
        self.lock().woken = true;
        self.shared.changed.notify_all();
    }

    /// 新しいジョブを始めないようにする。実行中のジョブは止めない（止めるときは、この後に
    /// [`JobExecutor::stop_running_job`] を呼ぶ）。戻り値を持つ間は、ジョブを選ばない。戻り値を捨てると、実行の
    /// スレッドを起こし、ジョブを選び直す。
    #[must_use = "戻り値を捨てると、すぐに再開する"]
    pub fn pause(&self) -> PausedJobs {
        self.lock().paused += 1;
        PausedJobs {
            executor: self.clone(),
        }
    }

    /// 実行中のジョブを止める。処理が呼んでいる `claude` を止め、そのプロセスが終わり、止めたジョブを
    /// `disposition` のとおりに `pending` に戻すか消してから戻る。止めたジョブの ID を返す。実行中のジョブが
    /// 無いときは、何もせずに `None` を返す。待つので、メインスレッドでは呼ばない。
    pub fn stop_running_job(&self, disposition: StopDisposition) -> Option<String> {
        self.stop_running_job_of(&ALL_TYPES, disposition)
    }

    /// 実行中のジョブの種類が `types` にあるときだけ、[`JobExecutor::stop_running_job`] と同じように止める。
    /// 止めたジョブの ID を返す。実行中のジョブが無いか、種類が `types` に無いときは、何もせずに `None` を返す。
    /// 種類を見るのと止めると決めるのを、1 回のロックの間に行う（見た後に別のジョブに替わっていることがない）。
    pub fn stop_running_job_of(
        &self,
        types: &[JobType],
        disposition: StopDisposition,
    ) -> Option<String> {
        self.stop_running_job_if(|running| types.contains(&running.job_type), disposition)
    }

    /// 実行中のジョブが、生成問題 `generation_id` の generate ジョブのときだけ、[`JobExecutor::stop_running_job`] と
    /// 同じように止める（生成問題の削除。ADR 0312）。止めたジョブの ID を返す。実行中のジョブが無いか、ほかのジョブの
    /// ときは、何もせずに `None` を返す。ほかの生成問題の generate ジョブは止めない。
    pub fn stop_running_generate_job(
        &self,
        generation_id: &str,
        disposition: StopDisposition,
    ) -> Option<String> {
        self.stop_running_job_if(
            |running| {
                running.job_type == JobType::Generate
                    && running.generation_id.as_deref() == Some(generation_id)
            },
            disposition,
        )
    }

    /// 実行中のジョブが `matches` に当てはまるときだけ止める。見るのと止めると決めるのを、1 回のロックの間に行う。
    fn stop_running_job_if(
        &self,
        matches: impl Fn(&Running) -> bool,
        disposition: StopDisposition,
    ) -> Option<String> {
        let mut state = self.lock();
        let running = state.running.as_mut().filter(|running| matches(running))?;
        let (run, job_id) = (running.run, running.job_id.clone());
        if running.stop.is_none() {
            running.stop = Some(StopRequest::Stop(disposition));
        }
        if let Some(canceller) = &running.canceller {
            canceller.cancel();
        }
        while state
            .running
            .as_ref()
            .is_some_and(|running| running.run == run)
        {
            state = self
                .shared
                .changed
                .wait(state)
                .unwrap_or_else(PoisonError::into_inner);
        }
        Some(job_id)
    }

    /// アプリを終了するときに、新しいジョブを始めないようにし、実行中のジョブの `claude` を止めて、処理が終わるのを
    /// 待つ（最長 [`APP_EXIT_WAIT`]）。`jobs.json` は変えず、`job_updated` も送らない。
    ///
    /// [`Canceller::cancel`] は止めると決めるだけで、シグナルは呼び出しのスレッドが送る。待たずにアプリが
    /// 終わると、シグナルを送る前にスレッドが消え、別のプロセスグループの `claude` が残るので、待つ。
    pub fn stop_for_app_exit(&self) {
        let mut state = self.lock();
        state.exiting = true;
        self.shared.changed.notify_all();
        let Some(running) = state.running.as_mut() else {
            return;
        };
        let run = running.run;
        running.stop = Some(StopRequest::AppExit);
        if let Some(canceller) = &running.canceller {
            canceller.cancel();
        }
        let deadline = Instant::now() + APP_EXIT_WAIT;
        while state
            .running
            .as_ref()
            .is_some_and(|running| running.run == run)
        {
            let now = Instant::now();
            if now >= deadline {
                return;
            }
            state = self.wait(state, deadline - now);
        }
    }
}

/// [`JobExecutor::pause`] の戻り値。持つ間は、新しいジョブを始めない。捨てると、実行のスレッドを起こす。
pub struct PausedJobs {
    executor: JobExecutor,
}

impl Drop for PausedJobs {
    fn drop(&mut self) {
        {
            let mut state = self.executor.lock();
            state.paused = state.paused.saturating_sub(1);
            state.woken = true;
        }
        self.executor.shared.changed.notify_all();
    }
}

/// すべての種類。
const ALL_TYPES: [JobType; 4] = [
    JobType::Generate,
    JobType::Record,
    JobType::Analysis,
    JobType::Rebuild,
];

/// 処理に渡す、実行中のジョブの手助け。
pub struct JobContext {
    claude: ClaudeTool,
    executor: JobExecutor,
    /// [`JobContext::run_claude`] の呼び出しがエラーになったときに、アプリのログに書く。
    on_claude_error: Box<dyn Fn(&ClaudeError) + Send + Sync>,
}

impl JobContext {
    /// 見つかった `claude`（ジョブを選んだときの検出結果）。
    pub fn claude(&self) -> &ClaudeTool {
        &self.claude
    }

    /// ジョブを止めると決めたか（[`JobExecutor::stop_running_job`] とアプリの終了）。
    pub fn is_stopped(&self) -> bool {
        self.executor
            .lock()
            .running
            .as_ref()
            .is_some_and(|running| running.stop.is_some())
    }

    /// `call` で `claude` を呼び、プロセスが終わってから、終わり方を返す。呼んでいる間にジョブを止めると、
    /// `call` の [`Canceller`] で止め、[`ClaudeOutcome::Cancelled`] を返す。既に止めると決めていたら、起動しない。
    /// エラーで終わったときは、返す前に、アプリのログの `claude` の領域に、ジョブの種類と分類・詳細を書く。
    pub fn run_claude(&self, call: ClaudeCall) -> ClaudeOutcome {
        {
            let mut state = self.executor.lock();
            let Some(running) = state.running.as_mut() else {
                return ClaudeOutcome::Cancelled;
            };
            let canceller = call.canceller();
            if running.stop.is_some() {
                // 起動する前に中断したので、`run` は起動せずに中断として返る。
                canceller.cancel();
            }
            running.canceller = Some(canceller);
        }
        let outcome = call.run(None);
        if let Some(running) = self.executor.lock().running.as_mut() {
            running.canceller = None;
        }
        if let ClaudeOutcome::Failed(error) = &outcome {
            (self.on_claude_error)(error);
        }
        outcome
    }
}

/// ジョブを実行する仕組みを、アプリの状態に置き、実行のスレッドを始める。`handlers` にある種類のジョブだけを実行し、
/// 時刻は `clock` から得る。
///
/// 実行のスレッドは、アプリの状態に置いた [`AppDataDir`] と [`Environment`] を使う。この関数より先に置いておく。
/// 実行のスレッドは、ジョブを選ぶ前に、起動時の整え（[`AppDataDir::prepare_jobs_on_startup`]）を行う。
pub fn start_executor<R: Runtime>(
    app: &AppHandle<R>,
    handlers: JobHandlers<R>,
    clock: Arc<dyn Clock>,
) -> JobExecutor {
    let executor = JobExecutor::new(clock);
    app.manage(executor.clone());
    let app = app.clone();
    let worker = executor.clone();
    thread::spawn(move || run_loop(&app, &worker, &handlers));
    executor
}

/// 新しいジョブを始めないようにする（[`JobExecutor::pause`]）。ジョブを実行する仕組みを置いていなければ、何もせずに
/// `None` を返す。
pub fn pause<R: Runtime>(app: &AppHandle<R>) -> Option<PausedJobs> {
    app.try_state::<JobExecutor>()
        .map(|executor| executor.pause())
}

/// 実行のスレッドを起こす。ジョブを実行する仕組みを置いていなければ、何もしない。
pub fn wake<R: Runtime>(app: &AppHandle<R>) {
    if let Some(executor) = app.try_state::<JobExecutor>() {
        executor.wake();
    }
}

/// いまの時刻。ジョブを実行する仕組みを置いていれば、その [`Clock`] から、置いていなければ OS の時計から得る。
pub fn now<R: Runtime>(app: &AppHandle<R>) -> DateTime<FixedOffset> {
    match app.try_state::<JobExecutor>() {
        Some(executor) => executor.now(),
        None => SystemClock.now(),
    }
}

/// アプリを終了するときに、実行中のジョブの `claude` を止め、終わるまで待つ（最大で数秒）。ジョブは `running` の
/// まま残し、`job_updated` は送らない。
pub fn stop_jobs_on_exit<R: Runtime>(app: &AppHandle<R>) {
    if let Some(executor) = app.try_state::<JobExecutor>() {
        executor.stop_for_app_exit();
    }
}

/// 登録するジョブ。
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum NewJob<'a> {
    /// 試行セッション `session_id` の記録ジョブ。
    Record { session_id: &'a str },
    /// 学習記録 `record_id` の分析ジョブ。
    Analysis { record_id: &'a str },
    /// 分析ファイルの再構築のジョブ。
    Rebuild,
    /// 生成問題 `generation_id` の generate ジョブ。
    Generate { generation_id: &'a str },
}

/// ジョブを登録する。新しく登録したときは、`job_updated` を送り、実行のスレッドを起こす。登録しなかったとき
/// （同じ試行セッションの記録ジョブか、`pending` の再構築のジョブが既にあった）は、何も送らない。
pub fn register_job<R: Runtime>(
    app: &AppHandle<R>,
    new: NewJob<'_>,
) -> Result<Registered, StorageError> {
    let data_dir = app.state::<AppDataDir>();
    let now = now(app);
    let registered = in_order(|| {
        let registered = match new {
            NewJob::Record { session_id } => data_dir.register_record_job(session_id, now),
            NewJob::Analysis { record_id } => data_dir.register_analysis_job(record_id, now),
            NewJob::Rebuild => data_dir.register_rebuild_job(now),
            NewJob::Generate { generation_id } => {
                data_dir.register_generate_job(generation_id, now)
            }
        }?;
        if registered.created {
            emit_job_updated(app, registered.job.clone());
        }
        Ok::<_, StorageError>(registered)
    })?;
    if registered.created {
        wake(app);
    }
    Ok(registered)
}

/// 1 回りの結果。
enum Round {
    /// ジョブを 1 件実行した。すぐに次を選ぶ。
    Ran,
    /// 実行できるジョブが無い。起こされるか、この時間（`None` なら起こされるまで）がたつまで待つ。
    Wait(Option<Duration>),
    /// アプリを終了する。スレッドを終える。
    Exit,
}

/// 起こされるか、アプリを終了するか、`timeout`（`None` なら起こされるまで）がたつまで待つ。起こす求めは、
/// 呼ぶ側が、待つ理由を調べる前に `false` に戻しておく。
fn wait_for_wake(executor: &JobExecutor, timeout: Option<Duration>) {
    let deadline = timeout.map(|timeout| Instant::now() + timeout);
    let mut state = executor.lock();
    while !state.woken && !state.exiting {
        match deadline {
            None => {
                state = executor
                    .shared
                    .changed
                    .wait(state)
                    .unwrap_or_else(PoisonError::into_inner);
            }
            Some(deadline) => {
                let now = Instant::now();
                if now >= deadline {
                    break;
                }
                state = executor.wait(state, deadline - now);
            }
        }
    }
}

/// 起動時の整え。前回の終了で `running` のまま残ったジョブを `pending` に戻し（`job_updated` を送る）、保持期間を
/// 過ぎた `done` のジョブを消す。`jobs.json` を書けないときは、書けるまでやり直す（`running` のジョブが残ると、
/// どのジョブも選べないため）。その後に、generate ジョブが `jobs.json` に無い生成中の問題を `failed` にする
/// （[`AppDataDir::fail_interrupted_generations`]）。アプリを終了するときは `false` を返す。
fn prepare_on_startup<R: Runtime>(app: &AppHandle<R>, executor: &JobExecutor) -> bool {
    loop {
        {
            let mut state = executor.lock();
            if state.exiting {
                return false;
            }
            state.woken = false;
        }
        let Some(data_dir) = app.try_state::<AppDataDir>() else {
            // 学習者データのディレクトリが無いときは、整えるものが無い（ジョブを選ぶときも、選ばない）。
            return true;
        };
        let now = executor.now();
        let prepared = in_order(|| {
            let requeued = data_dir.prepare_jobs_on_startup(now)?;
            for job in requeued {
                emit_job_updated(app, job);
            }
            Ok::<_, StorageError>(())
        });
        match prepared {
            Ok(()) => {
                // generate ジョブの無い生成中の問題を、失敗にする。できなくても、ジョブの実行は止めない（`jobs.json` と
                // 違い、書けないまま進めても、ほかのジョブを選べなくなることはない）。
                if let Err(error) = data_dir.fail_interrupted_generations(now) {
                    eprintln!("起動時に、中断された生成問題を失敗にできない: {error}");
                }
                return true;
            }
            Err(error) => {
                eprintln!("起動時にジョブキューを整えられない: {error}");
                wait_for_wake(executor, Some(STORAGE_RETRY_WAIT));
            }
        }
    }
}

/// 実行のスレッドの本体。
fn run_loop<R: Runtime>(app: &AppHandle<R>, executor: &JobExecutor, handlers: &JobHandlers<R>) {
    if !prepare_on_startup(app, executor) {
        return;
    }
    let runnable = handlers.runnable();
    loop {
        {
            let mut state = executor.lock();
            if state.exiting {
                return;
            }
            // ここより後の起こす求めは、下で待つ前に見る。
            state.woken = false;
        }
        let wait = match round(app, executor, handlers, &runnable) {
            Round::Ran => continue,
            Round::Exit => return,
            Round::Wait(wait) => wait,
        };
        wait_for_wake(executor, wait);
    }
}

/// ジョブを 1 件選んで実行する。選べなければ、待つ時間を返す。
fn round<R: Runtime>(
    app: &AppHandle<R>,
    executor: &JobExecutor,
    handlers: &JobHandlers<R>,
    runnable: &[JobType],
) -> Round {
    if runnable.is_empty() {
        return Round::Wait(None);
    }
    // 検出が終わるまで待つ。見つからない間は、環境の更新で起こされるまで待つ（`attempts` を増やさない）。
    let Some(claude) = app
        .try_state::<Environment>()
        .and_then(|environment| environment.claude())
    else {
        return Round::Wait(None);
    };
    let Some(data_dir) = app.try_state::<AppDataDir>() else {
        return Round::Wait(None);
    };

    let now = executor.now();
    let picked = in_order(|| {
        let picked = {
            // 選ぶのと、実行中のジョブとして持つのを、1 回のロックの間に行う。止める操作が、選んだ後で実行中として
            // 持つ前の隙間に入らないようにする。
            let mut state = executor.lock();
            if state.exiting || state.paused > 0 {
                return Ok(None);
            }
            let picked = data_dir.pick_next_job(now, runnable)?;
            if let Some(job) = &picked {
                state.last_run += 1;
                state.running = Some(Running {
                    run: state.last_run,
                    job_id: job.job_id.clone(),
                    job_type: job.job_type,
                    generation_id: job.generation_id.clone(),
                    stop: None,
                    canceller: None,
                });
            }
            picked
        };
        if let Some(job) = &picked {
            // `job_updated` を送る前に書く。イベントを待つ側（テストなど）が、書いた後の行を読めるようにする。
            record_started(app, job);
            emit_job_updated(app, job.clone());
        }
        Ok::<_, StorageError>(picked)
    });
    let job = match picked {
        Ok(Some(job)) => job,
        Ok(None) => {
            {
                let state = executor.lock();
                if state.exiting {
                    return Round::Exit;
                }
                // 再開するときに起こされるので、それまで待つ。
                if state.paused > 0 {
                    return Round::Wait(None);
                }
            }
            return match data_dir.read_jobs() {
                Ok(file) => Round::Wait(next_wait(&file, runnable, now)),
                Err(error) => {
                    eprintln!("jobs.json を読めない: {error}");
                    Round::Wait(Some(STORAGE_RETRY_WAIT))
                }
            };
        }
        Err(error) => {
            eprintln!("次に実行するジョブを選べない: {error}");
            return Round::Wait(Some(STORAGE_RETRY_WAIT));
        }
    };

    let handler = Arc::clone(&handlers.handlers[&job.job_type]);
    let context = JobContext {
        claude,
        executor: executor.clone(),
        on_claude_error: {
            let app = app.clone();
            let call = call_name(job.job_type);
            let context = job_context(&job);
            Box::new(move |error: &ClaudeError| {
                logging::record_claude_error(&app, &call, &context, &error.clone().into());
            })
        },
    };
    let outcome = catch_unwind(AssertUnwindSafe(|| handler.run(app, &job, &context)))
        .unwrap_or_else(|_| {
            JobOutcome::Failed(JobFailure::other("ジョブの処理が途中で異常終了しました。"))
        });
    loop {
        // 止めると決めた理由を読み、結果を書き、実行中のジョブを外すまでを、1 回のロックの間に行う（ロックの順は、
        // ジョブを選ぶときと同じく、`in_order` の後に状態のロック）。処理が終わった後に届いた止める操作は、ロックを
        // 待ってから、実行中のジョブが無いものとして扱う。
        let written = in_order(|| {
            let mut state = executor.lock();
            let stop = state.running.as_ref().and_then(|running| running.stop);
            if stop != Some(StopRequest::AppExit) {
                finish(app, &data_dir, &job, &outcome, stop, executor.now())?;
            }
            state.running = None;
            Ok::<_, StorageError>(stop)
        });
        match written {
            Ok(stop) => {
                executor.shared.changed.notify_all();
                return if stop == Some(StopRequest::AppExit) {
                    Round::Exit
                } else {
                    Round::Ran
                };
            }
            Err(error) => {
                // 書けなかった結果は覚えておき、しばらく待ってから書き直す。その間は、実行中のジョブとして持ち続ける
                // （止める操作とアプリの終了は、書き直すときに扱う）。
                eprintln!(
                    "ジョブ {} の結果を jobs.json に書けない: {error}",
                    job.job_id
                );
                executor.lock().woken = false;
                wait_for_wake(executor, Some(STORAGE_RETRY_WAIT));
            }
        }
    }
}

/// 処理の結果 `outcome` を `jobs.json` に書き、`job_updated` を送る。`stop` は、止めると決めた理由。
/// [`in_order`] の中で呼ぶ。
fn finish<R: Runtime>(
    app: &AppHandle<R>,
    data_dir: &AppDataDir,
    job: &Job,
    outcome: &JobOutcome,
    stop: Option<StopRequest>,
    now: DateTime<FixedOffset>,
) -> Result<(), StorageError> {
    let job_id = job.job_id.as_str();
    let unexpected_stop;
    let failure = match outcome {
        JobOutcome::Failed(failure) | JobOutcome::FailedWithoutRetry(failure) => Some(failure),
        JobOutcome::Stopped if stop.is_none() => {
            unexpected_stop = JobFailure::other("ジョブの処理が、止めていないのに止まりました。");
            Some(&unexpected_stop)
        }
        JobOutcome::Done | JobOutcome::Stopped => None,
    };
    let stopped = matches!(stop, Some(StopRequest::Stop(_)));
    let changed = match (stop, outcome) {
        // 止めて消すときは、処理の結果によらず消す。消したジョブのイベントは送らない。
        (Some(StopRequest::Stop(StopDisposition::Discard)), _) => {
            data_dir.remove_job(job_id)?;
            // 結果を書けた後にだけ、ログに書く（書けずにやり直すときに、同じ行を重ねて書かない）。
            record_finished(app, job, None, failure, stopped);
            return Ok(());
        }
        (_, JobOutcome::Done) => data_dir.complete_job(job_id, now)?,
        // 止めて戻すときは、失敗しても `attempts` を増やさない（止めたことで失敗したかもしれない）。
        (Some(StopRequest::Stop(StopDisposition::Requeue)), _) => {
            data_dir.requeue_stopped_job(job_id, now)?
        }
        (_, JobOutcome::Failed(failure)) => fail(data_dir, job, failure.clone(), true, now)?,
        (_, JobOutcome::FailedWithoutRetry(failure)) => {
            fail(data_dir, job, failure.clone(), false, now)?
        }
        // 止めていないのに止まったときは、失敗として扱う（再実行の回数を使う）。
        (_, JobOutcome::Stopped) => fail(
            data_dir,
            job,
            failure.cloned().unwrap_or_else(|| {
                JobFailure::other("ジョブの処理が、止めていないのに止まりました。")
            }),
            true,
            now,
        )?,
    };
    // `jobs.json` にジョブが無かった（実行の間に消えた）ときは、書いた結果が無いので、ログにも書かない。
    if let Some(changed) = changed {
        // `job_updated` を送る前に書く（ジョブを始めたときと同じ）。
        record_finished(app, job, Some(&changed), failure, stopped);
        emit_job_updated(app, changed);
    }
    Ok(())
}

/// 実行中のジョブ `job` の失敗 `failure` を `jobs.json` に書き、変わった後のジョブを返す。`retry` が `false` なら、
/// 再実行を待たずに `failed` にする。
///
/// ジョブが `failed` になるとき（再実行を使い切ったときと、再実行しないとき）は、generate ジョブなら、`jobs.json` を
/// 書く前に、その生成問題の `meta.json` を `failed` にし、`error` に失敗の理由を書く（生成中のときだけ。
/// spec/exercise-generation/storage.md）。再実行を待つ間は、`generating` のままにする。`jobs.json` を先に書いて
/// 止まると、ジョブがあるので起動時の整えでも直らず、生成中のまま残るので、`meta.json` を先に書く（ADR 0322）。
/// `meta.json` を書けないときは、書けるまでジョブの失敗も書かない（呼ぶ側が、書き直しを続ける）。`meta.json` を
/// ファイルとして読めない（読み込みの権限が無いなど）ときは、`meta.json` を変えずに、ジョブの失敗を書く。
fn fail(
    data_dir: &AppDataDir,
    job: &Job,
    failure: JobFailure,
    retry: bool,
    now: DateTime<FixedOffset>,
) -> Result<Option<Job>, StorageError> {
    if job.job_type == JobType::Generate
        && (!retry || job.is_last_attempt())
        && let Some(generation_id) = job.generation_id.as_deref()
        && let FailGenerating::Unreadable(error) =
            data_dir.fail_generating(generation_id, &failure.reason())?
    {
        // 読めない `meta.json` は、書き換えられない。読めるまで待つと、ジョブが `running` のまま残り、ほかのジョブも
        // 選べなくなるので、`meta.json` を変えずに、ジョブの失敗を書く（ADR 0322）。
        eprintln!(
            "生成問題 {generation_id} の meta.json を読めないので、failed にできない: {error}"
        );
    }
    if retry {
        data_dir.fail_job(&job.job_id, failure, now)
    } else {
        data_dir.fail_job_without_retry(&job.job_id, failure, now)
    }
}

/// 実行できるジョブが無いときに、次に起きるまでの時間。再実行を待つジョブ（種類が `runnable` にある `pending` の
/// ジョブのうち、`next_attempt_at` が `now` より後のもの）のうち、いちばん早い時刻までの時間。無ければ `None`
/// （起こされるまで待つ）。
fn next_wait(
    file: &JobsFile,
    runnable: &[JobType],
    now: DateTime<FixedOffset>,
) -> Option<Duration> {
    file.jobs
        .iter()
        .filter(|job| {
            job.status == JobStatus::Pending
                && runnable.contains(&job.job_type)
                && !is_due(job, &now)
        })
        .filter_map(|job| parse_timestamp(job.next_attempt_at.as_deref()?))
        .min()
        .map(|at| (at - now).to_std().unwrap_or_default())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::jobs::SCHEMA_VERSION;

    fn at(value: &str) -> DateTime<FixedOffset> {
        DateTime::parse_from_rfc3339(value).unwrap()
    }

    fn job(job_type: JobType, status: JobStatus, next_attempt_at: Option<&str>) -> Job {
        Job {
            job_id: "job_20261031T133100_001".into(),
            job_type,
            session_id: None,
            record_id: None,
            generation_id: None,
            status,
            attempts: 1,
            next_attempt_at: next_attempt_at.map(String::from),
            last_error: None,
            created_at: "2026-10-31T13:31:00+09:00".into(),
            updated_at: "2026-10-31T13:31:00+09:00".into(),
        }
    }

    fn file(jobs: Vec<Job>) -> JobsFile {
        JobsFile {
            schema_version: SCHEMA_VERSION,
            jobs,
        }
    }

    /// 再実行を待つジョブのうち、いちばん早い時刻まで待つ。処理の無い種類と、`pending` でないジョブは数えない。
    #[test]
    fn waits_until_the_earliest_retry_of_runnable_jobs() {
        let now = at("2026-10-31T13:31:00+09:00");
        let jobs = file(vec![
            job(
                JobType::Record,
                JobStatus::Pending,
                Some("2026-10-31T13:33:00+09:00"),
            ),
            job(
                JobType::Analysis,
                JobStatus::Pending,
                Some("2026-10-31T13:31:30+09:00"),
            ),
            job(
                JobType::Rebuild,
                JobStatus::Pending,
                Some("2026-10-31T13:31:10+09:00"),
            ),
            job(
                JobType::Record,
                JobStatus::Failed,
                Some("2026-10-31T13:31:05+09:00"),
            ),
        ]);
        assert_eq!(
            next_wait(&jobs, &[JobType::Record, JobType::Analysis], now),
            Some(Duration::from_secs(30))
        );
        assert_eq!(
            next_wait(&jobs, &[JobType::Rebuild], now),
            Some(Duration::from_secs(10))
        );
        assert_eq!(next_wait(&jobs, &[JobType::Generate], now), None);
    }

    /// 待っていないジョブ（`next_attempt_at` が `null`、過ぎた、読めない）があっても、待つ時刻には数えない。
    #[test]
    fn jobs_that_are_due_do_not_set_a_wait() {
        let now = at("2026-10-31T13:31:00+09:00");
        let jobs = file(vec![
            job(JobType::Record, JobStatus::Pending, None),
            job(
                JobType::Record,
                JobStatus::Pending,
                Some("2026-10-31T13:30:00+09:00"),
            ),
            job(JobType::Record, JobStatus::Pending, Some("読めない")),
        ]);
        assert_eq!(next_wait(&jobs, &[JobType::Record], now), None);
    }
}
