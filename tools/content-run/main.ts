// `npm run content:run` の入口（documents/spec/content-guidelines/run-tool.md）。
// 教材のコードを動かすプログラムをビルドして起動し、その標準出力・標準エラー出力をそのまま出し、同じ終了コードで終わる。
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { buildCargoProgram } from "../cargo-program.ts";
import { programArgs, RUN_BIN } from "./command.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
// npm run は、コマンドを実行したディレクトリを INIT_CWD に入れる。
const cwd = process.env.INIT_CWD ?? process.cwd();

const built = buildCargoProgram(RUN_BIN, root);
if (!built.ok) {
  console.error(built.message);
  process.exitCode = built.status ?? 1;
} else {
  try {
    const result = spawnSync(
      built.program.path,
      programArgs(process.argv.slice(2), cwd),
      { cwd: root, stdio: "inherit" },
    );
    if (result.error) {
      console.error(`${RUN_BIN} を起動できません: ${result.error.message}`);
    }
    process.exitCode = result.status ?? 1;
  } finally {
    built.program.remove();
  }
}
