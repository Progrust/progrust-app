import { emit } from "@tauri-apps/api/event";
import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "../App";
import type { GeneratedItem } from "../commands/generation";
import type { Job } from "../commands/jobs";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import type { Route } from "../router";
import { JobsProvider } from "./JobsProvider";

// jsdom では Monaco を読み込めないので、演習画面のエディタを置き換える。
vi.mock("../editor", () => ({
  CodeEditor: () => null,
  KeyMod: { CtrlCmd: 2048, Shift: 1024 },
  KeyCode: { Enter: 3, KeyT: 50, Period: 89 },
}));

function job(overrides: Partial<Job>): Job {
  return {
    job_id: "job-1",
    type: "record",
    session_id: "s1",
    record_id: null,
    generation_id: null,
    status: "pending",
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
    created_at: "2026-12-13T10:00:00+09:00",
    updated_at: "2026-12-13T10:00:00+09:00",
    target_title: "所有権のムーブ",
    ...overrides,
  };
}

// 生成問題 generationId の一覧の 1 件。
function generated(
  generationId: string,
  patch: Partial<GeneratedItem["meta"]>,
): GeneratedItem {
  return {
    meta: {
      schema_version: 1,
      generation_id: generationId,
      status: "ready",
      settings: {
        focus_weak: false,
        elements: ["a.one"],
        difficulty: 2,
        message: "",
      },
      created_at: "2026-12-13T10:00:00+09:00",
      ready_at: "2026-12-13T10:05:00+09:00",
      title: "在庫リストの集計",
      summary: "概要",
      error: null,
      completion_count: 0,
      last_completed_at: null,
      last_passed_session_id: null,
      ...patch,
    },
    primary_elements: null,
    secondary_elements: null,
    recording: false,
  };
}

// generate のジョブ。
function generateJob(overrides: Partial<Job>): Job {
  return job({
    job_id: "gen-job-1",
    type: "generate",
    session_id: null,
    generation_id: "20261213T100000",
    target_title: null,
    ...overrides,
  });
}

let initialJobs: Job[] = [];
let generatedItems: GeneratedItem[] = [];
let generatedError = false;

beforeEach(() => {
  initialJobs = [];
  generatedItems = [];
  generatedError = false;
  mockIPC(
    (command) => {
      if (command === "list_jobs") {
        return { jobs: initialJobs };
      }
      if (command === "list_generated") {
        if (generatedError) {
          return Promise.reject(new Error("読めない"));
        }
        return { items: generatedItems };
      }
      if (command === "get_app_version") {
        return { version: "0.1.0" };
      }
      if (command === "list_chapters") {
        return { chapters: [] };
      }
      if (command === "get_progress") {
        return { lessons: {}, recommended_lesson_id: null };
      }
      if (command === "get_dashboard") {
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
      }
      if (command === "get_settings") {
        return {
          schema_version: 2,
          theme: "system",
          editor_font_size: 14,
          video: {
            volume: 1,
            muted: false,
            playback_rate: 1,
            captions: false,
          },
          models: { chat: "sonnet", background: "opus" },
          tool_paths: { cargo: null, claude: null, clang: null },
          first_launch_completed: true,
        };
      }
      return undefined;
    },
    { shouldMockEvents: true },
  );
});

afterEach(() => {
  clearMocks();
});

async function send(next: Job) {
  await act(async () => {
    await emit("job_updated", { job: next });
  });
}

