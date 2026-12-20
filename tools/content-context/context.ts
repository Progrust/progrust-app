// 教材を作る AI のための、レッスンの前提を出すツール（documents/spec/content-guidelines/context-tool.md）。
// ファイルを読んで Markdown の文字列を作る。標準出力への出力は main.ts が行う。
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import {
  allRows,
  chapterNumber,
  findLesson,
  introducedPositions,
  lessonLabel,
  listedKind,
  readChapterList,
  type ListedChapter,
  type ListedKind,
  type ListedLesson,
} from "../content-check/curriculum-list.ts";
import { readLessonEntries } from "../content-check/lesson-files.ts";

export interface ContextOptions {
  // 教材のディレクトリ（`elements.json` とレッスンのディレクトリを読む）。
  contentDir: string;
  // 章とレッスンの一覧のディレクトリ。
  curriculumDir: string;
  // 出力に書くパスの、教材のディレクトリの表記（既定は `content`）。
  contentLabel?: string;
}

export type ContextResult =
  { ok: true; text: string } | { ok: false; error: string };

interface ElementInfo {
  name: string;
  description: string;
}

const KIND_NAMES: Record<ListedKind, string> = {
  lesson: "通常（lesson）",
  video_only: "動画のみ（video_only）",
  chapter_review: "章末復習（chapter_review）",
};

function readElements(contentDir: string): Map<string, ElementInfo> {
  const out = new Map<string, ElementInfo>();
  let parsed: unknown;
  try {
    parsed = JSON.parse(
      readFileSync(join(contentDir, "elements.json"), "utf8"),
    );
  } catch {
    return out;
  }
  if (!Array.isArray(parsed)) return out;
  for (const el of parsed as Record<string, unknown>[]) {
    if (typeof el?.id !== "string") continue;
    out.set(el.id, {
      name: typeof el.name === "string" ? el.name : "",
      description: typeof el.description === "string" ? el.description : "",
    });
  }
  return out;
}

function elementLine(id: string, elements: Map<string, ElementInfo>): string {
  const info = elements.get(id);
  if (!info) return `- \`${id}\`（elements.json に無い）`;
  return `- \`${id}\` ${info.name}: ${info.description}`;
}

