// レッスン検索の動画のモーダル（documents/spec/screens/lesson-search.md、ADR 0331）。
// モーダルを置く LessonModalProvider の下に、動画画面（または何も無い画面）を置き、モーダルを開いて確かめる。
// 演習画面の上で開いたときのことは、src/exercise/ExerciseScreen.test.tsx で確かめる。
import { clearMocks, mockConvertFileSrc, mockIPC } from "@tauri-apps/api/mocks";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { useEffect } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Chapter, LessonKind, Script } from "../commands/content";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import type { Route } from "../router";
import type { Durations } from "../video/timeline";
import { VideoScreen } from "../video/VideoScreen";
import { useLessonModal } from "./lessonModalContext";
import type { LessonModal } from "./lessonModalContext";
import { LessonModalProvider } from "./LessonModalProvider";

const loadLessonVideo = vi.hoisted(() => vi.fn());
vi.mock("virtual:progrust-lesson-videos", () => ({ loadLessonVideo }));

const voice = {
  narrator: "Natsuki Karin",
  speed: 120,
  pause: 0.2,
  emotion: {},
};
const script: Script = {
  scenes: [{ id: "s", name: "場面", lead: 1.0, tail: 0.5 }],
  sentences: [
    { id: "a1", scene: "s", text: "一つ目", say: "いち" },
    { id: "a2", scene: "s", text: "二つ目", say: "に" },
    { id: "a3", scene: "s", text: "三つ目", say: "さん" },
  ],
};
const durations: Durations = {
  a1: { seconds: 1.0, say: "いち", voice },
  a2: { seconds: 1.0, say: "に", voice },
  a3: { seconds: 1.0, say: "さん", voice },
};

function lesson(id: string, kind: LessonKind, title: string) {
  return {
    id,
    kind,
    title,
    summary: null,
    estimated_minutes: null,
    in_preparation: false,
  };
}

// C の第1〜3章の後に、Rust の第1章と第4章。
const chapters: Chapter[] = [
  {
    id: "c01",
    title: "C の基本",
    description: "",
    language: "c",
    number: 1,
    lessons: [lesson("c01-01", "video_only", "なぜ C 言語から学ぶのか")],
  },
  {
    id: "c02",
    title: "ポインタとメモリ",
    description: "",
    language: "c",
    number: 2,
    lessons: [lesson("c02-01", "lesson", "アドレス")],
  },
  {
    id: "c03",
    title: "メモリの誤り",
    description: "",
    language: "c",
    number: 3,
    lessons: [lesson("c03-01", "lesson", "解放した後の使用")],
  },
  {
    id: "ch01",
    title: "はじめに",
    description: "",
    language: "rust",
    number: 1,
    lessons: [lesson("ch01-01", "lesson", "はじめての Rust")],
  },
  {
    id: "ch04",
    title: "所有権",
    description: "",
    language: "rust",
    number: 4,
    lessons: [
      lesson("ch04-01", "video_only", "メモリの仕組み"),
      lesson("ch04-02", "lesson", "所有権のムーブ"),
    ],
  },
];

const baseSettings = {
  schema_version: 2,
  theme: "system",
  editor_font_size: 14,
  video: { volume: 0.5, muted: false, playback_rate: 1, captions: false },
  models: { chat: "sonnet", background: "opus" },
  tool_paths: { cargo: null, claude: null, clang: null },
  first_launch_completed: true,
};

type Calls = { command: string; args: unknown }[];

function mockCommands(calls: Calls) {
  mockIPC(
    (command, args) => {
      calls.push({ command, args });
      const lessonId = (args as { lesson_id?: string }).lesson_id ?? "";
      const owner = chapters.find((c) =>
        c.lessons.some((l) => l.id === lessonId),
      );
      const summary = owner?.lessons.find((l) => l.id === lessonId);
      switch (command) {
        case "list_chapters":
          return { chapters };
        case "get_lesson":
          return {
            lesson: {
              id: lessonId,
              chapter: owner?.id,
              kind: summary?.kind,
              title: summary?.title,
              primary_elements: [],
              secondary_elements: [],
            },
            language: owner?.language,
            chapter_number: owner?.number,
            script,
            voice_dir: "/voice",
            exercise: null,
          };
        case "open_lesson":
          return {
            session_id: null,
            progress: {
              status: "in_progress",
              first_completed_at: null,
              last_completed_at: null,
              completion_count: 0,
              last_opened_at: "2026-11-01T00:00:00+09:00",
              last_sentence_id: null,
              video_watched: false,
              last_passed_session_id: null,
            },
            generated: null,
            draft: null,
            recovered_draft_file_name: null,
          };
        case "get_settings":
          return baseSettings;
        case "update_settings":
          return (args as { settings: unknown }).settings;
        default:
          return undefined;
      }
    },
    { shouldMockEvents: true },
  );
}

