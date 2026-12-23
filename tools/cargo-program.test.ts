// バックエンドのクレートのプログラムをビルドして起動できるようにする部品（tools/cargo-program.ts、ADR 0372）を確かめる。
// 実物の cargo は使わず、決まった出力を返す偽の cargo（sh のスクリプト）を使う。
import { spawnSync } from "node:child_process";
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  buildArgs,
  buildCargoProgram,
  copyExecutable,
  executableOf,
} from "./cargo-program.ts";

const BIN = "progrust-judge";

let root = "";
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "progrust-cargo-program-"));
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function script(path: string, lines: string[]): string {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, ["#!/bin/sh", ...lines, ""].join("\n"));
  chmodSync(path, 0o755);
  return path;
}

function artifact(name: string, executable: string | null): string {
  return JSON.stringify({
    reason: "compiler-artifact",
    target: { name },
    executable,
  });
}

// cargo build の出力先の実行ファイル（"built" と引数を出力する）と、それを JSON で知らせる偽の cargo。
function fakeBuild(): { shared: string; cargo: string } {
  const shared = script(join(root, "target/debug", BIN), ['echo "built $1"']);
  const cargo = script(join(root, "cargo"), [
    `echo '${artifact(BIN, shared)}'`,
  ]);
  return { shared, cargo };
}

describe("cargo に渡す引数", () => {
  it("cargo run でなく cargo build で、content-check の feature を付けてビルドする", () => {
    expect(buildArgs(BIN, "/repo")).toEqual([
      "build",
      "--manifest-path",
      "/repo/src-tauri/Cargo.toml",
      "--locked",
      "--quiet",
      "--features",
      "content-check",
      "--bin",
      BIN,
      "--message-format=json-render-diagnostics",
    ]);
  });
});

describe("cargo build の出力から実行ファイルを得る", () => {
  it("名前の合うプログラムの実行ファイルを返す", () => {
    const stdout = [
      artifact("progrust_lib", null),
      artifact("progrust-run", "/t/progrust-run"),
      artifact(BIN, "/t/progrust-judge"),
      JSON.stringify({ reason: "build-finished", success: true }),
    ].join("\n");
    expect(executableOf(stdout, BIN)).toBe("/t/progrust-judge");
  });

  it("無いときは null を返す", () => {
    expect(executableOf(artifact("progrust_lib", null), BIN)).toBeNull();
    expect(executableOf("", BIN)).toBeNull();
  });
});

describe("ビルドして写す", () => {
  it("ビルドの出力先でなく、写したものを起動するので、出力先が消えても動く", () => {
    const { shared, cargo } = fakeBuild();
    const built = buildCargoProgram(BIN, root, cargo);
    if (!built.ok) throw new Error(built.message);
    expect(built.program.path).not.toBe(shared);
    rmSync(shared);
    const run = spawnSync(built.program.path, ["x"], { encoding: "utf8" });
    expect(run.stdout).toBe("built x\n");
    built.program.remove();
    expect(existsSync(dirname(built.program.path))).toBe(false);
  });

  it("ビルドするたびに、別の場所に写す", () => {
    const { cargo } = fakeBuild();
    const first = buildCargoProgram(BIN, root, cargo);
    const second = buildCargoProgram(BIN, root, cargo);
    if (!first.ok || !second.ok) throw new Error("ビルドできない");
    expect(first.program.path).not.toBe(second.program.path);
    first.program.remove();
    expect(existsSync(second.program.path)).toBe(true);
    second.program.remove();
  });

  it("ビルドに失敗したら、cargo の終了コードと標準エラー出力を返す", () => {
    const cargo = script(join(root, "cargo"), [
      "echo 'error: broken' >&2",
      "exit 101",
    ]);
    expect(buildCargoProgram(BIN, root, cargo)).toEqual({
      ok: false,
      status: 101,
      message: "error: broken",
    });
  });

  it("cargo が無いときと、出力に実行ファイルが無いときは、失敗を返す", () => {
    expect(buildCargoProgram(BIN, root, join(root, "none"))).toEqual({
      ok: false,
      status: null,
      message: expect.stringContaining("cargo を起動できない"),
    });
    const cargo = script(join(root, "cargo"), ["exit 0"]);
    expect(buildCargoProgram(BIN, root, cargo)).toEqual({
      ok: false,
      status: null,
      message: expect.stringContaining("実行ファイルが無い"),
    });
  });
});

describe("実行ファイルを写す", () => {
  it("ほかの cargo が置き直している間（ファイルが無い間）は、待って写し直す", () => {
    const from = join(root, "from");
    const to = join(root, "to");
    let waits = 0;
    copyExecutable(from, to, () => {
      waits++;
      if (waits === 3) writeFileSync(from, "x");
    });
    expect(waits).toBe(3);
    expect(readFileSync(to, "utf8")).toBe("x");
  });

  it("無いままなら、あきらめてエラーにする", () => {
    let waits = 0;
    expect(() =>
      copyExecutable(join(root, "none"), join(root, "to"), () => waits++),
    ).toThrow("ENOENT");
    expect(waits).toBeGreaterThan(0);
  });
});
