// レッスン検索の動画のモーダル（documents/spec/screens/lesson-search.md、ADR 0331、
// design-system/progrust/components/VideoModal、design-system/ui-design/SearchModal.dc.html）。
// 今の画面の上に開き、そのレッスンの動画を、先頭で一時停止の状態で表示する。
// プレーヤーの操作と設定の保存は動画画面と同じにし、右端には「このレッスンを開く」を置く。
// 進捗と試行ログに残さないので、`open_lesson` と `save_video_position` は呼ばない
// （documents/spec/lesson-flow/progress.md）。モーダルからは質問できない（documents/spec/qa-chat/availability.md）。
import { loadLessonVideo } from "virtual:progrust-lesson-videos";
import { X } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { ChapterChip } from "../ChapterChip";
import { findLesson, numberChapters } from "../chapterNumbers";
import { getLesson, listChapters } from "../commands/content";
import type { Chapter } from "../commands/content";
import { getSettings } from "../commands/settings";
import type { Settings } from "../commands/settings";
import { lessonRoute } from "../lessons/nextLesson";
import type { Route } from "../router";
import type { LessonVideoProps } from "../video/LessonVideo";
import { lessonVideoOf } from "../video/lessonVideoData";
import { VideoPlayer } from "../video/VideoPlayer";
import type { VideoLoad } from "../video/VideoPlayer";
import {
  DEFAULT_VIDEO_SETTINGS,
  toVideoSettings,
  useSaveVideoSettings,
} from "../video/videoSettings";
import "./videoModal.css";

type Loaded = {
  settings: Settings;
  video: LessonVideoProps;
};

type State =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; loaded: Loaded };

// 教材・設定・動画のコードを読み込む。章の並びは、動画の読み込みの成否によらずに
// 章のチップとレッスン名を出せるよう、読めたら先に知らせる。
async function load(
  lessonId: string,
  onChapters: (chapters: Chapter[]) => void,
): Promise<Loaded> {
  const chaptersPromise = listChapters().then(({ chapters }) => {
    onChapters(chapters);
    return chapters;
  });
  const [chapters, detail, settings, code] = await Promise.all([
    chaptersPromise,
    getLesson(lessonId),
    getSettings(),
    loadLessonVideo(lessonId),
  ]);
  return { settings, video: lessonVideoOf(lessonId, detail, code, chapters) };
}

export type VideoModalProps = {
  lessonId: string;
  // Esc、閉じるボタン、幕のクリックで閉じる。
  onClose: () => void;
  // 「このレッスンを開く」。モーダルを閉じて、そのレッスンの画面に移る。
  onOpenLesson: (route: Route) => void;
};

export function VideoModal({
  lessonId,
  onClose,
  onOpenLesson,
}: VideoModalProps) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ state: "loading" });
  const [chapters, setChapters] = useState<Chapter[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    load(lessonId, (loaded) => {
      if (!cancelled) {
        setChapters(loaded);
      }
    }).then(
      (loaded) => {
        if (!cancelled) {
          setState({ state: "ready", loaded });
        }
      },
      () => {
        if (!cancelled) {
          setState({ state: "failed" });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [lessonId, attempt]);

  const retry = useCallback(() => {
    setState({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  const loaded = state.state === "ready" ? state.loaded : null;
  const saveSettings = useSaveVideoSettings(loaded?.settings ?? null);

  const found = useMemo(
    () =>
      chapters === null ? null : findLesson(numberChapters(chapters), lessonId),
    [chapters, lessonId],
  );
  const lessonLabel =
    found === null
      ? null
      : `${found.lesson.number} ${found.lesson.lesson.title}`;
  const kind = found?.lesson.lesson.kind ?? null;

  // フォーカス。開いたらモーダルに移し、再生のボタンが押せるようになったら（読み込みが済んだら）、
  // 再生のボタンに移す。読み込みの間に、学習者がモーダルの中の別の要素にフォーカスを移していたら、動かさない。
  const dialogRef = useRef<HTMLDivElement>(null);
  const playButtonRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    dialogRef.current?.focus();
  }, []);
  const ready = loaded !== null;
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!ready || dialog === null) {
      return;
    }
    const active = document.activeElement;
    if (active === dialog || !dialog.contains(active)) {
      playButtonRef.current?.focus();
    }
  }, [ready]);

  // Esc で閉じる。再生のボタンなどがフォーカスを取らないので、フォーカスが body にあっても受けるよう、
  // window で受ける。
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key !== "Escape" ||
        event.defaultPrevented ||
        event.isComposing
      ) {
        return;
      }
      event.preventDefault();
      closeRef.current();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  // 幕のクリックで閉じる。押したのも離したのも幕のときだけにし、シークバーや音量をドラッグして
  // 幕の上で離したときには閉じない。
  const pressedOnScrim = useRef(false);
  const onScrimMouseDown = (event: MouseEvent) => {
    pressedOnScrim.current = event.target === event.currentTarget;
  };
  const onScrimClick = (event: MouseEvent) => {
    const pressed = pressedOnScrim.current;
    pressedOnScrim.current = false;
    if (pressed && event.target === event.currentTarget) {
      onClose();
    }
  };

  const videoLoad: VideoLoad =
    loaded === null
      ? { state: state.state === "loading" ? "loading" : "failed" }
      : { state: "ready", video: loaded.video };

  return (
    <div
      className="pg-scrim lesson-modal-overlay"
      onMouseDown={onScrimMouseDown}
      onClick={onScrimClick}
    >
      <div
        ref={dialogRef}
        className="pg-modal lesson-modal"
        role="dialog"
        aria-modal="true"
        aria-label={
          lessonLabel === null ? "レッスンの動画" : `${lessonLabel} の動画`
        }
        data-chapter={found === null ? undefined : found.chapter.color}
        tabIndex={-1}
      >
        <div className="pg-modal-head">
          {found !== null && (
            <>
              <ChapterChip
                chapter={{
                  language: found.chapter.language,
                  number: found.chapter.number,
                  title: found.chapter.chapter.title,
                }}
              />
              <span className="pg-context-title">{lessonLabel}</span>
            </>
          )}
          <button
            type="button"
            className="pg-icon-btn pg-icon-btn--md"
            aria-label="閉じる"
            onClick={onClose}
          >
            <X
              className="pg-icon"
              aria-hidden="true"
              size={15}
              strokeWidth={2.2}
            />
          </button>
        </div>
        <div className="pg-modal-body lesson-modal-body">
          <VideoPlayer
            // 設定を読み込んだら（初期値が決まったら）、作り直す。
            key={loaded === null ? "waiting" : "loaded"}
            load={videoLoad}
            chapterColor={found === null ? null : found.chapter.color}
            lessonKind={kind ?? "lesson"}
            // 先頭で、一時停止の状態で開く。保存した再生位置は使わない。
            initialFrame={0}
            initialSettings={
              loaded === null
                ? DEFAULT_VIDEO_SETTINGS
                : toVideoSettings(loaded.settings)
            }
            // 「演習へ」と「次のレッスンへ」は出さない。開き方は、レッスン一覧から開いたときと同じ。
            endAction={{
              label: "このレッスンを開く",
              onSelect: () => onOpenLesson(lessonRoute(lessonId, kind)),
            }}
            onSettingsChange={saveSettings}
            onRetry={retry}
            playButtonRef={playButtonRef}
          />
        </div>
      </div>
    </div>
  );
}