// 画面から、モーダルを開く関数を取り出す（ヘッダーの検索窓の代わり）。
let lessonModal: LessonModal | null = null;
function Capture() {
  const modal = useLessonModal();
  useEffect(() => {
    lessonModal = modal;
  });
  return null;
}

// under: モーダルの下に置く画面。"video" なら ch04-02 の動画画面、null なら何も置かない。
function setup(under: "video" | null) {
  const calls: Calls = [];
  mockCommands(calls);
  const navigate = vi.fn<(route: Route) => void>();
  const route: Route =
    under === "video"
      ? { name: "video", lessonId: "ch04-02" }
      : { name: "home" };
  render(
    <NavigationContext value={{ route, navigate }}>
      <ToastProvider>
        <LessonModalProvider>
          <Capture />
          {under === "video" && <VideoScreen lessonId="ch04-02" />}
        </LessonModalProvider>
      </ToastProvider>
    </NavigationContext>,
  );
  return { calls, navigate };
}

function commands(calls: Calls, name: string) {
  return calls.filter((c) => c.command === name).map((c) => c.args);
}

// モーダルを開き、読み込みが済む（再生のボタンが押せるようになる）まで待つ。
async function open(lessonId: string) {
  await act(async () => {
    lessonModal?.openLessonModal(lessonId);
  });
  const dialog = screen.getByRole("dialog");
  await waitFor(() =>
    expect(within(dialog).getByRole("button", { name: "再生" })).toBeEnabled(),
  );
  return dialog;
}

// 下の動画画面。
const under = () => within(screen.getByRole("main"));

async function underReady() {
  await waitFor(() =>
    expect(under().getByRole("button", { name: "再生" })).toBeEnabled(),
  );
}

// シークバーの位置（秒）。
function position(scope: ReturnType<typeof within>) {
  return Number(
    scope
      .getByRole("slider", { name: "再生位置" })
      .getAttribute("aria-valuenow"),
  );
}

// シークバーの末尾を押して、末尾へ移す。
async function seekToEnd(scope: ReturnType<typeof within>) {
  const bar = scope.getByRole("slider", { name: "再生位置" });
  vi.spyOn(bar, "getBoundingClientRect").mockReturnValue(
    DOMRect.fromRect({ x: 0, y: 0, width: 1000, height: 20 }),
  );
  await act(async () => {
    fireEvent.pointerDown(bar, { button: 0, pointerId: 1, clientX: 1000 });
    fireEvent.pointerUp(bar, { button: 0, pointerId: 1, clientX: 1000 });
  });
}

beforeEach(() => {
  mockConvertFileSrc("macos");
  // remotion は、NODE_ENV が test のとき、描画時にエラーになる（src/video/VideoPlayer.test.tsx）。
  vi.stubEnv("NODE_ENV", "development");
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, "pause").mockReturnValue(undefined);
  loadLessonVideo.mockReset();
  loadLessonVideo.mockResolvedValue({
    scenes: { s: () => <p>場面</p> },
    durations,
    cueReference: {},
  });
});

afterEach(() => {
  cleanup();
  clearMocks();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  lessonModal = null;
});