async function renderApp() {
  render(<App />);
  await screen.findByRole("banner");
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function jobsButton() {
  return screen.queryByRole("button", { name: /実行中・待機中のジョブ/ });
}

it("ジョブが無いときは、ジョブ数を出さない", async () => {
  await renderApp();
  expect(jobsButton()).toBeNull();
});

it("running と pending のジョブだけを数え、done と failed は数えない", async () => {
  initialJobs = [
    job({ job_id: "a", status: "running" }),
    job({ job_id: "b", status: "pending" }),
    job({ job_id: "c", status: "done" }),
    job({ job_id: "d", status: "failed" }),
  ];
  await renderApp();
  expect(jobsButton()).toHaveTextContent("2");
  // 読み込む前から failed のジョブは、トーストに出さない。
  expect(screen.queryByRole("alert")).toBeNull();
});

it("job_updated で、数が増え、ジョブが終わると消える", async () => {
  await renderApp();
  await send(job({ status: "running" }));
  expect(jobsButton()).toHaveTextContent("1");
  await send(job({ status: "done" }));
  expect(jobsButton()).toBeNull();
  // 成功は通知しない。
  expect(screen.queryByRole("alert")).toBeNull();
  expect(screen.queryByRole("status")).toBeNull();
});

it("ポップオーバーに、種類の名前・対象・状態を出す", async () => {
  initialJobs = [
    job({ job_id: "a", type: "record", status: "running" }),
    job({
      job_id: "b",
      type: "analysis",
      status: "pending",
      session_id: null,
      record_id: "r1",
      target_title: "借用の基本",
    }),
    job({
      job_id: "c",
      type: "generate",
      status: "pending",
      session_id: null,
      generation_id: "g1",
      target_title: null,
    }),
    job({
      job_id: "d",
      type: "rebuild",
      status: "pending",
      session_id: null,
      target_title: null,
    }),
  ];
  await renderApp();
  fireEvent.click(jobsButton()!);
  const popover = within(screen.getByRole("dialog", { name: "ジョブ" }));
  expect(popover.getByText("学習記録の作成")).toBeInTheDocument();
  expect(popover.getByText("所有権のムーブ")).toBeInTheDocument();
  expect(popover.getByText("実行中")).toBeInTheDocument();
  expect(popover.getByText("分析の更新")).toBeInTheDocument();
  expect(popover.getByText("借用の基本")).toBeInTheDocument();
  expect(popover.getByText("問題の生成")).toBeInTheDocument();
  expect(popover.getByText("分析の再構築")).toBeInTheDocument();
  expect(popover.getAllByText("待機中")).toHaveLength(3);
  expect(jobsButton()).toHaveAttribute("aria-expanded", "true");
  fireEvent.click(jobsButton()!);
  expect(screen.queryByRole("dialog", { name: "ジョブ" })).toBeNull();
});

it("ポップオーバーの設定画面のリンクで、設定画面に移る", async () => {
  initialJobs = [job({ status: "running" })];
  await renderApp();
  fireEvent.click(jobsButton()!);
  fireEvent.click(screen.getByRole("link", { name: "設定画面" }));
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
    "設定",
  );
  expect(screen.queryByRole("dialog", { name: "ジョブ" })).toBeNull();
});

it("ジョブが failed になるとトーストが出て、閉じると消える", async () => {
  initialJobs = [job({ status: "running" })];
  await renderApp();
  await send(
    job({
      status: "failed",
      attempts: 3,
      last_error: { category: "rate_limited", detail: null },
    }),
  );
  const toast = within(screen.getByRole("alert"));
  expect(toast.getByText("学習記録の作成に失敗しました")).toBeInTheDocument();
  expect(
    toast.getByText(
      "所有権のムーブ：Claude の利用上限に達しました。時間をおいて再試行してください",
    ),
  ).toBeInTheDocument();
  // failed はヘッダーの数に入らない。
  expect(jobsButton()).toBeNull();
  fireEvent.click(toast.getByRole("button", { name: "閉じる" }));
  expect(screen.queryByRole("alert")).toBeNull();
});

it("トーストの「設定を開く」で、設定画面に移る", async () => {
  await renderApp();
  await send(
    job({
      type: "analysis",
      status: "failed",
      last_error: { category: "other", detail: "boom" },
    }),
  );
  const toast = within(screen.getByRole("alert"));
  expect(toast.getByText("分析の更新に失敗しました")).toBeInTheDocument();
  expect(
    toast.getByText("所有権のムーブ：AI の呼び出しに失敗しました"),
  ).toBeInTheDocument();
  fireEvent.click(toast.getByRole("button", { name: "設定を開く" }));
  expect(await screen.findByRole("heading", { level: 1 })).toHaveTextContent(
    "設定",
  );
  expect(screen.queryByRole("alert")).toBeNull();
});

it("出力不正の失敗は、AI の出力が形式に合わなかったことを知らせる。対象が無いときは分類の文だけ", async () => {
  await renderApp();
  await send(
    job({
      type: "rebuild",
      target_title: null,
      status: "failed",
      last_error: { category: "invalid_output", detail: "x" },
    }),
  );
  const toast = within(screen.getByRole("alert"));
  expect(toast.getByText("分析の再構築に失敗しました")).toBeInTheDocument();
  expect(
    toast.getByText("AI の出力が形式に合いませんでした"),
  ).toBeInTheDocument();
});

it("同じジョブの failed の更新が続いても、トーストは 1 つだけ。再実行して再び失敗すると、また出す", async () => {
  await renderApp();
  const failed = job({
    status: "failed",
    last_error: { category: "timeout", detail: null },
  });
  await send(failed);
  await send({ ...failed, updated_at: "2026-12-13T10:01:00+09:00" });
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  await send(
    job({ status: "pending", updated_at: "2026-12-13T10:02:00+09:00" }),
  );
  await send({ ...failed, updated_at: "2026-12-13T10:03:00+09:00" });
  expect(screen.getAllByRole("alert")).toHaveLength(2);
});

// ---- 問題生成の完了・失敗 ----

