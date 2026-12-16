use std::sync::Barrier;
use std::thread;

use chrono::TimeZone;
use tempfile::TempDir;

use super::*;

/// テストの時計。`set` で時刻を差し替える。
struct TestClock(Mutex<DateTime<FixedOffset>>);

impl TestClock {
    fn at(time: DateTime<FixedOffset>) -> Arc<Self> {
        Arc::new(Self(Mutex::new(time)))
    }

    fn set(&self, time: DateTime<FixedOffset>) {
        *self.0.lock().unwrap() = time;
    }
}

impl Clock for TestClock {
    fn now(&self) -> DateTime<FixedOffset> {
        *self.0.lock().unwrap()
    }
}

/// 日本時間（+09:00）の日時。
fn jst(y: i32, mo: u32, d: u32, h: u32, mi: u32, s: u32, ms: u32) -> DateTime<FixedOffset> {
    FixedOffset::east_opt(9 * 3600)
        .unwrap()
        .with_ymd_and_hms(y, mo, d, h, mi, s)
        .unwrap()
        + TimeDelta::milliseconds(ms.into())
}

fn date(y: i32, m: u32, d: u32) -> NaiveDate {
    NaiveDate::from_ymd_opt(y, m, d).unwrap()
}

fn read(dir: &Path, name: &str) -> String {
    fs::read_to_string(dir.join(name)).unwrap_or_else(|error| panic!("{name} を読めない: {error}"))
}

fn names(dir: &Path) -> Vec<String> {
    let mut names: Vec<String> = fs::read_dir(dir)
        .unwrap()
        .map(|entry| entry.unwrap().file_name().into_string().unwrap())
        .collect();
    names.sort();
    names
}

#[test]
fn a_line_has_the_time_level_area_and_message() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    let clock = TestClock::at(jst(2026, 12, 16, 14, 32, 5, 123));
    let logger = Logger::start(&dir, clock);
    logger.write(Level::Info, Area::Jobs, "ジョブを開始した（job_id: 3f2a）");
    logger.write(Level::Warn, Area::Storage, "退避した");
    logger.write(Level::Error, Area::Claude, "失敗した");
    assert_eq!(names(&dir), ["progrust-2026-12-16.log"]);
    assert_eq!(
        read(&dir, "progrust-2026-12-16.log"),
        "2026-12-16T14:32:05.123+09:00 INFO jobs ジョブを開始した（job_id: 3f2a）\n\
         2026-12-16T14:32:05.123+09:00 WARN storage 退避した\n\
         2026-12-16T14:32:05.123+09:00 ERROR claude 失敗した\n"
    );
}

#[test]
fn every_area_has_its_name() {
    let names: Vec<&str> = [
        Area::App,
        Area::Environment,
        Area::Runner,
        Area::Jobs,
        Area::Claude,
        Area::Storage,
        Area::Csp,
    ]
    .map(Area::as_str)
    .to_vec();
    assert_eq!(
        names,
        [
            "app",
            "environment",
            "runner",
            "jobs",
            "claude",
            "storage",
            "csp"
        ]
    );
}

/// 時差が 0 のときも、`Z` ではなく `+00:00` を付け、ミリ秒が 0 でも 3 桁を書く。
#[test]
fn the_time_always_has_milliseconds_and_an_offset() {
    let utc = FixedOffset::east_opt(0)
        .unwrap()
        .with_ymd_and_hms(2026, 1, 2, 3, 4, 5)
        .unwrap();
    assert_eq!(
        format_line(utc, Level::Info, Area::App, "x"),
        "2026-01-02T03:04:05.000+00:00 INFO app x\n"
    );
}

#[test]
fn line_breaks_in_the_message_become_backslash_n() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    let logger = Logger::start(&dir, TestClock::at(jst(2026, 12, 16, 9, 0, 0, 0)));
    logger.write(
        Level::Error,
        Area::Environment,
        "1 行目\n2 行目\r\n3 行目\r4 行目\n",
    );
    assert_eq!(
        read(&dir, "progrust-2026-12-16.log"),
        "2026-12-16T09:00:00.000+09:00 ERROR environment 1 行目\\n2 行目\\n3 行目\\n4 行目\\n\n"
    );
}

