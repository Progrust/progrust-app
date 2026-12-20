// `npm run content:run` が起動するコマンド（documents/spec/content-guidelines/run-tool.md）。
//
// 教材のコードを、アプリと同じ方法でビルド・実行するプログラム（src-tauri/src/bin/progrust-run.rs）を、
// 教材チェックツールの判定と同じく `cargo run` で起動する（ADR 0353）。引数の意味はプログラムが確かめる。ここでは、
// パスの引数（--file・--stdin-file・--workspace・--content）を、コマンドを実行したディレクトリからの絶対パスにする
// だけにする。npm run は、package.json のあるディレクトリでスクリプトを動かすからである。
import { resolve } from "node:path";

// 教材のコードを動かすプログラムの名前と、それをビルドする Cargo の feature（アプリの .app には入れない）。
export const RUN_BIN = "progrust-run";
const RUN_FEATURE = "content-check";

// 値がパスの引数。
const PATH_OPTIONS = new Set([
  "--file",
  "--stdin-file",
  "--workspace",
  "--content",
]);

// cargo に渡す引数。root はリポジトリのルート、cwd はコマンドを実行したディレクトリ。
export function cargoArgs(argv: string[], root: string, cwd: string): string[] {
  const args = argv.map((arg, index) =>
    index > 0 && PATH_OPTIONS.has(argv[index - 1]) ? resolve(cwd, arg) : arg,
  );
  return [
    "run",
    "--manifest-path",
    resolve(root, "src-tauri/Cargo.toml"),
    "--locked",
    "--quiet",
    "--features",
    RUN_FEATURE,
    "--bin",
    RUN_BIN,
    "--",
    ...args,
  ];
}
