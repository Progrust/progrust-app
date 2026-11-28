import { render } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CodeBlock } from "./CodeBlock";
import { CodeBlocksContext, type CodeBlockData } from "./hooks";
import { tokenizeOutput, tokenizeRust } from "./highlight";

function renderBlock(blocks: CodeBlockData[], block: string) {
  return render(
    <CodeBlocksContext.Provider value={blocks}>
      <CodeBlock block={block} />
    </CodeBlocksContext.Provider>,
  );
}

const lns = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLElement>(".line")).map((l) =>
    l.getAttribute("data-ln"),
  );

it("start_line が 118 のコードブロックは、行番号が 118 から表示される", () => {
  const { container } = renderBlock(
    [
      {
        id: "main",
        language: "rust",
        start_line: 118,
        code: "fn main() {\n    let x = 5;\n}",
      },
    ],
    "main",
  );
  expect(lns(container)).toEqual(["118", "119", "120"]);
});

it("start_line を省くと、行番号は 1 から表示される", () => {
  const { container } = renderBlock(
    [{ id: "a", language: "python", code: "a = 1\nb = 2" }],
    "a",
  );
  expect(lns(container)).toEqual(["1", "2"]);
});

it("diff では、削除行に行番号が表示されず、ほかの行は変更後のファイルの行番号で表示される", () => {
  const { container } = renderBlock(
    [
      {
        id: "fix",
        language: "rust",
        start_line: 12,
        diff: true,
        code: '     let s1 = String::from("hi");\n-    let s2 = s1;\n+    let s2 = s1.clone();\n     println!("{s1} {s2}");',
      },
    ],
    "fix",
  );
  expect(lns(container)).toEqual(["12", "", "13", "14"]);
  const lines = container.querySelectorAll(".line");
  expect(lines[1]).toHaveClass("is-del");
  expect(lines[2]).toHaveClass("is-add");
  expect(container.querySelector("code")).toHaveAttribute("data-diff");
  expect(lines[2].textContent).toBe("    let s2 = s1.clone();");
});

it("diff の空の行は、変わらない行として行番号が付く", () => {
  const { container } = renderBlock(
    [{ id: "d", language: "rust", diff: true, code: " a\n\n+b" }],
    "d",
  );
  expect(lns(container)).toEqual(["1", "2", "3"]);
});

it("language が text のコードブロックには、行番号が表示されない", () => {
  const { container } = renderBlock(
    [
      {
        id: "error",
        language: "text",
        code: "error[E0382]: x\n --> src/main.rs:4:16",
      },
    ],
    "error",
  );
  expect(lns(container)).toEqual(["", ""]);
  expect(container.querySelector("code")).toHaveClass("language-text");
});

it("code_blocks にない id を block に指定すると、描画時にエラーになる", () => {
  const spy = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(() => renderBlock([], "none")).toThrow(/none/);
  spy.mockRestore();
});

it("label は pre の data-label になる", () => {
  const { container } = renderBlock(
    [{ id: "a", label: "src/main.rs", language: "rust", code: "x" }],
    "a",
  );
  expect(container.querySelector("pre")).toHaveAttribute(
    "data-label",
    "src/main.rs",
  );
});

it("rust だけ字句に色分けされ、ほかの言語と plaintext はされない", () => {
  const code = 'let s = "hi";';
  const rust = renderBlock([{ id: "a", language: "rust", code }], "a");
  expect(rust.container.querySelector(".tk-k")?.textContent).toBe("let");
  expect(rust.container.querySelector(".tk-s")?.textContent).toBe('"hi"');
  rust.unmount();
  for (const language of ["python", "plaintext"]) {
    const other = renderBlock([{ id: "a", language, code }], "a");
    expect(other.container.querySelector('[class^="tk-"]')).toBeNull();
    other.unmount();
  }
});

it("rust の字句を区分ごとに分ける", () => {
  const src =
    "#[derive(Debug)]\nfn f<'a>(x: &'a str) -> i32 { println!(\"{x}\"); let c = 'z'; // 注\n    String::new(); g(0x1F); true }";
  const tokens = tokenizeRust(src);
  expect(tokens.map((t) => t.text).join("")).toBe(src);
  const pick = (cls: string) =>
    tokens.filter((t) => t.cls === cls).map((t) => t.text);
  expect(pick("tk-a")).toEqual(["#[derive(Debug)]"]);
  expect(pick("tk-k")).toEqual(["fn", "let"]);
  expect(pick("tk-l")).toEqual(["'a", "'a"]);
  expect(pick("tk-m")).toEqual(["println!"]);
  expect(pick("tk-s")).toEqual(['"{x}"', "'z'"]);
  expect(pick("tk-c")).toEqual(["// 注"]);
  expect(pick("tk-t")).toEqual(["str", "i32", "String"]);
  expect(pick("tk-n")).toEqual(["0x1F", "true"]);
  expect(pick("tk-f")).toEqual(["new", "g"]);
});

it("複数行の文字列・コメントは、行ごとに色が付く", () => {
  const { container } = renderBlock(
    [{ id: "a", language: "rust", code: '/* a\n b */ "x\ny"' }],
    "a",
  );
  const lines = container.querySelectorAll(".line");
  expect(lines).toHaveLength(3);
  expect(lines[0].querySelector(".tk-c")?.textContent).toBe("/* a");
  expect(lines[1].querySelector(".tk-s")?.textContent).toBe('"x');
});

