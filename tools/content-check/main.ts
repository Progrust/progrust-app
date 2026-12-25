// `npm run content:check` の入口。
// 引数: --content <教材のディレクトリ> --curriculum <章とレッスンの一覧のディレクトリ>
//       --all（前に通ったときから変わっていないレッスンも省かずに、すべて検査し直す）
import { fileURLToPath } from "node:url";
import { RESULTS_DIR } from "./results.ts";
import { report, runAllChecks } from "./run.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

function option(name: string, fallback: string): string {
  const i = process.argv.indexOf(name);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

// 検査の記録はレッスン ID で引くので、リポジトリの教材を検査するときだけ使う。
const usesResults = !process.argv.includes("--content");

const findings = await runAllChecks({
  contentDir: option("--content", `${root}content`),
  curriculumDir: option(
    "--curriculum",
    `${root}documents/spec/curriculum/chapters`,
  ),
  ...(usesResults ? { resultsDir: `${root}${RESULTS_DIR}` } : {}),
  recheck: process.argv.includes("--all"),
  // 結果と混ざらないように、標準エラー出力に出す。
  onProgress: (message) => console.error(message),
});
const { text, exitCode } = report(findings);
console.log(text);
process.exitCode = exitCode;
