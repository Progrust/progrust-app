// 読み込めないファイルを退避したことを知らせるトーストの文面（documents/spec/screens/notifications.md、ADR 0332）。
// 本文は仕様の文のまま。{退避先} は、退避した後のファイル名。タイトルは、何を読み込めなかったかを短く書く。
import type { RecoveredFile, RecoveredFileKind } from "../commands/settings";
import type { ToastInput } from "./Toasts";

const TITLES: Record<RecoveredFileKind, string> = {
  settings: "設定を読み込めませんでした",
  progress: "進捗を読み込めませんでした",
  jobs: "ジョブの一覧を読み込めませんでした",
};

const BODIES: Record<RecoveredFileKind, (backup: string) => string> = {
  settings: (backup) =>
    `設定を読み込めなかったため、初期設定に戻しました。元のファイルは ${backup} として残しています`,
  progress: (backup) =>
    `進捗を読み込めなかったため、すべてのレッスンを未着手に戻しました。元のファイルは ${backup} として残しています`,
  jobs: (backup) =>
    `ジョブの一覧を読み込めなかったため、空にしました。元のファイルは ${backup} として残しています`,
};

// settings.json・progress.json・jobs.json を退避したときのトースト（take_recovered_files で受け取ったもの）。
export function recoveredFileToast(recovered: RecoveredFile): ToastInput {
  return {
    kind: "ng",
    title: TITLES[recovered.file],
    body: BODIES[recovered.file](recovered.backup_file_name),
  };
}

// レッスンを開いたときに、読み込めない下書きを退避したときのトースト（open_lesson の recovered_draft_file_name）。
export function recoveredDraftToast(backupFileName: string): ToastInput {
  return {
    kind: "ng",
    title: "下書きを読み込めませんでした",
    body: `下書きを読み込めなかったため、初期コードで開きました。元のファイルは ${backupFileName} として残しています`,
  };
}
