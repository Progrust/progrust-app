import { render } from "@testing-library/react";
import { expect, it } from "vitest";
import { CodeBlock } from "./CodeBlock";
import { CodeBlocksContext } from "./hooks";
import { tokenizeC, tokenizeRust } from "./highlight";

const classes = (src: string) =>
  tokenizeC(src)
    .filter((t) => t.cls !== null)
    .map((t) => [t.cls, t.text]);

it("C の字句を、表のとおりに分ける", () => {
  const src = [
    "#include <stdio.h>",
    "#define MAX 10",
    "typedef struct Node Node;",
    "static size_t n = 0x1F;",
    "int main(void) {",
    "  char *p = NULL;",
    "  bool ok = true;",
    '  printf("hi\\n");',
    "  return 0;",
    "}",
  ].join("\n");
  expect(
    tokenizeC(src)
      .map((t) => t.text)
      .join(""),
  ).toBe(src);
  expect(classes(src)).toEqual([
    ["tk-a", "#include"],
    ["tk-s", "<stdio.h>"],
    ["tk-a", "#define"],
    ["tk-n", "10"],
    ["tk-k", "typedef"],
    ["tk-k", "struct"],
    ["tk-t", "Node"],
    ["tk-t", "Node"],
    ["tk-k", "static"],
    ["tk-t", "size_t"],
    ["tk-n", "0x1F"],
    ["tk-t", "int"],
    ["tk-f", "main"],
    ["tk-t", "void"],
    ["tk-t", "char"],
    ["tk-n", "NULL"],
    ["tk-t", "bool"],
    ["tk-n", "true"],
    ["tk-f", "printf"],
    ["tk-s", '"hi\\n"'],
    ["tk-k", "return"],
    ["tk-n", "0"],
  ]);
});

it('#include "x.h" は、ヘッダーの名前を文字列にする', () => {
  expect(classes('#include "x.h"')).toEqual([
    ["tk-a", "#include"],
    ["tk-s", '"x.h"'],
  ]);
});

it("文字列の中の // と /* はコメントにしない", () => {
  expect(classes('char *s = "a // b /* c */";')).toEqual([
    ["tk-t", "char"],
    ["tk-s", '"a // b /* c */"'],
  ]);
});

it("複数行の /* */ と // をコメントにする", () => {
  expect(classes("/* a\n b */ int x; // c")).toEqual([
    ["tk-c", "/* a\n b */"],
    ["tk-t", "int"],
    ["tk-c", "// c"],
  ]);
});

it("文字 '\\0' と '\\'' を文字列と同じ区分にする", () => {
  expect(classes("c = '\\0'; d = '\\'';")).toEqual([
    ["tk-s", "'\\0'"],
    ["tk-s", "'\\''"],
  ]);
});

it("C の字句の分け方は、Rust の字句の分け方を変えない", () => {
  expect(
    tokenizeRust("fn main() { let a = 'a; }").map((t) => [t.cls, t.text]),
  ).toContainEqual(["tk-l", "'a"]);
});

it("language が c のコードブロックは、rust と同じように色分けされる", () => {
  const { container } = render(
    <CodeBlocksContext.Provider
      value={[{ id: "c1", language: "c", code: "int x = 1;" }]}
    >
      <CodeBlock block="c1" />
    </CodeBlocksContext.Provider>,
  );
  expect(container.querySelector("code.language-c .tk-t")?.textContent).toBe(
    "int",
  );
  expect(container.querySelector(".tk-n")?.textContent).toBe("1");
});
