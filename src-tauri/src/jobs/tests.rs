use std::fs;
use std::sync::Arc;

use serde_json::json;

use super::*;
use crate::claude::ClaudeError;

const ALL_TYPES: [JobType; 4] = [
    JobType::Generate,
    JobType::Record,
    JobType::Analysis,
    JobType::Rebuild,
];

/// RFC 3339 の日時。
fn at(value: &str) -> DateTime<FixedOffset> {
    DateTime::parse_from_rfc3339(value).unwrap()
}

/// テストの基準の日時。
fn t0() -> DateTime<FixedOffset> {
    at("2026-10-31T13:31:00+09:00")
}

fn new_dir() -> (tempfile::TempDir, AppDataDir) {
    let temp = tempfile::tempdir().unwrap();
    let dir = AppDataDir::new(temp.path());
    (temp, dir)
}

/// `jobs.json` に直接書くためのジョブ（`generate` のジョブや、`done`・`failed` のジョブを置くのに使う）。
fn seeded(job_id: &str, job_type: JobType, status: JobStatus, updated_at: &str) -> Job {
    Job {
        job_id: job_id.to_string(),
        job_type,
        session_id: (job_type == JobType::Record).then(|| format!("session-of-{job_id}")),
        record_id: (job_type == JobType::Analysis).then(|| format!("record-of-{job_id}")),
        generation_id: (job_type == JobType::Generate).then(|| format!("generation-of-{job_id}")),
        status,
        attempts: 0,
        next_attempt_at: None,
        last_error: None,
        created_at: updated_at.to_string(),
        updated_at: updated_at.to_string(),
    }
}

fn write_jobs(dir: &AppDataDir, jobs: Vec<Job>) {
    dir.write_json(
        JOBS_FILE,
        &JobsFile {
            schema_version: SCHEMA_VERSION,
            jobs,
        },
    )
    .unwrap();
}

fn job_ids(dir: &AppDataDir) -> Vec<String> {
    dir.read_jobs()
        .unwrap()
        .jobs
        .into_iter()
        .map(|job| job.job_id)
        .collect()
}

fn find(dir: &AppDataDir, job_id: &str) -> Job {
    dir.read_jobs()
        .unwrap()
        .jobs
        .into_iter()
        .find(|job| job.job_id == job_id)
        .unwrap()
}

fn picked_id(dir: &AppDataDir, now: DateTime<FixedOffset>) -> Option<String> {
    dir.pick_next_job(now, &ALL_TYPES)
        .unwrap()
        .map(|job| job.job_id)
}

// ---- 型と jobs.json の形 ----

#[test]
fn a_registered_record_job_is_written_in_the_spec_shape() {
    let (temp, dir) = new_dir();
    let registered = dir
        .register_record_job("20261031T130200_ch04-04", t0())
        .unwrap();
    assert!(registered.created);
    assert_eq!(registered.job.job_id, "job_20261031T133100_001");

    let written: serde_json::Value =
        serde_json::from_slice(&fs::read(temp.path().join("jobs.json")).unwrap()).unwrap();
    assert_eq!(
        written,
        json!({
            "schema_version": 1,
            "jobs": [{
                "job_id": "job_20261031T133100_001",
                "type": "record",
                "session_id": "20261031T130200_ch04-04",
                "record_id": null,
                "generation_id": null,
                "status": "pending",
                "attempts": 0,
                "next_attempt_at": null,
                "last_error": null,
                "created_at": "2026-10-31T13:31:00+09:00",
                "updated_at": "2026-10-31T13:31:00+09:00",
            }],
        })
    );
    assert_eq!(dir.read_jobs().unwrap().jobs, [registered.job]);
}

#[test]
fn job_types_statuses_and_failure_categories_are_snake_case() {
    for (job_type, expected) in [
        (JobType::Record, "record"),
        (JobType::Analysis, "analysis"),
        (JobType::Rebuild, "rebuild"),
        (JobType::Generate, "generate"),
    ] {
        assert_eq!(serde_json::to_value(job_type).unwrap(), expected);
    }
    for (status, expected) in [
        (JobStatus::Pending, "pending"),
        (JobStatus::Running, "running"),
        (JobStatus::Done, "done"),
        (JobStatus::Failed, "failed"),
    ] {
        assert_eq!(serde_json::to_value(status).unwrap(), expected);
    }
    for (category, expected) in [
        (FailureCategory::NotLoggedIn, "not_logged_in"),
        (FailureCategory::RateLimited, "rate_limited"),
        (FailureCategory::Timeout, "timeout"),
        (FailureCategory::Other, "other"),
        (FailureCategory::InvalidOutput, "invalid_output"),
    ] {
        assert_eq!(serde_json::to_value(category).unwrap(), expected);
    }
}