#[test]
fn lines_are_appended_to_an_existing_file() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    fs::create_dir_all(&dir).unwrap();
    fs::write(dir.join("progrust-2026-12-16.log"), "前の行\n").unwrap();
    let logger = Logger::start(&dir, TestClock::at(jst(2026, 12, 16, 9, 0, 0, 0)));
    logger.write(Level::Info, Area::App, "次の行");
    assert_eq!(
        read(&dir, "progrust-2026-12-16.log"),
        "前の行\n2026-12-16T09:00:00.000+09:00 INFO app 次の行\n"
    );
}

/// 現地時刻の 0 時を過ぎて書いた行は、次の日のファイルに書く。
#[test]
fn a_line_after_midnight_goes_to_the_next_days_file() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    let clock = TestClock::at(jst(2026, 12, 16, 23, 59, 59, 999));
    let logger = Logger::start(&dir, clock.clone());
    logger.write(Level::Info, Area::App, "0 時の前");
    clock.set(jst(2026, 12, 17, 0, 0, 0, 0));
    logger.write(Level::Info, Area::App, "0 時の後");
    assert_eq!(
        names(&dir),
        ["progrust-2026-12-16.log", "progrust-2026-12-17.log"]
    );
    assert_eq!(
        read(&dir, "progrust-2026-12-16.log"),
        "2026-12-16T23:59:59.999+09:00 INFO app 0 時の前\n"
    );
    assert_eq!(
        read(&dir, "progrust-2026-12-17.log"),
        "2026-12-17T00:00:00.000+09:00 INFO app 0 時の後\n"
    );
}

/// 日付は、UTC ではなく、時計の時差（現地時刻）で決める。
#[test]
fn the_date_is_the_local_date() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    // UTC では 12 月 15 日の 15 時だが、日本時間では 12 月 16 日の 0 時。
    let logger = Logger::start(&dir, TestClock::at(jst(2026, 12, 16, 0, 0, 0, 0)));
    logger.write(Level::Info, Area::App, "x");
    assert_eq!(names(&dir), ["progrust-2026-12-16.log"]);
}

/// 保持の確かめに使う、ログのディレクトリの中身。12 月 1 日から 16 日までのログと、名前の形に合わないもの。
fn dir_with_old_files() -> (TempDir, PathBuf) {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    fs::create_dir_all(&dir).unwrap();
    for day in 1..=16 {
        fs::write(dir.join(file_name(date(2026, 12, day))), "x\n").unwrap();
    }
    for other in [
        "memo.txt",
        "progrust-2026-12-1.log",
        "progrust-2026-11-01.log.bak",
        "progrust-2026-13-01.log",
        "Progrust-2026-11-01.log",
        "progrust-2026-11-01.txt",
    ] {
        fs::write(dir.join(other), "x\n").unwrap();
    }
    // 名前の形に合っていても、ディレクトリは消さない。
    fs::create_dir(dir.join("progrust-2026-11-02.log")).unwrap();
    (temp, dir)
}

fn kept_logs(first_day: u32, last_day: u32) -> Vec<String> {
    let mut expected: Vec<String> = (first_day..=last_day)
        .map(|day| file_name(date(2026, 12, day)))
        .collect();
    expected.extend(
        [
            "Progrust-2026-11-01.log",
            "memo.txt",
            "progrust-2026-11-01.log.bak",
            "progrust-2026-11-01.txt",
            "progrust-2026-11-02.log",
            "progrust-2026-12-1.log",
            "progrust-2026-13-01.log",
        ]
        .map(String::from),
    );
    expected.sort();
    expected
}

/// 起動時に、7 日前以前の日付のファイルを消し、今日と前の 6 日分と、名前の形に合わないものを残す。
#[test]
fn old_files_are_removed_at_start() {
    let (_temp, dir) = dir_with_old_files();
    let _logger = Logger::start(&dir, TestClock::at(jst(2026, 12, 16, 8, 0, 0, 0)));
    // 12 月 9 日（7 日前）以前を消し、10 日〜16 日を残す。
    assert_eq!(names(&dir), kept_logs(10, 16));
}

