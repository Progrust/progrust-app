// `npm run content:new` の入口（documents/spec/content-guidelines/new-lesson-tool.md）。
// 作ったファイルのパスを 1 行ずつ標準出力に出す。エラーは標準エラー出力に出し、終了コードを 1 にする。
import { fileURLToPath } from "node:url";
import { createLesson, parseArgs } from "./new-lesson.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

const parsed = parseArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(parsed.error);
  process.exitCode = 1;
} else {
  const result = createLesson(parsed.args.lesson, {
    contentDir: parsed.args.contentDir ?? `${root}content`,
    curriculumDir:
      parsed.args.curriculumDir ?? `${root}documents/spec/curriculum/chapters`,
  });
  if (result.ok) {
    for (const file of result.files) console.log(file);
  } else {
    console.error(`エラー: ${result.error}`);
    process.exitCode = 1;
  }
}
