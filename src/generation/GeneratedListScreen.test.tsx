import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type {
  GeneratedItem,
  GenerationSettings,
  GenerationStatus,
} from "../commands/generation";
import { JobsProvider } from "../jobs/JobsProvider";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import type { Route } from "../router";
import { GeneratedListScreen } from "./GeneratedListScreen";

const SETTINGS: GenerationSettings = {
  focus_weak: false,
  elements: ["a.one"],
  difficulty: 3,
  message: "ひとこと",
};

function item(
  id: string,
  status: GenerationStatus,
  patch: Partial<GeneratedItem["meta"]> = {},
  recording = false,
): GeneratedItem {
  const ready = status === "ready";
  return {
    meta: {
      schema_version: 1,
      generation_id: id,
      status,
      settings: SETTINGS,
      created_at: "2026-12-13T10:00:00+09:00",
      ready_at: ready ? "2026-12-13T10:05:00+09:00" : null,
      title: ready ? `問題 ${id}` : null,
      summary: ready ? `概要 ${id}` : null,
      error: status === "failed" ? "検証に通りませんでした。" : null,
      completion_count: 0,
      last_completed_at: null,
      last_passed_session_id: null,
      ...patch,
    },
    primary_elements: ready ? ["a.one"] : null,
    secondary_elements: ready ? ["b.two"] : null,
    recording,
  };
}

let items: GeneratedItem[];
let deleted: string[];
let requests: GenerationSettings[];
let listCalls: number;
let jobsCalls: number;
let deleteError: unknown;
let environment: unknown;

