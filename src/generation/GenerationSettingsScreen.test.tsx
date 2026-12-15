import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  GenerationOptions,
  GenerationSettings,
} from "../commands/generation";
import { NavigationContext } from "../router";
import type { Route } from "../router";
import { GenerationSettingsScreen } from "./GenerationSettingsScreen";
import type { GenerationInitial } from "./generationForm";

function element(id: string, level = 0, provisional = false) {
  return {
    id,
    name: `名前 ${id}`,
    description: `説明 ${id}`,
    level,
    provisional,
  };
}

function makeOptions(
  patch: Partial<GenerationOptions> = {},
): GenerationOptions {
  return {
    chapters: [
      {
        id: "ch01",
        title: "基本",
        elements: [element("a.one", 3), element("a.two", 0, true)],
      },
      {
        id: "ch02",
        title: "所有権",
        elements: ["b1", "b2", "b3", "b4", "b5", "b6"].map((id, i) =>
          element(id, i % 5),
        ),
      },
    ],
    analysis_state: "ok",
    focus_weak_available: true,
    focus_weak_elements: ["b1", "b2"],
    recommended_difficulty: 3,
    ...patch,
  };
}

let options: GenerationOptions;
let claudeStatus: "found" | "not_found";
let cargoStatus: "found" | "not_found" | "version_too_old";
let opened: string[];
let environmentReads: number;
let requests: GenerationSettings[];
let requestError: unknown;

beforeEach(() => {
  options = makeOptions();
  claudeStatus = "found";
  cargoStatus = "found";
  opened = [];
  environmentReads = 0;
  requests = [];
  requestError = null;
  mockIPC(
    (command, args) => {
      switch (command) {
        case "get_generation_options":
          return options;
        case "get_environment_status":
          environmentReads += 1;
          return {
            cargo: {
              status: cargoStatus,
              rustc_version: "1.90.0",
              required_rustc_version: "1.100.0",
            },
            claude: { status: claudeStatus, path: null, version: null },
            clang: { status: "found" },
            crates: { status: "ready" },
          };
        case "plugin:opener|open_url":
          opened.push((args as { url: string }).url);
          return undefined;
        case "request_generation":
          if (requestError !== null) {
            return Promise.reject(requestError);
          }
          requests.push((args as { settings: GenerationSettings }).settings);
          return { generation_id: "g1", job_id: "j1" };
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

async function renderScreen(initial?: GenerationInitial) {
  const navigate = vi.fn<(route: Route) => void>();
  render(
    <NavigationContext
      value={{ route: { name: "generationSettings" }, navigate }}
    >
      <GenerationSettingsScreen initial={initial} />
    </NavigationContext>,
  );
  await screen.findByRole("heading", { name: "新しい問題を生成" });
  return navigate;
}

function focusSwitch() {
  return screen.getByRole<HTMLInputElement>("switch", {
    name: "苦手分野を中心にする",
  });
}

it("分析ファイルに要素がない状態では、「苦手分野を中心にする」をオンにできない", async () => {
  options = makeOptions({
    focus_weak_available: false,
    focus_weak_elements: [],
  });
  await renderScreen();
  expect(focusSwitch().checked).toBe(false);
  expect(focusSwitch().disabled).toBe(true);
});

it("初期値は get_generation_options の初期値になる", async () => {
  await renderScreen();
  expect(focusSwitch().checked).toBe(true);
  expect(screen.getByText(/件を選択/).textContent).toBe("2 / 5 件を選択");
  expect(
    screen.getByRole("radio", { name: /^3/ }).getAttribute("aria-checked"),
  ).toBe("true");
  expect(screen.getByText("推奨")).toBeTruthy();
});

it("「苦手分野を中心にする」のオンとオフで、要素が focus_weak_elements と空に切り替わる", async () => {
  await renderScreen();
  fireEvent.click(focusSwitch());
  expect(focusSwitch().checked).toBe(false);
  expect(screen.getByText(/件を選択/).textContent).toBe("0 / 5 件を選択");
  fireEvent.click(focusSwitch());
  expect(screen.getByText(/件を選択/).textContent).toBe("2 / 5 件を選択");
  const picks = screen.getByLabelText("選んだ要素");
  expect(within(picks).getByText(/名前 b1/)).toBeTruthy();
  expect(within(picks).getByText(/名前 b2/)).toBeTruthy();
});

it("要素の選択欄に出るのは get_generation_options の章だけで、C の章は出ない", async () => {
  await renderScreen();
  expect(screen.getByText(/第1章/)).toBeTruthy();
  expect(screen.getByText(/第2章/)).toBeTruthy();
  expect(screen.queryByText(/C 第/)).toBeNull();
});

it("要素は 5 件までしか選べない", async () => {
  await renderScreen();
  fireEvent.click(focusSwitch());
  const boxes = ["名前 b1", "名前 b2", "名前 b3", "名前 b4", "名前 b5"];
  for (const name of boxes) {
    fireEvent.click(screen.getByRole("checkbox", { name }));
  }
  expect(screen.getByText(/件を選択/).textContent).toBe("5 / 5 件を選択");
  const sixth = screen.getByRole<HTMLInputElement>("checkbox", {
    name: "名前 b6",
  });
  expect(sixth.disabled).toBe(true);
  fireEvent.click(sixth);
  expect(screen.getByText(/件を選択/).textContent).toBe("5 / 5 件を選択");
});

it("「選択をすべて外す」で、選んだ要素が空になる", async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "選択をすべて外す" }));
  expect(screen.getByText(/件を選択/).textContent).toBe("0 / 5 件を選択");
});

it("メッセージは 1,000 文字を超えて入力できず、文字数が表示される", async () => {
  await renderScreen();
  const box = screen.getByRole<HTMLTextAreaElement>("textbox", {
    name: "AI へのメッセージ",
  });
  fireEvent.change(box, { target: { value: "あ".repeat(1200) } });
  expect(Array.from(box.value).length).toBe(1000);
  expect(screen.getByText("1,000 / 1,000 文字")).toBeTruthy();
});

it("要素名にマウスを重ねると、説明が出る", async () => {
  await renderScreen();
  expect(screen.queryByRole("tooltip")).toBeNull();
  fireEvent.mouseEnter(
    screen.getByRole("checkbox", { name: "名前 b1" }).closest(".pg-el")!,
  );
  expect(screen.getByRole("tooltip").textContent).toContain("説明 b1");
});

it("習熟レベルのバッジと「データ不足」が出る", async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: /第1章/ }));
  expect(screen.getAllByText("安定").length).toBeGreaterThan(0);
  expect(screen.getByText("データ不足")).toBeTruthy();
  expect(screen.getAllByText("未学習").length).toBeGreaterThan(0);
});

