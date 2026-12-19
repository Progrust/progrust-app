import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Settings } from "../commands/settings";
import { JobsProvider } from "../jobs/JobsProvider";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import { LessonModalContext } from "../search/lessonModalContext";
import { resetTheme } from "../theme";
import { renderSettings } from "./renderSettings";
import { SettingsScreen } from "./SettingsScreen";

let stored: Settings;
let saved: Settings[];

beforeEach(() => {
  resetTheme();
  saved = [];
  stored = {
    schema_version: 2,
    theme: "system",
    editor_font_size: 14,
    video: { volume: 1, muted: false, playback_rate: 1, captions: false },
    models: { chat: "sonnet", background: "opus" },
    tool_paths: { cargo: null, claude: null, clang: null },
    first_launch_completed: true,
  };
  mockIPC((command, args) => {
    if (command === "get_settings") {
      return stored;
    }
    if (command === "get_app_version") {
      return { version: "0.1.0" };
    }
    if (command === "update_settings") {
      stored = (args as { settings: Settings }).settings;
      saved.push(stored);
      return stored;
    }
    return undefined;
  });
});

afterEach(() => {
  clearMocks();
  resetTheme();
});

it("バージョンと、現在の設定の値を表示する", async () => {
  renderSettings();
  expect(await screen.findByText("Progrust 0.1.0")).toBeInTheDocument();
  expect(
    screen.getByRole("radio", { name: "システムに合わせる" }),
  ).toBeChecked();
  expect(
    screen.getByRole("combobox", { name: "エディタの文字サイズ" }),
  ).toHaveValue("14");
  expect(screen.getByRole("radio", { name: "1 倍" })).toBeChecked();
  expect(screen.getByRole("switch", { name: "表示する" })).not.toBeChecked();
  expect(screen.getByRole("slider", { name: "音量" })).toHaveAttribute(
    "aria-valuenow",
    "100",
  );
});

it("設定を変えると update_settings で保存され、開き直しても変えた値が表示される", async () => {
  const first = renderSettings();
  fireEvent.click(await screen.findByRole("radio", { name: "ダーク" }));
  fireEvent.change(
    screen.getByRole("combobox", { name: "エディタの文字サイズ" }),
    {
      target: { value: "20" },
    },
  );
  fireEvent.click(screen.getByRole("radio", { name: "1.5 倍" }));
  fireEvent.click(screen.getByRole("switch", { name: "表示する" }));
  fireEvent.click(screen.getByRole("button", { name: "ミュート" }));
  fireEvent.keyDown(screen.getByRole("slider", { name: "音量" }), {
    key: "ArrowLeft",
  });
  await waitFor(() => {
    expect(saved).toHaveLength(6);
  });
  expect(stored).toMatchObject({
    theme: "dark",
    editor_font_size: 20,
    video: { volume: 0.95, muted: true, playback_rate: 1.5, captions: true },
    // 変えていない項目は、そのまま保存する。
    models: { chat: "sonnet", background: "opus" },
    first_launch_completed: true,
  });

  first.unmount();
  renderSettings();
  expect(await screen.findByRole("radio", { name: "ダーク" })).toBeChecked();
  expect(
    screen.getByRole("combobox", { name: "エディタの文字サイズ" }),
  ).toHaveValue("20");
  expect(screen.getByRole("radio", { name: "1.5 倍" })).toBeChecked();
  expect(screen.getByRole("switch", { name: "表示する" })).toBeChecked();
  expect(screen.getByRole("button", { name: "ミュート" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  expect(screen.getByRole("slider", { name: "音量" })).toHaveAttribute(
    "aria-valuenow",
    "95",
  );
});

it("テーマを変えると、保存を待たずに、ルート要素の data-theme がすぐ切り替わる", async () => {
  renderSettings();
  fireEvent.click(await screen.findByRole("radio", { name: "ダーク" }));
  expect(document.documentElement.dataset.theme).toBe("dark");
  fireEvent.click(screen.getByRole("radio", { name: "ライト" }));
  expect(document.documentElement.dataset.theme).toBe("light");
  await waitFor(() => {
    expect(saved).toHaveLength(2);
  });
});

it("レッスン検索の動画のモーダルで変えた動画の設定を、閉じたら表示し、次の保存でも元に戻さない", async () => {
  const navigation = {
    route: { name: "settings" } as const,
    navigate: () => {},
  };
  // isOpen は、上にレッスン検索の動画のモーダルが開いているか。
  const tree = (isOpen: boolean) => (
    <NavigationContext value={navigation}>
      <LessonModalContext value={{ isOpen, openLessonModal: () => {} }}>
        <ToastProvider>
          <JobsProvider>
            <SettingsScreen />
          </JobsProvider>
        </ToastProvider>
      </LessonModalContext>
    </NavigationContext>
  );
  const { rerender } = render(tree(false));
  await screen.findByRole("radio", { name: "1 倍" });
  rerender(tree(true));
  // モーダルで、再生速度と字幕を変えて保存した。
  stored = {
    ...stored,
    video: { ...stored.video, playback_rate: 2, captions: true },
  };
  rerender(tree(false));
  await waitFor(() =>
    expect(screen.getByRole("radio", { name: "2 倍" })).toBeChecked(),
  );
  expect(screen.getByRole("switch", { name: "表示する" })).toBeChecked();
  fireEvent.click(screen.getByRole("radio", { name: "ダーク" }));
  await waitFor(() => {
    expect(saved).toHaveLength(1);
  });
  expect(stored).toMatchObject({
    theme: "dark",
    video: { volume: 1, muted: false, playback_rate: 2, captions: true },
  });
});

it("保存に失敗したら、そのことを表示する", async () => {
  mockIPC((command) => {
    if (command === "get_settings") {
      return stored;
    }
    if (command === "get_app_version") {
      return { version: "0.1.0" };
    }
    throw new Error("失敗");
  });
  renderSettings();
  fireEvent.click(await screen.findByRole("switch", { name: "表示する" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "設定を保存できませんでした。",
  );
});
