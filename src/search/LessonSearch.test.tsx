// ヘッダーのレッスン検索窓と、結果のドロップダウン（documents/spec/screens/lesson-search.md）。
// 前半は、モーダルを開く関数を偽物にして、検索窓だけを確かめる（偽のタイマー）。
// 後半は、本物のモーダルと動画画面を置いて、キーボードとフォーカスのつながりを確かめる。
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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BareHeader } from "../AppHeader";
import type { Chapter, LessonSearchResult, Script } from "../commands/content";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import type { Durations } from "../video/timeline";
import { VideoScreen } from "../video/VideoScreen";
import { LessonModalContext, useLessonModal } from "./lessonModalContext";
import { LessonModalProvider } from "./LessonModalProvider";
import { LessonSearch } from "./LessonSearch";

const loadLessonVideo = vi.hoisted(() => vi.fn());
vi.mock("virtual:progrust-lesson-videos", () => ({ loadLessonVideo }));

function lesson(id: string, title: string) {
  return {
    id,
    kind: "lesson",
    title,
    summary: null,
    estimated_minutes: null,
    in_preparation: false,
  };
}

const chapters: Chapter[] = [
  {
    id: "c03",
    title: "メモリの誤り",
    description: "",
    language: "c",
    number: 3,
    lessons: [
      lesson("c03-01", "a"),
      lesson("c03-02", "b"),
      lesson("c03-03", "解放した後の使用"),
    ],
  },
  {
    id: "ch04",
    title: "所有権",
    description: "",
    language: "rust",
    number: 4,
    lessons: [
      lesson("ch04-01", "a"),
      lesson("ch04-02", "b"),
      lesson("ch04-03", "c"),
      lesson("ch04-04", "所有権のムーブ"),
    ],
  },
] as Chapter[];

function result(
  overrides: Partial<LessonSearchResult> = {},
): LessonSearchResult {
  return {
    lesson_id: "ch04-04",
    chapter_id: "ch04",
    chapter_title: "所有権",
    language: "rust",
    chapter_number: 4,
    title: "所有権のムーブ",
    title_highlights: [{ start: 0, end: 3 }],
    matched_tags: [{ tag: "所有権を移す", highlights: [{ start: 0, end: 3 }] }],
    ...overrides,
  };
}

const rustResult = result();
const cResult = result({
  lesson_id: "c03-03",
  chapter_id: "c03",
  chapter_title: "メモリの誤り",
  language: "c",
  chapter_number: 3,
  title: "解放した後の使用",
  title_highlights: [],
  matched_tags: [],
});

type Search = (query: string) => LessonSearchResult[] | Promise<unknown>;

function mockSearch(search: Search, queries: string[] = []) {
  mockIPC((command, args) => {
    if (command === "list_chapters") {
      return { chapters };
    }
    if (command === "search_lessons") {
      const query = (args as { query: string }).query;
      queries.push(query);
      const found = search(query);
      return Array.isArray(found)
        ? { results: found }
        : found.then((results) => ({ results }));
    }
    return undefined;
  });
}

const box = () => screen.getByRole("combobox", { name: "レッスン検索" });

async function type(text: string) {
  await act(async () => {
    fireEvent.change(box(), { target: { value: text } });
  });
}

