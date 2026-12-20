// content:context と content:new のテスト用の、小さな一覧と教材（一時ディレクトリに作る）。
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export interface TestTree {
  root: string;
  contentDir: string;
  curriculumDir: string;
}

const C01 = `---
type: Specification
title: "c01 C の基本"
description: "テスト"
---

C の基本を学ぶ

| ID | タイトル | 主に扱う内容 |
| --- | --- | --- |
| c01-01 | なぜ C か | Rust の特徴の紹介（動画のみのレッスン） |
| c01-02 | はじめての C | \`printf\`、コンパイル |
| c01-03 | 変数 | \`int\`、\`sizeof\` |
| c01-review | 章末復習 | |
`;

const C02 = `---
type: Specification
title: "c02 ポインタ"
description: "テスト"
---

ポインタを学ぶ

| ID | タイトル | 主に扱う内容 |
| --- | --- | --- |
| c02-01 | アドレス | \`&\` と \`*\` |
| c02-review | 章末復習 | |
`;

const CH01 = `---
type: Specification
title: "ch01 Rust の基本"
description: "テスト"
---

Rust の基本を学ぶ

| ID | タイトル | 主に扱う内容 | 主要素 |
| --- | --- | --- | --- |
| ch01-01 | はじめての Rust | \`fn main\`、C の \`printf\` と対比 | \`program.main\`、\`program.cargo\` |
| ch01-02 | 概観 | 全体の見取り図（動画のみのレッスン） | |
| ch01-03 | 変数 | \`let\` と \`mut\` | \`var.mutability\` |
| ch01-review | 章末復習 | | |
`;

const CH02 = `---
type: Specification
title: "ch02 基本の型"
description: "テスト"
---

型を学ぶ

| ID | タイトル | 主に扱う内容 | 主要素 |
| --- | --- | --- | --- |
| ch02-01 | 整数型 | \`i32\` と \`u8\` | \`scalar.integer\` |
| ch02-review | 章末復習 | | |
`;

const INDEX = `# 章とレッスンの一覧

* [c01 C の基本](c01-c.md) - 説明
* [c02 ポインタ](c02-p.md) - 説明
* [ch01 Rust の基本](ch01-r.md) - 説明
* [ch02 基本の型](ch02-t.md) - 説明
`;

const CHAPTERS = [
  {
    id: "c01",
    title: "C の基本",
    description: "C の基本を学ぶ",
    language: "c",
    lessons: ["c01-01", "c01-02", "c01-03", "c01-review"],
  },
  {
    id: "c02",
    title: "ポインタ",
    description: "ポインタを学ぶ",
    language: "c",
    lessons: ["c02-01", "c02-review"],
  },
  {
    id: "ch01",
    title: "Rust の基本",
    description: "Rust の基本を学ぶ",
    lessons: ["ch01-01", "ch01-02", "ch01-03", "ch01-review"],
  },
  {
    id: "ch02",
    title: "基本の型",
    description: "型を学ぶ",
    lessons: ["ch02-01", "ch02-review"],
  },
];

const ELEMENTS = [
  {
    id: "program.main",
    chapter: "ch01",
    name: "main 関数",
    description: "fn main の説明",
  },
  {
    id: "program.cargo",
    chapter: "ch01",
    name: "Cargo",
    description: "Cargo の説明",
  },
  {
    id: "var.mutability",
    chapter: "ch01",
    name: "変数と不変性",
    description: "let と mut の説明",
  },
  {
    id: "scalar.integer",
    chapter: "ch02",
    name: "整数型",
    description: "整数型の説明",
  },
];

export function makeTestTree(): TestTree {
  const root = mkdtempSync(join(tmpdir(), "content-context-"));
  const curriculumDir = join(root, "curriculum");
  const contentDir = join(root, "content");
  mkdirSync(curriculumDir);
  mkdirSync(contentDir);
  const files: Record<string, string> = {
    "index.md": INDEX,
    "c01-c.md": C01,
    "c02-p.md": C02,
    "ch01-r.md": CH01,
    "ch02-t.md": CH02,
  };
  for (const [name, text] of Object.entries(files)) {
    writeFileSync(join(curriculumDir, name), text);
  }
  writeFileSync(join(contentDir, "chapters.json"), JSON.stringify(CHAPTERS));
  writeFileSync(join(contentDir, "elements.json"), JSON.stringify(ELEMENTS));
  return { root, contentDir, curriculumDir };
}