#[test]
fn last_error_has_the_shape_of_the_ai_call_error() {
    assert_eq!(
        serde_json::to_value(JobFailure::invalid_output("見出しが足りない")).unwrap(),
        json!({ "category": "invalid_output", "detail": "見出しが足りない" })
    );
    assert_eq!(
        serde_json::to_value(JobFailure::other("claude を起動できない")).unwrap(),
        json!({ "category": "other", "detail": "claude を起動できない" })
    );
    // AI 呼び出しのエラーは、分類と詳細をそのまま写す。
    assert_eq!(
        JobFailure::from(ClaudeError::timeout()),
        JobFailure {
            category: FailureCategory::Timeout,
            detail: None,
        }
    );
    assert_eq!(
        serde_json::to_value(JobFailure::from(ClaudeError::other("詳細"))).unwrap(),
        serde_json::to_value(ClaudeError::other("詳細")).unwrap()
    );
}

// ---- 登録 ----

#[test]
fn job_ids_count_jobs_registered_in_the_same_second() {
    let (_temp, dir) = new_dir();
    let first = dir.register_record_job("s1", t0()).unwrap().job;
    let second = dir.register_analysis_job("r1", t0()).unwrap().job;
    let third = dir.register_rebuild_job(t0()).unwrap().job;
    let next_second = dir
        .register_record_job("s2", t0() + TimeDelta::seconds(1))
        .unwrap()
        .job;
    assert_eq!(first.job_id, "job_20261031T133100_001");
    assert_eq!(second.job_id, "job_20261031T133100_002");
    assert_eq!(third.job_id, "job_20261031T133100_003");
    assert_eq!(next_second.job_id, "job_20261031T133101_001");

    // 前のジョブを消しても、残っている連番と重ならない。
    dir.remove_job(&first.job_id).unwrap();
    let fourth = dir.register_analysis_job("r2", t0()).unwrap().job;
    assert_eq!(fourth.job_id, "job_20261031T133100_004");
}

#[test]
fn analysis_and_rebuild_jobs_have_their_targets() {
    let (_temp, dir) = new_dir();
    let analysis = dir.register_analysis_job("r1", t0()).unwrap();
    assert!(analysis.created);
    assert_eq!(analysis.job.job_type, JobType::Analysis);
    assert_eq!(analysis.job.record_id.as_deref(), Some("r1"));
    assert_eq!(analysis.job.session_id, None);
    assert_eq!(analysis.job.generation_id, None);

    let rebuild = dir.register_rebuild_job(t0()).unwrap();
    assert!(rebuild.created);
    assert_eq!(rebuild.job.job_type, JobType::Rebuild);
    assert_eq!(rebuild.job.session_id, None);
    assert_eq!(rebuild.job.record_id, None);
    assert_eq!(rebuild.job.status, JobStatus::Pending);
}

/// generate ジョブは、生成問題の `generation_id` を持つ `pending` のジョブとして登録し、同じ秒のほかのジョブと
/// 連番を分ける。
#[test]
fn generate_jobs_have_their_generation_id() {
    let (_temp, dir) = new_dir();
    let record = dir.register_record_job("s1", t0()).unwrap().job;
    let generate = dir.register_generate_job("20261031T133100", t0()).unwrap();
    assert!(generate.created);
    assert_eq!(generate.job.job_id, "job_20261031T133100_002");
    assert_eq!(generate.job.job_type, JobType::Generate);
    assert_eq!(
        generate.job.generation_id.as_deref(),
        Some("20261031T133100")
    );
    assert_eq!(generate.job.session_id, None);
    assert_eq!(generate.job.record_id, None);
    assert_eq!(generate.job.status, JobStatus::Pending);
    assert_eq!(generate.job.attempts, 0);
    assert_eq!(
        dir.read_jobs().unwrap().jobs,
        vec![record, generate.job.clone()]
    );
}

/// `pending` の再構築のジョブがあるときは（再実行を待っているものを含む）、登録せずに、そのジョブを返す。
/// `running`・`done`・`failed` の再構築のジョブしか無いときは、新しく登録する。
#[test]
fn a_rebuild_job_is_not_registered_while_one_is_pending() {
    let (_temp, dir) = new_dir();
    let first = dir.register_rebuild_job(t0()).unwrap();
    assert!(first.created);
    let again = dir
        .register_rebuild_job(t0() + TimeDelta::seconds(5))
        .unwrap();
    assert!(!again.created);
    assert_eq!(again.job, first.job);
    assert_eq!(dir.read_jobs().unwrap().jobs.len(), 1);

    // 失敗して再実行を待っている間も pending なので、登録しない。
    assert_eq!(picked_id(&dir, t0()), Some(first.job.job_id.clone()));
    dir.fail_job(&first.job.job_id, JobFailure::other("失敗"), t0())
        .unwrap()
        .unwrap();
    let waiting = dir.register_rebuild_job(t0()).unwrap();
    assert!(!waiting.created);
    assert_eq!(waiting.job.job_id, first.job.job_id);

    // 実行中のときは、新しく登録する。
    let later = t0() + TimeDelta::minutes(1);
    assert_eq!(picked_id(&dir, later), Some(first.job.job_id.clone()));
    let while_running = dir.register_rebuild_job(later).unwrap();
    assert!(while_running.created);
    assert_ne!(while_running.job.job_id, first.job.job_id);
    assert_eq!(dir.read_jobs().unwrap().jobs.len(), 2);
}

