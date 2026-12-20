// `npm run content:stills` の入口（documents/spec/content-guidelines/stills-tool.md）。
// 保存したファイルのパスを 1 行ずつ標準出力に出す。エラーは標準エラー出力に出し、終了コードを 1 にする。
import { fileURLToPath } from "node:url";
import { parseArgs } from "./plan.ts";
import { takeStills } from "./stills.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

const parsed = parseArgs(process.argv.slice(2), {
  contentDir: `${root}content`,
  outDir: `${root}src-tauri/target/content-stills`,
});
if (!parsed.ok) {
  console.error(parsed.error);
  process.exitCode = 1;
} else {
  const { files, errors } = await takeStills(parsed.args);
  for (const file of files) console.log(file);
  for (const error of errors) console.error(`エラー: ${error}`);
  if (errors.length > 0) {
    console.error(`エラー ${errors.length} 件`);
    process.exitCode = 1;
  }
}
