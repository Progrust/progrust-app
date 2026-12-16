import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Settings } from "../commands/settings";
import { resetTheme } from "../theme";
import { renderSettings } from "./renderSettings";

const settings: Settings = {
  schema_version: 2,
  theme: "system",
  editor_font_size: 14,
  video: { volume: 1, muted: false, playback_rate: 1, captions: false },
  models: { chat: "sonnet", background: "opus" },
  tool_paths: { cargo: null, claude: null, clang: null },
  first_launch_completed: true,
};

let opened: unknown[];
let openError: unknown;

beforeEach(() => {
  resetTheme();
  opened = [];
  openError = null;
  mockIPC((command, args) => {
    switch (command) {
      case "get_settings":
        return settings;
      case "get_app_version":
        return { version: "0.1.0" };
      case "open_in_os":
        opened.push(args);
        if (openError !== null) {
          return Promise.reject(openError);
        }
        return null;
      default:
        return undefined;
    }
  });
});

afterEach(() => {
  clearMocks();
  resetTheme();
});

async function appSection() {
  const heading = await screen.findByRole("heading", { name: "アプリ" });
  const section = heading.closest("section");
  if (section === null) {
    throw new Error("「アプリ」の区分が無い");
  }
  return within(section);
}

it("「アプリ」の区分に、バージョンと「ログのフォルダを開く」がある", async () => {
  renderSettings();
  const section = await appSection();
  expect(await section.findByText("Progrust 0.1.0")).toBeInTheDocument();
  expect(section.getByRole("heading", { name: "ログ" })).toBeInTheDocument();
  expect(
    section.getByRole("button", { name: "ログのフォルダを開く" }),
  ).toHaveTextContent("フォルダを開く");
});

it("「ログのフォルダを開く」で、open_in_os を target: logs で呼ぶ", async () => {
  renderSettings();
  const section = await appSection();
  fireEvent.click(
    section.getByRole("button", { name: "ログのフォルダを開く" }),
  );
  await waitFor(() => {
    expect(opened).toEqual([{ target: "logs", file_name: null }]);
  });
  expect(screen.queryByRole("alert")).not.toBeInTheDocument();
});

it("開けなかったときは、そのことを表示する", async () => {
  openError = { code: "io_error", message: "開けない", detail: null };
  renderSettings();
  const section = await appSection();
  fireEvent.click(
    section.getByRole("button", { name: "ログのフォルダを開く" }),
  );
  expect(await section.findByRole("alert")).toHaveTextContent(
    "ログのフォルダを開けませんでした。",
  );
});

it("ログのフォルダが無いときは、まだ無いことを表示する", async () => {
  openError = { code: "not_found", message: "無い", detail: null };
  renderSettings();
  const section = await appSection();
  fireEvent.click(
    section.getByRole("button", { name: "ログのフォルダを開く" }),
  );
  expect(await section.findByRole("alert")).toHaveTextContent(
    "ログのフォルダがまだありません。",
  );
});
