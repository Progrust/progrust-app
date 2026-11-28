// エディタの C の字句の定義（ADR 0270）。
// Monaco の C/C++ の定義（monaco-editor/languages/definitions/cpp/cpp）に、デザインシステムの
// 字句の区分（design-system/progrust/README.md「コード」の C の表）を分ける規則を足す。
// 字句の名前は、テーマ（src/editor/editorTheme.ts）が色に当てる。
//   keyword → code-keyword、type → code-type、string → code-string、
//   function → code-function、comment → code-comment。
// 色を付けない字句（プリプロセッサの指令、数値、NULL・true・false、すべて大文字の名前、
// 演算子、ほかの名前）は、テーマに規則の無い名前（directive、number、identifier など）にする。
import type { languages } from "monaco-editor/editor/editor.api";

// キーワード（README の表のとおり）。
const KEYWORDS = [
  "if",
  "else",
  "for",
  "while",
  "do",
  "switch",
  "case",
  "default",
  "break",
  "continue",
  "return",
  "goto",
  "struct",
  "union",
  "enum",
  "typedef",
  "sizeof",
  "static",
  "const",
  "extern",
  "volatile",
  "register",
  "inline",
  "restrict",
];

// 型（README の表のとおり。`_t` で終わる名前と、大文字で始まり小文字を含む名前は、規則で分ける）。
const TYPE_KEYWORDS = [
  "int",
  "char",
  "short",
  "long",
  "float",
  "double",
  "void",
  "signed",
  "unsigned",
  "_Bool",
  "bool",
  "size_t",
  "FILE",
];

// 先頭に足す規則。Monaco の定義の規則より先に試す。
const ADDED_RULES: languages.IMonarchLanguageRule[] = [
  // `#include`。ヘッダーの名前は、続く状態（include）で分ける。
  [/^\s*#\s*include/, { token: "directive", next: "@include" }],
  // ほかのプリプロセッサの指令（`#` と指令の名前）。色を付けない。
  [/^\s*#\s*\w+/, "directive"],
  // 関数の名前（名前の後に `(` が続く）。キーワードと型は除く。
  [
    /[a-zA-Z_]\w*(?=\s*\()/,
    {
      cases: {
        "@keywords": "keyword",
        "@typeKeywords": "type",
        "@default": "function",
      },
    },
  ],
  // キーワード・型・`_t` で終わる名前・大文字で始まり小文字を含む名前（typedef で付けた名前など）。
  [
    /[a-zA-Z_]\w*/,
    {
      cases: {
        "@keywords": "keyword",
        "@typeKeywords": "type",
        "~\\w*_t": "type",
        "~[A-Z]\\w*": {
          cases: {
            "~[A-Z0-9_]+": "identifier",
            "@default": "type",
          },
        },
        "@default": "identifier",
      },
    },
  ],
];

// `#include` の後のヘッダーの名前（`<stdio.h>`・`"my.h"`）。全体を文字列にする。
const INCLUDE_STATE: languages.IMonarchLanguageRule[] = [
  [/[ \t]+/, ""],
  [/<[^<>]*>|"[^"]*"/, { token: "string", next: "@pop" }],
  // ヘッダーの名前でないときは、状態を抜ける。
  [/./, { token: "", next: "@pop" }],
];

// Monaco の C/C++ の定義に、規則を足した定義を返す。
export function extendCLanguage(
  base: languages.IMonarchLanguage,
): languages.IMonarchLanguage {
  return {
    ...base,
    tokenPostfix: ".c",
    keywords: KEYWORDS,
    typeKeywords: TYPE_KEYWORDS,
    tokenizer: {
      ...base.tokenizer,
      root: [...ADDED_RULES, ...base.tokenizer.root],
      include: INCLUDE_STATE,
    },
  };
}
