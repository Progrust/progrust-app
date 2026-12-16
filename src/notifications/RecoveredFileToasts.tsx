// 読み込めない settings.json・progress.json・jobs.json を退避したことを、トーストで知らせる
// （documents/spec/screens/notifications.md、documents/spec/architecture/commands/settings.md「take_recovered_files」、
// ADR 0332）。アプリの起動時に置き、初回起動画面の上でも知らせる（設定を退避すると、初回起動画面に戻るため）。
// - files_recovered の受け取りを始めてから、take_recovered_files を 1 度呼ぶ（受け取りを始める前の退避を受け取る）。
// - その後は、files_recovered を受けるたびに、take_recovered_files を呼ぶ。
// バックエンドは、渡したものを忘れるので、同じ退避のトーストを 2 度出さない。
import { useEffect } from "react";
import { listenFilesRecovered, takeRecoveredFiles } from "../commands/settings";
import { recoveredFileToast } from "./recoveredToasts";
import { useToasts } from "./Toasts";

export function RecoveredFileToasts() {
  const { showToast } = useToasts();
  useEffect(() => {
    let stopped = false;
    let stop: (() => void) | null = null;
    const take = () => {
      // 受け取ったものは、バックエンドが忘れるので、受け取りをやめた後に届いても捨てずに出す
      // （開発時の StrictMode で、部品を作り直したときに失わないように）。
      takeRecoveredFiles()
        .then(({ files }) => {
          for (const file of files) {
            showToast(recoveredFileToast(file));
          }
        })
        .catch((error: unknown) => {
          console.error("take_recovered_files に失敗した", error);
        });
    };
    void (async () => {
      try {
        const unlisten = await listenFilesRecovered(take);
        if (stopped) {
          unlisten();
          return;
        }
        stop = unlisten;
      } catch (error) {
        console.error("files_recovered の受け取りを始められなかった", error);
      }
      if (!stopped) {
        take();
      }
    })();
    return () => {
      stopped = true;
      stop?.();
    };
  }, [showToast]);
  return null;
}