it("分析ファイルを解析できないときは、バッジを出さず、読み込めないことと案内を出す", async () => {
  options = makeOptions({
    analysis_state: "unreadable",
    focus_weak_available: false,
    focus_weak_elements: [],
  });
  const navigate = await renderScreen();
  expect(
    screen.getByText(
      "分析ファイルを読み込めないため、習熟レベルを表示できません。",
    ),
  ).toBeTruthy();
  expect(screen.queryByText("未学習")).toBeNull();
  expect(screen.queryByText("データ不足")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: /分析を再構築/ }));
  expect(navigate).toHaveBeenCalledWith({ name: "settings" });
});

it("難易度を選ぶと、目安が変わる", async () => {
  await renderScreen();
  fireEvent.click(screen.getByRole("radio", { name: /^5/ }));
  expect(screen.getByText("難易度 5")).toBeTruthy();
  expect(screen.getByText(/章末復習レッスン以上/)).toBeTruthy();
});

it("「生成」で request_generation を呼び、生成問題一覧に戻る", async () => {
  const navigate = await renderScreen();
  fireEvent.change(screen.getByRole("textbox", { name: "AI へのメッセージ" }), {
    target: { value: "お願い" },
  });
  fireEvent.click(screen.getByRole("radio", { name: /^4/ }));
  fireEvent.click(screen.getByRole("button", { name: "生成" }));
  await waitFor(() =>
    expect(navigate).toHaveBeenCalledWith({ name: "generated" }),
  );
  expect(requests).toEqual([
    {
      focus_weak: true,
      elements: ["b1", "b2"],
      difficulty: 4,
      message: "お願い",
    },
  ]);
});