#[test]
fn a_record_job_for_the_same_session_is_registered_only_once() {
    let (_temp, dir) = new_dir();
    let first = dir.register_record_job("s1", t0()).unwrap();
    let second = dir
        .register_record_job("s1", t0() + TimeDelta::seconds(5))
        .unwrap();
    assert!(first.created);
    assert!(!second.created);
    assert_eq!(second.job, first.job);
    assert_eq!(job_ids(&dir), [first.job.job_id]);
}

#[test]
fn a_record_job_is_not_registered_again_after_it_is_done_or_failed() {
    for status in [JobStatus::Running, JobStatus::Done, JobStatus::Failed] {
        let (_temp, dir) = new_dir();
        let existing = seeded(
            "job_20261030T100000_001",
            JobType::Record,
            status,
            "2026-10-30T10:00:00+09:00",
        );
        let session_id = existing.session_id.clone().unwrap();
        write_jobs(&dir, vec![existing.clone()]);

        let registered = dir.register_record_job(&session_id, t0()).unwrap();
        assert!(!registered.created, "{status:?}");
        assert_eq!(registered.job, existing);
        assert_eq!(dir.read_jobs().unwrap().jobs, [existing]);
    }
}

#[test]
fn a_record_job_for_another_session_is_registered() {
    let (_temp, dir) = new_dir();
    // 別の種類のジョブが同じ値を持っていても、記録ジョブとは重ならない。
    dir.register_analysis_job("s1", t0()).unwrap();
    dir.register_record_job("s1", t0()).unwrap();
    let other = dir.register_record_job("s2", t0()).unwrap();
    assert!(other.created);
    assert_eq!(dir.read_jobs().unwrap().jobs.len(), 3);
}

#[test]
fn concurrent_registrations_are_serialized() {
    let (_temp, dir) = new_dir();
    let dir = Arc::new(dir);
    let handles: Vec<_> = (0..8)
        .map(|index| {
            let dir = Arc::clone(&dir);
            std::thread::spawn(move || {
                // 8 件は別のセッション、8 件は同じセッションの記録ジョブ。
                dir.register_record_job(&format!("s{index}"), t0()).unwrap();
                dir.register_record_job("shared", t0()).unwrap()
            })
        })
        .collect();
    let created = handles
        .into_iter()
        .map(|handle| handle.join().unwrap())
        .filter(|registered| registered.created)
        .count();
    assert_eq!(created, 1);

    let jobs = dir.read_jobs().unwrap().jobs;
    assert_eq!(jobs.len(), 9);
    let mut ids: Vec<_> = jobs.iter().map(|job| job.job_id.clone()).collect();
    ids.sort();
    ids.dedup();
    assert_eq!(ids.len(), 9, "job_id が重ならない");
}

// ---- 次に実行するジョブの選び方 ----

#[test]
fn jobs_are_picked_by_priority_then_registration_order() {
    let (_temp, dir) = new_dir();
    let stamp = "2026-10-31T13:00:00+09:00";
    write_jobs(
        &dir,
        vec![
            seeded("rebuild-1", JobType::Rebuild, JobStatus::Pending, stamp),
            seeded("analysis-1", JobType::Analysis, JobStatus::Pending, stamp),
            seeded("record-1", JobType::Record, JobStatus::Pending, stamp),
            seeded("analysis-2", JobType::Analysis, JobStatus::Pending, stamp),
            seeded("record-2", JobType::Record, JobStatus::Pending, stamp),
            seeded("generate-1", JobType::Generate, JobStatus::Pending, stamp),
            seeded("generate-2", JobType::Generate, JobStatus::Pending, stamp),
        ],
    );

    let mut order = Vec::new();
    while let Some(job) = dir.pick_next_job(t0(), &ALL_TYPES).unwrap() {
        assert_eq!(job.status, JobStatus::Running);
        assert_eq!(job.updated_at, "2026-10-31T13:31:00+09:00");
        assert_eq!(find(&dir, &job.job_id), job);
        dir.complete_job(&job.job_id, t0()).unwrap().unwrap();
        order.push(job.job_id);
    }
    assert_eq!(
        order,
        [
            "generate-1",
            "generate-2",
            "record-1",
            "record-2",
            "analysis-1",
            "analysis-2",
            "rebuild-1",
        ]
    );
}

