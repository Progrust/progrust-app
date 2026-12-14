//! ジョブを 1 件ずつバックグラウンドで実行する仕組み（src/jobs/executor.rs）と、コマンド `list_jobs`・`retry_job`、
//! イベント `job_updated`（spec/claude-integration/job-queue.md、spec/claude-integration/unavailable.md、
//! spec/architecture/commands/jobs.md）を、モックの実行環境と、テスト用の処理と、偽の `claude` で確かめる。

#[path = "fake_tools/claude.rs"]
mod claude;
#[path = "fake_tools/claude_stop.rs"]
mod claude_stop;
mod common;

use std::{
    fs,
    os::unix::fs::PermissionsExt,
    path::{Path, PathBuf},
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};

use chrono::{DateTime, FixedOffset, TimeDelta};
use claude::FakeClaude;
use common::{LOCAL_URL, app, invoke};
use progrust_lib::claude::{ClaudeCall, ClaudeEnv, ClaudeOutcome, ClaudeRequest, ENV_VAR_NAMES};
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{
    CargoSearch, ClangSearch, ClaudeSearch, ClaudeTool, DetectedTools, ENVIRONMENT_UPDATED,
    Environment, ToolSearch, VERSION_TIMEOUT, start_detection,
};
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{
    Clock, JobContext, JobExecutor, JobHandler, JobHandlers, JobOutcome, NewJob, StopDisposition,
    register_job, start_executor, stop_jobs_on_exit,
};
use progrust_lib::jobs::{Job, JobFailure, JobStatus, JobType};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, AppHandle, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(30);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// 教材にあるレッスンと、そのタイトル。
const LESSON: &str = "ch01-01";
const LESSON_TITLE: &str = "所有権のムーブ";

/// テストの始めの時刻。
const START: &str = "2026-10-31T13:31:00+09:00";

fn at(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).unwrap()
}

fn write(root: &Path, relative: &str, content: &str) {
    let path = root.join(relative);
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, content).unwrap();
}

/// レッスン `LESSON` だけがある教材。
fn make_content() -> TempDir {
    let dir = tempfile::tempdir().unwrap();
    write(
        dir.path(),
        "chapters.json",
        &json!([{ "id": "ch01", "title": "第1章", "description": "", "lessons": [LESSON] }])
            .to_string(),
    );
    write(
        dir.path(),
        &format!("lessons/{LESSON}/lesson.json"),
        &json!({
            "id": LESSON, "chapter": "ch01", "kind": "lesson", "title": LESSON_TITLE,
            "summary": "概要", "primary_elements": [], "secondary_elements": [],
            "estimated_minutes": 10
        })
        .to_string(),
    );
    dir
}

/// レッスン `lesson_id` の試行セッションの ID。`n` で見分ける。
fn session(n: u32, lesson_id: &str) -> String {
    format!("20261031T13{n:02}00_{lesson_id}")
}

/// 進め方をテストが決める時計。
struct ManualClock(Mutex<DateTime<FixedOffset>>);

impl ManualClock {
    fn new() -> Arc<Self> {
        Arc::new(Self(Mutex::new(at(START))))
    }

    fn advance(&self, delta: TimeDelta) {
        *self.0.lock().unwrap() += delta;
    }
}

impl Clock for ManualClock {
    fn now(&self) -> DateTime<FixedOffset> {
        *self.0.lock().unwrap()
    }
}

/// 関数で決めるテスト用の処理。
struct FnHandler<F>(F);

impl<F> JobHandler<MockRuntime> for FnHandler<F>
where
    F: Fn(&Job, &JobContext) -> JobOutcome + Send + Sync + 'static,
{
    fn run(&self, _app: &AppHandle<MockRuntime>, job: &Job, context: &JobContext) -> JobOutcome {
        (self.0)(job, context)
    }
}

fn handler(
    run: impl Fn(&Job, &JobContext) -> JobOutcome + Send + Sync + 'static,
) -> FnHandler<impl Fn(&Job, &JobContext) -> JobOutcome + Send + Sync + 'static> {
    FnHandler(run)
}

fn is_alive(pid: i32) -> bool {
    // SAFETY: シグナル 0 は送らずに、プロセスがあるかだけを調べる。
    unsafe { libc::kill(pid, 0) == 0 }
}

