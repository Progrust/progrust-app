// `npm run content:run` が起動するコマンド（documents/spec/content-guidelines/run-tool.md）。
//
// 教材のコードを、アプリと同じ方法でビルド・実行するプログラム（src-tauri/src/bin/progrust-run.rs）を、
// 教材チェックツールの判定と同じく、ビルドして一時ディレクトリに写してから起動する（ADR 0353、ADR 0372。
// tools/cargo-program.ts）。引数の意味はプログラムが確かめる。ここでは、
// パスの引数（--file・--stdin-file・--workspace・--content）を、コマンドを実行したディレクトリからの絶対パスにする
// だけにする。npm run は、package.json のあるディレクトリでスクリプトを動かすからである。
import { resolve } from "node:path";

// 教材のコードを動かすプログラムの名前。
export const RUN_BIN = "progrust-run";

// 値がパスの引数。
const PATH_OPTIONS = new Set([
  "--file",
  "--stdin-file",
  "--workspace",
  "--content",
]);

// プログラムに渡す引数。cwd はコマンドを実行したディレクトリ。
export function programArgs(argv: string[], cwd: string): string[] {
  return argv.map((arg, index) =>
    index > 0 && PATH_OPTIONS.has(argv[index - 1]) ? resolve(cwd, arg) : arg,
  );
}
