// content:new（documents/spec/content-guidelines/new-lesson-tool.md）のテスト。
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { makeTestTree, type TestTree } from "../content-context/test-data.ts";
import { createLesson, parseArgs } from "./new-lesson.ts";

let tree: TestTree;
beforeEach(() => {
  tree = makeTestTree();
});
afterEach(() => {
  rmSync(tree.root, { recursive: true, force: true });
});

function create(id: string): Record<string, unknown> {
  const result = createLesson(id, tree);
  if (!result.ok) throw new Error(result.error);
  expect(result.files).toEqual([
    join(tree.contentDir, "lessons", id, "lesson.json"),
    join(tree.contentDir, "lessons", id, "design.md"),
  ]);
  return JSON.parse(readFileSync(result.files[0], "utf8"));
}

const C_EXERCISE = {
  layout: "single",
  judge: { mode: "stdout", target: "main.c" },
  dependencies: [],
  readonly_files: [],
  case_labels: {},
};

describe("lesson.json", () => {
  it("Rust の通常のレッスン: 一覧から決まる欄だけ。主要素は一覧と同じ順", () => {
    expect(create("ch01-01")).toEqual({
      id: "ch01-01",
      chapter: "ch01",
      kind: "lesson",
      title: "はじめての Rust",
      primary_elements: ["program.main", "program.cargo"],
    });
  });

  it("Rust の動画のみのレッスン: 要素は空の配列。exercise は書かない", () => {
    expect(create("ch01-02")).toEqual({
      id: "ch01-02",
      chapter: "ch01",
      kind: "video_only",
      title: "概観",
      primary_elements: [],
      secondary_elements: [],
    });
  });

  it("Rust の章末復習: title も主要素も書かない", () => {
    expect(create("ch01-review")).toEqual({
      id: "ch01-review",
      chapter: "ch01",
      kind: "chapter_review",
    });
  });

  it("C の通常のレッスン: 要素は空の配列、exercise は決まった値", () => {
    expect(create("c01-02")).toEqual({
      id: "c01-02",
      chapter: "c01",
      kind: "lesson",
      title: "はじめての C",
      primary_elements: [],
      secondary_elements: [],
      exercise: C_EXERCISE,
    });
  });

  it("C の動画のみのレッスンは exercise を書かない", () => {
    const json = create("c01-01");
    expect(json.kind).toBe("video_only");
    expect(json).not.toHaveProperty("exercise");
    expect(json.primary_elements).toEqual([]);
  });

  it("C の章末復習: title は書かず、exercise は決まった値", () => {
    expect(create("c02-review")).toEqual({
      id: "c02-review",
      chapter: "c02",
      kind: "chapter_review",
      primary_elements: [],
      secondary_elements: [],
      exercise: C_EXERCISE,
    });
  });

  it("人や AI が決める欄（summary・tags・estimated_minutes）は書かない", () => {
    for (const id of ["ch01-01", "c01-02", "ch01-02"]) {
      const json = create(id);
      for (const key of ["summary", "tags", "estimated_minutes"]) {
        expect(json).not.toHaveProperty(key);
      }
    }
    expect(create("ch02-01")).not.toHaveProperty("exercise");
  });

  it("末尾に改行がある", () => {
    create("ch02-01");
    const text = readFileSync(
      join(tree.contentDir, "lessons", "ch02-01", "lesson.json"),
      "utf8",
    );
    expect(text.endsWith("}\n")).toBe(true);
  });
});

describe("design.md", () => {
  it("設計メモの書くことを見出しにし、本文は空", () => {
    create("ch01-03");
    const text = readFileSync(
      join(tree.contentDir, "lessons", "ch01-03", "design.md"),
      "utf8",
    );
    const headings = text.split("\n").filter((l) => l.startsWith("#"));
    expect(headings).toEqual([
      "# ch01-03 変数の設計メモ",
      "## このレッスンのねらい",
      "## あえて扱わなかったことと、その理由（どのレッスンに回したか）",
      "## 例や図を選んだ理由",
      "## 演習との関係（動画で見せないもの）",
      "## 説明の根拠にした資料",
    ]);
    expect(text.split("\n").filter((l) => l.trim() !== "")).toHaveLength(6);
  });
});

describe("エラー", () => {
  it("ディレクトリがすでにあれば、何も書かずにエラー", () => {
    const dir = join(tree.contentDir, "lessons", "c01-02");
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "memo.txt"), "残す");
    const result = createLesson("c01-02", tree);
    expect(result.ok).toBe(false);
    expect(existsSync(join(dir, "lesson.json"))).toBe(false);
    expect(existsSync(join(dir, "design.md"))).toBe(false);
    expect(readFileSync(join(dir, "memo.txt"), "utf8")).toBe("残す");
  });

  it("2 回目はエラーになり、1 回目のファイルを書き換えない", () => {
    create("c01-02");
    const path = join(tree.contentDir, "lessons", "c01-02", "lesson.json");
    writeFileSync(path, '{"edited":true}');
    expect(createLesson("c01-02", tree).ok).toBe(false);
    expect(readFileSync(path, "utf8")).toBe('{"edited":true}');
  });

  it("chapters.json にない ID はエラーで、ディレクトリも作らない", () => {
    const result = createLesson("ch09-01", tree);
    expect(result).toEqual({
      ok: false,
      error: "レッスン ch09-01 が、chapters.json にない",
    });
    expect(existsSync(join(tree.contentDir, "lessons"))).toBe(false);
  });

  it("chapters.json にあって一覧にない ID はエラー", () => {
    writeFileSync(
      join(tree.contentDir, "chapters.json"),
      JSON.stringify([
        {
          id: "c01",
          title: "x",
          description: "x",
          language: "c",
          lessons: ["c01-99"],
        },
      ]),
    );
    const result = createLesson("c01-99", tree);
    expect(result.ok).toBe(false);
    expect(existsSync(join(tree.contentDir, "lessons"))).toBe(false);
  });
});

describe("引数", () => {
  it("--lesson が必要", () => {
    expect(parseArgs(["--lesson", "c01-02"]).ok).toBe(true);
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(["--lesson", "a", "--lesson", "b"]).ok).toBe(false);
    expect(parseArgs(["--x", "a"]).ok).toBe(false);
  });
});

describe("コマンド", () => {
  it("作ったファイルのパスを標準出力に出す。エラーは終了コード 1", () => {
    const main = join(
      fileURLToPath(new URL("../..", import.meta.url)),
      "tools/content-new/main.ts",
    );
    const args = [
      main,
      "--lesson",
      "c01-02",
      "--content",
      tree.contentDir,
      "--curriculum",
      tree.curriculumDir,
    ];
    const first = spawnSync("node", args, { encoding: "utf8" });
    expect(first.status).toBe(0);
    expect(first.stdout.trim().split("\n")).toEqual([
      join(tree.contentDir, "lessons", "c01-02", "lesson.json"),
      join(tree.contentDir, "lessons", "c01-02", "design.md"),
    ]);
    const second = spawnSync("node", args, { encoding: "utf8" });
    expect(second.status).toBe(1);
    expect(second.stderr).toContain("エラー:");
  });
});