/// `condition` が成り立つまで待つ。
fn wait_until(what: &str, condition: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !condition() {
        assert!(Instant::now() < deadline, "{what}まで待てなかった");
        thread::sleep(Duration::from_millis(20));
    }
}

struct Fixture {
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 教材と学習者データを置いたアプリ。環境（`Environment`）は置かない。
    fn bare() -> Self {
        let content = make_content();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        let (sender, updates) = mpsc::channel();
        app.listen(JOB_UPDATED, move |event| {
            let payload: Value = serde_json::from_str(event.payload()).unwrap();
            let _ = sender.send(payload["job"].clone());
        });
        Self {
            _content: content,
            data,
            app,
            window,
            updates,
        }
    }

    /// `claude` が `claude` のパスで見つかった（`None` なら見つからない）環境を置いたアプリ。
    fn with_claude(claude: Option<&Path>) -> Self {
        let fixture = Self::bare();
        fixture.app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: claude.map(|path| ClaudeTool {
                path: path.to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
        fixture
    }

    fn handle(&self) -> &AppHandle<MockRuntime> {
        self.app.handle()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    fn start(&self, handlers: JobHandlers<MockRuntime>, clock: Arc<ManualClock>) -> JobExecutor {
        start_executor(self.handle(), handlers, clock)
    }

    fn register(&self, new: NewJob<'_>) -> Job {
        let registered = register_job(self.handle(), new).unwrap();
        assert!(registered.created);
        registered.job
    }

    fn invoke(&self, cmd: &str, args: Value) -> Result<Value, Value> {
        invoke(&self.window, LOCAL_URL, cmd, args)
    }

    fn list_jobs(&self) -> Vec<Value> {
        self.invoke("list_jobs", json!({})).unwrap()["jobs"]
            .as_array()
            .unwrap()
            .clone()
    }

    fn jobs(&self) -> Vec<Job> {
        self.data_dir().read_jobs().unwrap().jobs
    }

    fn job(&self, job_id: &str) -> Job {
        self.jobs()
            .into_iter()
            .find(|job| job.job_id == job_id)
            .unwrap_or_else(|| panic!("ジョブ {job_id} が無い"))
    }

    /// 次の `job_updated` の `job`。
    fn next_update(&self) -> Value {
        self.updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない")
    }

    /// 次の `job_updated` が、ジョブ `job_id` の状態 `status` であることを確かめ、その `job` を返す。
    fn expect_update(&self, job_id: &str, status: &str) -> Value {
        let job = self.next_update();
        assert_eq!(
            (job["job_id"].as_str(), job["status"].as_str()),
            (Some(job_id), Some(status)),
            "{job}"
        );
        job
    }

    /// しばらく待っても、`job_updated` が届かないことを確かめる。
    fn assert_no_update(&self) {
        if let Ok(job) = self.updates.recv_timeout(QUIET) {
            panic!("job_updated が余分に届いた: {job}");
        }
    }
}

/// `list_jobs` は、ジョブを登録の古い順に返し、`record` の `target_title` にレッスンのタイトルを入れる。
/// レッスンが見つからない `record` と、学習記録が無い `analysis` と、`rebuild` は `null`（`analysis` の学習記録の
/// `title` は tests/analysis_job.rs で確かめる）。ジョブの項目は `jobs.json` のまま入る。
#[test]
fn list_jobs_returns_jobs_oldest_first_with_titles() {
    let fixture = Fixture::bare();
    let data_dir = fixture.data_dir();
    let now = at(START);
    let record = data_dir
        .register_record_job(&session(1, LESSON), now)
        .unwrap()
        .job;
    let analysis = data_dir.register_analysis_job("rec_001", now).unwrap().job;
    let rebuild = data_dir.register_rebuild_job(now).unwrap().job;
    let unknown = data_dir
        .register_record_job(&session(2, "zz-99"), now)
        .unwrap()
        .job;

    let jobs = fixture.list_jobs();
    let ids: Vec<&str> = jobs
        .iter()
        .map(|job| job["job_id"].as_str().unwrap())
        .collect();
    assert_eq!(
        ids,
        [&record, &analysis, &rebuild, &unknown].map(|job| job.job_id.as_str())
    );
    let titles: Vec<&Value> = jobs.iter().map(|job| &job["target_title"]).collect();
    assert_eq!(
        titles,
        [
            &json!(LESSON_TITLE),
            &json!(null),
            &json!(null),
            &json!(null)
        ]
    );

    let mut expected = serde_json::to_value(&record).unwrap();
    expected["target_title"] = json!(LESSON_TITLE);
    assert_eq!(jobs[0], expected);
}

/// `retry_job` は、無いジョブで `not_found`、`failed` でないジョブで `invalid_state` を返す。
#[test]
fn retry_job_rejects_missing_and_not_failed_jobs() {
    let fixture = Fixture::bare();
    let job = fixture
        .data_dir()
        .register_record_job(&session(1, LESSON), at(START))
        .unwrap()
        .job;

    let missing = fixture
        .invoke("retry_job", json!({ "job_id": "job_20261031T133100_999" }))
        .unwrap_err();
    assert_eq!(missing["code"], "not_found");
    let pending = fixture
        .invoke("retry_job", json!({ "job_id": job.job_id }))
        .unwrap_err();
    assert_eq!(pending["code"], "invalid_state");
    assert_eq!(fixture.job(&job.job_id).status, JobStatus::Pending);
    fixture.assert_no_update();
}

/// `retry_job` は、`failed` でも `generate` のジョブなら `invalid_state` を返し、ジョブを変えない（ADR 0310）。
#[test]
fn retry_job_rejects_failed_generate_jobs() {
    let fixture = Fixture::bare();
    let data_dir = fixture.data_dir();
    let job = data_dir
        .register_generate_job("20261031T133100", at(START))
        .unwrap()
        .job;
    let picked = data_dir
        .pick_next_job(at(START), &[JobType::Generate])
        .unwrap()
        .unwrap();
    assert_eq!(picked.job_id, job.job_id);
    data_dir
        .fail_job_without_retry(&job.job_id, JobFailure::other("失敗"), at(START))
        .unwrap()
        .unwrap();
    let failed = fixture.job(&job.job_id);
    assert_eq!(failed.status, JobStatus::Failed);

    let rejected = fixture
        .invoke("retry_job", json!({ "job_id": job.job_id }))
        .unwrap_err();
    assert_eq!(rejected["code"], "invalid_state");
    assert_eq!(fixture.job(&job.job_id), failed);
    fixture.assert_no_update();
}

/// ジョブはバックグラウンドで 1 件ずつ実行される。時間のかかる処理の間も、`list_jobs` はすぐに返る。登録と状態の
/// 変化のたびに `job_updated` が届く。
#[test]
fn jobs_run_one_at_a_time_in_the_background() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let in_flight = Arc::new(AtomicUsize::new(0));
    let max_in_flight = Arc::new(AtomicUsize::new(0));
    let running_in_file = Arc::new(Mutex::new(Vec::new()));
    let data = fixture.data.path().to_path_buf();
    let handlers = {
        let in_flight = Arc::clone(&in_flight);
        let max_in_flight = Arc::clone(&max_in_flight);
        let running_in_file = Arc::clone(&running_in_file);
        JobHandlers::new().with(
            JobType::Record,
            handler(move |_job, _context| {
                let now = in_flight.fetch_add(1, Ordering::SeqCst) + 1;
                max_in_flight.fetch_max(now, Ordering::SeqCst);
                let jobs = AppDataDir::new(&data).read_jobs().unwrap().jobs;
                running_in_file.lock().unwrap().push(
                    jobs.iter()
                        .filter(|job| job.status == JobStatus::Running)
                        .count(),
                );
                // テストが許すまで終わらない（時間のかかる処理）。
                released.lock().unwrap().recv_timeout(WAIT).unwrap();
                in_flight.fetch_sub(1, Ordering::SeqCst);
                JobOutcome::Done
            }),
        )
    };
    fixture.start(handlers, ManualClock::new());

    let sessions: Vec<String> = (1..=3).map(|n| session(n, LESSON)).collect();
    let jobs: Vec<Job> = sessions
        .iter()
        .map(|session_id| fixture.register(NewJob::Record { session_id }))
        .collect();
    let ids: Vec<&str> = jobs.iter().map(|job| job.job_id.as_str()).collect();

    // 登録の `pending` と、1 件目の `running` が届く（登録と実行の順は決まらない）。
    let mut events: Vec<(String, String)> = Vec::new();
    while !events.contains(&(ids[0].to_string(), "running".to_string())) || events.len() < 4 {
        let job = fixture.next_update();
        assert_eq!(job["target_title"], LESSON_TITLE);
        events.push((
            job["job_id"].as_str().unwrap().to_string(),
            job["status"].as_str().unwrap().to_string(),
        ));
    }
    let pending: Vec<&str> = events
        .iter()
        .filter(|(_, status)| status == "pending")
        .map(|(id, _)| id.as_str())
        .collect();
    assert_eq!(pending, ids);

    // 1 件目の処理が終わらない間も、list_jobs はすぐに返る。
    let started = Instant::now();
    let listed = fixture.list_jobs();
    assert!(
        started.elapsed() < Duration::from_secs(2),
        "{:?}",
        started.elapsed()
    );
    let statuses: Vec<&str> = listed
        .iter()
        .map(|job| job["status"].as_str().unwrap())
        .collect();
    assert_eq!(statuses, ["running", "pending", "pending"]);
    fixture.assert_no_update();

    // 1 件ずつ終わり、次が始まる。
    release.send(()).unwrap();
    fixture.expect_update(ids[0], "done");
    fixture.expect_update(ids[1], "running");
    release.send(()).unwrap();
    fixture.expect_update(ids[1], "done");
    fixture.expect_update(ids[2], "running");
    release.send(()).unwrap();
    fixture.expect_update(ids[2], "done");
    fixture.assert_no_update();

    assert_eq!(max_in_flight.load(Ordering::SeqCst), 1);
    assert_eq!(*running_in_file.lock().unwrap(), [1, 1, 1]);
    assert!(
        fixture
            .jobs()
            .iter()
            .all(|job| job.status == JobStatus::Done)
    );
}

/// 処理が失敗すると、30 秒・2 分・10 分の後に再実行され、4 回目の失敗で `failed` になる。再実行を待つ間に、ほかの
/// ジョブが実行される。`retry_job` で、`failed` のジョブがまた実行される。
#[test]
fn failed_jobs_are_retried_while_others_run() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let clock = ManualClock::new();
    let handlers = JobHandlers::new().with(
        JobType::Analysis,
        handler(|job, _context| match job.record_id.as_deref() {
            Some("rec_fail") => JobOutcome::Failed(JobFailure::invalid_output("項目が足りない")),
            _ => JobOutcome::Done,
        }),
    );
    // 実行を始める前に登録する（登録の順と、実行の順を決めるため）。処理の無い種類（ここでは record）のジョブは、
    // 優先度が高くても選ばれず、pending のまま残る。
    let unhandled = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    let failing = fixture.register(NewJob::Analysis {
        record_id: "rec_fail",
    });
    let other = fixture.register(NewJob::Analysis {
        record_id: "rec_ok",
    });
    fixture.expect_update(&unhandled.job_id, "pending");
    fixture.expect_update(&failing.job_id, "pending");
    fixture.expect_update(&other.job_id, "pending");
    let executor = fixture.start(handlers, Arc::clone(&clock));

    fixture.expect_update(&failing.job_id, "running");
    let waiting = fixture.expect_update(&failing.job_id, "pending");
    assert_eq!(waiting["attempts"], 1);
    assert_eq!(waiting["next_attempt_at"], "2026-10-31T13:31:30+09:00");
    assert_eq!(
        waiting["last_error"],
        json!({ "category": "invalid_output", "detail": "項目が足りない" })
    );
    // 待つ間に、ほかのジョブが実行される。
    fixture.expect_update(&other.job_id, "running");
    fixture.expect_update(&other.job_id, "done");
    // 時刻になるまでは、再実行しない。
    fixture.assert_no_update();

    // 再実行の時刻（30 秒・2 分・10 分の後）になると、起こされなくても、その時刻に起きて再実行する。時刻の 1 秒前に
    // 起こして待つ時間を 1 秒にしてから、起こさずに時計を時刻まで進める。
    let mut last = Value::Null;
    for (attempts, delay) in [(2, 30), (3, 2 * 60), (4, 10 * 60)] {
        clock.advance(TimeDelta::seconds(delay - 1));
        executor.wake();
        fixture.assert_no_update();
        clock.advance(TimeDelta::seconds(1));
        fixture.expect_update(&failing.job_id, "running");
        last = fixture.next_update();
        assert_eq!(last["attempts"], attempts);
        // 3 回目の再実行（4 回目の実行）が失敗したら failed になる。それまでは、再実行を待つ。
        let status = if attempts < 4 { "pending" } else { "failed" };
        assert_eq!(last["status"], status, "{last}");
    }
    let failed = last;
    assert_eq!(failed["attempts"], 4);
    assert_eq!(failed["next_attempt_at"], json!(null));
    fixture.assert_no_update();

    // 手動の再実行で、また実行される。
    let retried = fixture
        .invoke("retry_job", json!({ "job_id": failing.job_id }))
        .unwrap();
    assert_eq!(retried["status"], "pending");
    assert_eq!(retried["attempts"], 0);
    assert_eq!(retried["next_attempt_at"], json!(null));
    assert_eq!(retried["target_title"], json!(null));
    assert_eq!(fixture.next_update(), retried);
    fixture.expect_update(&failing.job_id, "running");
    let waiting = fixture.expect_update(&failing.job_id, "pending");
    assert_eq!(waiting["attempts"], 1);

    let unhandled = fixture.job(&unhandled.job_id);
    assert_eq!(
        (unhandled.status, unhandled.attempts),
        (JobStatus::Pending, 0)
    );
}

/// 学習者データのディレクトリを、書き込めるか（`writable`）、読むだけにする。
fn set_writable(dir: &Path, writable: bool) {
    let mode = if writable { 0o755 } else { 0o555 };
    fs::set_permissions(dir, fs::Permissions::from_mode(mode)).unwrap();
}

/// 処理の結果を `jobs.json` に書けないときは、書けるまで次のジョブを選ばず、書けるようになったら（ここでは
/// 起こしたときに）結果を書いてから、次のジョブを実行する。
#[test]
fn a_result_that_cannot_be_written_is_written_before_the_next_job() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let handlers = JobHandlers::new().with(
        JobType::Record,
        handler(move |_job, _context| {
            released.lock().unwrap().recv_timeout(WAIT).unwrap();
            JobOutcome::Done
        }),
    );
    let first = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    let second = fixture.register(NewJob::Record {
        session_id: &session(2, LESSON),
    });
    fixture.expect_update(&first.job_id, "pending");
    fixture.expect_update(&second.job_id, "pending");
    let executor = fixture.start(handlers, ManualClock::new());
    fixture.expect_update(&first.job_id, "running");

