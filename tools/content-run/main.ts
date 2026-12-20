// `npm run content:run` の入口（documents/spec/content-guidelines/run-tool.md）。
// 教材のコードを動かすプログラムを `cargo run` で起動し、その標準出力・標準エラー出力をそのまま出し、
// 同じ終了コードで終わる。
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { cargoArgs } from "./command.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
// npm run は、コマンドを実行したディレクトリを INIT_CWD に入れる。
const cwd = process.env.INIT_CWD ?? process.cwd();

const result = spawnSync("cargo", cargoArgs(process.argv.slice(2), root, cwd), {
  cwd: root,
  stdio: "inherit",
});
if (result.error) {
  console.error(`cargo を起動できません: ${result.error.message}`);
  process.exitCode = 1;
} else {
  process.exitCode = result.status ?? 1;
}
