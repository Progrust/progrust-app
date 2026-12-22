// 教材チェックツール（documents/spec/content-guidelines/check-tool.md）で、いまのリポジトリの教材を検査するテスト。
// 準備中でないレッスンがあると、描画の検査で動画を描画するので、時間がかかる。
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const main = fileURLToPath(new URL("./main.ts", import.meta.url));

describe("npm run content:check のコマンド", () => {
  it("いまのリポジトリの教材は、エラー 0 件で終わる", () => {
    const result = spawnSync("node", [main], { encoding: "utf8" });
    expect(result.status, result.stdout + result.stderr).toBe(0);
    expect(result.stdout).toContain("エラー 0 件");
  }, 600_000);
});