    // 処理が終わったときに、jobs.json を書けない。
    set_writable(fixture.data.path(), false);
    release.send(()).unwrap();
    fixture.assert_no_update();
    let statuses: Vec<JobStatus> = fixture.jobs().iter().map(|job| job.status).collect();
    assert_eq!(statuses, [JobStatus::Running, JobStatus::Pending]);

    // 書けるようになると、結果を書いてから、次のジョブを実行する。
    set_writable(fixture.data.path(), true);
    executor.wake();
    fixture.expect_update(&first.job_id, "done");
    fixture.expect_update(&second.job_id, "running");
    release.send(()).unwrap();
    fixture.expect_update(&second.job_id, "done");
}

/// 起動時の整えで `jobs.json` を書けないときは、書けるまでジョブを選ばない。書けるようになったら（ここでは
/// 起こしたときに）、`running` のまま残っていたジョブを `pending` に戻して（`job_updated` を送る）、実行する。
#[test]
fn startup_preparation_is_retried_until_jobs_json_can_be_written() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let data_dir = fixture.data_dir();
    let job = data_dir
        .register_record_job(&session(1, LESSON), at(START))
        .unwrap()
        .job;
    // 前回の終了で running のまま残ったジョブ。
    data_dir
        .pick_next_job(at(START), &[JobType::Record])
        .unwrap()
        .unwrap();
    let handlers =
        JobHandlers::new().with(JobType::Record, handler(|_job, _context| JobOutcome::Done));

    set_writable(fixture.data.path(), false);
    let executor = fixture.start(handlers, ManualClock::new());
    fixture.assert_no_update();
    assert_eq!(fixture.job(&job.job_id).status, JobStatus::Running);

    set_writable(fixture.data.path(), true);
    executor.wake();
    let requeued = fixture.expect_update(&job.job_id, "pending");
    assert_eq!(requeued["attempts"], 0);
    fixture.expect_update(&job.job_id, "running");
    fixture.expect_update(&job.job_id, "done");
}