it("生成を依頼できなかったときは、理由を出して画面に残る", async () => {
  requestError = { code: "internal", message: "失敗した理由", detail: null };
  const navigate = await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "生成" }));
  expect((await screen.findByRole("alert")).textContent).toBe("失敗した理由");
  expect(navigate).not.toHaveBeenCalled();
});

it("「キャンセル」と「生成問題一覧」で、生成問題一覧に戻る", async () => {
  const navigate = await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
  fireEvent.click(screen.getByRole("button", { name: "生成問題一覧" }));
  expect(navigate).toHaveBeenCalledTimes(2);
  expect(navigate).toHaveBeenCalledWith({ name: "generated" });
  expect(requests).toEqual([]);
});

it("claude が見つからないときは、「生成」が無効になり、案内が出る", async () => {
  claudeStatus = "not_found";
  await renderScreen();
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "生成" }).disabled,
    ).toBe(true),
  );
  expect(screen.getByText("Claude Code が見つかりません。")).toBeTruthy();
});

it("cargo が見つからないときは、「生成」が無効になり、rustup の導入手順を開ける", async () => {
  cargoStatus = "not_found";
  await renderScreen();
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "生成" }).disabled,
    ).toBe(true),
  );
  expect(
    screen.getByText("Rust ツールチェーンが見つかりません。"),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "rustup の導入手順" }));
  await waitFor(() => expect(opened).toEqual(["https://rustup.rs"]));
  fireEvent.click(screen.getByRole("button", { name: "生成" }));
  expect(requests).toEqual([]);
});

it("rustc が古いだけのときは、「生成」を無効にしない", async () => {
  cargoStatus = "version_too_old";
  await renderScreen();
  await screen.findByRole("button", { name: "生成" });
  // 環境の状態を読み込み、画面に反映されるまで待つ。
  await waitFor(() => expect(environmentReads).toBeGreaterThan(0));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(
    screen.queryByText("Rust ツールチェーンが見つかりません。"),
  ).toBeNull();
  expect(
    screen.getByRole<HTMLButtonElement>("button", { name: "生成" }).disabled,
  ).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "生成" }));
  await waitFor(() => expect(requests).toHaveLength(1));
});

it("初期値として渡した設定が、画面の初期の選択になる", async () => {
  await renderScreen({
    settings: {
      focus_weak: false,
      elements: ["a.one", "b3"],
      difficulty: 5,
      message: "前の設定",
    },
  });
  expect(focusSwitch().checked).toBe(false);
  expect(screen.getByText(/件を選択/).textContent).toBe("2 / 5 件を選択");
  const picks = screen.getByLabelText("選んだ要素");
  expect(within(picks).getByText(/名前 a.one/)).toBeTruthy();
  expect(within(picks).getByText(/名前 b3/)).toBeTruthy();
  expect(
    screen.getByRole("radio", { name: /^5/ }).getAttribute("aria-checked"),
  ).toBe("true");
  expect(
    screen.getByRole<HTMLTextAreaElement>("textbox", {
      name: "AI へのメッセージ",
    }).value,
  ).toBe("前の設定");
});

it("初期値として渡した要素が、選んだ状態になる", async () => {
  await renderScreen({ elements: ["a.two", "不明な要素"] });
  const picks = screen.getByLabelText("選んだ要素");
  expect(within(picks).getByText(/名前 a.two/)).toBeTruthy();
  expect(screen.getByText(/件を選択/).textContent).toBe("1 / 5 件を選択");
  expect(focusSwitch().checked).toBe(false);
});

it("渡した設定の「苦手分野を中心にする」は、分析ファイルに要素がなければオフに固定される", async () => {
  options = makeOptions({
    focus_weak_available: false,
    focus_weak_elements: [],
  });
  await renderScreen({
    settings: { focus_weak: true, elements: [], difficulty: 2, message: "" },
  });
  expect(focusSwitch().checked).toBe(false);
});
