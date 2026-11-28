// コードの字句の色分け（design-system/progrust-video/README.md「コードの色」）。
// ライブラリを使わず、Rust の字句だけを自作の走査で分ける（ADR 0188）。
// 実行時に外部から読み込まない。

// 字句の区分（クラス名。null は色を付けない）。
export type TokenClass =
  | "tk-k"
  | "tk-s"
  | "tk-m"
  | "tk-a"
  | "tk-t"
  | "tk-n"
  | "tk-l"
  | "tk-f"
  | "tk-c"
  | null;

export type Token = { cls: TokenClass; text: string };

const KEYWORDS = new Set([
  "as",
  "async",
  "await",
  "break",
  "const",
  "continue",
  "crate",
  "dyn",
  "else",
  "enum",
  "extern",
  "fn",
  "for",
  "if",
  "impl",
  "in",
  "let",
  "loop",
  "match",
  "mod",
  "move",
  "mut",
  "pub",
  "ref",
  "return",
  "self",
  "static",
  "struct",
  "super",
  "trait",
  "type",
  "unsafe",
  "use",
  "where",
  "while",
]);

const PRIMITIVES = new Set([
  "bool",
  "char",
  "f32",
  "f64",
  "i8",
  "i16",
  "i32",
  "i64",
  "i128",
  "isize",
  "str",
  "u8",
  "u16",
  "u32",
  "u64",
  "u128",
  "usize",
]);

const isIdentStart = (c: string | undefined) =>
  c !== undefined && /[\p{L}_]/u.test(c);
const isIdentPart = (c: string | undefined) =>
  c !== undefined && /[\p{L}\p{N}_]/u.test(c);
const isDigit = (c: string | undefined) => c !== undefined && /[0-9]/.test(c);

// 1 つの文字列を、字句に分ける。字句をつなげると、元の文字列になる。
export function tokenizeRust(src: string): Token[] {
  const tokens: Token[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") {
      tokens.push({ cls: null, text: plain });
      plain = "";
    }
  };
  const push = (cls: TokenClass, text: string) => {
    flush();
    tokens.push({ cls, text });
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];

    if (c === "/" && next === "/") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("tk-c", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "/" && next === "*") {
      let j = i + 2;
      let depth = 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "/" && src[j + 1] === "*") {
          depth++;
          j += 2;
        } else if (src[j] === "*" && src[j + 1] === "/") {
          depth--;
          j += 2;
        } else {
          j++;
        }
      }
      push("tk-c", src.slice(i, j));
      i = j;
      continue;
    }

    // 生文字列 r"…"・r#"…"#（b・c の接頭辞つきも）
    const raw = /^(?:br|cr|r)(#*)"/.exec(src.slice(i, i + 16));
    if (raw !== null && !isIdentPart(src[i - 1])) {
      const closing = `"${raw[1]}`;
      const end = src.indexOf(closing, i + raw[0].length);
      const j = end < 0 ? src.length : end + closing.length;
      push("tk-s", src.slice(i, j));
      i = j;
      continue;
    }

    if (
      c === '"' ||
      ((c === "b" || c === "c") && next === '"' && !isIdentPart(src[i - 1]))
    ) {
      let j = c === '"' ? i + 1 : i + 2;
      while (j < src.length && src[j] !== '"') {
        j += src[j] === "\\" ? 2 : 1;
      }
      j = Math.min(j + 1, src.length);
      push("tk-s", src.slice(i, j));
      i = j;
      continue;
    }

    if (c === "'") {
      // 文字（'a'・'\n'）か、ライフタイム（'a）か。
      const ch =
        /^'(?:\\(?:u\{[0-9a-fA-F_]+\}|x[0-9a-fA-F]{2}|.)|[^\\'])'/su.exec(
          src.slice(i, i + 16),
        );
      if (ch !== null) {
        push("tk-s", ch[0]);
        i += ch[0].length;
        continue;
      }
      if (isIdentStart(next)) {
        let j = i + 1;
        while (isIdentPart(src[j])) j++;
        push("tk-l", src.slice(i, j));
        i = j;
        continue;
      }
    }

    if (c === "#" && (next === "[" || (next === "!" && src[i + 2] === "["))) {
      let j = src.indexOf("[", i) + 1;
      let depth = 1;
      while (j < src.length && depth > 0) {
        if (src[j] === "[") depth++;
        else if (src[j] === "]") depth--;
        j++;
      }
      push("tk-a", src.slice(i, j));
      i = j;
      continue;
    }

    if (isDigit(c) && !isIdentPart(src[i - 1])) {
      let j = i + 1;
      while (j < src.length) {
        if (isIdentPart(src[j])) {
          j++;
        } else if (src[j] === "." && isDigit(src[j + 1])) {
          j++;
        } else {
          break;
        }
      }
      push("tk-n", src.slice(i, j));
      i = j;
      continue;
    }

    if (isIdentStart(c)) {
      let j = i + 1;
      while (isIdentPart(src[j])) j++;
      const word = src.slice(i, j);
      if (src[j] === "!" && src[j + 1] !== "=") {
        push("tk-m", `${word}!`);
        i = j + 1;
        continue;
      }
      if (word === "true" || word === "false") {
        push("tk-n", word);
      } else if (KEYWORDS.has(word)) {
        push("tk-k", word);
      } else if (PRIMITIVES.has(word) || /^\p{Lu}/u.test(word)) {
        push("tk-t", word);
      } else if (
        src[j] === "(" ||
        (src[j] === ":" && src.startsWith("::<", j))
      ) {
        push("tk-f", word);
      } else {
        plain += word;
      }
      i = j;
      continue;
    }

    plain += c;
    i++;
  }
  flush();
  return tokens;
}