function lessonLine(row: ListedLesson, withElements: boolean): string {
  const parts = [`- \`${row.id}\` ${row.title}`];
  if (row.summary !== "") parts.push(`主に扱う内容: ${row.summary}`);
  if (withElements && row.primaryElements.length > 0) {
    parts.push(
      `主要素: ${row.primaryElements.map((e) => `\`${e}\``).join("、")}`,
    );
  }
  return parts.join(" / ");
}

// ディレクトリの中のファイルを、ディレクトリからの相対パスで（並べ替えて）返す。
function listFiles(dir: string, base = ""): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name);
    const rel = base === "" ? name : `${base}/${name}`;
    if (statSync(path).isDirectory()) out.push(...listFiles(path, rel));
    else out.push(rel);
  }
  return out;
}

export function buildContext(
  lessonId: string,
  options: ContextOptions,
): ContextResult {
  const label = options.contentLabel ?? "content";
  let chapters: ListedChapter[];
  try {
    chapters = readChapterList(options.curriculumDir);
  } catch (e) {
    return {
      ok: false,
      error: `章とレッスンの一覧を読めない: ${(e as Error).message}`,
    };
  }
  const found = findLesson(chapters, lessonId);
  if (!found) {
    return {
      ok: false,
      error: `レッスン ${lessonId} が、章とレッスンの一覧にない`,
    };
  }
  const { chapter, row, position } = found;
  const rows = allRows(chapters);
  const elements = readElements(options.contentDir);
  const kind = listedKind(row);
  const isC = chapter.language === "c";
  const rowChapter = new Map<string, ListedChapter>();
  for (const c of chapters) for (const r of c.rows) rowChapter.set(r.id, c);

  const lines: string[] = [];
  const out = (...texts: string[]) => lines.push(...texts);

  out(`# レッスン ${row.id} の前提`, "");

  // レッスン
  out("## レッスン", "");
  out(`- ID: ${row.id}`);
  out(
    `- 章: ${chapter.id} ${chapter.title}（${isC ? "C" : "Rust"} の章。${isC ? `C 第${chapterNumber(chapters, chapter.id)}章` : `第${chapterNumber(chapters, chapter.id)}章`}）`,
  );
  out(`- タイトル: ${row.title}`);
  out(`- 主に扱う内容: ${row.summary || "（なし）"}`);
  if (!isC) {
    out(
      `- 主要素: ${row.primaryElements.length > 0 ? row.primaryElements.map((e) => `\`${e}\``).join("、") : "なし"}${kind === "chapter_review" ? "（章末復習は、その章のレッスンの主要素から 2〜5 件を選ぶ）" : ""}`,
    );
  }
  out(`- 種類: ${KIND_NAMES[kind]}`);
  out(`- 学習順での位置: ${position + 1} / ${rows.length}`);
  out(`- 表示の番号: ${lessonLabel(found, chapters)}`);
  out("");

  // 使ってよい範囲
  out("## 使ってよい範囲", "");
  const before = rows.slice(0, position);
  if (isC) {
    out(
      "C のレッスンには、学習順でそれより前の C のレッスンの「主に扱う内容」だけを登場させる（このレッスン自身の「主に扱う内容」を含む）。Rust に触れるときは、C の章の教材の作成ルール（documents/spec/content-guidelines/c-lessons.md）の「Rust に触れるとき」に従う（Rust のコードを載せてよいのは c01-01 の動画だけ）。",
      "",
    );
    out(
      `### このレッスンの「主に扱う内容」`,
      "",
      row.summary || "（なし）",
      "",
    );
    out("### 前の C のレッスンの「主に扱う内容」", "");
    const previous = before.filter(
      (r) => rowChapter.get(r.id)?.language === "c",
    );
    if (previous.length === 0) out("（なし。最初のレッスン）");
    for (const r of previous) out(lessonLine(r, false));
    out("");
  } else {
    out(
      "Rust のレッスンには、このレッスンの主要素と既習の要素だけを登場させる。C との対比には、C の章の「主に扱う内容」の C のコードを使ってよい（Rust の演習では C のコードを書かせない）。",
      "",
    );
    out("### 主要素", "");
    if (row.primaryElements.length === 0) {
      out(
        kind === "chapter_review"
          ? "（章末復習レッスンの主要素は、下の「章末復習の対象」から選ぶ）"
          : "（なし）",
      );
    }
    for (const id of row.primaryElements) out(elementLine(id, elements));
    out("");
    out("### 既習の要素", "");
    const introduced = introducedPositions(chapters);
    const learned = [...introduced.entries()]
      .filter(([, at]) => at < position)
      .sort((a, b) => a[1] - b[1])
      .map(([id]) => id);
    if (learned.length === 0) out("（なし）");
    for (const id of learned) out(elementLine(id, elements));
    out("");
    out("### C の章の「主に扱う内容」（C との対比に使ってよい範囲）", "");
    for (const r of rows) {
      if (rowChapter.get(r.id)?.language === "c") out(lessonLine(r, false));
    }
    out("");
  }

  // 後で学ぶこと
  out(
    "## 後で学ぶこと",
    "",
    "学習順でこのレッスンより後のレッスン。扱わないことを回す先を探すのに使う。",
    "",
  );
  const after = rows.slice(position + 1);
  if (after.length === 0) out("（なし）");
  for (const r of after) out(lessonLine(r, true));
  out("");

  // 章末復習
  if (kind === "chapter_review") {
    out("## 章末復習の対象", "", `章 ${chapter.id} のレッスン。`, "");
    for (const r of chapter.rows) {
      if (r.id === row.id) continue;
      out(lessonLine(r, true));
    }
    out("");
  }

  // 設計メモ
  out("## 前のレッスンの設計メモ", "");
  const designs = before
    .filter((r) =>
      existsSync(join(options.contentDir, "lessons", r.id, "design.md")),
    )
    .map((r) => ({
      r,
      path: `${label}/lessons/${r.id}/design.md`,
      same: rowChapter.get(r.id) === chapter,
    }));
  if (designs.length === 0) out("（まだない）");
  const sameChapter = designs.filter((d) => d.same);
  const otherChapters = designs.filter((d) => !d.same);
  if (sameChapter.length > 0) {
    out("同じ章:", "");
    for (const d of sameChapter) out(`- ${d.path}（${d.r.title}）`);
    out("");
  }
  if (otherChapters.length > 0) {
    out("ほかの章:", "");
    for (const d of otherChapters) out(`- ${d.path}（${d.r.title}）`);
    out("");
  }
  if (designs.length === 0) out("");

  // ディレクトリ
  out("## このレッスンのディレクトリ", "");
  const dir = join(options.contentDir, "lessons", row.id);
  if (!existsSync(dir)) {
    out(
      `${label}/lessons/${row.id}/ はまだない（\`npm run content:new -- --lesson ${row.id}\` で作る）。`,
    );
  } else {
    out(`${label}/lessons/${row.id}/ がある。今あるファイル:`, "");
    const files = listFiles(dir);
    if (files.length === 0) out("（空）");
    for (const f of files) out(`- ${f}`);
  }
  out("");

  return { ok: true, text: lines.join("\n") };
}

