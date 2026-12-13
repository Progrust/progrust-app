//! ジョブの実行の仕組み（src/jobs/executor.rs）の、再実行しない失敗と、generate ジョブと生成問題の `meta.json` の
//! つながり（ジョブが `failed` になったときの `meta.json`、始めるときに生成中でない問題、起動時の整え、
//! `target_title`）を、モックの実行環境と、テスト用の処理で確かめる（spec/claude-integration/job-queue.md、
//! spec/exercise-generation/storage.md、spec/architecture/commands/jobs.md「ジョブの形」）。

mod common;

use std::{
    fs,
    path::Path,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
        mpsc,
    },
    thread,
    time::{Duration, Instant},
};

use chrono::{DateTime, FixedOffset, TimeDelta};
use common::{LOCAL_URL, app, invoke};
use progrust_lib::content::ContentDir;
use progrust_lib::environment::{ClaudeTool, DetectedTools, Environment};
use progrust_lib::generation::{
    GenerateStart, GenerationMeta, GenerationSettings, GenerationStatus, start_generate_job,
};
use progrust_lib::jobs::events::JOB_UPDATED;
use progrust_lib::jobs::executor::{
    Clock, JobContext, JobExecutor, JobHandler, JobHandlers, JobOutcome, NewJob, register_job,
    start_executor,
};
use progrust_lib::jobs::{Job, JobFailure, JobStatus, JobType, JobsFile, SCHEMA_VERSION};
use progrust_lib::storage::AppDataDir;
use serde_json::{Value, json};
use tauri::test::MockRuntime;
use tauri::{App, AppHandle, Listener, Manager, WebviewWindow};
use tempfile::TempDir;

/// イベントを待つ最長の時間。
const WAIT: Duration = Duration::from_secs(30);

/// イベントが届かないことを確かめるときに待つ時間。
const QUIET: Duration = Duration::from_millis(500);

/// テストの始めの時刻。
const START: &str = "2026-10-31T13:31:00+09:00";

fn at(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).unwrap()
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

/// `condition` が成り立つまで待つ。
fn wait_until(what: &str, condition: impl Fn() -> bool) {
    let deadline = Instant::now() + Duration::from_secs(10);
    while !condition() {
        assert!(Instant::now() < deadline, "{what}まで待てなかった");
        thread::sleep(Duration::from_millis(20));
    }
}

fn settings() -> GenerationSettings {
    GenerationSettings {
        focus_weak: true,
        elements: vec!["ownership.move".into()],
        difficulty: 2,
        message: String::new(),
    }
}

/// 生成問題 `generation_id` の generate ジョブ（`pending`）。
fn generate_job(job_id: &str, generation_id: &str) -> Job {
    Job {
        job_id: job_id.into(),
        job_type: JobType::Generate,
        session_id: None,
        record_id: None,
        generation_id: Some(generation_id.into()),
        status: JobStatus::Pending,
        attempts: 0,
        next_attempt_at: None,
        last_error: None,
        created_at: "2026-10-31T13:30:00+09:00".into(),
        updated_at: "2026-10-31T13:30:00+09:00".into(),
    }
}

struct Fixture {
    /// 教材（`list_jobs` が使う。生成問題のジョブには要らないので、空にする）。
    _content: TempDir,
    data: TempDir,
    app: App<MockRuntime>,
    window: WebviewWindow<MockRuntime>,
    /// 受け取った `job_updated` の `job`。
    updates: mpsc::Receiver<Value>,
}