/// `claude` が見つからない間は、ジョブが `pending` のまま残り、`attempts` が増えない。再検出で `claude` が見つかると
/// 実行される。
#[test]
fn jobs_wait_until_claude_is_found() {
    let fixture = Fixture::bare();
    let path_dir = TempDir::new().unwrap();
    let home = TempDir::new().unwrap();
    let path_var = std::env::join_paths([path_dir.path()]).unwrap();
    let (sender, environment_updates) = mpsc::channel();
    fixture.app.listen(ENVIRONMENT_UPDATED, move |event| {
        let payload: Value = serde_json::from_str(event.payload()).unwrap();
        let _ = sender.send(payload);
    });
    start_detection(
        fixture.handle(),
        ToolSearch {
            cargo: CargoSearch {
                configured_cargo: None,
                path_var: Some(path_var.clone()),
                home: Some(home.path().to_path_buf()),
            },
            claude: ClaudeSearch {
                configured_claude: None,
                path_var: Some(path_var.clone()),
                home: Some(home.path().to_path_buf()),
                npm_global_dirs: Vec::new(),
                env: ClaudeEnv::from_process(),
                timeout: VERSION_TIMEOUT,
            },
            clang: ClangSearch {
                configured_clang: None,
                path_var: Some(path_var),
                system_dir: None,
                timeout: VERSION_TIMEOUT,
            },
        },
    );
    let first = environment_updates.recv_timeout(WAIT).unwrap();
    assert_eq!(first["claude"]["status"], "not_found");

    let used_claude: Arc<Mutex<Vec<PathBuf>>> = Arc::default();
    let handlers = {
        let used_claude = Arc::clone(&used_claude);
        JobHandlers::new().with(
            JobType::Record,
            handler(move |_job, context| {
                used_claude
                    .lock()
                    .unwrap()
                    .push(context.claude().path.clone());
                JobOutcome::Done
            }),
        )
    };
    fixture.start(handlers, ManualClock::new());
    let job = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&job.job_id, "pending");
    fixture.assert_no_update();
    let stored = fixture.job(&job.job_id);
    assert_eq!((stored.status, stored.attempts), (JobStatus::Pending, 0));

    // claude を導入して、再検出する。
    let fake = FakeClaude::place(path_dir.path());
    let status = fixture.invoke("redetect_tools", json!({})).unwrap();
    assert_eq!(status["claude"]["status"], "found");
    fixture.expect_update(&job.job_id, "running");
    let done = fixture.expect_update(&job.job_id, "done");
    assert_eq!(done["attempts"], 0);
    assert_eq!(*used_claude.lock().unwrap(), [fake.path().to_path_buf()]);
}