#[test]
fn a_generate_job_runs_before_earlier_record_and_analysis_jobs_after_the_running_one() {
    let (_temp, dir) = new_dir();
    let record = dir.register_record_job("s1", t0()).unwrap().job;
    let analysis = dir.register_analysis_job("r1", t0()).unwrap().job;
    let running = dir.pick_next_job(t0(), &ALL_TYPES).unwrap().unwrap();
    assert_eq!(running.job_id, record.job_id);

    // 後から生成のジョブが登録された（生成のジョブの登録は別のタスクで作るので、ファイルに足す）。
    let mut file = dir.read_jobs().unwrap();
    file.jobs.push(seeded(
        "job_20261031T133200_001",
        JobType::Generate,
        JobStatus::Pending,
        "2026-10-31T13:32:00+09:00",
    ));
    write_jobs(&dir, file.jobs);

    // 実行中のジョブがある間は、何も選ばない。
    let later = t0() + TimeDelta::minutes(5);
    assert_eq!(dir.pick_next_job(later, &ALL_TYPES).unwrap(), None);
    assert_eq!(find(&dir, &analysis.job_id).status, JobStatus::Pending);

    dir.complete_job(&running.job_id, later).unwrap().unwrap();
    assert_eq!(
        picked_id(&dir, later).as_deref(),
        Some("job_20261031T133200_001")
    );
}

#[test]
fn nothing_is_picked_while_a_job_is_running() {
    let (_temp, dir) = new_dir();
    let stamp = "2026-10-31T13:00:00+09:00";
    write_jobs(
        &dir,
        vec![
            seeded("rebuild-1", JobType::Rebuild, JobStatus::Running, stamp),
            seeded("generate-1", JobType::Generate, JobStatus::Pending, stamp),
        ],
    );
    let before = fs::read(dir.path(JOBS_FILE).unwrap()).unwrap();
    assert_eq!(dir.pick_next_job(t0(), &ALL_TYPES).unwrap(), None);
    assert_eq!(fs::read(dir.path(JOBS_FILE).unwrap()).unwrap(), before);
}

#[test]
fn only_runnable_types_are_picked() {
    let (_temp, dir) = new_dir();
    let stamp = "2026-10-31T13:00:00+09:00";
    write_jobs(
        &dir,
        vec![
            seeded("generate-1", JobType::Generate, JobStatus::Pending, stamp),
            seeded("analysis-1", JobType::Analysis, JobStatus::Pending, stamp),
        ],
    );
    assert_eq!(dir.pick_next_job(t0(), &[JobType::Rebuild]).unwrap(), None);
    assert_eq!(dir.pick_next_job(t0(), &[]).unwrap(), None);
    let picked = dir
        .pick_next_job(t0(), &[JobType::Record, JobType::Analysis])
        .unwrap()
        .unwrap();
    assert_eq!(picked.job_id, "analysis-1");
    assert_eq!(find(&dir, "generate-1").status, JobStatus::Pending);
}

#[test]
fn done_and_failed_jobs_are_not_picked() {
    let (_temp, dir) = new_dir();
    let stamp = "2026-10-31T13:00:00+09:00";
    write_jobs(
        &dir,
        vec![
            seeded("done-1", JobType::Generate, JobStatus::Done, stamp),
            seeded("failed-1", JobType::Generate, JobStatus::Failed, stamp),
        ],
    );
    assert_eq!(dir.pick_next_job(t0(), &ALL_TYPES).unwrap(), None);
}

#[test]
fn picking_from_a_missing_file_does_not_create_it() {
    let (temp, dir) = new_dir();
    assert_eq!(dir.pick_next_job(t0(), &ALL_TYPES).unwrap(), None);
    assert!(!temp.path().join("jobs.json").exists());
}

// ---- 失敗と再実行の待ち ----

