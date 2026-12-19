// 動画のプレーヤーの音量・ミュート・再生速度・字幕の設定（settings.json の video。
// documents/spec/screens/settings-screen.md「settings.json」）の読み替えと保存。
// 動画画面と、レッスン検索の動画のモーダルで使う（documents/spec/screens/lesson-search.md）。
import { useCallback, useEffect, useRef } from "react";
import { getSettings, updateSettings } from "../commands/settings";
import type { Settings } from "../commands/settings";
import type { VideoSettings } from "./VideoControls";

// 設定を読み込めなかったときに使う値（documents/spec/screens/settings-screen.md「settings.json」の既定値）。
export const DEFAULT_VIDEO_SETTINGS: VideoSettings = {
  volume: 1,
  muted: false,
  playbackRate: 1,
  captions: false,
};

export function toVideoSettings(settings: Settings): VideoSettings {
  return {
    volume: settings.video.volume,
    muted: settings.video.muted,
    playbackRate: settings.video.playback_rate,
    captions: settings.video.captions,
  };
}

// 動画画面とレッスン検索の動画のモーダルの、設定の保存と読み込みを、頼んだ順に 1 つずつ行う。
// モーダルで続けて変えた設定の保存が、閉じた後に残っていても、その後の読み込みは保存の後になる。
let queue: Promise<unknown> = Promise.resolve();

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const result = queue.then(task);
  queue = result.catch(() => {});
  return result;
}

// 設定を読む。先に頼んだ保存が済んでから読むので、直前に変えた値も入る。
export function readSettings(): Promise<Settings> {
  return enqueue(getSettings);
}

// 音量・ミュート・再生速度・字幕を `update_settings` で保存する関数を返す。enabled は、画面が設定を
// 読み込んだか（読み込むまでは保存しない）。保存のたびに設定を読み直し、`video` だけを変えて送る。
// 開いたときに読んだ設定を元にすると、別の画面（モーダル）で変えた値を古い値で上書きするためである。
export function useSaveVideoSettings(
  enabled: boolean,
): (next: VideoSettings) => void {
  const enabledRef = useRef(enabled);
  useEffect(() => {
    enabledRef.current = enabled;
  }, [enabled]);
  return useCallback((next: VideoSettings) => {
    if (!enabledRef.current) {
      return;
    }
    enqueue(async () => {
      const current = await getSettings();
      await updateSettings({
        ...current,
        video: {
          volume: next.volume,
          muted: next.muted,
          playback_rate: next.playbackRate,
          captions: next.captions,
        },
      });
    }).catch(() => {
      // 保存に失敗しても、いまの再生には使い続ける。
    });
  }, []);
}
