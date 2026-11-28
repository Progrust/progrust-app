import { beforeAll, describe, expect, it, vi } from "vitest";
import { buildEditorTheme, THEME_VARIABLES } from "./editorTheme";
import { extendCLanguage } from "./cLanguage";

// Monaco の字句分けは DOM を使わないので、jsdom でも動く。
// Monaco は読み込むときに matchMedia を使うが、jsdom には無いので、先に用意する。
let monaco: typeof import("monaco-editor/editor/editor.api");

// 1 行のコードを字句に分け、[字句の文字列, 字句の名前] の並びにする（空白は除く）。
function tokens(line: string): [string, string][] {
  const [lineTokens] = monaco.editor.tokenize(line, "c-test");
  return lineTokens
    .map((token, index): [string, string] => [
      line.slice(token.offset, lineTokens[index + 1]?.offset ?? line.length),
      token.type.replace(/\.c$/, ""),
    ])
    .filter(([text]) => text.trim() !== "");
}

// 字句の名前から、デザインシステムのトークンの区分を引く（テーマの規則と同じ前方一致）。
// 色を付けない字句は null。
function category(token: string): string | null {
  const colors: Record<string, string> = {};
  for (const name of THEME_VARIABLES) {
    colors[name] = "#000000";
  }
  const variables: Record<string, string> = {
    "--code-keyword": "#010101",
    "--code-type": "#020202",
    "--code-string": "#030303",
    "--code-function": "#040404",
    "--code-comment": "#050505",
    "--code-macro": "#060606",
    "--ink": "#000000",
  };
  const theme = buildEditorTheme("light", {
    ...colors,
    ...variables,
  } as never);
  const names: Record<string, string> = {
    "010101": "code-keyword",
    "020202": "code-type",
    "030303": "code-string",
    "040404": "code-function",
    "050505": "code-comment",
    "060606": "code-macro",
  };
  // 前方一致で、いちばん長く当たる規則。
  const hit = theme.rules
    .filter(
      (rule) =>
        rule.token !== "" &&
        (token === rule.token || token.startsWith(`${rule.token}.`)),
    )
    .sort((a, b) => b.token.length - a.token.length)[0];
  return hit?.foreground === undefined ? null : (names[hit.foreground] ?? null);
}

// 1 行の字句を、[文字列, 区分] にする。
function categories(line: string): [string, string | null][] {
  return tokens(line).map(([text, token]) => [text, category(token)]);
}

// Monaco の読み込みは重く、全体を並行して動かすと既定の 10 秒を超えることがあるので、時間切れを延ばす。
beforeAll(async () => {
  vi.stubGlobal(
    "matchMedia",
    (query: string) =>
      ({
        matches: false,
        media: query,
        addEventListener: () => {},
        removeEventListener: () => {},
      }) as unknown as MediaQueryList,
  );
  monaco = await import("monaco-editor/editor/editor.api");
  const { conf, language } =
    await import("monaco-editor/languages/definitions/cpp/cpp");
  monaco.languages.register({ id: "c-test" });
  monaco.languages.setLanguageConfiguration("c-test", conf);
  monaco.languages.setMonarchTokensProvider(
    "c-test",
    extendCLanguage(language),
  );
}, 60_000);

describe("extendCLanguage（デザインシステムの C の表）", () => {
  it("#include の指令は色を付けず、ヘッダーの名前は文字列にする", () => {
    expect(categories("#include <stdio.h>")).toEqual([
      ["#include", null],
      ["<stdio.h>", "code-string"],
    ]);
    expect(categories('#include "node.h"')).toEqual([
      ["#include", null],
      ['"node.h"', "code-string"],
    ]);
  });

  it("ほかのプリプロセッサの指令（#define など）は、色を付けない", () => {
    expect(categories("#define MAX 10")).toEqual([
      ["#define", null],
      ["MAX", null],
      ["10", null],
    ]);
    expect(categories("#if defined(X)")[0]).toEqual(["#if", null]);
  });

  it("int main(void) は、型と関数の名前に分ける", () => {
    expect(categories("int main(void) {")).toEqual([
      ["int", "code-type"],
      ["main", "code-function"],
      ["(", null],
      ["void", "code-type"],
      [")", null],
      ["{", null],
    ]);
  });

  it("標準の型・_t で終わる名前・大文字で始まり小文字を含む名前は型", () => {
    expect(categories("size_t n;")[0]).toEqual(["size_t", "code-type"]);
    expect(categories("uint8_t b;")[0]).toEqual(["uint8_t", "code-type"]);
    expect(categories("FILE *fp;")[0]).toEqual(["FILE", "code-type"]);
    expect(categories("bool ok;")[0]).toEqual(["bool", "code-type"]);
    expect(categories("unsigned long x;")[0]).toEqual([
      "unsigned",
      "code-type",
    ]);
    expect(categories("typedef struct Node Node;")).toEqual([
      ["typedef", "code-keyword"],
      ["struct", "code-keyword"],
      ["Node", "code-type"],
      ["Node", "code-type"],
      [";", null],
    ]);
    expect(categories("} Node;")[1]).toEqual(["Node", "code-type"]);
  });

  it("キーワードは code-keyword", () => {
    for (const word of ["if", "else", "for", "while", "return", "sizeof"]) {
      expect(categories(`${word} x`)[0]).toEqual([word, "code-keyword"]);
    }
    expect(categories("static const int x;").slice(0, 3)).toEqual([
      ["static", "code-keyword"],
      ["const", "code-keyword"],
      ["int", "code-type"],
    ]);
  });

  it("名前の後に ( が続くものは関数。キーワードと型は関数にしない", () => {
    expect(categories('printf("hi");')).toEqual([
      ["printf", "code-function"],
      ["(", null],
      ['"hi"', "code-string"],
      [")", null],
      [";", null],
    ]);
    expect(categories("while (x) {}")[0]).toEqual(["while", "code-keyword"]);
    expect(categories("n = sizeof(int);")).toContainEqual([
      "sizeof",
      "code-keyword",
    ]);
    expect(categories("p = malloc (4);")).toContainEqual([
      "malloc",
      "code-function",
    ]);
  });

  it("文字列・文字は code-string、コメントは code-comment", () => {
    expect(categories("char c = 'a';")).toContainEqual(["'a'", "code-string"]);
    expect(categories("// コメント")).toEqual([
      ["// コメント", "code-comment"],
    ]);
    expect(categories("/* a */ x")[0]).toEqual(["/* a */", "code-comment"]);
  });

  it("数値・NULL・true・false・すべて大文字の名前・演算子・ほかの名前は色を付けない", () => {
    expect(categories("p = NULL;")).toEqual([
      ["p", null],
      ["=", null],
      ["NULL", null],
      [";", null],
    ]);
    expect(categories("x = 0x1F + 3.5f;")).toEqual([
      ["x", null],
      ["=", null],
      ["0x1F", null],
      ["+", null],
      ["3.5f", null],
      [";", null],
    ]);
    expect(categories("b = true || false;")).toEqual([
      ["b", null],
      ["=", null],
      ["true", null],
      ["||", null],
      ["false", null],
      [";", null],
    ]);
    expect(categories("n = BUF_SIZE;")).toContainEqual(["BUF_SIZE", null]);
  });

  it("複数行にまたがるコメントを、行をまたいで分ける", () => {
    const lines = monaco.editor.tokenize("/* a\nb */ int x;", "c-test");
    expect(lines[1][0].type.replace(/\.c$/, "")).toBe("comment");
  });
});
