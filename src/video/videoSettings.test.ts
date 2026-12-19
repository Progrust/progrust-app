import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { Settings } from "../commands/settings";
import { readSettings, useSaveVideoSettings } from "./videoSettings";

const baseSettings: Settings = {
  schema_version: 2,
  theme: "system",
  editor_font_size: 14,
  video: { volume: 0.5, muted: false, playback_rate: 1.5, captions: true },
  models: { chat: "sonnet", background: "opus" },
  tool_paths: { cargo: null, claude: null, clang: null },
  first_launch_completed: true,
};

// settings.json を持ち、update_settings を、release を呼ぶまで終わらせない。
function mockSettings() {
  const stored = { settings: baseSettings };
  const commands: string[] = [];
  const pending: (() => void)[] = [];
  mockIPC((command, args) => {
    commands.push(command);
    switch (command) {
      case "get_settings":
        return stored.settings;
      case "update_settings":
        return new Promise((resolve) => {
          pending.push(() => {
            stored.settings = (args as { settings: Settings }).settings;
            resolve(stored.settings);
          });
        });
      default:
        return undefined;
    }
  });
  const release = () => {
    for (const done of pending.splice(0)) {
      done();
    }
  };
  return { stored, commands, release };
}

afterEach(() => {
  clearMocks();
});

describe("useSaveVideoSettings と readSettings", () => {
  it("保存の後に頼んだ読み込みは、保存が済んでから読み、保存した値を返す", async () => {
    const { commands, release } = mockSettings();
    const { result } = renderHook(() => useSaveVideoSettings(true));
    result.current({
      volume: 0.2,
      muted: true,
      playbackRate: 2,
      captions: false,
    });
    const read = readSettings();
    await new Promise((resolve) => setTimeout(resolve, 0));
    // 保存のための読み直しと保存だけが進み、後から頼んだ読み込みは待っている。
    expect(commands).toEqual(["get_settings", "update_settings"]);
    release();
    await expect(read).resolves.toEqual({
      ...baseSettings,
      video: { volume: 0.2, muted: true, playback_rate: 2, captions: false },
    });
    expect(commands).toEqual([
      "get_settings",
      "update_settings",
      "get_settings",
    ]);
  });

  it("保存のたびに設定を読み直し、別の画面で変えた video 以外の値を消さない", async () => {
    const { stored, release } = mockSettings();
    const { result } = renderHook(() => useSaveVideoSettings(true));
    stored.settings = { ...baseSettings, editor_font_size: 18 };
    result.current({
      volume: 0.5,
      muted: false,
      playbackRate: 1.5,
      captions: false,
    });
    const read = readSettings();
    await new Promise((resolve) => setTimeout(resolve, 0));
    release();
    await expect(read).resolves.toEqual({
      ...baseSettings,
      editor_font_size: 18,
      video: { ...baseSettings.video, captions: false },
    });
  });

  it("読み込む前（enabled が false）は保存しない", async () => {
    const { commands } = mockSettings();
    const { result } = renderHook(() => useSaveVideoSettings(false));
    result.current({
      volume: 0.2,
      muted: true,
      playbackRate: 2,
      captions: false,
    });
    await readSettings();
    expect(commands).toEqual(["get_settings"]);
  });
});
