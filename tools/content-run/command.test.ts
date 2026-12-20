// `npm run content:run` が起動するコマンド（documents/spec/content-guidelines/run-tool.md）を確かめる。
import { describe, expect, it } from "vitest";
import { cargoArgs, RUN_BIN } from "./command.ts";

describe("cargo に渡す引数", () => {
  it("content-check の feature を付けて、教材のコードを動かすプログラムを cargo run で起動する", () => {
    expect(
      cargoArgs(["--lang", "c", "--file", "/abs/main.c"], "/repo", "/repo"),
    ).toEqual([
      "run",
      "--manifest-path",
      "/repo/src-tauri/Cargo.toml",
      "--locked",
      "--quiet",
      "--features",
      "content-check",
      "--bin",
      RUN_BIN,
      "--",
      "--lang",
      "c",
      "--file",
      "/abs/main.c",
    ]);
    expect(RUN_BIN).toBe("progrust-run");
  });

  it("パスの引数は、コマンドを実行したディレクトリからの絶対パスにする", () => {
    const args = cargoArgs(
      [
        "--lang",
        "rust",
        "--file",
        "work/main.rs",
        "--stdin-file",
        "in.txt",
        "--workspace",
        "../w",
        "--content",
        "c",
      ],
      "/repo",
      "/repo/sub",
    );
    expect(args.slice(args.indexOf("--") + 1)).toEqual([
      "--lang",
      "rust",
      "--file",
      "/repo/sub/work/main.rs",
      "--stdin-file",
      "/repo/sub/in.txt",
      "--workspace",
      "/repo/w",
      "--content",
      "/repo/sub/c",
    ]);
  });

  it("パスでない引数（--stdin の文字列、--lesson・--block の ID）は、そのまま渡す", () => {
    const argv = ["--lesson", "c01-01", "--block", "main", "--stdin", "a/b"];
    const args = cargoArgs(argv, "/repo", "/repo/sub");
    expect(args.slice(args.indexOf("--") + 1)).toEqual(argv);
  });
});