/// 偽の `claude` を呼ぶ処理。止められたら `Stopped` を返す。
fn claude_handlers(work_parent: PathBuf) -> JobHandlers<MockRuntime> {
    JobHandlers::new().with(
        JobType::Record,
        handler(move |_job, context| {
            let call = ClaudeCall::new(ClaudeRequest {
                claude: context.claude().path.clone(),
                env: ClaudeEnv::from_process(),
                model: "haiku".into(),
                system_prompt: "学習記録を作る。".into(),
                prompt: "試行ログ".into(),
                time_limit: Duration::from_secs(120),
                work_dir_parent: work_parent.clone(),
            });
            match context.run_claude(call) {
                ClaudeOutcome::Completed { .. } => JobOutcome::Done,
                ClaudeOutcome::Failed(error) => JobOutcome::Failed(error.into()),
                ClaudeOutcome::Cancelled => JobOutcome::Stopped,
            }
        }),
    )
}

/// 偽の `claude` の `number` 回目の呼び出しが起動するまで待ち、その pid と、作った子の pid を返す。
fn wait_for_claude(fake: &FakeClaude, number: usize) -> (i32, i32) {
    // 偽の claude は、pid を書いた後に標準入力を読んで書き残すので、それも待つ（止める前に指示文を確かめるため）。
    wait_until("claude が指示文を受け取る", || {
        fake.hanging_pids(number).is_some()
            && fake
                .calls()
                .get(number - 1)
                .is_some_and(|call| call.stdin.is_some())
    });
    fake.hanging_pids(number).unwrap()
}

