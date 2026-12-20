// content:context（documents/spec/content-guidelines/context-tool.md）のテスト。
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildContext, findNextLesson, parseArgs } from "./context.ts";
import { makeTestTree, type TestTree } from "./test-data.ts";

let tree: TestTree;
beforeEach(() => {
  tree = makeTestTree();
});
afterEach(() => {
  rmSync(tree.root, { recursive: true, force: true });
});

function context(id: string): string {
  const result = buildContext(id, tree);
  if (!result.ok) throw new Error(result.error);
  return result.text;
}

// 「## 見出し」から次の「## 」までの本文。
function section(text: string, heading: string): string {
  const start = text.indexOf(`\n## ${heading}`);
  if (start < 0) throw new Error(`${heading} がない`);
  const rest = text.slice(start + 1);
  const next = rest.indexOf("\n## ", 1);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("引数", () => {
  it("--lesson が必要。--content・--curriculum は任意", () => {
    expect(parseArgs(["--lesson", "c01-02"])).toEqual({
      ok: true,
      args: {
        lesson: "c01-02",
        next: false,
        contentDir: undefined,
        curriculumDir: undefined,
      },
    });
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(["--lesson"]).ok).toBe(false);
    expect(parseArgs(["--lesson", "a", "--lesson", "b"]).ok).toBe(false);
    expect(parseArgs(["--foo", "a"]).ok).toBe(false);
  });

  it("--lesson の代わりに --next を指定できる。両方は指定できない", () => {
    expect(parseArgs(["--next", "--content", "x"])).toEqual({
      ok: true,
      args: {
        lesson: undefined,
        next: true,
        contentDir: "x",
        curriculumDir: undefined,
      },
    });
    expect(parseArgs(["--next", "--lesson", "c01-02"]).ok).toBe(false);
    expect(parseArgs(["--next", "--next"]).ok).toBe(false);
  });
});

describe("次のレッスン（--next）", () => {
  it("chapters.json の記載順で、ディレクトリがまだ無い最初のレッスンを選ぶ", () => {
    expect(findNextLesson(tree.contentDir)).toBe("c01-01");
    for (const id of ["c01-01", "c01-03"]) {
      mkdirSync(join(tree.contentDir, "lessons", id), { recursive: true });
    }
    expect(findNextLesson(tree.contentDir)).toBe("c01-02");
  });

  it("すべてのレッスンのディレクトリがあるときは、選ばない", () => {
    for (const id of [
      "c01-01",
      "c01-02",
      "c01-03",
      "c01-review",
      "c02-01",
      "c02-review",
      "ch01-01",
      "ch01-02",
      "ch01-03",
      "ch01-review",
      "ch02-01",
      "ch02-review",
    ]) {
      mkdirSync(join(tree.contentDir, "lessons", id), { recursive: true });
    }
    expect(findNextLesson(tree.contentDir)).toBeUndefined();
  });
});

describe("レッスン", () => {
  it("C のレッスンの ID・章・種類・位置・表示の番号を出す", () => {
    const lesson = section(context("c01-02"), "レッスン");
    expect(lesson).toContain("c01-02");
    expect(lesson).toContain("c01 C の基本（C の章。C 第1章）");
    expect(lesson).toContain("`printf`、コンパイル");
    expect(lesson).toContain("通常（lesson）");
    expect(lesson).toContain("2 / 12");
    expect(lesson).toContain("C1-2");
    expect(lesson).not.toContain("主要素");
  });

  it("Rust のレッスンの主要素と表示の番号を出す。番号は言語ごとの章の位置で決まる", () => {
    const lesson = section(context("ch02-01"), "レッスン");
    expect(lesson).toContain("第2章");
    expect(lesson).toContain("`scalar.integer`");
    expect(lesson).toContain("2-1");
  });

  it("動画のみのレッスンと章末復習の種類", () => {
    expect(section(context("c01-01"), "レッスン")).toContain("動画のみ");
    expect(section(context("ch01-02"), "レッスン")).toContain("動画のみ");
    expect(section(context("ch01-review"), "レッスン")).toContain("章末復習");
    expect(section(context("ch01-review"), "レッスン")).toContain("1-4");
  });
});

