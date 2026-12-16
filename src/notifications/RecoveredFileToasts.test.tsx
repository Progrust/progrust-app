// 読み込めない settings.json・progress.json・jobs.json を退避したことのトースト
// （documents/spec/screens/notifications.md、documents/spec/architecture/commands/settings.md「take_recovered_files」）。
import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import type { RecoveredFile, Settings } from "../commands/settings";

// jsdom では Monaco を読み込めないので、演習画面のエディタを置き換える。
vi.mock("../editor", () => ({
  CodeEditor: () => null,
  KeyMod: { CtrlCmd: 2048, Shift: 1024 },
  KeyCode: { Enter: 3, KeyT: 50, Period: 89 },
}));

const SETTINGS_TEXT =
  "設定を読み込めなかったため、初期設定に戻しました。元のファイルは settings.json.broken-20261216T143205 として残しています";
const PROGRESS_TEXT =
  "進捗を読み込めなかったため、すべてのレッスンを未着手に戻しました。元のファイルは progress.json.broken-20261216T143210 として残しています";
const JOBS_TEXT =
  "ジョブの一覧を読み込めなかったため、空にしました。元のファイルは jobs.json.broken-20261216T143215 として残しています";

function settings(firstLaunchCompleted: boolean): Settings {
  return {
    schema_version: 2,
    theme: "system",
    editor_font_size: 14,
    video: { volume: 1, muted: false, playback_rate: 1, captions: false },
    models: { chat: "sonnet", background: "opus" },
    tool_paths: { cargo: null, claude: null, clang: null },
    first_launch_completed: firstLaunchCompleted,
  };
}

// バックエンドが覚えている退避。take_recovered_files で渡したら忘れる（バックエンドと同じ）。
let remembered: RecoveredFile[] = [];
let firstLaunchCompleted = true;
let takeCalls = 0;

beforeEach(() => {
  remembered = [];
  firstLaunchCompleted = true;
  takeCalls = 0;
  mockIPC(
    (command) => {
      switch (command) {
        case "take_recovered_files": {
          takeCalls += 1;
          const files = remembered;
          remembered = [];
          return { files };
        }
        case "get_settings":
          return settings(firstLaunchCompleted);
        case "list_chapters":
          return { chapters: [] };
        case "list_jobs":
          return { jobs: [] };
        case "get_progress":
          return { lessons: {}, recommended_lesson_id: null };
        case "get_dashboard":
          return {
            next_lesson: null,
            lesson_counts: { completed: 0, total: 0 },
            chapters: [],
            analysis: {
              state: "none",
              weak_elements: [],
              review_due_elements: [],
              regressed_elements: [],
              last_4_weeks: [],
              summary_md: null,
            },
          };
        case "get_app_version":
          return { version: "0.1.0" };
        default:
          return undefined;
      }
    },
    { shouldMockEvents: true },
  );
});

afterEach(() => {
  clearMocks();
});

// バックエンドが退避して、files_recovered を送る。
async function recover(files: RecoveredFile[]) {
  remembered = [...remembered, ...files];
  await act(async () => {
    await emit("files_recovered", {});
  });
}

it("起動の前に設定を退避していたら、初回起動画面の上に、仕様の文のトーストを出す", async () => {
  // 設定を退避すると、first_launch_completed が false に戻り、初回起動画面になる。
  firstLaunchCompleted = false;
  remembered = [
    {
      file: "settings",
      backup_file_name: "settings.json.broken-20261216T143205",
    },
  ];
  render(<App />);
  const toast = await screen.findByRole("alert");
  expect(toast).toHaveTextContent("設定を読み込めませんでした");
  expect(toast).toHaveTextContent(SETTINGS_TEXT);
  expect(
    await screen.findByRole("button", { name: "始める" }),
  ).toBeInTheDocument();
  expect(takeCalls).toBe(1);
});

it("files_recovered を受けるたびに受け取り、進捗とジョブの一覧の退避を、退避した順にトーストで知らせる", async () => {
  render(<App />);
  await screen.findByRole("banner");
  await waitFor(() => {
    expect(takeCalls).toBe(1);
  });
  expect(screen.queryByRole("alert")).toBeNull();

  await recover([
    {
      file: "progress",
      backup_file_name: "progress.json.broken-20261216T143210",
    },
  ]);
  await recover([
    { file: "jobs", backup_file_name: "jobs.json.broken-20261216T143215" },
  ]);
  await waitFor(() => {
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
  const [progress, jobs] = screen.getAllByRole("alert");
  expect(progress).toHaveTextContent("進捗を読み込めませんでした");
  expect(progress).toHaveTextContent(PROGRESS_TEXT);
  expect(jobs).toHaveTextContent("ジョブの一覧を読み込めませんでした");
  expect(jobs).toHaveTextContent(JOBS_TEXT);
  expect(takeCalls).toBe(3);
});

it("起動の直後の呼び出しと、files_recovered を受けた後の呼び出しで、同じトーストを 2 度出さない", async () => {
  remembered = [
    {
      file: "settings",
      backup_file_name: "settings.json.broken-20261216T143205",
    },
  ];
  render(<App />);
  await screen.findByRole("alert");
  // 起動の直後に受け取った退避の files_recovered が、後から届く。
  await act(async () => {
    await emit("files_recovered", {});
  });
  await waitFor(() => {
    expect(takeCalls).toBe(2);
  });
  expect(screen.getAllByText(SETTINGS_TEXT)).toHaveLength(1);
  expect(screen.getAllByRole("alert")).toHaveLength(1);
});
