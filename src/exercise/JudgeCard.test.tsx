import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import type { CaseResult } from "../commands/run";
import { JudgeCard } from "./JudgeCard";
import type { JudgeCardState } from "./judgeResult";

afterEach(cleanup);

function card(cases: CaseResult[]): JudgeCardState {
  return {
    result: {
      status: "wrong",
      passed: cases.filter((item) => item.status === "pass").length,
      total: cases.length,
      cases,
    },
    submittedAt: new Date(2026, 10, 24, 14, 32),
    seq: 1,
  };
}

function open(state: JudgeCardState) {
  render(<JudgeCard card={state} />);
  fireEvent.click(screen.getByRole("button", { name: /詳細を見る/ }));
}

describe("判定結果のカード（C のメモリの誤り）", () => {
  it("一覧に誤りの種類の名前と行を添え、詳細に見出しと検査の報告を出す", () => {
    open(
      card([
        { name: "基本", status: "pass", detail: null },
        {
          name: "解放後",
          status: "memory_error",
          detail: {
            kind: "use_after_free",
            location: "main.c:10",
            report: "ERROR: AddressSanitizer: heap-use-after-free",
          },
        },
      ]),
    );
    const list = screen.getByRole("list", { name: "テストケース" });
    expect(list.textContent).toContain("解放後 — 解放後の使用（main.c:10）");
    expect(
      screen.getByText("解放後の使用（main.c:10）", { selector: "p" }),
    ).toBeTruthy();
    expect(screen.getByText("検査の報告")).toBeTruthy();
    expect(
      screen.getByText("ERROR: AddressSanitizer: heap-use-after-free"),
    ).toBeTruthy();
    expect(screen.queryByText("入力")).toBeNull();
    expect(screen.queryByText("期待する出力")).toBeNull();
    expect(screen.queryByText("実際の出力")).toBeNull();
  });

  it("location が null のときは名前だけ、leak では報告の文を出す", () => {
    const report = "解放されていない領域が 2 件あります（合計 48 バイト）。";
    open(
      card([
        {
          name: "リーク",
          status: "memory_error",
          detail: { kind: "leak", location: null, report },
        },
      ]),
    );
    const list = screen.getByRole("list", { name: "テストケース" });
    expect(list.textContent).toBe("リーク — メモリリーク");
    expect(screen.getByText("メモリリーク", { selector: "p" })).toBeTruthy();
    expect(screen.getByText(report)).toBeTruthy();
  });

  it("知らない kind は「そのほかのメモリの誤り」にする", () => {
    open(
      card([
        {
          name: "謎",
          status: "memory_error",
          detail: { kind: "unknown_kind", location: "main.c:3", report: "r" },
        },
      ]),
    );
    expect(
      screen.getByText("そのほかのメモリの誤り（main.c:3）", { selector: "p" }),
    ).toBeTruthy();
  });

  it("最初に失敗したものが memory_error でないときは、一覧だけに名前を添える", () => {
    open(
      card([
        {
          name: "出力違い",
          status: "fail",
          detail: { input: "1", expected: "2", actual: "3" },
        },
        {
          name: "二重",
          status: "memory_error",
          detail: { kind: "double_free", location: "main.c:7", report: "r" },
        },
      ]),
    );
    const list = screen.getByRole("list", { name: "テストケース" });
    expect(list.textContent).toContain("二重 — 二重解放（main.c:7）");
    expect(screen.getByText("期待する出力")).toBeTruthy();
    expect(screen.queryByText("検査の報告")).toBeNull();
  });
});