/// 処理が、`claude -p` を、決めたモデルと指示文と、6 つだけの環境変数で呼んだ（spec/claude-integration/invocation.md）。
fn assert_called_like_a_job(fake: &FakeClaude, count: usize) {
    let calls = fake.calls();
    assert_eq!(calls.len(), count);
    for call in calls {
        assert!(
            call.args
                .windows(2)
                .any(|pair| pair == ["--model", "haiku"]),
            "{:?}",
            call.args
        );
        assert_eq!(call.stdin.as_deref(), Some("試行ログ"));
        assert!(
            call.env
                .keys()
                .all(|name| ENV_VAR_NAMES.contains(&name.as_str())),
            "{:?}",
            call.env
        );
    }
}

/// 実行中のジョブを止めると、`claude` のプロセスが終わってから戻り、プロセスが残らない。`Requeue` では `attempts` を
/// 増やさずに `pending` に戻り（また実行される）、`Discard` では消える。
#[test]
fn stopping_a_running_job_leaves_no_claude_process() {
    let fake = FakeClaude::new();
    fake.hang_with_child();
    let work = TempDir::new().unwrap();
    let fixture = Fixture::with_claude(Some(fake.path()));
    let executor = fixture.start(
        claude_handlers(work.path().to_path_buf()),
        ManualClock::new(),
    );
    let job = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&job.job_id, "pending");
    fixture.expect_update(&job.job_id, "running");
    let (pid, child) = wait_for_claude(&fake, 1);

    assert_eq!(
        executor.stop_running_job(StopDisposition::Requeue),
        Some(job.job_id.clone())
    );
    assert!(!is_alive(pid), "claude が終わってから戻る");
    wait_until("claude の子が止まる", || !is_alive(child));
    let requeued = fixture.expect_update(&job.job_id, "pending");
    assert_eq!(requeued["attempts"], 0);
    assert_eq!(requeued["last_error"], json!(null));

    // pending に戻ったジョブは、また実行される。
    fixture.expect_update(&job.job_id, "running");
    let (pid, child) = wait_for_claude(&fake, 2);
    assert_eq!(
        executor.stop_running_job(StopDisposition::Discard),
        Some(job.job_id.clone())
    );
    assert!(!is_alive(pid), "claude が終わってから戻る");
    wait_until("claude の子が止まる", || !is_alive(child));
    assert!(fixture.jobs().is_empty());
    fixture.assert_no_update();
    assert_eq!(executor.stop_running_job(StopDisposition::Discard), None);
    // 作業ディレクトリも残らない。
    assert_eq!(fs::read_dir(work.path()).unwrap().count(), 0);
    assert_called_like_a_job(&fake, 2);
}