beforeEach(() => {
  items = [];
  deleted = [];
  requests = [];
  listCalls = 0;
  jobsCalls = 0;
  deleteError = null;
  environment = undefined;
  mockIPC(
    (command, args) => {
      switch (command) {
        case "list_generated":
          listCalls += 1;
          return { items };
        case "list_jobs":
          jobsCalls += 1;
          return { jobs: [] };
        case "get_generation_options":
          return {
            chapters: [
              {
                id: "ch01",
                title: "基本",
                elements: [
                  {
                    id: "a.one",
                    name: "要素 A",
                    description: "",
                    level: 0,
                    provisional: false,
                  },
                  {
                    id: "b.two",
                    name: "要素 B",
                    description: "",
                    level: 0,
                    provisional: false,
                  },
                ],
              },
            ],
            analysis_state: "ok",
            focus_weak_available: true,
            focus_weak_elements: [],
            recommended_difficulty: 2,
          };
        case "delete_generated":
          if (deleteError !== null) {
            return Promise.reject(deleteError);
          }
          deleted.push((args as { generation_id: string }).generation_id);
          items = items.filter(
            (i) =>
              i.meta.generation_id !==
              (args as { generation_id: string }).generation_id,
          );
          return null;
        case "get_environment_status":
          return environment;
        case "request_generation":
          requests.push((args as { settings: GenerationSettings }).settings);
          return { generation_id: "new", job_id: "j" };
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

async function renderScreen() {
  const navigate = vi.fn<(route: Route) => void>();
  render(
    <NavigationContext value={{ route: { name: "generated" }, navigate }}>
      <ToastProvider>
        <JobsProvider>
          <GeneratedListScreen />
        </JobsProvider>
      </ToastProvider>
    </NavigationContext>,
  );
  await screen.findByRole("heading", { name: "生成問題" });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  return navigate;
}

function row(title: RegExp | string) {
  const li = screen.getByText(title).closest("li");
  if (li === null) {
    throw new Error("行が無い");
  }
  return within(li);
}

it("問題が無いときは「まだ生成した問題はありません」と生成ボタンを出す", async () => {
  const navigate = await renderScreen();
  expect(
    await screen.findByRole("heading", {
      name: "まだ生成した問題はありません",
    }),
  ).toBeTruthy();
  const buttons = screen.getAllByRole("button", { name: "新しい問題を生成" });
  expect(buttons).toHaveLength(2);
  fireEvent.click(buttons[1]);
  expect(navigate).toHaveBeenCalledWith({ name: "generationSettings" });
});

it("状態ごとに、表示と操作が出る", async () => {
  items = [
    item("gen1", "generating"),
    item("rdy1", "ready"),
    item("fail1", "failed"),
    item("done1", "ready", { completion_count: 2 }),
  ];
  await renderScreen();

  const generating = within(
    screen.getByText("問題を生成しています").closest("li")!,
  );
  expect(generating.getByText("生成中")).toBeTruthy();
  expect(generating.getByText(/に依頼/)).toBeTruthy();
  expect(
    generating.getByRole("button", { name: "生成を止めて削除" }),
  ).toBeTruthy();
  expect(generating.getAllByRole("button")).toHaveLength(1);

  const ready = row("問題 rdy1");
  expect(ready.getByText("未着手")).toBeTruthy();
  expect(ready.getByText("概要 rdy1")).toBeTruthy();
  expect(ready.getByText("要素 A")).toBeTruthy();
  expect(ready.getByText("要素 B")).toBeTruthy();
  expect(ready.getByText("難易度 3")).toBeTruthy();
  expect(ready.getByText(/に作成/)).toBeTruthy();
  expect(ready.getByRole("button", { name: "開く" })).toBeTruthy();
  expect(ready.getByRole("button", { name: "同じ設定で生成" })).toBeTruthy();
  expect(ready.getByRole("button", { name: "問題 rdy1 を削除" })).toBeTruthy();

  const failed = within(
    screen.getByText("問題を生成できませんでした").closest("li")!,
  );
  expect(failed.getByText("失敗")).toBeTruthy();
  expect(failed.getByText(/検証に通りませんでした。/)).toBeTruthy();
  expect(
    failed.getByText("「再生成」は同じ設定で新しく生成します。"),
  ).toBeTruthy();
  expect(failed.getByRole("button", { name: "再生成" })).toBeTruthy();
  expect(
    failed.getByRole("button", { name: "失敗した生成を削除" }),
  ).toBeTruthy();
  expect(failed.queryByRole("button", { name: "開く" })).toBeNull();

  const done = row("問題 done1");
  expect(done.getByText("完了")).toBeTruthy();
  expect(done.getByText(/正解 2 回/)).toBeTruthy();
});

it("「開く」で演習画面を gen-{generation_id} で開き、「同じ設定で生成」で settings を初期値に生成設定画面を開く", async () => {
  items = [item("rdy1", "ready")];
  const navigate = await renderScreen();
  fireEvent.click(row("問題 rdy1").getByRole("button", { name: "開く" }));
  expect(navigate).toHaveBeenCalledWith({
    name: "exercise",
    lessonId: "gen-rdy1",
  });
  fireEvent.click(
    row("問題 rdy1").getByRole("button", { name: "同じ設定で生成" }),
  );
  expect(navigate).toHaveBeenCalledWith({
    name: "generationSettings",
    initial: { settings: SETTINGS },
  });
});

it("recording が true の問題は「削除」が無効で、「学習記録を作っています」が出る", async () => {
  items = [item("done1", "ready", { completion_count: 1 }, true)];
  await renderScreen();
  const done = row("問題 done1");
  expect(done.getByText("学習記録を作っています")).toBeTruthy();
  expect(
    done.getByRole<HTMLButtonElement>("button", { name: "問題 done1 を削除" })
      .disabled,
  ).toBe(true);
});

it("削除の確認で確定すると delete_generated が呼ばれ、一覧から消える", async () => {
  items = [item("rdy1", "ready"), item("rdy2", "ready")];
  await renderScreen();
  const jobsBefore = jobsCalls;
  fireEvent.click(
    row("問題 rdy1").getByRole("button", { name: "問題 rdy1 を削除" }),
  );
  const dialog = screen.getByRole("alertdialog");
  expect(deleted).toEqual([]);
  fireEvent.click(within(dialog).getByRole("button", { name: "削除" }));
  await waitFor(() => expect(screen.queryByText("問題 rdy1")).toBeNull());
  expect(deleted).toEqual(["rdy1"]);
  expect(screen.getByText("問題 rdy2")).toBeTruthy();
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(jobsCalls).toBeGreaterThan(jobsBefore);
});

it("削除の確認でキャンセルすると、delete_generated は呼ばれない", async () => {
  items = [item("rdy1", "ready")];
  await renderScreen();
  fireEvent.click(
    row("問題 rdy1").getByRole("button", { name: "問題 rdy1 を削除" }),
  );
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "キャンセル",
    }),
  );
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(deleted).toEqual([]);
  expect(screen.getByText("問題 rdy1")).toBeTruthy();
});

it("生成中の問題の確認ダイアログは、生成を止めて削除することを伝える", async () => {
  items = [item("gen1", "generating")];
  await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "生成を止めて削除" }));
  const dialog = within(screen.getByRole("alertdialog"));
  expect(dialog.getByText("生成を止めて削除しますか？")).toBeTruthy();
});

