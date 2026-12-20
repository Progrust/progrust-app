// レッスンのディレクトリと lesson.json・design.md のひな形を作るツール
// （documents/spec/content-guidelines/new-lesson-tool.md）。
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
  findLesson,
  listedKind,
  readChapterList,
  type ListedChapter,
} from "../content-check/curriculum-list.ts";
import { readLessonEntries } from "../content-check/lesson-files.ts";

export interface NewLessonOptions {
  contentDir: string;
  curriculumDir: string;
}

export type NewLessonResult =
  { ok: true; files: string[] } | { ok: false; error: string };

// C の演習の決まった値（documents/spec/content-format/lesson-json.md「C のレッスン」）。
const C_EXERCISE = {
  layout: "single",
  judge: { mode: "stdout", target: "main.c" },
  dependencies: [],
  readonly_files: [],
  case_labels: {},
};

// 設計メモの見出し（documents/spec/content-guidelines/design-notes.md「書くこと」）。
export function designTemplate(id: string, title: string): string {
  return [
    `# ${id} ${title}の設計メモ`,
    "",
    "## このレッスンのねらい",
    "",
    "",
    "## あえて扱わなかったことと、その理由（どのレッスンに回したか）",
    "",
    "",
    "## 例や図を選んだ理由",
    "",
    "",
    "## 演習との関係（動画で見せないもの）",
    "",
    "",
    "## 説明の根拠にした資料",
    "",
    "",
  ].join("\n");
}

// 一覧から決まる欄だけを持つ lesson.json の中身。
export function lessonJsonTemplate(
  chapters: ListedChapter[],
  lessonId: string,
): Record<string, unknown> | undefined {
  const found = findLesson(chapters, lessonId);
  if (!found) return undefined;
  const { chapter, row } = found;
  const kind = listedKind(row);
  const isC = chapter.language === "c";
  const json: Record<string, unknown> = {
    id: row.id,
    chapter: chapter.id,
    kind,
  };
  // 章末復習のタイトルは一覧に無い。
  if (kind !== "chapter_review") json.title = row.title;
  if (isC) {
    json.primary_elements = [];
    json.secondary_elements = [];
    if (kind !== "video_only") json.exercise = C_EXERCISE;
  } else if (kind === "lesson") {
    json.primary_elements = row.primaryElements;
  } else if (kind === "video_only") {
    // 動画のみのレッスンは、要素を空の配列にする（lesson-json.md）。
    json.primary_elements = [];
    json.secondary_elements = [];
  }
  return json;
}

export function createLesson(
  lessonId: string,
  { contentDir, curriculumDir }: NewLessonOptions,
): NewLessonResult {
  if (!readLessonEntries(contentDir).some((e) => e.id === lessonId)) {
    return {
      ok: false,
      error: `レッスン ${lessonId} が、chapters.json にない`,
    };
  }
  let chapters: ListedChapter[];
  try {
    chapters = readChapterList(curriculumDir);
  } catch (e) {
    return {
      ok: false,
      error: `章とレッスンの一覧を読めない: ${(e as Error).message}`,
    };
  }
  const json = lessonJsonTemplate(chapters, lessonId);
  if (!json) {
    return {
      ok: false,
      error: `レッスン ${lessonId} が、章とレッスンの一覧にない`,
    };
  }
  const dir = join(contentDir, "lessons", lessonId);
  if (existsSync(dir)) {
    return {
      ok: false,
      error: `${dir} がすでにある。上書きしない`,
    };
  }
  const title = typeof json.title === "string" ? json.title : "章末復習";
  mkdirSync(dir, { recursive: true });
  const lessonJson = join(dir, "lesson.json");
  const design = join(dir, "design.md");
  writeFileSync(lessonJson, `${JSON.stringify(json, null, 2)}\n`);
  writeFileSync(design, designTemplate(lessonId, title));
  return { ok: true, files: [lessonJson, design] };
}

const USAGE =
  "使い方: npm run content:new -- --lesson <レッスン ID> [--content <教材のディレクトリ>] [--curriculum <章とレッスンの一覧のディレクトリ>]";

export type ParseResult =
  | {
      ok: true;
      args: { lesson: string; contentDir?: string; curriculumDir?: string };
    }
  | { ok: false; error: string };

export function parseArgs(argv: string[]): ParseResult {
  const fail = (error: string): ParseResult => ({
    ok: false,
    error: `${error}\n${USAGE}`,
  });
  const options = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (!["--lesson", "--content", "--curriculum"].includes(name)) {
      return fail(`知らない引数 ${name} がある`);
    }
    if (value === undefined || value.startsWith("--")) {
      return fail(`${name} の値がない`);
    }
    if (options.has(name)) return fail(`${name} を 2 回指定している`);
    options.set(name, value);
  }
  const lesson = options.get("--lesson");
  if (lesson === undefined) return fail("--lesson を指定する");
  return {
    ok: true,
    args: {
      lesson,
      contentDir: options.get("--content"),
      curriculumDir: options.get("--curriculum"),
    },
  };
}