impl Fixture {
    /// 学習者データと、`claude` が見つかった環境を置いたアプリ。
    fn new() -> Self {
        let content = tempfile::tempdir().unwrap();
        let data = tempfile::tempdir().unwrap();
        let (app, window) = app();
        app.manage(ContentDir::new(content.path()));
        app.manage(AppDataDir::new(data.path()));
        app.manage(Environment::detected(DetectedTools {
            cargo: None,
            claude: Some(ClaudeTool {
                path: Path::new("/usr/local/bin/claude").to_path_buf(),
                version: "2.1.329".into(),
            }),
            clang: None,
        }));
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

    fn handle(&self) -> &AppHandle<MockRuntime> {
        self.app.handle()
    }

    fn data_dir(&self) -> AppDataDir {
        AppDataDir::new(self.data.path())
    }

    fn start(&self, handlers: JobHandlers<MockRuntime>, clock: Arc<ManualClock>) -> JobExecutor {
        start_executor(self.handle(), handlers, clock)
    }

    /// 生成問題を、依頼した日時 `requested_at` で作る（`generating`）。
    fn create_generation(&self, requested_at: &str) -> String {
        self.data_dir()
            .create_generation(settings(), at(requested_at))
            .unwrap()
            .generation_id
    }

    fn meta(&self, generation_id: &str) -> GenerationMeta {
        self.data_dir()
            .read_generation_meta(generation_id)
            .unwrap()
            .unwrap()
    }

    fn write_jobs(&self, jobs: Vec<Job>) {
        self.data_dir()
            .write_json(
                "jobs.json",
                &JobsFile {
                    schema_version: SCHEMA_VERSION,
                    jobs,
                },
            )
            .unwrap();
    }

    fn job(&self, job_id: &str) -> Job {
        self.data_dir()
            .read_jobs()
            .unwrap()
            .jobs
            .into_iter()
            .find(|job| job.job_id == job_id)
            .unwrap_or_else(|| panic!("ジョブ {job_id} が無い"))
    }

    fn list_jobs(&self) -> Vec<Value> {
        invoke(&self.window, LOCAL_URL, "list_jobs", json!({})).unwrap()["jobs"]
            .as_array()
            .unwrap()
            .clone()
    }

    /// 次の `job_updated` が、ジョブ `job_id` の状態 `status` であることを確かめ、その `job` を返す。
    fn expect_update(&self, job_id: &str, status: &str) -> Value {
        let job = self
            .updates
            .recv_timeout(WAIT)
            .expect("job_updated が届かない");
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

/// 再実行しない失敗を返した処理のジョブは、`attempts` が残っていても、再実行を待たずに `failed` になる。
#[test]
fn a_failure_without_retry_fails_the_job_without_waiting() {
    let fixture = Fixture::new();
    let runs = Arc::new(AtomicUsize::new(0));
    let handlers = {
        let runs = Arc::clone(&runs);
        JobHandlers::new().with(
            JobType::Record,
            handler(move |_job, _context| {
                runs.fetch_add(1, Ordering::SeqCst);
                JobOutcome::FailedWithoutRetry(JobFailure::invalid_output("修正を使い切った"))
            }),
        )
    };
    let clock = ManualClock::new();
    let executor = fixture.start(handlers, Arc::clone(&clock));
    let job = register_job(
        fixture.handle(),
        NewJob::Record {
            session_id: "20261031T130100_ch01-01",
        },
    )
    .unwrap()
    .job;
    fixture.expect_update(&job.job_id, "pending");
    fixture.expect_update(&job.job_id, "running");
    let failed = fixture.expect_update(&job.job_id, "failed");
    assert_eq!(failed["attempts"], 1);
    assert_eq!(failed["next_attempt_at"], json!(null));
    assert_eq!(
        failed["last_error"],
        json!({ "category": "invalid_output", "detail": "修正を使い切った" })
    );

    // 再実行の時刻を過ぎても、もう実行しない。
    clock.advance(TimeDelta::hours(1));
    executor.wake();
    fixture.assert_no_update();
    assert_eq!(runs.load(Ordering::SeqCst), 1);
    assert_eq!(fixture.job(&job.job_id).status, JobStatus::Failed);
}

/// generate ジョブが再実行を待つ間は、生成問題が `generating` のままで、再実行を使い切って `failed` になると、
/// `meta.json` が `failed` になり、`error` に失敗の理由が入る（`job_updated` が届いたときには、もう入っている）。
#[test]
fn a_generate_job_that_runs_out_of_retries_fails_its_problem() {
    let fixture = Fixture::new();
    let generation_id = fixture.create_generation("2026-10-31T13:30:00+09:00");
    let job_id = "job_20261031T133000_001";
    fixture.write_jobs(vec![generate_job(job_id, &generation_id)]);
    let handlers = JobHandlers::new().with(
        JobType::Generate,
        handler(|_job, _context| {
            JobOutcome::Failed(JobFailure::other("API Error: 500 Internal server error"))
        }),
    );
    let clock = ManualClock::new();
    let executor = fixture.start(handlers, Arc::clone(&clock));

    fixture.expect_update(job_id, "running");
    let waiting = fixture.expect_update(job_id, "pending");
    assert_eq!(waiting["attempts"], 1);
    assert_eq!(
        fixture.meta(&generation_id).status,
        GenerationStatus::Generating
    );
    assert_eq!(fixture.meta(&generation_id).error, None);

    for (attempts, delay) in [(2, 30), (3, 2 * 60), (4, 10 * 60)] {
        clock.advance(TimeDelta::seconds(delay));
        executor.wake();
        fixture.expect_update(job_id, "running");
        let status = if attempts < 4 { "pending" } else { "failed" };
        let job = fixture.expect_update(job_id, status);
        assert_eq!(job["attempts"], attempts);
        let meta = fixture.meta(&generation_id);
        if attempts < 4 {
            assert_eq!(meta.status, GenerationStatus::Generating, "{attempts}");
            assert_eq!(meta.error, None);
        } else {
            assert_eq!(meta.status, GenerationStatus::Failed);
            assert_eq!(
                meta.error.as_deref(),
                Some("API Error: 500 Internal server error")
            );
        }
    }
    fixture.assert_no_update();
}

/// `meta.json` をファイルとして読めない（ここでは、`meta.json` の場所にディレクトリがある）generate ジョブは、通常の
/// リトライに従い、3 回再実行した後に `failed` になる。`meta.json` は変えず、その後は、ほかのジョブが実行される
/// （列が止まらない）。
#[test]
fn a_generate_job_whose_meta_cannot_be_read_fails_after_retries_and_the_queue_goes_on() {
    let fixture = Fixture::new();
    let generation_id = fixture.create_generation("2026-10-31T13:30:00+09:00");
    let meta_path = fixture
        .data
        .path()
        .join(format!("generated/{generation_id}/meta.json"));
    fs::remove_file(&meta_path).unwrap();
    fs::create_dir(&meta_path).unwrap();
    let job_id = "job_20261031T133000_001";
    fixture.write_jobs(vec![generate_job(job_id, &generation_id)]);
    let handlers = {
        let data_dir = fixture.data_dir();
        JobHandlers::new()
            .with(
                JobType::Generate,
                handler(
                    move |job, _context| match start_generate_job(&data_dir, job) {
                        GenerateStart::Finish(outcome) => outcome,
                        GenerateStart::Generate(_) => {
                            panic!("meta.json を読めないのに、生成に進んだ")
                        }
                    },
                ),
            )
            .with(JobType::Record, handler(|_job, _context| JobOutcome::Done))
    };
    let clock = ManualClock::new();
    let executor = fixture.start(handlers, Arc::clone(&clock));

    fixture.expect_update(job_id, "running");
    let waiting = fixture.expect_update(job_id, "pending");
    assert_eq!(waiting["attempts"], 1);
    assert_eq!(waiting["last_error"]["category"], "other");
    for (attempts, delay) in [(2, 30), (3, 2 * 60), (4, 10 * 60)] {
        clock.advance(TimeDelta::seconds(delay));
        executor.wake();
        fixture.expect_update(job_id, "running");
        let status = if attempts < 4 { "pending" } else { "failed" };
        let job = fixture.expect_update(job_id, status);
        assert_eq!(job["attempts"], attempts);
    }
    assert_eq!(fixture.job(job_id).status, JobStatus::Failed);
    assert!(meta_path.is_dir());

    // ジョブが running のまま残らないので、後から登録したジョブが実行される。
    let record = register_job(
        fixture.handle(),
        NewJob::Record {
            session_id: "20261031T130100_ch01-01",
        },
    )
    .unwrap()
    .job;
    fixture.expect_update(&record.job_id, "pending");
    fixture.expect_update(&record.job_id, "running");
    fixture.expect_update(&record.job_id, "done");
}

/// 再実行しない失敗で generate ジョブが `failed` になると、すぐに `meta.json` が `failed` になる。詳細の無い失敗では、
/// 分類の表示の文が `error` に入る。
#[test]
fn a_generate_job_failed_without_retry_fails_its_problem_at_once() {
    let fixture = Fixture::new();
    let generation_id = fixture.create_generation("2026-10-31T13:30:00+09:00");
    let job_id = "job_20261031T133000_001";
    fixture.write_jobs(vec![generate_job(job_id, &generation_id)]);
    let handlers = JobHandlers::new().with(
        JobType::Generate,
        handler(|_job, _context| {
            JobOutcome::FailedWithoutRetry(JobFailure {
                category: progrust_lib::jobs::FailureCategory::Timeout,
                detail: None,
            })
        }),
    );
    fixture.start(handlers, ManualClock::new());

    fixture.expect_update(job_id, "running");
    let failed = fixture.expect_update(job_id, "failed");
    assert_eq!(failed["attempts"], 1);
    let meta = fixture.meta(&generation_id);
    assert_eq!(meta.status, GenerationStatus::Failed);
    assert_eq!(meta.error.as_deref(), Some("応答がありませんでした"));
}

/// 始めるときに `meta.json` を読む処理（`start_generate_job` を最初に呼ぶテスト用の処理）で、`ready` の問題の
/// ジョブは `claude` を呼ばずに `done` になり、`failed`・無い・読み込めない問題のジョブは、再実行せずに `failed` に
/// なる。どれも、`meta.json` を変えない。生成中の問題だけ、生成に進む。
#[test]
fn generate_jobs_of_problems_not_generating_finish_without_claude() {
    let fixture = Fixture::new();
    let data = fixture.data.path();
    let ready = fixture.create_generation("2026-10-31T13:00:00+09:00");
    let ready_path = data.join(format!("generated/{ready}/meta.json"));
    let ready_text = fs::read_to_string(&ready_path)
        .unwrap()
        .replace("\"generating\"", "\"ready\"");
    fs::write(&ready_path, &ready_text).unwrap();
    let failed = fixture.create_generation("2026-10-31T13:01:00+09:00");
    fixture
        .data_dir()
        .fail_generating(&failed, "前の理由")
        .unwrap();
    let unreadable = fixture.create_generation("2026-10-31T13:02:00+09:00");
    let unreadable_path = data.join(format!("generated/{unreadable}/meta.json"));
    fs::write(&unreadable_path, "{ 壊れている").unwrap();
    let missing = "20261031T130300";
    let generating = fixture.create_generation("2026-10-31T13:04:00+09:00");
    fixture.write_jobs(vec![
        generate_job("job-ready", &ready),
        generate_job("job-failed", &failed),
        generate_job("job-unreadable", &unreadable),
        generate_job("job-missing", missing),
        generate_job("job-generating", &generating),
    ]);

    // 生成に進んだ（claude を呼ぶところまで来た）ジョブ。
    let generated: Arc<Mutex<Vec<String>>> = Arc::default();
    let handlers = {
        let generated = Arc::clone(&generated);
        let data_dir = fixture.data_dir();
        JobHandlers::new().with(
            JobType::Generate,
            handler(
                move |job, _context| match start_generate_job(&data_dir, job) {
                    GenerateStart::Finish(outcome) => outcome,
                    GenerateStart::Generate(meta) => {
                        generated.lock().unwrap().push(meta.generation_id);
                        JobOutcome::Done
                    }
                },
            ),
        )
    };
    fixture.start(handlers, ManualClock::new());

    for (job_id, status) in [
        ("job-ready", "done"),
        ("job-failed", "failed"),
        ("job-unreadable", "failed"),
        ("job-missing", "failed"),
        ("job-generating", "done"),
    ] {
        fixture.expect_update(job_id, "running");
        let job = fixture.expect_update(job_id, status);
        if status == "failed" {
            assert_eq!(job["attempts"], 1, "{job_id}");
            assert_eq!(job["next_attempt_at"], json!(null), "{job_id}");
        }
    }
    fixture.assert_no_update();
    assert_eq!(*generated.lock().unwrap(), [generating]);

    // meta.json は変えない（失敗した問題の理由も書き換えない）。無い問題のディレクトリも作らない。
    assert_eq!(fs::read_to_string(&ready_path).unwrap(), ready_text);
    assert_eq!(fixture.meta(&failed).error.as_deref(), Some("前の理由"));
    assert_eq!(
        fs::read_to_string(&unreadable_path).unwrap(),
        "{ 壊れている"
    );
    assert!(!data.join(format!("generated/{missing}")).exists());
}

/// 起動時の整えで、generate ジョブの無い生成中の問題が `failed`（「生成が中断されました」）になり、ジョブのある
/// 生成中の問題は変わらない。generate の処理が差し込まれていなくても行う。
#[test]
fn startup_fails_generating_problems_without_a_job() {
    let fixture = Fixture::new();
    let orphan = fixture.create_generation("2026-10-31T13:00:00+09:00");
    let with_job = fixture.create_generation("2026-10-31T13:01:00+09:00");
    let job_id = "job_20261031T130100_001";
    // 前回の終了で running のまま残ったジョブ。
    let mut job = generate_job(job_id, &with_job);
    job.status = JobStatus::Running;
    fixture.write_jobs(vec![job]);

    fixture.start(JobHandlers::new(), ManualClock::new());
    // running のジョブを pending に戻した後に、整える。
    fixture.expect_update(job_id, "pending");
    wait_until(
        "ジョブの無い生成中の問題が失敗になる",
        || fixture.meta(&orphan).status == GenerationStatus::Failed,
    );
    let meta = fixture.meta(&orphan);
    assert_eq!(meta.error.as_deref(), Some("生成が中断されました"));
    assert_eq!(fixture.meta(&with_job).status, GenerationStatus::Generating);
    assert_eq!(fixture.meta(&with_job).error, None);
    fixture.assert_no_update();
}

/// generate ジョブの `target_title` は、生成問題が `ready` になる前は `null`、`ready` になった後は、生成問題の
/// タイトルになる（`job_updated` と `list_jobs`）。
#[test]
fn the_target_title_of_a_generate_job_is_the_problem_title_once_ready() {
    let fixture = Fixture::new();
    let generation_id = fixture.create_generation("2026-10-31T13:30:00+09:00");
    let job_id = "job_20261031T133000_001";
    fixture.write_jobs(vec![generate_job(job_id, &generation_id)]);
    assert_eq!(fixture.list_jobs()[0]["target_title"], json!(null));

    let (release, released) = mpsc::channel::<()>();
    let released = Mutex::new(released);
    let handlers = {
        let data_dir = fixture.data_dir();
        let generation_id = generation_id.clone();
        JobHandlers::new().with(
            JobType::Generate,
            handler(move |_job, _context| {
                released.lock().unwrap().recv_timeout(WAIT).unwrap();
                // 生成した問題を保存して、ready にした。
                let mut meta = data_dir
                    .read_generation_meta(&generation_id)
                    .unwrap()
                    .unwrap();
                meta.status = GenerationStatus::Ready;
                meta.title = Some("在庫リストの集計".into());
                meta.summary = Some("所有権を意識しながらベクタを集計する".into());
                meta.ready_at = Some("2026-10-31T13:32:00+09:00".into());
                data_dir
                    .write_json(format!("generated/{generation_id}/meta.json"), &meta)
                    .unwrap();
                JobOutcome::Done
            }),
        )
    };
    fixture.start(handlers, ManualClock::new());

    let running = fixture.expect_update(job_id, "running");
    assert_eq!(running["target_title"], json!(null));
    assert_eq!(fixture.list_jobs()[0]["target_title"], json!(null));

    release.send(()).unwrap();
    let done = fixture.expect_update(job_id, "done");
    assert_eq!(done["target_title"], "在庫リストの集計");
    assert_eq!(fixture.list_jobs()[0]["target_title"], "在庫リストの集計");
}