#[test]
fn failures_wait_30_seconds_2_minutes_10_minutes_then_fail() {
    let (_temp, dir) = new_dir();
    let job_id = dir.register_record_job("s1", t0()).unwrap().job.job_id;
    let mut now = t0();
    let expected_waits = [
        TimeDelta::seconds(30),
        TimeDelta::minutes(2),
        TimeDelta::minutes(10),
    ];
    for (index, wait) in expected_waits.into_iter().enumerate() {
        let running = dir.pick_next_job(now, &ALL_TYPES).unwrap().unwrap();
        assert_eq!(running.job_id, job_id);
        assert_eq!(running.next_attempt_at, None);

        let error = JobFailure::from(ClaudeError::timeout());
        let failed = dir.fail_job(&job_id, error.clone(), now).unwrap().unwrap();
        let attempts = u32::try_from(index + 1).unwrap();
        assert_eq!(failed.status, JobStatus::Pending);
        assert_eq!(failed.attempts, attempts);
        assert_eq!(failed.last_error, Some(error));
        assert_eq!(failed.next_attempt_at, Some(timestamp(&(now + wait))));
        assert_eq!(failed.updated_at, timestamp(&now));
        assert_eq!(find(&dir, &job_id), failed);

        // 待っている間は選ばない。その時刻になったら選ぶ。
        assert_eq!(picked_id(&dir, now + wait - TimeDelta::seconds(1)), None);
        now += wait;
    }

    // 3 回目の再実行（4 回目の実行）も失敗したら failed。
    dir.pick_next_job(now, &ALL_TYPES).unwrap().unwrap();
    let error = JobFailure::invalid_output("見出しが足りない");
    let failed = dir.fail_job(&job_id, error.clone(), now).unwrap().unwrap();
    assert_eq!(failed.status, JobStatus::Failed);
    assert_eq!(failed.attempts, 4);
    assert_eq!(failed.next_attempt_at, None);
    assert_eq!(failed.last_error, Some(error));
    assert_eq!(picked_id(&dir, now + TimeDelta::days(1)), None);
}

/// 再実行しない失敗は、再実行が残っていても、待たずに `failed` にする（`attempts` は 1 増え、`last_error` が入る）。
#[test]
fn a_failure_without_retry_fails_the_job_at_once() {
    let (_temp, dir) = new_dir();
    let job_id = dir.register_record_job("s1", t0()).unwrap().job.job_id;
    let running = dir.pick_next_job(t0(), &ALL_TYPES).unwrap().unwrap();
    assert!(!running.is_last_attempt());

    let error = JobFailure::invalid_output("修正しても検証に通らない");
    let failed = dir
        .fail_job_without_retry(&job_id, error.clone(), t0())
        .unwrap()
        .unwrap();
    assert_eq!(failed.status, JobStatus::Failed);
    assert_eq!(failed.attempts, 1);
    assert_eq!(failed.next_attempt_at, None);
    assert_eq!(failed.last_error, Some(error));
    assert_eq!(failed.updated_at, timestamp(&t0()));
    assert_eq!(find(&dir, &job_id), failed);
    assert_eq!(picked_id(&dir, t0() + TimeDelta::days(1)), None);

    // running でないジョブは変えない。
    assert_eq!(
        dir.fail_job_without_retry(&job_id, JobFailure::other("x"), t0())
            .unwrap(),
        None
    );
}

/// 実行中のジョブが、いま失敗すると再実行を使い切るかは、`attempts`（3 回失敗した後の 4 回目の実行か）で決まる。
#[test]
fn the_last_attempt_is_the_fourth_run() {
    let mut job = seeded(
        "job-1",
        JobType::Generate,
        JobStatus::Running,
        "2026-10-31T13:00:00+09:00",
    );
    for (attempts, last) in [(0, false), (1, false), (2, false), (3, true), (4, true)] {
        job.attempts = attempts;
        assert_eq!(job.is_last_attempt(), last, "{attempts}");
    }
    job.attempts = u32::MAX;
    assert!(job.is_last_attempt());
}

/// 失敗の理由の文は、詳細があれば詳細、無ければ分類ごとの表示の文（spec/claude-integration/errors.md「分類」）。
#[test]
fn failure_reasons_use_the_detail_or_the_category_message() {
    assert_eq!(
        JobFailure::invalid_output("見出しが足りない").reason(),
        "見出しが足りない"
    );
    assert_eq!(
        JobFailure::other("  claude を起動できない\n").reason(),
        "claude を起動できない"
    );
    for (category, expected) in [
        (
            FailureCategory::NotLoggedIn,
            "ターミナルで `claude` を起動してログインしてください",
        ),
        (
            FailureCategory::RateLimited,
            "Claude の利用上限に達しました。時間をおいて再試行してください",
        ),
        (FailureCategory::Timeout, "応答がありませんでした"),
        (FailureCategory::Other, "AI の呼び出しに失敗しました"),
        (
            FailureCategory::InvalidOutput,
            "生成した問題が検証に通りませんでした",
        ),
    ] {
        for detail in [None, Some(" ".to_string())] {
            let failure = JobFailure { category, detail };
            assert_eq!(failure.reason(), expected, "{category:?}");
        }
    }
}