// chapters.json の記載順で、レッスンのディレクトリ（`content/lessons/{ID}/`）がまだ無い最初のレッスンの ID。
// すべてあるとき（chapters.json を読めないときも）は undefined。
export function findNextLesson(contentDir: string): string | undefined {
  return readLessonEntries(contentDir).find((e) => !existsSync(e.dir))?.id;
}

export interface ContextArgs {
  // 前提を出すレッスン。`--next` のときは undefined。
  lesson?: string;
  // `--next`: chapters.json の記載順で、ディレクトリがまだ無い最初のレッスンを選ぶ。
  next: boolean;
  contentDir?: string;
  curriculumDir?: string;
}

const USAGE =
  "使い方: npm run content:context -- (--lesson <レッスン ID> | --next) [--content <教材のディレクトリ>] [--curriculum <章とレッスンの一覧のディレクトリ>]";

export type ParseResult =
  { ok: true; args: ContextArgs } | { ok: false; error: string };

export function parseArgs(argv: string[]): ParseResult {
  const fail = (error: string): ParseResult => ({
    ok: false,
    error: `${error}\n${USAGE}`,
  });
  const options = new Map<string, string>();
  let next = false;
  for (let i = 0; i < argv.length; i += 1) {
    const name = argv[i];
    if (name === "--next") {
      if (next) return fail("--next を 2 回指定している");
      next = true;
      continue;
    }
    const value = argv[i + 1];
    if (!["--lesson", "--content", "--curriculum"].includes(name)) {
      return fail(`知らない引数 ${name} がある`);
    }
    if (value === undefined || value.startsWith("--")) {
      return fail(`${name} の値がない`);
    }
    if (options.has(name)) return fail(`${name} を 2 回指定している`);
    options.set(name, value);
    i += 1;
  }
  const lesson = options.get("--lesson");
  if (lesson === undefined && !next)
    return fail("--lesson か --next を指定する");
  if (lesson !== undefined && next) {
    return fail("--lesson と --next は一緒に指定できない");
  }
  return {
    ok: true,
    args: {
      lesson,
      next,
      contentDir: options.get("--content"),
      curriculumDir: options.get("--curriculum"),
    },
  };
}
