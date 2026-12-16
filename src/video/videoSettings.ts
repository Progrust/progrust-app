// 動画のプレーヤーの音量・ミュート・再生速度・字幕の設定（settings.json の video。
// documents/spec/screens/settings-screen.md「settings.json」）の読み替えと保存。
// 動画画面と、レッスン検索の動画のモーダルで使う（documents/spec/screens/lesson-search.md）。
import { useCallback, useEffect, useRef } from "react";
import { updateSettings } from "../commands/settings";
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

// 音量・ミュート・再生速度・字幕を `update_settings` で保存する関数を返す。loaded は読み込んだ設定の全体で、
// 読み込むまでは null（保存しない）。続けて変えたときに順番が入れ替わらないよう、1 つずつ送る。
export function useSaveVideoSettings(
  loaded: Settings | null,
): (next: VideoSettings) => void {
  const base = useRef<Settings | null>(null);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  useEffect(() => {
    base.current = loaded;
  }, [loaded]);
  return useCallback((next: VideoSettings) => {
    queue.current = queue.current.then(async () => {
      const current = base.current;
      if (current === null) {
        return;
      }
      try {
        base.current = await updateSettings({
          ...current,
          video: {
            volume: next.volume,
            muted: next.muted,
            playback_rate: next.playbackRate,
            captions: next.captions,
          },
        });
      } catch {
        // 保存に失敗しても、いまの再生には使い続ける。
      }
    });
  }, []);
}
