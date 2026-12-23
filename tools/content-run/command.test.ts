// `npm run content:run` が起動するコマンド（documents/spec/content-guidelines/run-tool.md）を確かめる。
import { describe, expect, it } from "vitest";
import { programArgs } from "./command.ts";

describe("プログラムに渡す引数", () => {
  it("パスの引数は、コマンドを実行したディレクトリからの絶対パスにする", () => {
    const args = programArgs(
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
      "/repo/sub",
    );
    expect(args).toEqual([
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
    const args = programArgs(argv, "/repo/sub");
    expect(args).toEqual(argv);
  });
});