async function wait(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

afterEach(() => {
  cleanup();
  clearMocks();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe("検索窓", () => {
  const open = vi.fn<(lessonId: string) => void>();

  beforeEach(() => {
    vi.useFakeTimers();
    open.mockReset();
    mockConvertFileSrc("macos");
  });

  function renderSearch() {
    render(
      <LessonModalContext value={{ isOpen: false, openLessonModal: open }}>
        <LessonSearch />
      </LessonModalContext>,
    );
  }

  it("入力が止まってから 200ms 後に、1 度だけ search_lessons を呼ぶ", async () => {
    const queries: string[] = [];
    mockSearch(() => [rustResult], queries);
    renderSearch();
    await type("所");
    await wait(150);
    await type("所有");
    await wait(150);
    expect(queries).toEqual([]);
    await wait(60);
    expect(queries).toEqual(["所有"]);
    await wait(1000);
    expect(queries).toEqual(["所有"]);
    expect(screen.getByRole("listbox")).toBeVisible();
  });

  it("結果に、章のバッジと章名、レッスン番号とレッスン名、一致した検索ワードを出し、一致した部分を mark で囲む", async () => {
    mockSearch(() => [rustResult, cResult]);
    renderSearch();
    await type("所有権");
    await wait(200);
    const [rust, c] = screen.getAllByRole("option");
    expect(rust).toHaveTextContent(
      "4所有権4-4 所有権のムーブ検索ワード所有権を移す",
    );
    const badge = rust?.querySelector(".pg-badge");
    expect(badge).toHaveAttribute("data-chapter", "4");
    const marks = Array.from(rust?.querySelectorAll("mark") ?? []).map(
      (mark) => mark.textContent,
    );
    expect(marks).toEqual(["所有権", "所有権"]);
    expect(rust?.querySelector(".pg-result-h mark")).toHaveTextContent(
      "所有権",
    );
    // C のレッスンは「C3-3」。検索ワードに一致が無いので、3 行目を出さない。
    expect(c).toHaveTextContent("C3メモリの誤りC3-3 解放した後の使用");
    expect(c?.querySelector(".pg-result-tags")).toBeNull();
    expect(c?.querySelector(".pg-badge")).toHaveAttribute("data-chapter", "3");
    expect(screen.getByText("2 件 ・ ↑↓ で選び、Enter で開く")).toBeVisible();
  });

  it("0 件のときは「一致するレッスンはありません」を出す", async () => {
    mockSearch(() => []);
    renderSearch();
    await type("zzz");
    await wait(200);
    expect(screen.getByText("一致するレッスンはありません")).toBeVisible();
    expect(screen.queryByRole("option")).not.toBeInTheDocument();
  });

  it("↑・↓ で選ぶ行が変わり、Enter で選んだレッスンのモーダルを開く", async () => {
    mockSearch(() => [rustResult, cResult]);
    renderSearch();
    await type("x");
    await wait(200);
    const options = screen.getAllByRole("option");
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box(), { key: "ArrowDown" });
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    expect(options[0]).toHaveAttribute("aria-selected", "false");
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    expect(options[0]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box(), { key: "ArrowUp" });
    expect(options[1]).toHaveAttribute("aria-selected", "true");
    fireEvent.keyDown(box(), { key: "Enter" });
    expect(open).toHaveBeenCalledExactlyOnceWith("c03-03");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("結果のクリックでも、モーダルを開いて、ドロップダウンを閉じる", async () => {
    mockSearch(() => [rustResult, cResult]);
    renderSearch();
    await type("x");
    await wait(200);
    const second = screen.getAllByRole("option")[1];
    if (second === undefined) {
      throw new Error("結果が出ていない");
    }
    fireEvent.click(second);
    expect(open).toHaveBeenCalledExactlyOnceWith("c03-03");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
  });

  it("Esc と、外側のクリックで閉じ、検索窓の入力は残る", async () => {
    mockSearch(() => [rustResult]);
    render(
      <LessonModalContext value={{ isOpen: false, openLessonModal: open }}>
        <LessonSearch />
        <button type="button">外</button>
      </LessonModalContext>,
    );
    await type("所有権");
    await wait(200);
    expect(screen.getByRole("listbox")).toBeVisible();
    fireEvent.keyDown(box(), { key: "Escape" });
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box()).toHaveValue("所有権");

    // 検索窓を押すと、また開く。
    fireEvent.click(box());
    expect(screen.getByRole("listbox")).toBeVisible();
    fireEvent.pointerDown(screen.getByRole("button", { name: "外" }));
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    expect(box()).toHaveValue("所有権");
    // 結果の中を押しても、閉じない。
    fireEvent.click(box());
    fireEvent.pointerDown(screen.getByRole("listbox"));
    expect(screen.getByRole("listbox")).toBeVisible();
  });

  it("古い入力の結果が、新しい入力の結果の後に返ってきても、古い結果は出ない", async () => {
    const replies = new Map<string, (found: LessonSearchResult[]) => void>();
    mockSearch(
      (query) =>
        new Promise<LessonSearchResult[]>((resolve) => {
          replies.set(query, resolve);
        }),
    );
    renderSearch();
    await type("古い");
    await wait(200);
    await type("新しい");
    await wait(200);
    expect([...replies.keys()]).toEqual(["古い", "新しい"]);
    await act(async () => {
      replies.get("新しい")?.([cResult]);
    });
    await act(async () => {
      replies.get("古い")?.([rustResult]);
    });
    const options = screen.getAllByRole("option");
    expect(options).toHaveLength(1);
    expect(options[0]).toHaveTextContent("C3-3");
  });

  it("入力が変わると、前の入力の結果は、新しい結果が出るまで出さない", async () => {
    mockSearch(() => [rustResult]);
    renderSearch();
    await type("所有");
    await wait(200);
    expect(screen.getByRole("listbox")).toBeVisible();
    await type("所有権");
    expect(screen.queryByRole("listbox")).not.toBeInTheDocument();
    await wait(200);
    expect(screen.getByRole("listbox")).toBeVisible();
  });

  it("空白だけの入力では、検索しない", async () => {
    const queries: string[] = [];
    mockSearch(() => [], queries);
    renderSearch();
    await type("  ");
    await wait(500);
    expect(queries).toEqual([]);
    expect(screen.queryByText("一致するレッスンはありません")).toBeNull();
  });
});

describe("初回起動画面のヘッダー", () => {
  it("検索窓を出さない", () => {
    render(
      <NavigationContext value={{ route: { name: "home" }, navigate: vi.fn() }}>
        <BareHeader />
      </NavigationContext>,
    );
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText("レッスン検索")).toBeNull();
  });
});

// ---- 本物のモーダルと動画画面 ----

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
  ],
};
const durations: Durations = {
  a1: { seconds: 1.0, say: "いち", voice },
  a2: { seconds: 1.0, say: "に", voice },
};