// ---- C の字句（design-system/progrust-video/README.md「コードの色」の C の表。ADR 0270） ----

const C_KEYWORDS = new Set([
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
]);

const C_TYPES = new Set([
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
]);

// 1 つの C のソースを、字句に分ける。字句をつなげると、元の文字列になる。
export function tokenizeC(src: string): Token[] {
  const tokens: Token[] = [];
  let plain = "";
  const flush = () => {
    if (plain !== "") {
      tokens.push({ cls: null, text: plain });
      plain = "";
    }
  };
  const push = (cls: TokenClass, text: string) => {
    flush();
    tokens.push({ cls, text });
  };
  // 行の頭（空白だけが前にある）か。
  const atLineStart = (i: number) => {
    let k = i - 1;
    while (k >= 0 && (src[k] === " " || src[k] === "\t")) k--;
    return k < 0 || src[k] === "\n";
  };
  // 閉じる引用符までを読む。行をまたがない。閉じていなければ行末まで。
  const quoted = (i: number, quote: string) => {
    let j = i + 1;
    while (j < src.length && src[j] !== quote && src[j] !== "\n") {
      j += src[j] === "\\" ? 2 : 1;
    }
    if (src[j] === quote) j++;
    return Math.min(j, src.length);
  };

  let i = 0;
  while (i < src.length) {
    const c = src[i];
    const next = src[i + 1];

    if (c === "/" && next === "/") {
      let j = i;
      while (j < src.length && src[j] !== "\n") j++;
      push("tk-c", src.slice(i, j));
      i = j;
      continue;
    }
    if (c === "/" && next === "*") {
      const end = src.indexOf("*/", i + 2);
      const j = end < 0 ? src.length : end + 2;
      push("tk-c", src.slice(i, j));
      i = j;
      continue;
    }

    if (c === '"' || c === "'") {
      const j = quoted(i, c);
      push("tk-s", src.slice(i, j));
      i = j;
      continue;
    }

    if (c === "#" && atLineStart(i)) {
      const m = /^#[ \t]*[A-Za-z_]+/.exec(src.slice(i));
      if (m !== null) {
        push("tk-a", m[0]);
        i += m[0].length;
        if (/^#[ \t]*include$/.test(m[0])) {
          const h = /^[ \t]*(<[^>\n]*>)/.exec(src.slice(i));
          if (h !== null) {
            const space = h[0].length - h[1].length;
            if (space > 0) plain += h[0].slice(0, space);
            push("tk-s", h[1]);
            i += h[0].length;
          }
        }
        continue;
      }
    }

    if (
      (isDigit(c) || (c === "." && isDigit(next))) &&
      !isIdentPart(src[i - 1])
    ) {
      let j = i + 1;
      while (j < src.length) {
        if (isIdentPart(src[j]) || src[j] === ".") {
          j++;
        } else if (
          (src[j] === "+" || src[j] === "-") &&
          (/^0[xX]/.test(src.slice(i, j))
            ? /[pP]/.test(src[j - 1])
            : /[eE]/.test(src[j - 1]))
        ) {
          j++;
        } else {
          break;
        }
      }
      push("tk-n", src.slice(i, j));
      i = j;
      continue;
    }

    if (isIdentStart(c)) {
      let j = i + 1;
      while (isIdentPart(src[j])) j++;
      const word = src.slice(i, j);
      if (word === "NULL" || word === "true" || word === "false") {
        push("tk-n", word);
      } else if (C_KEYWORDS.has(word)) {
        push("tk-k", word);
      } else if (
        C_TYPES.has(word) ||
        word.endsWith("_t") ||
        (/^\p{Lu}/u.test(word) && /\p{Ll}/u.test(word))
      ) {
        push("tk-t", word);
      } else if (src[j] === "(") {
        push("tk-f", word);
      } else {
        plain += word;
      }
      i = j;
      continue;
    }

    plain += c;
    i++;
  }
  flush();
  return tokens;
}