/// アプリの終了では、実行中の `claude` を止め、ジョブは `running` のまま残す。その後は、ジョブを始めない。
#[test]
fn app_exit_stops_claude_and_leaves_the_job_running() {
    let fake = FakeClaude::new();
    fake.hang_with_child();
    let work = TempDir::new().unwrap();
    let fixture = Fixture::with_claude(Some(fake.path()));
    fixture.start(
        claude_handlers(work.path().to_path_buf()),
        ManualClock::new(),
    );
    let job = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&job.job_id, "pending");
    fixture.expect_update(&job.job_id, "running");
    let (pid, child) = wait_for_claude(&fake, 1);

    stop_jobs_on_exit(fixture.handle());
    assert!(!is_alive(pid), "claude が終わってから戻る");
    wait_until("claude の子が止まる", || !is_alive(child));
    assert_eq!(fixture.job(&job.job_id).status, JobStatus::Running);
    fixture.assert_no_update();

    // 終了の後に登録したジョブは、始めない。
    let later = fixture.register(NewJob::Record {
        session_id: &session(2, LESSON),
    });
    fixture.expect_update(&later.job_id, "pending");
    fixture.assert_no_update();
    assert_eq!(fixture.job(&later.job_id).status, JobStatus::Pending);
    assert_called_like_a_job(&fake, 1);
}

