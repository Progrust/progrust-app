// `npm run content:context` の入口（documents/spec/content-guidelines/context-tool.md）。
// レッスンの前提を Markdown で標準出力に出す。エラーは標準エラー出力に出し、終了コードを 1 にする。
import { isAbsolute, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { buildContext, findNextLesson, parseArgs } from "./context.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

const parsed = parseArgs(process.argv.slice(2));
if (!parsed.ok) {
  console.error(parsed.error);
  process.exitCode = 1;
} else {
  const contentDir = parsed.args.contentDir ?? `${root}content`;
  const rel = relative(root, contentDir);
  const contentLabel =
    rel === "" || rel.startsWith("..") || isAbsolute(rel) ? contentDir : rel;
  const lesson = parsed.args.next
    ? findNextLesson(contentDir)
    : parsed.args.lesson;
  if (lesson === undefined) {
    console.error(
      `エラー: chapters.json のレッスンは、すべてディレクトリ（${contentLabel}/lessons/{ID}/）がある`,
    );
    process.exitCode = 1;
  } else {
    const result = buildContext(lesson, {
      contentDir,
      curriculumDir:
        parsed.args.curriculumDir ??
        `${root}documents/spec/curriculum/chapters`,
      contentLabel,
    });
    if (result.ok) {
      console.log(result.text);
    } else {
      console.error(`エラー: ${result.error}`);
      process.exitCode = 1;
    }
  }
}
