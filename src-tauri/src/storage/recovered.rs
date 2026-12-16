//! 読み込めないファイルを退避したことの記録と知らせ（spec/architecture/data-locations.md「書き込みの規則」、
//! spec/screens/notifications.md、spec/architecture/commands/settings.md「take_recovered_files」、ADR 0332）。
//!
//! - 退避するたびに（`settings.json`・`progress.json`・`jobs.json`・下書き・試行ログのすべて）、[`AppDataDir`] に
//!   付けた処理（[`AppDataDir::with_moved_aside_listener`]）を呼ぶ。アプリでは、その処理がログに記録し、
//!   `settings.json`・`progress.json`・`jobs.json` のときはイベント `files_recovered` を送る。
//! - `settings.json`・`progress.json`・`jobs.json` の退避は、[`AppDataDir::take_recovered_files`] で渡すまで覚えておく。
//!   渡したものは忘れるので、同じ退避を 2 度は渡さない。

use std::fmt;
use std::mem;
use std::path::Path;
use std::sync::Mutex;

use serde::Serialize;

use super::{AppDataDir, lock_ignoring_poison};

/// 退避したことを画面に知らせる（`take_recovered_files` で渡す）ファイル。
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
pub enum RecoveredFileKind {
    Settings,
    Progress,
    Jobs,
}

impl RecoveredFileKind {
    /// `{app_data_dir}` からの相対パス `relative` が、知らせるファイル（`settings.json`・`progress.json`・`jobs.json`。
    /// spec/architecture/data-locations.md「書き込みの規則」）なら、その種類。ほか（下書き・試行ログなど）は `None`。
    fn of(relative: &Path) -> Option<Self> {
        match relative.to_str()? {
            "settings.json" => Some(Self::Settings),
            "progress.json" => Some(Self::Progress),
            "jobs.json" => Some(Self::Jobs),
            _ => None,
        }
    }
}

/// 覚えておいた退避の 1 件（`take_recovered_files` の戻り値の `files` の 1 件）。
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RecoveredFile {
    pub file: RecoveredFileKind,
    /// 退避した後のファイル名（例: `settings.json.broken-20261216T143205`）。
    pub backup_file_name: String,
}

/// 読み込めないファイルを退避したこと。[`AppDataDir::with_moved_aside_listener`] で付けた処理に渡す。
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct MovedAside {
    /// 退避したファイルの、`{app_data_dir}` からの相対パス（例: `settings.json`、`drafts/ch04-04.json`）。
    pub file: String,
    /// 退避した後のファイル名（例: `settings.json.broken-20261216T143205`）。
    pub backup_file_name: String,
    /// 画面に知らせるファイル（`settings.json`・`progress.json`・`jobs.json`）のときは、その種類。覚えておき、
    /// [`AppDataDir::take_recovered_files`] で渡す。ほかのファイルでは `None`。
    pub recovered: Option<RecoveredFileKind>,
}

/// 退避したときに呼ぶ処理。
type Listener = Box<dyn Fn(&MovedAside) + Send + Sync>;

/// [`AppDataDir`] が持つ、退避の記録と、退避したときに呼ぶ処理。
#[derive(Default)]
pub(super) struct Recovery {
    /// まだ渡していない、`settings.json`・`progress.json`・`jobs.json` の退避。退避した順。
    recovered: Mutex<Vec<RecoveredFile>>,
    listener: Option<Listener>,
}

impl fmt::Debug for Recovery {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.debug_struct("Recovery")
            .field("recovered", &self.recovered)
            .field("listener", &self.listener.is_some())
            .finish()
    }
}

impl AppDataDir {
    /// 読み込めないファイルを退避するたびに、`listener` を呼ぶようにする。アプリでは、起動時に、学習者データの
    /// ファイルを読む前に付ける（ログへの記録とイベントの送信）。`listener` は、ファイルのロックを放した後に呼ぶ。
    pub fn with_moved_aside_listener(
        mut self,
        listener: impl Fn(&MovedAside) + Send + Sync + 'static,
    ) -> Self {
        self.recovery.listener = Some(Box::new(listener));
        self
    }