const settings = {
  schema_version: 2,
  theme: "system",
  editor_font_size: 14,
  video: { volume: 0.5, muted: false, playback_rate: 1, captions: false },
  models: { chat: "sonnet", background: "opus" },
  tool_paths: { cargo: null, claude: null, clang: null },
  first_launch_completed: true,
};

function mockAll() {
  mockIPC(
    (command, args) => {
      const lessonId = (args as { lesson_id?: string }).lesson_id ?? "";
      const owner = chapters.find((c) =>
        c.lessons.some((l) => l.id === lessonId),
      );
      const summary = owner?.lessons.find((l) => l.id === lessonId);
      switch (command) {
        case "list_chapters":
          return { chapters };
        case "search_lessons":
          return { results: [rustResult] };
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
          return settings;
        case "update_settings":
          return (args as { settings: unknown }).settings;
        default:
          return undefined;
      }
    },
    { shouldMockEvents: true },
  );
}

// アプリと同じく、モーダルを開いている間は、下の画面（検索窓を含む）を inert にする。
function Frame() {
  const { isOpen } = useLessonModal();
  return (
    <div inert={isOpen}>
      <LessonSearch />
      <VideoScreen lessonId="ch04-02" />
    </div>
  );
}

describe("動画画面とモーダルとのつながり", () => {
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
    mockAll();
    render(
      <NavigationContext
        value={{
          route: { name: "video", lessonId: "ch04-02" },
          navigate: vi.fn(),
        }}
      >
        <ToastProvider>
          <LessonModalProvider>
            <Frame />
          </LessonModalProvider>
        </ToastProvider>
      </NavigationContext>,
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const main = () => within(screen.getByRole("main"));

  async function ready() {
    await waitFor(() =>
      expect(main().getByRole("button", { name: "再生" })).toBeEnabled(),
    );
  }

  it("検索窓に Space を入力しても、動画画面の再生と一時停止は切り替わらない", async () => {
    await ready();
    box().focus();
    fireEvent.keyDown(box(), { code: "Space", key: " " });
    expect(main().getByRole("button", { name: "再生" })).toBeVisible();
    expect(HTMLMediaElement.prototype.play).not.toHaveBeenCalled();
  });

  it("検索窓で Enter を押してモーダルを開いた直後の Space でモーダルの動画が再生され、閉じるとフォーカスが検索窓に戻る", async () => {
    await ready();
    box().focus();
    fireEvent.change(box(), { target: { value: "所有権" } });
    const list = await screen.findByRole("listbox", {
      name: "レッスン検索の結果",
    });
    expect(within(list).getAllByRole("option")).toHaveLength(1);
    fireEvent.keyDown(box(), { key: "Enter" });

    const dialog = await screen.findByRole("dialog");
    const play = await within(dialog).findByRole("button", { name: "再生" });
    await waitFor(() => expect(play).toBeEnabled());
    await waitFor(() => expect(play).toHaveFocus());
    fireEvent.keyDown(play, { code: "Space", key: " " });
    await within(dialog).findByRole("button", { name: "一時停止" });
    expect(main().getByRole("button", { name: "再生" })).toBeVisible();

    fireEvent.keyDown(document.activeElement ?? window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(box()).toHaveFocus();
  });
});
