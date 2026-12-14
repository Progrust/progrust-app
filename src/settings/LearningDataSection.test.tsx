import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, expect, it } from "vitest";
import type { Job } from "../commands/jobs";
import type { UnreadableRecord } from "../commands/learningRecord";
import type { Settings } from "../commands/settings";
import { resetTheme } from "../theme";
import { renderSettings } from "./renderSettings";

const SETTINGS: Settings = {
  schema_version: 2,
  theme: "system",
  editor_font_size: 14,
  video: { volume: 1, muted: false, playback_rate: 1, captions: false },
  models: { chat: "sonnet", background: "opus" },
  tool_paths: { cargo: null, claude: null, clang: null },
  first_launch_completed: true,
};

function job(overrides: Partial<Job>): Job {
  return {
    job_id: "job-1",
    type: "record",
    session_id: "s1",
    record_id: null,
    generation_id: null,
    status: "failed",
    attempts: 3,
    next_attempt_at: null,
    last_error: { category: "rate_limited", detail: null },
    created_at: "2026-12-13T10:00:00+09:00",
    updated_at: "2026-12-13T10:00:00+09:00",
    target_title: "所有権のムーブ",
    ...overrides,
  };
}

let jobs: Job[];
let unreadable: UnreadableRecord[];
// 呼ばれたコマンドと、その引数。
let calls: { command: string; args: unknown }[];
let openError: unknown;

beforeEach(() => {
  resetTheme();
  jobs = [];
  unreadable = [];
  calls = [];
  openError = null;
  mockIPC(
    (command, args) => {
      switch (command) {
        case "get_settings":
          return SETTINGS;
        case "get_app_version":
          return { version: "0.1.0" };
        case "list_jobs":
          return { jobs };
        case "list_unreadable_records":
          return { records: unreadable };
        case "open_in_os":
          calls.push({ command, args });
          if (openError !== null) {
            return Promise.reject(openError);
          }
          return null;
        case "rebuild_analysis":
          calls.push({ command, args });
          return { job_id: "rebuild-1" };
        case "reset_analysis":
        case "reset_all":
          calls.push({ command, args });
          jobs = [];
          unreadable = [];
          return null;
        case "retry_job": {
          calls.push({ command, args });
          const id = (args as { job_id: string }).job_id;
          jobs = jobs.filter((item) => item.job_id !== id);
          return job({ job_id: id, status: "pending", attempts: 0 });
        }
        default:
          return undefined;
      }
    },
    { shouldMockEvents: true },
  );
});

afterEach(() => {
  clearMocks();
  resetTheme();
});

async function dataSection() {
  const heading = await screen.findByRole("heading", { name: "学習データ" });
  const section = heading.closest("section");
  if (section === null) {
    throw new Error("学習データの区分が無い");
  }
  return within(section);
}