it("削除に失敗したら、ダイアログにエラーを出す", async () => {
  items = [item("rdy1", "ready")];
  deleteError = {
    code: "invalid_state",
    message: "学習記録を作っています。",
    detail: null,
  };
  await renderScreen();
  fireEvent.click(
    row("問題 rdy1").getByRole("button", { name: "問題 rdy1 を削除" }),
  );
  fireEvent.click(
    within(screen.getByRole("alertdialog")).getByRole("button", {
      name: "削除",
    }),
  );
  expect(await screen.findByText("学習記録を作っています。")).toBeTruthy();
});

it("「再生成」で、失敗した問題の settings のまま request_generation が呼ばれる", async () => {
  items = [item("fail1", "failed")];
  await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "再生成" }));
  await waitFor(() => expect(requests).toEqual([SETTINGS]));
});

function environmentWith(
  cargo: "found" | "not_found" | "version_too_old",
  claude: "found" | "not_found",
) {
  return {
    cargo: {
      status: cargo,
      rustc_version: "1.90.0",
      required_rustc_version: "1.100.0",
    },
    claude: { status: claude, path: null, version: null },
    clang: { status: "found" },
    crates: { status: "ready" },
  };
}

it("cargo が見つからないときは、「再生成」が無効になり、rustup の導入手順を案内する", async () => {
  environment = environmentWith("not_found", "found");
  items = [item("fail1", "failed")];
  await renderScreen();
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "再生成" })
        .disabled,
    ).toBe(true),
  );
  expect(
    screen.getByText("Rust ツールチェーンが見つかりません。"),
  ).toBeTruthy();
  expect(
    screen.getByRole("button", { name: "rustup の導入手順" }),
  ).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "再生成" }));
  expect(requests).toEqual([]);
});

it("claude が見つからないときは、「再生成」が無効になり、案内が出る", async () => {
  environment = environmentWith("found", "not_found");
  items = [item("fail1", "failed")];
  await renderScreen();
  await waitFor(() =>
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "再生成" })
        .disabled,
    ).toBe(true),
  );
  expect(screen.getByText("Claude Code が見つかりません。")).toBeTruthy();
});

it("失敗した問題が無ければ、ツールが見つからなくても案内を出さない", async () => {
  environment = environmentWith("not_found", "not_found");
  items = [item("rdy1", "ready")];
  await renderScreen();
  await screen.findByText("問題 rdy1");
  expect(screen.queryByRole("alert")).toBeNull();
});

it("rustc が古いだけのときは、「再生成」を無効にしない", async () => {
  environment = environmentWith("version_too_old", "found");
  items = [item("fail1", "failed")];
  await renderScreen();
  fireEvent.click(screen.getByRole("button", { name: "再生成" }));
  await waitFor(() => expect(requests).toEqual([SETTINGS]));
  expect(
    screen.queryByText("Rust ツールチェーンが見つかりません。"),
  ).toBeNull();
});

it("job_updated を受けると、生成中の問題が未着手に変わる", async () => {
  items = [item("gen1", "generating", { title: "新しい問題" })];
  await renderScreen();
  expect(row("新しい問題").getByText("生成中")).toBeTruthy();
  const before = listCalls;
  items = [item("gen1", "ready", { title: "新しい問題" })];
  await act(async () => {
    await emit("job_updated", {
      job: {
        job_id: "j1",
        type: "generate",
        session_id: null,
        record_id: null,
        generation_id: "gen1",
        status: "done",
        attempts: 0,
        next_attempt_at: null,
        last_error: null,
        created_at: "2026-12-13T10:00:00+09:00",
        updated_at: "2026-12-13T10:05:00+09:00",
        target_title: "新しい問題",
      },
    });
  });
  await waitFor(() =>
    expect(row("新しい問題").getByText("未着手")).toBeTruthy(),
  );
  expect(listCalls).toBeGreaterThan(before);
  expect(screen.queryByText("生成中")).toBeNull();
});