/// `pause` の戻り値を持つ間は、登録したジョブを始めない。戻り値を捨てると、待たずに始める（リセットで、止めてから
/// 消し終えるまで、次のジョブを選ばない。spec/screens/settings-screen.md「リセット操作」）。
#[test]
fn a_paused_executor_starts_no_job_until_it_is_resumed() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let executor = fixture.start(
        JobHandlers::new().with(JobType::Record, handler(|_job, _context| JobOutcome::Done)),
        ManualClock::new(),
    );

    let paused = executor.pause();
    let job = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&job.job_id, "pending");
    fixture.assert_no_update();
    assert_eq!(fixture.job(&job.job_id).status, JobStatus::Pending);

    drop(paused);
    fixture.expect_update(&job.job_id, "running");
    fixture.expect_update(&job.job_id, "done");
}

/// `pause` の戻り値を持っても、実行中のジョブは止めない。そのジョブが終わった後、次のジョブを始めない。
#[test]
fn pausing_lets_the_running_job_finish_and_starts_no_next_job() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let executor = fixture.start(
        JobHandlers::new().with(
            JobType::Record,
            handler(move |_job, _context| {
                released.lock().unwrap().recv_timeout(WAIT).unwrap();
                JobOutcome::Done
            }),
        ),
        ManualClock::new(),
    );
    let first = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&first.job_id, "pending");
    fixture.expect_update(&first.job_id, "running");
    let second = fixture.register(NewJob::Record {
        session_id: &session(2, LESSON),
    });
    fixture.expect_update(&second.job_id, "pending");

    let paused = executor.pause();
    release.send(()).unwrap();
    fixture.expect_update(&first.job_id, "done");
    fixture.assert_no_update();
    assert_eq!(fixture.job(&second.job_id).status, JobStatus::Pending);

    drop(paused);
    fixture.expect_update(&second.job_id, "running");
    release.send(()).unwrap();
    fixture.expect_update(&second.job_id, "done");
}

/// `stop_running_job_of` は、実行中のジョブの種類が指定したものにあるときだけ止める。
#[test]
fn stop_running_job_of_stops_only_jobs_of_the_given_types() {
    let fixture = Fixture::with_claude(Some(Path::new("/usr/local/bin/claude")));
    let waits_for_stop = || {
        handler(|_job, context| {
            let deadline = Instant::now() + WAIT;
            while !context.is_stopped() {
                assert!(Instant::now() < deadline, "止められない");
                thread::sleep(Duration::from_millis(10));
            }
            JobOutcome::Stopped
        })
    };
    let executor = fixture.start(
        JobHandlers::new()
            .with(JobType::Record, waits_for_stop())
            .with(JobType::Analysis, waits_for_stop()),
        ManualClock::new(),
    );
    let record = fixture.register(NewJob::Record {
        session_id: &session(1, LESSON),
    });
    fixture.expect_update(&record.job_id, "pending");
    fixture.expect_update(&record.job_id, "running");

    assert_eq!(
        executor.stop_running_job_of(
            &[JobType::Analysis, JobType::Rebuild],
            StopDisposition::Requeue
        ),
        None
    );
    fixture.assert_no_update();
    assert_eq!(fixture.job(&record.job_id).status, JobStatus::Running);

    let paused = executor.pause();
    assert_eq!(
        executor.stop_running_job_of(&[JobType::Record], StopDisposition::Requeue),
        Some(record.job_id.clone())
    );
    let requeued = fixture.expect_update(&record.job_id, "pending");
    assert_eq!(requeued["attempts"], 0);
    // 止めている間は、戻したジョブも始めない。
    fixture.assert_no_update();
    drop(paused);
    fixture.expect_update(&record.job_id, "running");
    executor.stop_running_job(StopDisposition::Discard);
    assert!(fixture.jobs().is_empty());
}