#[test]
fn other_pending_jobs_run_while_a_job_waits_to_retry() {
    let (_temp, dir) = new_dir();
    let record = dir.register_record_job("s1", t0()).unwrap().job;
    let rebuild = dir.register_rebuild_job(t0()).unwrap().job;

    assert_eq!(picked_id(&dir, t0()), Some(record.job_id.clone()));
    dir.fail_job(&record.job_id, JobFailure::other("失敗"), t0())
        .unwrap()
        .unwrap();

    // 記録ジョブは優先度が高いが、待っている間は、優先度の低いジョブを選ぶ。
    let soon = t0() + TimeDelta::seconds(10);
    assert_eq!(picked_id(&dir, soon), Some(rebuild.job_id.clone()));
    dir.complete_job(&rebuild.job_id, soon).unwrap().unwrap();
    assert_eq!(picked_id(&dir, soon), None);

    assert_eq!(
        picked_id(&dir, t0() + TimeDelta::seconds(30)),
        Some(record.job_id)
    );
}

#[test]
fn completing_a_job_marks_it_done() {
    let (_temp, dir) = new_dir();
    let job_id = dir.register_record_job("s1", t0()).unwrap().job.job_id;
    dir.pick_next_job(t0(), &ALL_TYPES).unwrap().unwrap();
    dir.fail_job(&job_id, JobFailure::other("失敗"), t0())
        .unwrap()
        .unwrap();
    let later = t0() + TimeDelta::minutes(1);
    dir.pick_next_job(later, &ALL_TYPES).unwrap().unwrap();

    let done = dir.complete_job(&job_id, later).unwrap().unwrap();
    assert_eq!(done.status, JobStatus::Done);
    assert_eq!(done.attempts, 1);
    assert_eq!(done.next_attempt_at, None);
    assert_eq!(done.updated_at, timestamp(&later));
    assert_eq!(find(&dir, &job_id), done);
}

#[test]
fn finishing_only_changes_running_jobs() {
    let (temp, dir) = new_dir();
    // ファイルもジョブも無いときは、ファイルを作らない。
    assert_eq!(dir.complete_job("none", t0()).unwrap(), None);
    assert_eq!(
        dir.fail_job("none", JobFailure::other("x"), t0()).unwrap(),
        None
    );
    assert_eq!(dir.requeue_stopped_job("none", t0()).unwrap(), None);
    assert_eq!(dir.remove_job("none").unwrap(), None);
    assert!(!temp.path().join("jobs.json").exists());

    // running でないジョブは変えない。
    let job = dir.register_record_job("s1", t0()).unwrap().job;
    let later = t0() + TimeDelta::minutes(1);
    assert_eq!(dir.complete_job(&job.job_id, later).unwrap(), None);
    assert_eq!(
        dir.fail_job(&job.job_id, JobFailure::other("x"), later)
            .unwrap(),
        None
    );
    assert_eq!(dir.requeue_stopped_job(&job.job_id, later).unwrap(), None);
    assert_eq!(dir.read_jobs().unwrap().jobs, [job]);
}

#[test]
fn a_stopped_job_returns_to_pending_without_counting_a_failure() {
    let (_temp, dir) = new_dir();
    let job_id = dir.register_record_job("s1", t0()).unwrap().job.job_id;
    dir.pick_next_job(t0(), &ALL_TYPES).unwrap().unwrap();
    dir.fail_job(&job_id, JobFailure::other("失敗"), t0())
        .unwrap()
        .unwrap();
    let later = t0() + TimeDelta::minutes(1);
    dir.pick_next_job(later, &ALL_TYPES).unwrap().unwrap();

    let requeued = dir.requeue_stopped_job(&job_id, later).unwrap().unwrap();
    assert_eq!(requeued.status, JobStatus::Pending);
    assert_eq!(requeued.attempts, 1);
    assert_eq!(requeued.next_attempt_at, None);
    assert_eq!(requeued.updated_at, timestamp(&later));
    assert_eq!(find(&dir, &job_id), requeued);
    assert_eq!(picked_id(&dir, later), Some(job_id));
}

#[test]
fn remove_job_deletes_only_that_job() {
    let (_temp, dir) = new_dir();
    let first = dir.register_record_job("s1", t0()).unwrap().job;
    let second = dir.register_record_job("s2", t0()).unwrap().job;
    assert_eq!(dir.remove_job(&first.job_id).unwrap(), Some(first));
    assert_eq!(dir.read_jobs().unwrap().jobs, [second]);
}

// ---- 手動の再実行 ----