// トーストが出るのを待つ（generate のジョブのトーストは、list_generated を読んでから出る）。
async function findToast(role: "status" | "alert") {
  return within(await screen.findByRole(role));
}

it("generate のジョブが done になると、ホーム以外の画面でも、タイトルと難易度を書いた完了のトーストが出る", async () => {
  generatedItems = [generated("20261213T100000", {})];
  await renderApp();
  fireEvent.click(screen.getByRole("link", { name: "レッスン" }));
  await send(generateJob({ status: "running" }));
  await send(generateJob({ status: "done", target_title: "在庫リストの集計" }));
  const toast = await findToast("status");
  expect(toast.getByText("問題を生成しました")).toBeInTheDocument();
  expect(
    toast.getByText(
      "「在庫リストの集計」（難易度 2）が生成問題一覧に増えました。",
    ),
  ).toBeInTheDocument();
  expect(toast.getByRole("button", { name: "開く" })).toBeInTheDocument();
  // 同じ done の更新が続いても、トーストは 1 つだけ。
  await send(
    generateJob({
      status: "done",
      target_title: "在庫リストの集計",
      updated_at: "2026-12-13T10:01:00+09:00",
    }),
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.getAllByRole("status")).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
});

it("生成問題一覧を読めなくても、完了のトーストはジョブの対象の名前で出る", async () => {
  generatedError = true;
  await renderApp();
  await send(generateJob({ status: "done", target_title: "在庫リストの集計" }));
  const toast = await findToast("status");
  expect(
    toast.getByText("「在庫リストの集計」が生成問題一覧に増えました。"),
  ).toBeInTheDocument();
});

it("generate のジョブが failed になると、問題生成の失敗のトーストが 1 つだけ出て、ジョブの失敗のトーストは出ない", async () => {
  generatedItems = [
    generated("20261213T100000", {
      status: "failed",
      title: null,
      summary: null,
      ready_at: null,
      error: "生成した問題が検証に通りませんでした",
    }),
  ];
  await renderApp();
  fireEvent.click(screen.getByRole("link", { name: "設定" }));
  await send(generateJob({ status: "running" }));
  await send(
    generateJob({
      status: "failed",
      attempts: 4,
      last_error: { category: "invalid_output", detail: null },
    }),
  );
  const toast = await findToast("alert");
  expect(toast.getByText("問題を生成できませんでした")).toBeInTheDocument();
  expect(
    toast.getByText("生成した問題が検証に通りませんでした"),
  ).toBeInTheDocument();
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  expect(screen.getAllByRole("alert")).toHaveLength(1);
  expect(screen.queryByText("問題の生成に失敗しました")).toBeNull();
  expect(screen.queryByRole("button", { name: "設定を開く" })).toBeNull();
  // 「一覧を開く」で、生成問題一覧に移る。
  fireEvent.click(toast.getByRole("button", { name: "一覧を開く" }));
  expect(
    await screen.findByRole("heading", { name: "生成問題" }),
  ).toBeInTheDocument();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("生成問題が一覧に無いときは、失敗のトーストの本文をジョブの失敗の分類の文にする", async () => {
  await renderApp();
  await send(
    generateJob({
      status: "failed",
      last_error: { category: "rate_limited", detail: null },
    }),
  );
  const toast = await findToast("alert");
  expect(toast.getByText("問題を生成できませんでした")).toBeInTheDocument();
  expect(
    toast.getByText(
      "Claude の利用上限に達しました。時間をおいて再試行してください",
    ),
  ).toBeInTheDocument();
});

it("読み込む前から done・failed の generate のジョブは、トーストに出さない", async () => {
  initialJobs = [
    generateJob({ job_id: "a", status: "done" }),
    generateJob({
      job_id: "b",
      status: "failed",
      last_error: { category: "timeout", detail: null },
    }),
  ];
  await renderApp();
  expect(screen.queryByRole("status")).toBeNull();
  expect(screen.queryByRole("alert")).toBeNull();
});

it("完了のトーストの「開く」で、生成問題の演習画面を gen-{generation_id} で開く", async () => {
  generatedItems = [generated("20261213T100000", {})];
  const navigate = vi.fn<(route: Route) => void>();
  render(
    <NavigationContext value={{ route: { name: "home" }, navigate }}>
      <ToastProvider>
        <JobsProvider>{null}</JobsProvider>
      </ToastProvider>
    </NavigationContext>,
  );
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  await send(generateJob({ status: "done", target_title: "在庫リストの集計" }));
  const toast = await findToast("status");
  fireEvent.click(toast.getByRole("button", { name: "開く" }));
  expect(navigate).toHaveBeenCalledWith({
    name: "exercise",
    lessonId: "gen-20261213T100000",
  });
  expect(screen.queryByRole("status")).toBeNull();
});
