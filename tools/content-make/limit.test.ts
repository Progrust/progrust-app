// 利用の制限で止まった呼び出しを、いつやり直すか（limit.ts）のテスト。
import { describe, expect, it } from "vitest";
import { isFiveHourLimit, retryTime } from "./limit.ts";

const at = (text: string) => Date.parse(text);

describe("isFiveHourLimit", () => {
  it("5 時間の制限の文だけを見分ける", () => {
    expect(
      isFiveHourLimit(
        "You've hit your 5-hour limit · resets 12:10am (Asia/Tokyo)",
      ),
    ).toBe(true);
    expect(isFiveHourLimit("You've hit your weekly limit · resets 2am")).toBe(
      false,
    );
    expect(isFiveHourLimit("You've hit your monthly spend limit")).toBe(false);
    expect(isFiveHourLimit("5-hour limit の説明を書きました")).toBe(false);
  });
});

describe("retryTime", () => {
  it.each([
    // 実際に止まったときの記録（2026-12-21 23:26 に止まり、resetsAt は 12-22 00:10）。
    [
      "resets 12:10am (Asia/Tokyo)",
      "2026-12-21T23:26:52+09:00",
      "2026-12-22T00:11:00+09:00",
    ],
    [
      "resets 2am (Asia/Tokyo)",
      "2026-11-20T01:18:05+09:00",
      "2026-11-20T02:01:00+09:00",
    ],
    [
      "resets 12pm (Asia/Tokyo)",
      "2026-12-21T09:00:00+09:00",
      "2026-12-21T12:01:00+09:00",
    ],
    [
      "resets 3:30pm (America/New_York)",
      "2026-12-21T18:00:00Z",
      "2026-12-21T20:31:00Z",
    ],
  ])("%s", (text, now, expected) => {
    expect(retryTime(`You've hit your 5-hour limit · ${text}`, at(now))).toBe(
      at(expected),
    );
  });

  it("解除の時刻を過ぎてもまだ制限中のときと、時刻が読めないときは、5 分後にやり直す", () => {
    const now = at("2026-12-22T00:11:00+09:00");
    for (const text of [
      "resets 12:10am (Asia/Tokyo)",
      "",
      "resets 2am (Nowhere/Nothing)",
    ]) {
      expect(retryTime(`You've hit your 5-hour limit · ${text}`, now)).toBe(
        now + 5 * 60_000,
      );
    }
  });
});