#[test]
fn retrying_a_failed_job_resets_attempts_and_gives_four_runs_again() {
    let (_temp, dir) = new_dir();
    let job_id = dir.register_record_job("s1", t0()).unwrap().job.job_id;
    let run_until_failed = |start: DateTime<FixedOffset>| {
        let mut now = start;
        let mut runs = 0;
        while let Some(job) = dir.pick_next_job(now, &ALL_TYPES).unwrap() {
            runs += 1;
            let failed = dir
                .fail_job(&job.job_id, JobFailure::other("失敗"), now)
                .unwrap()
                .unwrap();
            if failed.status == JobStatus::Failed {
                break;
            }
            now += TimeDelta::minutes(10);
        }
        (runs, now)
    };

    let (runs, now) = run_until_failed(t0());
    assert_eq!(runs, 4);

    let later = now + TimeDelta::hours(1);
    let retried = dir.retry_failed_job(&job_id, later).unwrap();
    assert_eq!(retried.status, JobStatus::Pending);
    assert_eq!(retried.attempts, 0);
    assert_eq!(retried.next_attempt_at, None);
    assert_eq!(retried.updated_at, timestamp(&later));
    assert_eq!(find(&dir, &job_id), retried);

    let (runs, _) = run_until_failed(later);
    assert_eq!(runs, 4);
}

#[test]
fn retrying_a_missing_or_not_failed_job_is_an_error() {
    let (_temp, dir) = new_dir();
    assert!(matches!(
        dir.retry_failed_job("none", t0()),
        Err(RetryJobError::NotFound)
    ));

    let stamp = "2026-10-31T13:00:00+09:00";
    let jobs = vec![
        seeded("pending-1", JobType::Record, JobStatus::Pending, stamp),
        seeded("running-1", JobType::Analysis, JobStatus::Running, stamp),
        seeded("done-1", JobType::Rebuild, JobStatus::Done, stamp),
    ];
    write_jobs(&dir, jobs.clone());
    for job in &jobs {
        assert!(
            matches!(
                dir.retry_failed_job(&job.job_id, t0()),
                Err(RetryJobError::NotFailed)
            ),
            "{}",
            job.job_id
        );
    }
    assert_eq!(dir.read_jobs().unwrap().jobs, jobs);
}

#[test]
fn retrying_a_generate_job_is_an_error_whatever_its_status() {
    let (_temp, dir) = new_dir();
    let stamp = "2026-10-31T13:00:00+09:00";
    let mut failed = seeded(
        "generate-failed",
        JobType::Generate,
        JobStatus::Failed,
        stamp,
    );
    failed.attempts = 4;
    failed.last_error = Some(JobFailure::other("失敗"));
    let jobs = vec![
        failed,
        seeded(
            "generate-pending",
            JobType::Generate,
            JobStatus::Pending,
            stamp,
        ),
        seeded("generate-done", JobType::Generate, JobStatus::Done, stamp),
    ];
    write_jobs(&dir, jobs.clone());
    for job in &jobs {
        assert!(
            matches!(
                dir.retry_failed_job(&job.job_id, t0()),
                Err(RetryJobError::Generate)
            ),
            "{}",
            job.job_id
        );
    }
    assert_eq!(dir.read_jobs().unwrap().jobs, jobs);
}

#[test]
fn retry_errors_become_not_found_and_invalid_state() {
    assert_eq!(
        CommandError::from(RetryJobError::NotFound).code,
        ErrorCode::NotFound
    );
    assert_eq!(
        CommandError::from(RetryJobError::NotFailed).code,
        ErrorCode::InvalidState
    );
    assert_eq!(
        CommandError::from(RetryJobError::Generate).code,
        ErrorCode::InvalidState
    );
    let storage = StorageError::InvalidPath {
        path: "../jobs.json".into(),
    };
    assert_eq!(
        CommandError::from(RetryJobError::from(storage)).code,
        ErrorCode::Internal
    );
}

// ---- 起動時の整えと保持期間 ----

#[test]
fn startup_requeues_running_jobs_and_removes_done_jobs_older_than_7_days() {
    let (_temp, dir) = new_dir();
    let now = at("2026-11-10T12:00:00+09:00");
    let mut running = seeded(
        "running-1",
        JobType::Record,
        JobStatus::Running,
        "2026-11-10T11:00:00+09:00",
    );
    running.attempts = 2;
    running.next_attempt_at = Some("2026-11-10T10:58:00+09:00".into());
    running.last_error = Some(JobFailure::other("失敗"));
    let old_done = seeded(
        "done-old",
        JobType::Record,
        JobStatus::Done,
        "2026-11-03T11:59:59+09:00",
    );
    // ちょうど 7 日のものは、まだ過ぎていないので残す。
    let recent_done = seeded(
        "done-recent",
        JobType::Analysis,
        JobStatus::Done,
        "2026-11-03T12:00:00+09:00",
    );
    let old_failed = seeded(
        "failed-old",
        JobType::Analysis,
        JobStatus::Failed,
        "2026-10-01T12:00:00+09:00",
    );
    let pending = seeded(
        "pending-1",
        JobType::Rebuild,
        JobStatus::Pending,
        "2026-10-01T12:00:00+09:00",
    );
    write_jobs(
        &dir,
        vec![
            old_done,
            running.clone(),
            recent_done.clone(),
            old_failed.clone(),
            pending.clone(),
        ],
    );

    let requeued = dir.prepare_jobs_on_startup(now).unwrap();
    let mut expected = running;
    expected.status = JobStatus::Pending;
    expected.updated_at = timestamp(&now);
    assert_eq!(requeued, [expected.clone()]);
    assert_eq!(expected.attempts, 2);
    assert_eq!(
        expected.next_attempt_at.as_deref(),
        Some("2026-11-10T10:58:00+09:00")
    );
    assert_eq!(
        dir.read_jobs().unwrap().jobs,
        [expected, recent_done, old_failed, pending]
    );
}