it("rustc の出力を、種類ごとに色付けする", () => {
  const tokens = tokenizeOutput([
    "error[E0382]: borrow of moved value: `s1`",
    " --> src/main.rs:4:16",
    "  |",
    '4 |     println!("{s1}");',
    "  |                ^^ value borrowed here after move",
    "  = help: consider cloning",
    "warning: unused",
  ]);
  expect(tokens[0][0]).toEqual({ cls: "out-error", text: "error[E0382]" });
  expect(tokens[0][1].cls).toBe("out-note");
  expect(tokens[1]).toEqual([
    { cls: "out-loc", text: " --> src/main.rs:4:16" },
  ]);
  expect(tokens[3].find((t) => t.cls === "out-loc")?.text).toBe("4 |");
  expect(tokens[4].some((t) => t.cls === "out-caret")).toBe(true);
  expect(tokens[5].some((t) => t.cls === "out-help")).toBe(true);
  expect(tokens[6][0].cls).toBe("out-warning");
});

const cat = (line: ReturnType<typeof tokenizeOutput>[number]) =>
  line.map((t) => `${t.cls ?? "-"}:${t.text}`);

it("clang の診断（error・warning・note と ^ の行、修正の案）を色付けする", () => {
  const t = tokenizeOutput([
    "main.c:12:25: error: expected ';' after expression",
    '   12 |     printf("%d\\n", f(1))',
    "      |                         ^",
    "      |                         ;",
    "main.c:5:7: warning: unused variable 'x' [-Wunused-variable]",
    "    5 |     int x = 1;",
    "      |         ^",
    "main.c:3:5: note: declared here",
    "    3 |     int y;",
    "      |     ~~~~^",
  ]);
  expect(t[0]).toEqual([
    { cls: "out-loc", text: "main.c:12:25:" },
    { cls: null, text: " " },
    { cls: "out-error", text: "error:" },
    { cls: "out-note", text: " expected ';' after expression" },
  ]);
  expect(t[1][0]).toEqual({ cls: null, text: "   " });
  expect(t[1][1]).toEqual({ cls: "out-loc", text: "12 |" });
  expect(t[1].slice(2).every((x) => x.cls === null)).toBe(true);
  expect(t[2].find((x) => x.text === "^")?.cls).toBe("out-caret");
  expect(t[3].find((x) => x.text === ";")?.cls).toBe("out-help");
  expect(t[4][2]).toEqual({ cls: "out-warning", text: "warning:" });
  expect(t[5].slice(2).every((x) => x.cls === null)).toBe(true);
  expect(t[6].find((x) => x.text === "^")?.cls).toBe("out-warning");
  expect(t[7][2]).toEqual({ cls: "out-note", text: "note:" });
  expect(t[9].find((x) => x.text === "~~~~^")?.cls).toBe("out-caret");
});

it("AddressSanitizer・UndefinedBehaviorSanitizer の報告を色付けする", () => {
  const t = tokenizeOutput([
    "==123==ERROR: AddressSanitizer: heap-use-after-free on address 0x1",
    "READ of size 4 at 0x1 thread T0",
    "    #0 0x000100d94980 in main main.c:8",
    "    #1 0x000199 in start+0x1 (dyld:arm64e+0x1)",
    "freed by thread T0 here:",
    "    #1 0x000100d948f8 in main main.c:7",
    "previously allocated by thread T0 here:",
    "SUMMARY: AddressSanitizer: heap-use-after-free main.c:8 in main",
    "main.c:6:11: runtime error: signed integer overflow: 1 + 1",
    "SUMMARY: UndefinedBehaviorSanitizer: undefined-behavior main.c:6:11",
  ]);
  expect(cat(t[0]).slice(0, 2)).toEqual([
    "-:==123==",
    "out-error:ERROR: AddressSanitizer: heap-use-after-free",
  ]);
  expect(t[1]).toEqual([
    { cls: null, text: "READ of size 4 at 0x1 thread T0" },
  ]);
  expect(cat(t[2])).toEqual([
    "-:    #0 0x000100d94980 in main ",
    "out-loc:main.c:8",
  ]);
  expect(t[3].every((x) => x.cls === null)).toBe(true);
  expect(t[4]).toEqual([{ cls: "out-note", text: "freed by thread T0 here:" }]);
  expect(t[5][1]).toEqual({ cls: "out-loc", text: "main.c:7" });
  expect(t[6][0].cls).toBe("out-note");
  expect(t[7]).toEqual([{ cls: "out-error", text: t[7][0].text }]);
  expect(cat(t[8]).slice(0, 4)).toEqual([
    "out-loc:main.c:6:11:",
    "-: ",
    "out-error:runtime error:",
    "-: signed integer overflow: 1 + 1",
  ]);
  expect(t[9][0].cls).toBe("out-error");
});

it("clang の診断の後でも、rustc の出力の色付けは変わらない", () => {
  const t = tokenizeOutput([
    "main.c:1:1: warning: x",
    "error[E0382]: moved",
    "  |",
    "4 |     let a = s;",
    "  |             ^ here",
    "  |             - note",
  ]);
  expect(t[1][0]).toEqual({ cls: "out-error", text: "error[E0382]" });
  expect(t[4].some((x) => x.cls === "out-caret")).toBe(true);
  expect(t[5].some((x) => x.cls === "out-loc" && x.text.startsWith("-"))).toBe(
    true,
  );
});