describe("使ってよい範囲", () => {
  it("C のレッスンは、学習順で前の C のレッスンの内容だけ。後のものと Rust は入れない", () => {
    const range = section(context("c01-03"), "使ってよい範囲");
    expect(range).toContain("`c01-01` なぜ C か");
    expect(range).toContain("`c01-02` はじめての C");
    expect(range).not.toContain("c02-01");
    expect(range).not.toContain("ch01-01");
  });

  it("C のレッスンは、Rust に触れるときの決まりを指す（c01-01 の動画の例外を消さない）", () => {
    const range = section(context("c01-03"), "使ってよい範囲");
    expect(range).toContain("「Rust に触れるとき」");
    expect(range).toContain("c01-01 の動画だけ");
    expect(range).not.toContain("Rust の要素・コードは登場させない");
  });

  it("C の最初のレッスンは、前のレッスンがない", () => {
    expect(section(context("c01-01"), "使ってよい範囲")).toContain("なし");
  });

  it("2 つ目の C の章のレッスンは、前の章の C のレッスンも使える", () => {
    const range = section(context("c02-01"), "使ってよい範囲");
    expect(range).toContain("`c01-03` 変数");
    expect(range).toContain("`c01-review`");
  });

  it("Rust のレッスンは、既習の要素（ID と名前と説明）と主要素と C の章の内容を出す", () => {
    const range = section(context("ch01-03"), "使ってよい範囲");
    expect(range).toContain("`var.mutability` 変数と不変性: let と mut の説明");
    expect(range).toContain("`program.main` main 関数: fn main の説明");
    expect(range).toContain("`program.cargo` Cargo");
    // 後のレッスンの要素は入らない。
    expect(range).not.toContain("scalar.integer");
    // C の章の「主に扱う内容」。
    expect(range).toContain("`c02-01` アドレス");
    expect(range).toContain("`&` と `*`");
  });

  it("Rust のレッスンの既習の要素に、そのレッスン自身の主要素と、同じレッスンの要素は入らない", () => {
    const learned = context("ch01-03")
      .split("### 既習の要素")[1]
      .split("###")[0];
    expect(learned).not.toContain("var.mutability");
    expect(learned).toContain("program.main");
  });

  it("動画のみの Rust のレッスンは、主要素がない", () => {
    const range = section(context("ch01-02"), "使ってよい範囲");
    expect(range.split("### 既習の要素")[0]).toContain("（なし）");
  });

  it("2 つ目の章のレッスンは、前の章の要素も既習になる", () => {
    const range = section(context("ch02-01"), "使ってよい範囲");
    expect(range).toContain("`var.mutability`");
  });
});

describe("後で学ぶこと", () => {
  it("学習順で後のレッスンを、C と Rust の両方、ID・タイトル・内容・主要素つきで出す", () => {
    const later = section(context("c01-02"), "後で学ぶこと");
    expect(later).toContain("`c01-03` 変数");
    expect(later).toContain("`c02-01` アドレス");
    expect(later).toContain(
      "`ch01-01` はじめての Rust / 主に扱う内容: `fn main`、C の `printf` と対比 / 主要素: `program.main`、`program.cargo`",
    );
    expect(later).not.toContain("`c01-02`");
    expect(later).not.toContain("`c01-01`");
  });

  it("最後のレッスンは、後がない", () => {
    expect(section(context("ch02-review"), "後で学ぶこと")).toContain(
      "（なし）",
    );
  });
});

describe("章末復習", () => {
  it("Rust の章末復習は、章のレッスンと主要素を出す", () => {
    const review = section(context("ch01-review"), "章末復習の対象");
    expect(review).toContain("`ch01-01`");
    expect(review).toContain("主要素: `program.main`、`program.cargo`");
    expect(review).toContain("`ch01-03`");
    expect(review).not.toContain("ch02-01");
    expect(review).not.toContain("ch01-review`");
  });

  it("C の章末復習は、章のレッスンの内容を出す", () => {
    const review = section(context("c01-review"), "章末復習の対象");
    expect(review).toContain("`c01-02` はじめての C");
    expect(review).toContain("`c01-03`");
  });

  it("通常のレッスンには、章末復習の節を出さない", () => {
    expect(context("ch01-03")).not.toContain("章末復習の対象");
  });
});

describe("設計メモとディレクトリ", () => {
  it("前のレッスンのうち、設計メモがあるものを、同じ章とほかの章に分けてパスで出す", () => {
    for (const id of ["c01-01", "c01-02", "c02-01", "ch01-01"]) {
      mkdirSync(join(tree.contentDir, "lessons", id), { recursive: true });
      writeFileSync(join(tree.contentDir, "lessons", id, "design.md"), "x");
    }
    // 後のレッスンの設計メモは出さない。
    mkdirSync(join(tree.contentDir, "lessons", "c02-review"), {
      recursive: true,
    });
    writeFileSync(
      join(tree.contentDir, "lessons", "c02-review", "design.md"),
      "x",
    );
    const designs = section(context("c02-review"), "前のレッスンの設計メモ");
    expect(designs).toContain("同じ章:\n\n- content/lessons/c02-01/design.md");
    expect(designs).toContain("ほかの章:");
    expect(designs).toContain("content/lessons/c01-02/design.md");
    expect(designs).not.toContain("ch01-01");
    expect(designs).not.toContain("c02-review");
  });

  it("設計メモがなければ、ないと出す", () => {
    expect(section(context("c01-02"), "前のレッスンの設計メモ")).toContain(
      "まだない",
    );
  });

  it("ディレクトリがなければ content:new を案内し、あれば今あるファイルを出す", () => {
    expect(section(context("c01-02"), "このレッスンのディレクトリ")).toContain(
      "npm run content:new -- --lesson c01-02",
    );
    const dir = join(tree.contentDir, "lessons", "c01-02");
    mkdirSync(join(dir, "video"), { recursive: true });
    writeFileSync(join(dir, "lesson.json"), "{}");
    writeFileSync(join(dir, "video", "script.json"), "{}");
    const files = section(context("c01-02"), "このレッスンのディレクトリ");
    expect(files).toContain("- lesson.json");
    expect(files).toContain("- video/script.json");
  });
});

describe("エラー", () => {
  it("一覧にないレッスン ID はエラー", () => {
    const result = buildContext("zz-01", tree);
    expect(result).toEqual({
      ok: false,
      error: "レッスン zz-01 が、章とレッスンの一覧にない",
    });
  });

  it("一覧を読めないときはエラー", () => {
    const result = buildContext("c01-02", {
      ...tree,
      curriculumDir: join(tree.root, "none"),
    });
    expect(result.ok).toBe(false);
  });
});