    /// 覚えておいた `settings.json`・`progress.json`・`jobs.json` の退避を、退避した順に返し、忘れる。
    /// 無いときは空を返す。
    pub fn take_recovered_files(&self) -> Vec<RecoveredFile> {
        mem::take(&mut *lock_ignoring_poison(&self.recovery.recovered))
    }

    /// `{app_data_dir}` からの相対パス `relative` のファイルを、`backup` に退避した。知らせるファイルなら覚え、
    /// 付けた処理を呼ぶ。覚えるのは、処理を呼ぶ前にする（イベントを受けて `take_recovered_files` を呼んだときに、
    /// 渡せるように）。
    pub(super) fn moved_aside(&self, relative: &Path, backup: &Path) {
        let backup_file_name = backup
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        let recovered = RecoveredFileKind::of(relative);
        if let Some(file) = recovered {
            lock_ignoring_poison(&self.recovery.recovered).push(RecoveredFile {
                file,
                backup_file_name: backup_file_name.clone(),
            });
        }
        if let Some(listener) = &self.recovery.listener {
            listener(&MovedAside {
                file: relative.to_string_lossy().into_owned(),
                backup_file_name,
                recovered,
            });
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use serde_json::json;

    use super::*;

    #[derive(Debug, Clone, PartialEq, Eq, Serialize, serde::Deserialize)]
    struct Versioned {
        schema_version: u64,
    }

    fn initial() -> Versioned {
        Versioned { schema_version: 1 }
    }

    /// 付けた処理に渡されたもの。
    fn listening(dir: AppDataDir) -> (AppDataDir, Arc<Mutex<Vec<MovedAside>>>) {
        let seen = Arc::new(Mutex::new(Vec::new()));
        let sink = Arc::clone(&seen);
        let dir = dir.with_moved_aside_listener(move |moved| {
            sink.lock().unwrap().push(moved.clone());
        });
        (dir, seen)
    }

    fn backup_name(moved: &MovedAside) -> &str {
        &moved.backup_file_name
    }

    /// `settings.json`・`progress.json`・`jobs.json` の退避を、退避した順に覚え、渡したものは忘れる。
    #[test]
    fn recreated_files_are_remembered_in_order_and_taken_once() {
        let temp = tempfile::tempdir().unwrap();
        let dir = AppDataDir::new(temp.path());
        for name in ["jobs.json", "settings.json", "progress.json"] {
            dir.write_text(name, "{ 壊れた").unwrap();
            let loaded = dir.read_versioned_json(name, 1, initial).unwrap();
            assert!(loaded.broken_backup.is_some());
        }
        let taken = dir.take_recovered_files();
        let kinds: Vec<_> = taken.iter().map(|file| file.file).collect();
        assert_eq!(
            kinds,
            [
                RecoveredFileKind::Jobs,
                RecoveredFileKind::Settings,
                RecoveredFileKind::Progress
            ]
        );
        for file in &taken {
            let prefix = match file.file {
                RecoveredFileKind::Settings => "settings.json.broken-",
                RecoveredFileKind::Progress => "progress.json.broken-",
                RecoveredFileKind::Jobs => "jobs.json.broken-",
            };
            assert!(
                file.backup_file_name.starts_with(prefix),
                "{}",
                file.backup_file_name
            );
            assert!(temp.path().join(&file.backup_file_name).exists());
        }
        assert_eq!(dir.take_recovered_files(), []);
    }

    /// 読めたときと、ファイルが無いときは、何も覚えず、処理も呼ばない。
    #[test]
    fn nothing_is_remembered_without_moving_aside() {
        let temp = tempfile::tempdir().unwrap();
        let (dir, seen) = listening(AppDataDir::new(temp.path()));
        dir.read_versioned_json("settings.json", 1, initial)
            .unwrap();
        dir.read_versioned_json("settings.json", 1, initial)
            .unwrap();
        dir.read_optional_versioned_json::<Versioned>("drafts/a.json", 1)
            .unwrap();
        assert_eq!(dir.take_recovered_files(), []);
        assert!(seen.lock().unwrap().is_empty());
    }

    /// 下書き・試行ログの退避は、覚えずに、処理だけを呼ぶ。知らせるファイルの退避は、覚えてから処理を呼ぶ。
    #[test]
    fn the_listener_gets_every_backup() {
        let temp = tempfile::tempdir().unwrap();
        let (dir, seen) = listening(AppDataDir::new(temp.path()));
        dir.write_text("drafts/ch04-04.json", "{").unwrap();
        dir.write_text("attempts/s1.json", "{").unwrap();
        dir.write_text("progress.json", "{").unwrap();
        dir.read_optional_versioned_json::<Versioned>("drafts/ch04-04.json", 1)
            .unwrap();
        dir.read_optional_versioned_json::<Versioned>("attempts/s1.json", 1)
            .unwrap();
        dir.read_versioned_json("progress.json", 1, initial)
            .unwrap();
        let seen = seen.lock().unwrap().clone();
        let files: Vec<_> = seen
            .iter()
            .map(|moved| (moved.file.as_str(), moved.recovered))
            .collect();
        assert_eq!(
            files,
            [
                ("drafts/ch04-04.json", None),
                ("attempts/s1.json", None),
                ("progress.json", Some(RecoveredFileKind::Progress)),
            ]
        );
        assert!(backup_name(&seen[0]).starts_with("ch04-04.json.broken-"));
        assert!(backup_name(&seen[1]).starts_with("s1.json.broken-"));
        assert!(backup_name(&seen[2]).starts_with("progress.json.broken-"));
        let taken = dir.take_recovered_files();
        assert_eq!(
            taken,
            [RecoveredFile {
                file: RecoveredFileKind::Progress,
                backup_file_name: seen[2].backup_file_name.clone(),
            }]
        );
    }

    /// 処理の中で `take_recovered_files` を呼んでも、いま退避したものを受け取れる（イベントを受けて呼ぶとき）。
    #[test]
    fn the_backup_is_remembered_before_the_listener_is_called() {
        let temp = tempfile::tempdir().unwrap();
        let taken = Arc::new(Mutex::new(Vec::new()));
        let dir = Arc::new(Mutex::new(None::<Arc<AppDataDir>>));
        let dir_in_listener = Arc::clone(&dir);
        let sink = Arc::clone(&taken);
        let data_dir = Arc::new(AppDataDir::new(temp.path()).with_moved_aside_listener(
            move |_| {
                let dir = dir_in_listener.lock().unwrap().clone().unwrap();
                sink.lock().unwrap().extend(dir.take_recovered_files());
            },
        ));
        *dir.lock().unwrap() = Some(Arc::clone(&data_dir));
        data_dir.write_text("jobs.json", "[]").unwrap();
        data_dir
            .read_versioned_json("jobs.json", 1, initial)
            .unwrap();
        let taken = taken.lock().unwrap().clone();
        assert_eq!(taken.len(), 1);
        assert_eq!(taken[0].file, RecoveredFileKind::Jobs);
        // 循環を断つ。
        *dir.lock().unwrap() = None;
    }

    #[test]
    fn a_recovered_file_serializes_as_the_spec() {
        let file = RecoveredFile {
            file: RecoveredFileKind::Settings,
            backup_file_name: "settings.json.broken-20261216T143205".into(),
        };
        assert_eq!(
            serde_json::to_value(file).unwrap(),
            json!({ "file": "settings", "backup_file_name": "settings.json.broken-20261216T143205" })
        );
        for (kind, name) in [
            (RecoveredFileKind::Progress, "progress"),
            (RecoveredFileKind::Jobs, "jobs"),
        ] {
            assert_eq!(serde_json::to_value(kind).unwrap(), json!(name));
        }
    }
}