describe("開いたとき", () => {
  it("C のレッスンでは、章のチップを「C 第3章」の形で出し、モーダルの面にその章の data-chapter を付ける", async () => {
    setup(null);
    const dialog = await open("c03-01");
    expect(dialog).toHaveAccessibleName("C3-1 解放した後の使用 の動画");
    expect(within(dialog).getByText("C 第3章 メモリの誤り")).toBeVisible();
    expect(within(dialog).getByText("C3-1 解放した後の使用")).toBeVisible();
    expect(dialog).toHaveAttribute("data-chapter", "3");
    expect(dialog.querySelector(".pg-video")).toHaveAttribute(
      "data-chapter",
      "3",
    );
  });

  it("動画の先頭で、一時停止の状態で開き、「演習へ」「次のレッスンへ」を出さない", async () => {
    setup(null);
    const dialog = await open("ch04-02");
    expect(position(within(dialog))).toBe(0);
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
    expect(
      within(dialog).getByRole("button", { name: "このレッスンを開く" }),
    ).toBeVisible();
    expect(
      within(dialog).queryByRole("button", { name: "演習へ" }),
    ).not.toBeInTheDocument();
    // 最後まで再生しても出さない。
    await seekToEnd(within(dialog));
    await waitFor(() => expect(position(within(dialog))).toBeGreaterThan(0));
    expect(
      within(dialog).queryByRole("button", { name: "演習へ" }),
    ).not.toBeInTheDocument();
  });

  it("動画のみのレッスンでも、最後まで再生して「次のレッスンへ」を出さない", async () => {
    setup(null);
    const dialog = await open("ch04-01");
    await seekToEnd(within(dialog));
    await waitFor(() => expect(position(within(dialog))).toBeGreaterThan(0));
    expect(
      within(dialog).queryByRole("button", { name: "次のレッスンへ" }),
    ).not.toBeInTheDocument();
    expect(
      within(dialog).getByRole("button", { name: "このレッスンを開く" }),
    ).toBeVisible();
  });

  it("「このレッスンを開く」で、モーダルを閉じて、そのレッスンの動画画面に移る", async () => {
    const { navigate } = setup(null);
    const dialog = await open("c03-01");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "このレッスンを開く" }),
    );
    expect(navigate).toHaveBeenCalledWith({
      name: "video",
      lessonId: "c03-01",
    });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("進捗と試行ログ", () => {
  it("再生して最後まで移しても、open_lesson と save_video_position を呼ばない", async () => {
    const { calls } = setup(null);
    const dialog = await open("ch04-01");
    fireEvent.click(within(dialog).getByRole("button", { name: "再生" }));
    await within(dialog).findByRole("button", { name: "一時停止" });
    fireEvent.click(within(dialog).getByRole("button", { name: "一時停止" }));
    await within(dialog).findByRole("button", { name: "再生" });
    await seekToEnd(within(dialog));
    await waitFor(() => expect(position(within(dialog))).toBeGreaterThan(0));
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    await act(async () => {});
    expect(commands(calls, "open_lesson")).toEqual([]);
    expect(commands(calls, "save_video_position")).toEqual([]);
  });

  it("動画画面の上で同じレッスンを最後まで再生しても、動画画面の再生位置と「演習へ」の表示は変わらない", async () => {
    const { calls } = setup("video");
    await underReady();
    const dialog = await open("ch04-02");
    await seekToEnd(within(dialog));
    await waitFor(() => expect(position(within(dialog))).toBeGreaterThan(0));
    fireEvent.keyDown(window, { key: "Escape" });
    await act(async () => {});
    // open_lesson は、下の動画画面が開いたときの 1 回だけ。
    expect(commands(calls, "open_lesson")).toEqual([{ lesson_id: "ch04-02" }]);
    expect(commands(calls, "save_video_position")).toEqual([]);
    expect(position(under())).toBe(0);
    expect(
      under().queryByRole("button", { name: "演習へ" }),
    ).not.toBeInTheDocument();
  });
});

describe("閉じるとき", () => {
  it("Esc で閉じる", async () => {
    setup(null);
    await open("ch04-02");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("閉じるボタンで閉じる", async () => {
    setup(null);
    const dialog = await open("ch04-02");
    fireEvent.click(within(dialog).getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("幕のクリックで閉じ、モーダルの中で押して幕で離したときは閉じない", async () => {
    setup(null);
    const dialog = await open("ch04-02");
    const scrim = dialog.parentElement as HTMLElement;
    fireEvent.mouseDown(dialog);
    fireEvent.click(scrim);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseDown(within(dialog).getByText("このレッスンを開く"));
    fireEvent.click(scrim);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.mouseDown(scrim);
    fireEvent.click(scrim);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});

describe("下の動画画面", () => {
  it("再生中にモーダルを開くと、動画画面の動画が一時停止し、閉じても再生は再開しない", async () => {
    setup("video");
    await underReady();
    fireEvent.click(under().getByRole("button", { name: "再生" }));
    await under().findByRole("button", { name: "一時停止" });
    await open("ch04-01");
    await under().findByRole("button", { name: "再生" });
    const plays = vi.mocked(HTMLMediaElement.prototype.play).mock.calls.length;
    fireEvent.keyDown(window, { key: "Escape" });
    await act(async () => {});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(under().getByRole("button", { name: "再生" })).toBeVisible();
    expect(vi.mocked(HTMLMediaElement.prototype.play).mock.calls).toHaveLength(
      plays,
    );
  });

  it("開いている間は、Space・←・→ がモーダルのプレーヤーだけに効き、閉じると動画画面に効く", async () => {
    setup("video");
    await underReady();
    const dialog = await open("ch04-01");
    const modal = within(dialog);
    fireEvent.keyDown(window, { code: "Space", key: " " });
    await modal.findByRole("button", { name: "一時停止" });
    // 下の動画画面のプレーヤーは、再生を始めない。
    expect(under().getByRole("button", { name: "再生" })).toBeVisible();
    fireEvent.keyDown(window, { code: "Space", key: " " });
    await modal.findByRole("button", { name: "再生" });
    expect(under().getByRole("button", { name: "再生" })).toBeVisible();

    const before = position(modal);
    fireEvent.keyDown(window, { code: "ArrowRight", key: "ArrowRight" });
    await waitFor(() => expect(position(modal)).toBeGreaterThan(before));
    const moved = position(modal);
    fireEvent.keyDown(window, { code: "ArrowLeft", key: "ArrowLeft" });
    await waitFor(() => expect(position(modal)).toBeLessThan(moved));
    expect(position(under())).toBe(0);

    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.keyDown(window, { code: "ArrowRight", key: "ArrowRight" });
    await waitFor(() => expect(position(under())).toBeGreaterThan(0));
  });
});

describe("フォーカス", () => {
  it("開くと再生のボタンに移り、Space でモーダルの動画を再生する。閉じると、開く前の要素に戻す", async () => {
    setup("video");
    await underReady();
    const ask = under().getByRole("button", { name: "質問する" });
    ask.focus();
    const dialog = await open("ch04-01");
    const play = within(dialog).getByRole("button", { name: "再生" });
    await waitFor(() => expect(play).toHaveFocus());
    fireEvent.keyDown(play, { code: "Space", key: " " });
    await within(dialog).findByRole("button", { name: "一時停止" });
    expect(under().getByRole("button", { name: "再生" })).toBeVisible();
    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    await act(async () => {});
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(ask).toHaveFocus();
  });

  it("読み込みの間は、モーダルにフォーカスを移しておく", async () => {
    setup(null);
    loadLessonVideo.mockReturnValue(new Promise(() => {}));
    const outside = document.createElement("button");
    document.body.append(outside);
    outside.focus();
    await act(async () => {
      lessonModal?.openLessonModal("ch04-02");
    });
    expect(screen.getByRole("dialog")).toHaveFocus();
    fireEvent.keyDown(window, { key: "Escape" });
    await act(async () => {});
    expect(outside).toHaveFocus();
    outside.remove();
  });

  it("「このレッスンを開く」では、開く前の要素にフォーカスを戻さない", async () => {
    setup("video");
    await underReady();
    const ask = under().getByRole("button", { name: "質問する" });
    ask.focus();
    const dialog = await open("ch04-01");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "このレッスンを開く" }),
    );
    await act(async () => {});
    expect(ask).not.toHaveFocus();
  });
});

describe("設定の保存", () => {
  it("音量・再生速度・字幕を変えると、update_settings で保存する", async () => {
    const { calls } = setup(null);
    const dialog = await open("ch04-02");
    const modal = within(dialog);
    fireEvent.click(modal.getByRole("button", { name: "字幕" }));
    await waitFor(() =>
      expect(commands(calls, "update_settings")).toHaveLength(1),
    );
    fireEvent.change(modal.getByRole("combobox", { name: "再生速度" }), {
      target: { value: "2" },
    });
    await waitFor(() =>
      expect(commands(calls, "update_settings")).toHaveLength(2),
    );
    const volume = modal.getByRole("slider", { name: "音量" });
    vi.spyOn(volume, "getBoundingClientRect").mockReturnValue(
      DOMRect.fromRect({ x: 0, y: 0, width: 100, height: 20 }),
    );
    await act(async () => {
      fireEvent.pointerDown(volume, { button: 0, pointerId: 2, clientX: 80 });
      fireEvent.pointerUp(volume, { button: 0, pointerId: 2, clientX: 80 });
    });
    await waitFor(() =>
      expect(commands(calls, "update_settings")).toHaveLength(3),
    );
    expect(commands(calls, "update_settings")).toEqual([
      {
        settings: {
          ...baseSettings,
          video: { ...baseSettings.video, captions: true },
        },
      },
      {
        settings: {
          ...baseSettings,
          video: { ...baseSettings.video, captions: true, playback_rate: 2 },
        },
      },
      {
        settings: {
          ...baseSettings,
          video: {
            ...baseSettings.video,
            captions: true,
            playback_rate: 2,
            volume: 0.8,
          },
        },
      },
    ]);
  });
});