it("「分析のみリセット」は、確認ダイアログを表示してから reset_analysis を呼ぶ", async () => {
  renderSettings();
  const section = await dataSection();
  fireEvent.click(section.getByRole("button", { name: "分析をリセット" }));
  expect(calls).toEqual([]);
  const dialog = screen.getByRole("alertdialog");
  fireEvent.click(
    within(dialog).getByRole("button", { name: "分析をリセット" }),
  );
  await waitFor(() => {
    expect(calls.map((call) => call.command)).toEqual(["reset_analysis"]);
  });
  await waitFor(() => {
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});

it("確認ダイアログのキャンセルでは、リセットしない", async () => {
  renderSettings();
  const section = await dataSection();
  fireEvent.click(section.getByRole("button", { name: "すべてリセット" }));
  fireEvent.click(screen.getByRole("button", { name: "キャンセル" }));
  expect(screen.queryByRole("alertdialog")).toBeNull();
  expect(calls).toEqual([]);
});

it("「学習履歴をすべてリセット」は、「リセット」と入力するまで実行できず、実行の後にジョブの一覧を読み直す", async () => {
  jobs = [job({ status: "running" })];
  renderSettings();
  const section = await dataSection();
  fireEvent.click(section.getByRole("button", { name: "すべてリセット" }));
  const dialog = within(screen.getByRole("alertdialog"));
  const confirm = dialog.getByRole("button", { name: "すべてリセット" });
  expect(confirm).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), {
    target: { value: "リセッ" },
  });
  expect(confirm).toBeDisabled();
  fireEvent.change(dialog.getByRole("textbox"), {
    target: { value: "リセット" },
  });
  expect(confirm).toBeEnabled();
  fireEvent.click(confirm);
  await waitFor(() => {
    expect(calls.map((call) => call.command)).toEqual(["reset_all"]);
  });
  await waitFor(() => {
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
  // jobs.json が空になったあとの list_jobs で、一覧が空になる（job_updated は来ない）。
  await waitFor(() => {
    expect(
      section
        .getByRole("heading", { name: "失敗したジョブ" })
        .closest(".pg-settings-row"),
    ).toHaveTextContent("0 件");
  });
});

it("失敗したジョブの再実行ボタンで retry_job が呼ばれ、ジョブが一覧から消える", async () => {
  jobs = [
    job({ job_id: "job-1" }),
    job({
      job_id: "job-2",
      type: "analysis",
      target_title: "学習記録 1 件",
      last_error: { category: "invalid_output", detail: "形式が違う" },
    }),
    job({ job_id: "job-3", status: "done", last_error: null }),
  ];
  renderSettings();
  await dataSection();
  const list = await screen.findByRole("list", { name: "失敗したジョブ" });
  const items = within(list).getAllByRole("listitem");
  expect(items).toHaveLength(2);
  expect(items[0]).toHaveTextContent("学習記録の作成 ・ 所有権のムーブ");
  expect(items[0]).toHaveTextContent(
    "利用上限：Claude の利用上限に達しました。時間をおいて再試行してください",
  );
  expect(items[1]).toHaveTextContent(
    "出力不正：AI の出力が形式に合いませんでした",
  );
  fireEvent.click(within(items[0]).getByRole("button", { name: /再実行/ }));
  await waitFor(() => {
    expect(calls).toEqual([
      { command: "retry_job", args: { job_id: "job-1" } },
    ]);
  });
  await waitFor(() => {
    expect(
      within(screen.getByRole("list", { name: "失敗したジョブ" })).getAllByRole(
        "listitem",
      ),
    ).toHaveLength(1);
  });
});

it("失敗したジョブに、generate のジョブを出さず、件数にも数えない", async () => {
  jobs = [
    job({ job_id: "job-1" }),
    job({
      job_id: "gen-1",
      type: "generate",
      session_id: null,
      generation_id: "20261213T100000",
      target_title: null,
      last_error: { category: "invalid_output", detail: null },
    }),
  ];
  renderSettings();
  const section = await dataSection();
  const list = await screen.findByRole("list", { name: "失敗したジョブ" });
  const items = within(list).getAllByRole("listitem");
  expect(items).toHaveLength(1);
  expect(items[0]).toHaveTextContent("学習記録の作成 ・ 所有権のムーブ");
  expect(list).not.toHaveTextContent("問題の生成");
  expect(
    section
      .getByRole("heading", { name: "失敗したジョブ" })
      .closest(".pg-settings-row"),
  ).toHaveTextContent("1 件");
});

it("「その他」の失敗の詳細は、折りたたんで表示する", async () => {
  jobs = [
    job({ last_error: { category: "other", detail: "boom: something broke" } }),
  ];
  renderSettings();
  const list = await screen.findByRole("list", { name: "失敗したジョブ" });
  expect(list).toHaveTextContent("AI の呼び出しに失敗しました");
  const details = list.querySelector("details");
  expect(details).not.toBeNull();
  expect(details).not.toHaveAttribute("open");
  expect(details).toHaveTextContent("boom: something broke");
});

it("読み込めない学習記録の行のボタンで、そのファイル名で open_in_os が呼ばれる", async () => {
  unreadable = [
    {
      file_name: "2026-10-20_ch03-04_01.md",
      reason: "12 行目：書き方が正しくありません。",
    },
  ];
  renderSettings();
  const list = await screen.findByRole("list", {
    name: "読み込めない学習記録",
  });
  expect(list).toHaveTextContent("records/2026-10-20_ch03-04_01.md");
  expect(list).toHaveTextContent("12 行目：書き方が正しくありません。");
  fireEvent.click(within(list).getByRole("button", { name: /エディタで開く/ }));
  await waitFor(() => {
    expect(calls).toEqual([
      {
        command: "open_in_os",
        args: { target: "record", file_name: "2026-10-20_ch03-04_01.md" },
      },
    ]);
  });
});

it("学習記録と分析ファイルを、records・analysis で開く", async () => {
  renderSettings();
  const section = await dataSection();
  fireEvent.click(
    section.getByRole("button", { name: "学習記録をエディタで開く" }),
  );
  fireEvent.click(
    section.getByRole("button", { name: "分析ファイルをエディタで開く" }),
  );
  await waitFor(() => {
    expect(calls.map((call) => call.args)).toEqual([
      { target: "records", file_name: null },
      { target: "analysis", file_name: null },
    ]);
  });
});

it("開く対象が無いとき（not_found）は、そのことを表示する", async () => {
  openError = { code: "not_found", message: "無い", detail: null };
  renderSettings();
  const section = await dataSection();
  fireEvent.click(
    section.getByRole("button", { name: "分析ファイルをエディタで開く" }),
  );
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "分析ファイルがまだありません。",
  );
});

it("「分析を再構築」で rebuild_analysis を呼び、ジョブを登録したことを表示する", async () => {
  renderSettings();
  const section = await dataSection();
  fireEvent.click(section.getByRole("button", { name: "再構築" }));
  expect(await screen.findByRole("status")).toHaveTextContent(
    "分析の再構築のジョブを登録しました",
  );
  expect(calls.map((call) => call.command)).toEqual(["rebuild_analysis"]);
});