/// 日付が変わって新しいファイルに書き始めるときにも、古いファイルを消す。
#[test]
fn old_files_are_removed_when_the_date_changes() {
    let (_temp, dir) = dir_with_old_files();
    let clock = TestClock::at(jst(2026, 12, 15, 23, 0, 0, 0));
    let logger = Logger::start(&dir, clock.clone());
    assert_eq!(names(&dir), kept_logs(9, 16));
    // 日付が変わらない間は、消さない。
    fs::write(dir.join(file_name(date(2026, 12, 1))), "x\n").unwrap();
    logger.write(Level::Info, Area::App, "同じ日");
    assert!(dir.join(file_name(date(2026, 12, 1))).exists());
    fs::remove_file(dir.join(file_name(date(2026, 12, 1)))).unwrap();

    clock.set(jst(2026, 12, 16, 0, 0, 1, 0));
    logger.write(Level::Info, Area::App, "次の日");
    assert_eq!(names(&dir), kept_logs(10, 16));
}

#[test]
fn file_names_are_parsed_strictly() {
    assert_eq!(
        date_of_file_name("progrust-2026-12-16.log"),
        Some(date(2026, 12, 16))
    );
    for name in [
        "progrust-2026-12-1.log",
        "progrust-2026-02-30.log",
        "progrust-2026-12-16.log.1",
        "xprogrust-2026-12-16.log",
        "progrust-+2026-12-16.log",
        "progrust-.log",
    ] {
        assert_eq!(date_of_file_name(name), None, "{name}");
    }
}

/// 複数のスレッドから同時に書いても、行が混ざらない。
#[test]
fn lines_from_many_threads_do_not_mix() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    let logger = Arc::new(Logger::start(
        &dir,
        TestClock::at(jst(2026, 12, 16, 9, 0, 0, 0)),
    ));
    const THREADS: usize = 8;
    const LINES: usize = 200;
    let barrier = Arc::new(Barrier::new(THREADS));
    let long = "あ".repeat(2000);
    let handles: Vec<_> = (0..THREADS)
        .map(|thread| {
            let logger = Arc::clone(&logger);
            let barrier = Arc::clone(&barrier);
            let long = long.clone();
            thread::spawn(move || {
                barrier.wait();
                for line in 0..LINES {
                    logger.write(Level::Info, Area::Jobs, &format!("{thread}-{line} {long}"));
                }
            })
        })
        .collect();
    for handle in handles {
        handle.join().unwrap();
    }
    let content = read(&dir, "progrust-2026-12-16.log");
    let lines: Vec<&str> = content.lines().collect();
    assert_eq!(lines.len(), THREADS * LINES);
    let prefix = "2026-12-16T09:00:00.000+09:00 INFO jobs ";
    let mut seen: Vec<String> = lines
        .iter()
        .map(|line| {
            let rest = line.strip_prefix(prefix).expect("行の始まりが混ざらない");
            let (id, text) = rest.split_once(' ').unwrap();
            assert_eq!(text, long, "行の中身が混ざらない");
            id.to_string()
        })
        .collect();
    seen.sort();
    let mut expected: Vec<String> = (0..THREADS)
        .flat_map(|thread| (0..LINES).map(move |line| format!("{thread}-{line}")))
        .collect();
    expected.sort();
    assert_eq!(seen, expected);
}

/// `logs/` に書けない（同じ名前のファイルがある）ときも、書く関数はエラーを返さず、落ちない。
#[test]
fn writing_where_logs_is_a_file_does_not_fail() {
    let temp = TempDir::new().unwrap();
    let dir = temp.path().join("logs");
    fs::write(&dir, "ディレクトリではない").unwrap();
    let clock = TestClock::at(jst(2026, 12, 16, 9, 0, 0, 0));
    let logger = Logger::start(&dir, clock.clone());
    logger.write(Level::Info, Area::App, "捨てる行");
    clock.set(jst(2026, 12, 17, 9, 0, 0, 0));
    logger.write(Level::Info, Area::App, "日付が変わっても捨てる");
    assert_eq!(fs::read_to_string(&dir).unwrap(), "ディレクトリではない");
}
