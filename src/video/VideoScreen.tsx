// 動画画面。画面の配置は design-system/ui-design/Video.dc.html、
// 決まりは documents/spec/screens/video-screen.md、documents/spec/lesson-flow/progress.md、flow.md。
// 教材と進捗と設定を読み込み、動画のプレーヤー（VideoPlayer）に渡す。
// 再生位置は、保存のきっかけ（videoScreenLogic.ts）で `save_video_position` に保存し、
// 音量・ミュート・再生速度・字幕は `update_settings` に保存する。
import { loadLessonVideo } from "virtual:progrust-lesson-videos";
import { ChevronLeft, MessageCircle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { ChapterChip } from "../ChapterChip";
import { findLesson, numberChapters } from "../chapterNumbers";
import { ChatPanel } from "../chat/ChatPanel";
import { CHAT_PANEL_WIDTH, useChatPanelWidth } from "../chat/chatMemory";
import { useChat } from "../chat/useChat";
import { getLesson, listChapters } from "../commands/content";
import type { Chapter, LessonDetail, LessonKind } from "../commands/content";
import { openLesson, saveVideoPosition } from "../commands/progress";
import type { LessonProgress } from "../commands/progress";
import type { Settings } from "../commands/settings";
import { useEnvironmentStatus } from "../environment/useEnvironmentStatus";
import { lessonRoute, nextLesson } from "../lessons/nextLesson";
import { recoveredDraftToast } from "../notifications/recoveredToasts";
import { useToasts } from "../notifications/Toasts";
import { useNavigation } from "../router";
import { useLessonModal } from "../search/lessonModalContext";
import { Splitter } from "../Splitter";
import { lessonVideoOf } from "./lessonVideoData";
import { currentSentence, sentenceStarts } from "./playerMath";
import { computeTimeline } from "./timeline";
import {
  initialFrame as initialFrameOf,
  rightAction,
  savePositionArgs,
} from "./videoScreenLogic";
import type { SaveTrigger } from "./videoScreenLogic";
import { VideoPlayer } from "./VideoPlayer";
import type { VideoLoad } from "./VideoPlayer";
import type { VideoSettings } from "./VideoPlayer";
import {
  DEFAULT_VIDEO_SETTINGS,
  readSettings,
  toVideoSettings,
  useSaveVideoSettings,
} from "./videoSettings";
import "./videoScreen.css";

// チャットパネルを広げても残す、動画の側の幅（px）と、境界の取っ手の幅（videoScreen.css の max-width と同じ）。
const VIDEO_MIN_WIDTH = 480;
const SPLIT_V_SIZE = 14;

// 読み込んだもの。
type Loaded = {
  chapters: Chapter[];
  detail: LessonDetail;
  progress: LessonProgress | null;
  settings: Settings;
  video: Extract<VideoLoad, { state: "ready" }>["video"];
  // 開いたときの再生位置（フレーム）と、その位置の文の ID。
  initialFrame: number;
  initialSentenceId: string | undefined;
};

// 読み込みの途中や失敗のあとでも、分かっているもの。文脈の行と、右端の行動（「演習へ」など）を、
// 動画の読み込みの状態によらずに決めるために、動画のコードとは別に持つ。
type Known = {
  chapters: Chapter[] | null;
  progress: LessonProgress | null | undefined;
  kind: LessonKind | null;
};

const NOTHING_KNOWN: Known = {
  chapters: null,
  progress: undefined,
  kind: null,
};

type State =
  | { state: "loading" }
  | { state: "failed" }
  | { state: "ready"; loaded: Loaded };

// 教材・進捗・設定・動画のコードを読み込む。`open_lesson` は、画面を開いたときに 1 回だけ呼ぶ
// （「もう一度読み込む」では、呼んでいない場合だけ呼ぶ）。`open_lesson` で読み込めない下書きを退避したときは、
// 退避した後のファイル名を `onRecoveredDraft` に渡す（呼んだ 1 回につき 1 度だけ）。
async function load(
  lessonId: string,
  opened: { current: Promise<LessonProgress | null> | null },
  onKnown: (patch: Partial<Known>) => void,
  onRecoveredDraft: (backupFileName: string) => void,
): Promise<Loaded> {
  const chaptersPromise = listChapters().then(({ chapters }) => {
    onKnown({ chapters });
    return chapters;
  });
  if (opened.current === null) {
    const request = openLesson(lessonId);
    request.then(
      ({ recovered_draft_file_name: recovered }) => {
        if (recovered !== null) {
          onRecoveredDraft(recovered);
        }
      },
      () => {},
    );
    const promise = request.then((o) => o.progress);
    // 失敗したときは、次の読み込みで呼び直す。
    promise.catch(() => {
      if (opened.current === promise) {
        opened.current = null;
      }
    });
    opened.current = promise;
  }
  const progressPromise = opened.current.then((progress) => {
    onKnown({ progress });
    return progress;
  });
  const detailPromise = getLesson(lessonId).then((detail) => {
    onKnown({ kind: detail.lesson.kind });
    return detail;
  });
  const [chapters, detail, progress, settings, code] = await Promise.all([
    chaptersPromise,
    detailPromise,
    progressPromise,
    readSettings(),
    loadLessonVideo(lessonId),
  ]);
  const video = lessonVideoOf(lessonId, detail, code, chapters);
  const timeline = computeTimeline(
    video.script,
    video.durations,
    video.cueReference,
  );
  const initialFrame = initialFrameOf(
    timeline,
    progress?.last_sentence_id ?? null,
  );
  return {
    chapters,
    detail,
    progress,
    settings,
    video,
    initialFrame,
    initialSentenceId: currentSentence(sentenceStarts(timeline), initialFrame)
      ?.id,
  };
}

export function VideoScreen({ lessonId }: { lessonId: string }) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<State>({ state: "loading" });
  const [known, setKnown] = useState(NOTHING_KNOWN);
  const opened = useRef<Promise<LessonProgress | null> | null>(null);
  const { showToast } = useToasts();

  useEffect(() => {
    let cancelled = false;
    load(
      lessonId,
      opened,
      (patch) => {
        if (!cancelled) {
          setKnown((k) => ({ ...k, ...patch }));
        }
      },
      // 下書きの退避は、画面を離れた後でも知らせる（open_lesson はもう退避していて、2 度は返さない）。
      (backupFileName) => {
        showToast(recoveredDraftToast(backupFileName));
      },
    ).then(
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
  }, [lessonId, attempt, showToast]);

  const retry = useCallback(() => {
    setState({ state: "loading" });
    setAttempt((n) => n + 1);
  }, []);

  return (
    <VideoScreenBody
      lessonId={lessonId}
      state={state}
      known={known}
      onRetry={retry}
    />
  );
}

function VideoScreenBody({
  lessonId,
  state,
  known,
  onRetry,
}: {
  lessonId: string;
  state: State;
  known: Known;
  onRetry: () => void;
}) {
  const { navigate } = useNavigation();
  const loaded = state.state === "ready" ? state.loaded : null;

  // 保存に使う、いまの再生位置の文と、末尾に着いたか。
  const sentenceId = useRef<string | undefined>(undefined);
  const reachedEndRef = useRef(false);
  const [reachedEnd, setReachedEnd] = useState(false);
  useEffect(() => {
    sentenceId.current = loaded?.initialSentenceId;
  }, [loaded]);

  // 質疑応答。会話は、パネルを閉じても、同じレッスンの演習画面と行き来しても残す。
  // 質問に添える文は、送信した瞬間の再生中の文（画面がいま持っている文）にする。
  const [chatOpen, setChatOpen] = useState(false);
  const chat = useChat({
    lessonId,
    context: "video",
    getSentenceId: () => sentenceId.current ?? null,
  });
  const claude = useEnvironmentStatus()?.claude ?? null;
  const [chatWidth, setChatWidth] = useChatPanelWidth("video");
  const rowRef = useRef<HTMLDivElement>(null);

  const save = useCallback(
    (trigger: SaveTrigger, id?: string) => {
      const args = savePositionArgs(
        lessonId,
        trigger,
        id ?? sentenceId.current,
        reachedEndRef.current,
      );
      if (args !== null) {
        saveVideoPosition(
          args.lesson_id,
          args.last_sentence_id,
          args.video_watched,
        ).catch(() => {
          // 保存に失敗しても、再生は続ける。次のきっかけで、また保存する。
        });
      }
    },
    [lessonId],
  );

  // 画面を離れるとき（戻るリンク、「演習へ」「次のレッスンへ」、ヘッダーのメニュー）に保存する。
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);
  const hasLoaded = loaded !== null;
  useEffect(() => {
    if (!hasLoaded) {
      return;
    }
    return () => saveRef.current("leave");
  }, [hasLoaded]);

  // 音量・ミュート・再生速度・字幕の保存。
  const saveSettings = useSaveVideoSettings(hasLoaded);

  // 上にレッスン検索の動画のモーダルが開いているか（ADR 0331）。
  const { isOpen: covered } = useLessonModal();

  // モーダルを閉じたら、モーダルで変えた設定を読み、プレーヤーの設定をそれに合わせる
  // （documents/spec/screens/lesson-search.md、ADR 0338）。動画を読み込む前に閉じたときは、読み込んだ後に合わせる。
  const [syncedSettings, setSyncedSettings] = useState<VideoSettings | null>(
    null,
  );
  const coveredSinceSync = useRef(false);
  useEffect(() => {
    if (covered) {
      coveredSinceSync.current = true;
      return;
    }
    if (!hasLoaded || !coveredSinceSync.current) {
      return;
    }
    coveredSinceSync.current = false;
    let cancelled = false;
    readSettings().then(
      (settings) => {
        if (!cancelled) {
          setSyncedSettings(toVideoSettings(settings));
        }
      },
      () => {
        // 読めなかったときは、プレーヤーの設定を変えない。
      },
    );
    return () => {
      cancelled = true;
    };
  }, [covered, hasLoaded]);

  const chapters = known.chapters;
  const found = useMemo(
    () =>
      chapters === null ? null : findLesson(numberChapters(chapters), lessonId),
    [chapters, lessonId],
  );

  const following = chapters === null ? null : nextLesson(chapters, lessonId);
  const kind = known.kind ?? found?.lesson.lesson.kind ?? "lesson";
  // 表示する条件は、動画の読み込みの状態によらない（video-screen.md）。
  const action = rightAction(
    kind,
    known.progress,
    reachedEnd,
    following !== null,
  );

  const back = (event: MouseEvent) => {
    event.preventDefault();
    navigate({ name: "lessons" });
  };

  const endAction =
    action === "exercise"
      ? {
          label: "演習へ",
          onSelect: () => navigate({ name: "exercise", lessonId }),
        }
      : action === "next_lesson" && following !== null
        ? {
            label: "次のレッスンへ",
            // 次のレッスンが章末復習レッスンなら、演習画面を開く。
            onSelect: () => navigate(lessonRoute(following.id, following.kind)),
          }
        : null;

  const videoLoad: VideoLoad =
    loaded === null
      ? { state: state.state === "loading" ? "loading" : "failed" }
      : { state: "ready", video: loaded.video };

  return (
    <div
      className="video-screen-row"
      ref={rowRef}
      style={{ "--chat-panel-width": `${chatWidth}px` } as object}
    >
      <main
        className="video-screen"
        data-chapter={found === null ? undefined : found.chapter.color}
      >
        <div className="pg-context">
          <a className="pg-back" href="#" onClick={back}>
            <ChevronLeft
              className="pg-icon"
              aria-hidden="true"
              size={14}
              strokeWidth={2.4}
            />
            レッスン一覧
          </a>
          {found !== null && (
            <>
              <ChapterChip
                chapter={{
                  language: found.chapter.language,
                  number: found.chapter.number,
                  title: found.chapter.chapter.title,
                }}
              />
              <span className="pg-context-title">
                {found.lesson.number} {found.lesson.lesson.title}
              </span>
            </>
          )}
          {!chatOpen && (
            <button
              type="button"
              className="pg-btn pg-context-end"
              aria-expanded={false}
              onClick={() => setChatOpen(true)}
            >
              <MessageCircle
                className="pg-icon"
                aria-hidden="true"
                size={15}
                strokeWidth={2.2}
              />
              質問する
            </button>
          )}
        </div>
        <VideoPlayer
          // 設定を読み込んだら（初期値が決まったら）、作り直す。
          key={loaded === null ? "waiting" : "loaded"}
          load={videoLoad}
          chapterColor={found === null ? null : found.chapter.color}
          lessonKind={kind}
          initialFrame={loaded?.initialFrame ?? 0}
          initialSettings={
            loaded === null
              ? DEFAULT_VIDEO_SETTINGS
              : toVideoSettings(loaded.settings)
          }
          syncedSettings={syncedSettings}
          endAction={endAction}
          onSentenceChange={(id) => {
            sentenceId.current = id;
            save("sentence_changed", id);
          }}
          onPause={(id) => {
            sentenceId.current = id;
            save("paused", id);
          }}
          onEnd={(id) => {
            sentenceId.current = id;
            reachedEndRef.current = true;
            setReachedEnd(true);
            save("ended", id);
          }}
          onSettingsChange={saveSettings}
          onRetry={onRetry}
          covered={covered}
        />
      </main>
      {chatOpen && (
        <>
          <Splitter
            orientation="vertical"
            label="動画と質問パネルの境界"
            value={chatWidth}
            min={CHAT_PANEL_WIDTH.video.min}
            max={() =>
              (rowRef.current?.clientWidth ?? 0) -
              SPLIT_V_SIZE -
              VIDEO_MIN_WIDTH
            }
            direction={-1}
            onChange={setChatWidth}
          />
          <ChatPanel
            chat={chat}
            title="質問する"
            placeholder="この動画について質問"
            claude={claude}
            resettable
            onClose={() => setChatOpen(false)}
          />
        </>
      )}
    </div>
  );
}