#[test]
fn startup_compares_times_across_offsets() {
    let (_temp, dir) = new_dir();
    // UTC で書かれた日時も、時差を考えて比べる（+09:00 の 7 日と 1 秒前）。
    let done = seeded(
        "done-utc",
        JobType::Record,
        JobStatus::Done,
        "2026-11-03T02:59:59+00:00",
    );
    write_jobs(&dir, vec![done]);
    dir.prepare_jobs_on_startup(at("2026-11-10T12:00:00+09:00"))
        .unwrap();
    assert_eq!(job_ids(&dir), Vec::<String>::new());
}

// ---- 読み込めない jobs.json と書き込み ----

#[test]
fn an_unreadable_jobs_file_is_moved_aside_and_treated_as_empty() {
    for contents in [
        "{ 壊れた JSON".as_bytes().to_vec(),
        br#"{ "jobs": [] }"#.to_vec(),
        br#"{ "schema_version": 2, "jobs": [] }"#.to_vec(),
        br#"{ "schema_version": 1, "jobs": [{ "job_id": "x" }] }"#.to_vec(),
        vec![0xff, 0xfe, 0x00],
    ] {
        let (temp, dir) = new_dir();
        fs::write(temp.path().join("jobs.json"), &contents).unwrap();

        let registered = dir.register_record_job("s1", t0()).unwrap();
        assert!(registered.created);
        assert_eq!(dir.read_jobs().unwrap().jobs, [registered.job]);

        let backups: Vec<_> = fs::read_dir(temp.path())
            .unwrap()
            .map(|entry| entry.unwrap().file_name().into_string().unwrap())
            .filter(|name| name.starts_with("jobs.json.broken-"))
            .collect();
        assert_eq!(backups.len(), 1, "{backups:?}");
        let suffix = backups[0].strip_prefix("jobs.json.broken-").unwrap();
        assert_eq!(suffix.len(), 15, "{suffix}");
        assert_eq!(&suffix[8..9], "T", "{suffix}");
        assert_eq!(fs::read(temp.path().join(&backups[0])).unwrap(), contents);
    }
}

#[test]
fn reading_an_unreadable_jobs_file_recreates_it_empty() {
    let (temp, dir) = new_dir();
    fs::write(temp.path().join("jobs.json"), "壊れている").unwrap();
    assert_eq!(dir.read_jobs().unwrap(), JobsFile::default());
    let written: serde_json::Value =
        serde_json::from_slice(&fs::read(temp.path().join("jobs.json")).unwrap()).unwrap();
    assert_eq!(written, json!({ "schema_version": 1, "jobs": [] }));
}

#[test]
fn jobs_json_is_written_through_a_temp_file_and_rename() {
    let (temp, dir) = new_dir();
    let first = dir.register_record_job("s1", t0()).unwrap().job;
    let path = temp.path().join("jobs.json");
    let original = fs::read(&path).unwrap();

    // 一時ファイルを書いた後、リネームの前に止まった状態。jobs.json は書き込む前のまま読める。
    let temp_file = temp
        .path()
        .join(format!(".jobs.json.{}.tmp", std::process::id()));
    fs::write(&temp_file, "{ 途中まで").unwrap();
    assert_eq!(fs::read(&path).unwrap(), original);
    assert_eq!(dir.read_jobs().unwrap().jobs, std::slice::from_ref(&first));

    // 次の書き込みは、同じ一時ファイルに書いてからリネームするので、一時ファイルは残らない。
    let second = dir.register_record_job("s2", t0()).unwrap().job;
    assert_eq!(dir.read_jobs().unwrap().jobs, [first, second]);
    let names: Vec<_> = fs::read_dir(temp.path())
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    assert_eq!(names, ["jobs.json"]);
}