// 字句の列を、行ごとに分ける（複数行にまたがる字句は、行ごとに切る）。
export function splitLines(tokens: Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const token of tokens) {
    const parts = token.text.split("\n");
    parts.forEach((part, index) => {
      if (index > 0) lines.push([]);
      if (part !== "")
        lines[lines.length - 1].push({ cls: token.cls, text: part });
    });
  }
  return lines;
}

// ---- rustc の出力（language が text）の色付け ----

export type OutputClass =
  | "out-error"
  | "out-warning"
  | "out-note"
  | "out-loc"
  | "out-caret"
  | "out-help"
  | null;

export type OutputToken = { cls: OutputClass; text: string };

// clang の診断の見出し（`main.c:12:25: error: …`）。rustc の見出しとは、行頭が位置であることで区別する。
const CLANG_HEADING =
  /^(\s*)((?:[A-Za-z]:)?[^\s:]+:\d+(?::\d+)?:)(\s+)(fatal error|error|warning|note|remark)(:)(.*)$/;

const nonEmpty = (tokens: OutputToken[]): OutputToken[] =>
  tokens.filter((t) => t.text !== "");

// メモリの検査（AddressSanitizer・UndefinedBehaviorSanitizer）の報告の行。当てはまらなければ null。
function tokenizeSanitizerLine(line: string): OutputToken[] | null {
  const asan = /^(.*?)(ERROR: AddressSanitizer: \S+)(.*)$/.exec(line);
  if (asan !== null) {
    return nonEmpty([
      { cls: null, text: asan[1] },
      { cls: "out-error", text: asan[2] },
      { cls: null, text: asan[3] },
    ]);
  }
  if (/^SUMMARY: (?:AddressSanitizer|UndefinedBehaviorSanitizer):/.test(line)) {
    return [{ cls: "out-error", text: line }];
  }
  const ub = /^(\s*)(\S+:\d+:\d+:)(\s+)(runtime error:)(.*)$/.exec(line);
  if (ub !== null) {
    return nonEmpty([
      { cls: null, text: ub[1] },
      { cls: "out-loc", text: ub[2] },
      { cls: null, text: ub[3] },
      { cls: "out-error", text: ub[4] },
      { cls: null, text: ub[5] },
    ]);
  }
  if (
    /^\s*(?:freed|previously allocated) by thread T\d+ here:\s*$/.test(line)
  ) {
    return [{ cls: "out-note", text: line }];
  }
  const frame = /^(\s*#\d+\s.*?)(main\.c:\d+(?::\d+)?)(\S*\s*)$/.exec(line);
  if (frame !== null) {
    return nonEmpty([
      { cls: null, text: frame[1] },
      { cls: "out-loc", text: frame[2] },
      { cls: null, text: frame[3] },
    ]);
  }
  return null;
}

// 出力を行ごとに解析して、行ごとの字句にする。
export function tokenizeOutput(lines: readonly string[]): OutputToken[][] {
  // 直前の見出しが warning か（`^^^` の色を決める）。
  let inWarning = false;
  // 直前の見出しが clang の診断か（`^`・`~` の行と、修正の案の行の扱いを決める）。
  let inClang = false;
  // 直前の行が clang の `^` の行か（次の行が修正の案か）。
  let afterCaret = false;
  return lines.map((line): OutputToken[] => {
    const wasAfterCaret = afterCaret;
    afterCaret = false;

    const sanitizer = tokenizeSanitizerLine(line);
    if (sanitizer !== null) {
      inClang = false;
      return sanitizer;
    }

    const clang = CLANG_HEADING.exec(line);
    if (clang !== null) {
      const [, indent, loc, gap, kind, colon, rest] = clang;
      inClang = true;
      inWarning = kind === "warning";
      return nonEmpty([
        { cls: null, text: indent },
        { cls: "out-loc", text: loc },
        { cls: null, text: gap },
        {
          cls:
            kind === "warning"
              ? "out-warning"
              : kind === "note" || kind === "remark"
                ? "out-note"
                : "out-error",
          text: kind + colon,
        },
        { cls: "out-note", text: rest },
      ]);
    }

    const heading = /^(\s*)(error|warning)(\[[A-Za-z0-9]+\])?(:)(.*)$/.exec(
      line,
    );
    if (heading !== null) {
      const [, indent, kind, code = "", colon, rest] = heading;
      inClang = false;
      inWarning = kind === "warning";
      return [
        { cls: null, text: indent },
        { cls: inWarning ? "out-warning" : "out-error", text: kind + code },
        { cls: "out-note", text: colon + rest },
      ].filter((t) => t.text !== "") as OutputToken[];
    }
    if (/^\s*-->/.test(line)) {
      return [{ cls: "out-loc", text: line }];
    }
    const note = /^(\s*(?:=\s+)?)(note|help)(:)(.*)$/.exec(line);
    if (note !== null) {
      const [, lead, kind, colon, rest] = note;
      return [
        { cls: "out-loc", text: lead },
        { cls: kind === "help" ? "out-help" : "out-note", text: kind + colon },
        { cls: null, text: rest },
      ].filter((t) => t.text !== "") as OutputToken[];
    }
    const gutter = /^(\s*)(\d*)(\s*\|)(.*)$/.exec(line);
    if (gutter !== null) {
      const [, indent, num, bar, rest] = gutter;
      const head: OutputToken[] = [
        { cls: null, text: indent },
        { cls: "out-loc", text: num + bar },
      ];
      if (inClang && num === "") {
        // clang の `^`・`~` の行と、続く修正の案の行。
        const mark = /^(\s*)([~^][~^ ]*)$/.exec(rest);
        if (mark !== null) {
          afterCaret = true;
          head.push(
            { cls: null, text: mark[1] },
            { cls: inWarning ? "out-warning" : "out-caret", text: mark[2] },
          );
          return head.filter((t) => t.text !== "");
        }
        const fix = /^(\s*)(\S.*)$/.exec(rest);
        if (wasAfterCaret && fix !== null) {
          head.push(
            { cls: null, text: fix[1] },
            { cls: "out-help", text: fix[2] },
          );
          return head.filter((t) => t.text !== "");
        }
      }
      const marker = /^(\s*)(\^+|-+)(.*)$/.exec(rest);
      if (num === "" && marker !== null) {
        const cls: OutputClass =
          marker[2][0] === "^"
            ? inWarning
              ? "out-warning"
              : "out-caret"
            : "out-loc";
        head.push(
          { cls: null, text: marker[1] },
          { cls, text: marker[2] + marker[3] },
        );
      } else {
        head.push({ cls: null, text: rest });
      }
      return head.filter((t) => t.text !== "");
    }
    return line === "" ? [] : [{ cls: null, text: line }];
  });
}
