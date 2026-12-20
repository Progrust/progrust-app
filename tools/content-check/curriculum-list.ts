// 章とレッスンの一覧（documents/spec/curriculum/chapters/）を読む。
// 読み方は documents/spec/curriculum/chapters/how-to-read.md に従う。
import { readFileSync } from "node:fs";
import { join } from "node:path";

export interface ListedLesson {
  id: string;
  title: string;
  // 「主に扱う内容」の列の文字列（動画のみのレッスンの印を含む）。
  summary: string;
  // 「主に扱う内容」の末尾に「（動画のみのレッスン）」がある。
  videoOnly: boolean;
  // 「主要素」の列の要素 ID（書いた順）。
  primaryElements: string[];
}

export type ChapterLanguage = "c" | "rust";

// 章 ID の形から決まる言語（c{NN} は C、ch{NN} は Rust）。
export function languageOfChapterId(id: string): ChapterLanguage {
  return /^c\d+$/.test(id) ? "c" : "rust";
}

export interface ListedChapter {
  id: string;
  // 章 ID の形から決まる言語。
  language: ChapterLanguage;
  title: string;
  description: string;
  lessons: string[];
  // 表の行ごとの内容（lessons と同じ順）。
  rows: ListedLesson[];
  // 章ごとのファイル名。
  file: string;
}

function frontmatterTitle(text: string): string | undefined {
  const match = /^---\n([\s\S]*?)\n---/.exec(text);
  const line = match?.[1].split("\n").find((l) => l.startsWith("title:"));
  if (line === undefined) return undefined;
  const value = line.slice("title:".length).trim();
  return value.startsWith('"') && value.endsWith('"')
    ? value.slice(1, -1)
    : value;
}

function body(text: string): string[] {
  const end = /^---\n[\s\S]*?\n---\n/.exec(text);
  return (end ? text.slice(end[0].length) : text).split("\n");
}

export function readChapterFile(dir: string, file: string): ListedChapter {
  const text = readFileSync(join(dir, file), "utf8");
  const title = frontmatterTitle(text);
  if (title === undefined) {
    throw new Error(`${file}: frontmatter に title がない`);
  }
  const space = title.indexOf(" ");
  if (space < 0) {
    throw new Error(`${file}: title が「章 ID + 章のタイトル」の形でない`);
  }
  const lines = body(text);
  const description = lines.find((l) => l.trim() !== "")?.trim();
  if (description === undefined) {
    throw new Error(`${file}: 本文に章の説明がない`);
  }
  const rows: ListedLesson[] = [];
  for (const line of lines) {
    if (!/^\|\s*ch?\d+-[A-Za-z0-9]+\s*\|/.test(line)) continue;
    const cells = line.split(/(?<!\\)\|/).map((c) => c.trim());
    // 先頭と末尾の「|」の外側は空になる。C の章の表には「主要素」の列が無く、
    // cells[4] は末尾の外側の空になる。
    const primary = cells[4] ?? "";
    rows.push({
      id: cells[1],
      title: cells[2] ?? "",
      summary: cells[3] ?? "",
      videoOnly: (cells[3] ?? "").endsWith("（動画のみのレッスン）"),
      primaryElements: primary
        .split("、")
        .map((e) => e.replace(/`/g, "").trim())
        .filter((e) => e !== ""),
    });
  }
  const lessons = rows.map((r) => r.id);
  const id = title.slice(0, space);
  return {
    id,
    language: languageOfChapterId(id),
    title: title.slice(space + 1).trim(),
    description,
    lessons,
    rows,
    file,
  };
}

// index.md に並べた章の順に、章を返す。
export function readChapterList(dir: string): ListedChapter[] {
  const index = readFileSync(join(dir, "index.md"), "utf8");
  const files: string[] = [];
  for (const match of index.matchAll(/\]\((ch?\d+-[^)\s]+\.md)\)/g)) {
    files.push(match[1]);
  }
  return files.map((file) => readChapterFile(dir, file));
}

// レッスンの種類（lesson.json の kind）。一覧の「動画のみのレッスン」の印と、章末復習レッスンの ID（`-review`）から決まる。
export type ListedKind = "lesson" | "video_only" | "chapter_review";

export function listedKind(row: ListedLesson): ListedKind {
  if (row.id.endsWith("-review")) return "chapter_review";
  return row.videoOnly ? "video_only" : "lesson";
}

export interface FoundLesson {
  chapter: ListedChapter;
  row: ListedLesson;
  // 学習順（全レッスンを一列に並べたもの）での位置（0 始まり）。
  position: number;
  // 章の中での位置（0 始まり）。
  indexInChapter: number;
}

// 学習順に並べた全レッスンの行。
export function allRows(chapters: ListedChapter[]): ListedLesson[] {
  return chapters.flatMap((c) => c.rows);
}

export function findLesson(
  chapters: ListedChapter[],
  id: string,
): FoundLesson | undefined {
  let position = 0;
  for (const chapter of chapters) {
    const indexInChapter = chapter.rows.findIndex((r) => r.id === id);
    if (indexInChapter >= 0) {
      return {
        chapter,
        row: chapter.rows[indexInChapter],
        position: position + indexInChapter,
        indexInChapter,
      };
    }
    position += chapter.rows.length;
  }
  return undefined;
}

// 要素 → 学習順で最初にその要素を主要素とするレッスンの位置（導入レッスンの位置）。
export function introducedPositions(
  chapters: ListedChapter[],
): Map<string, number> {
  const introduced = new Map<string, number>();
  allRows(chapters).forEach((row, index) => {
    for (const id of row.primaryElements) {
      if (!introduced.has(id)) introduced.set(id, index);
    }
  });
  return introduced;
}

// 同じ言語の章の中での章の番号（その言語の最初の章を 1 とする）。
export function chapterNumber(
  chapters: ListedChapter[],
  chapterId: string,
): number {
  const chapter = chapters.find((c) => c.id === chapterId);
  if (!chapter) return 0;
  return (
    chapters
      .filter((c) => c.language === chapter.language)
      .findIndex((c) => c.id === chapterId) + 1
  );
}

// 画面と動画に出すレッスンの番号（Rust は「4-4」、C は「C1-4」）。
export function lessonLabel(
  found: FoundLesson,
  chapters: ListedChapter[],
): string {
  const prefix = found.chapter.language === "c" ? "C" : "";
  return `${prefix}${chapterNumber(chapters, found.chapter.id)}-${found.indexInChapter + 1}`;
}
