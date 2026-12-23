// 教材の Markdown（問題文など）と、質疑応答の回答などの表示（ADR 0228、ADR 0370）。
// react-markdown で React の要素にする。生の HTML は表示せずに捨てる（skipHtml）。
// 読むのは、CommonMark と、GFM の表だけである。
// 本文の見た目はデザインシステムの ProblemPanel（.pg-prose）と CodeBlock（.pg-code）に従う。
import type { ReactNode } from "react";
import ReactMarkdown, { type Components, type Options } from "react-markdown";
import remarkGfm from "remark-gfm";

import { tokenizeC, tokenizeRust } from "../video/highlight";

type RemarkPlugins = NonNullable<Options["remarkPlugins"]>;

// remark-gfm が足す構文のうち、表（table）のほかを止める名前。名前は micromark の GFM の拡張が付けたもの。
// 止めないと、「3~5 と 7~9」が取り消し線になり、脚注が英語の見出しを足し、
// URL の直後の「**」が URL の一部になる（ADR 0370）。
const DISABLED_GFM = [
  "strikethrough",
  "tasklistCheck",
  "gfmFootnoteDefinition",
  "gfmFootnoteCall",
  "gfmPotentialFootnoteCall",
  "wwwAutolink",
  "protocolAutolink",
  "emailAutolink",
];

const REMARK_PLUGINS: RemarkPlugins = [
  remarkGfm,
  function tableOnly() {
    // この項目の型は、直接の依存でない remark-parse が持つので、ここで書く。
    const data = this.data() as { micromarkExtensions?: unknown[] };
    (data.micromarkExtensions ??= []).push({ disable: { null: DISABLED_GFM } });
  },
];

// リンクは、文字だけを表示する。押すと、アプリの画面（WebView）がリンク先に移ってしまうため。
const link: Components["a"] = ({ children }) => <>{children}</>;

// `rust`・`c` のコードブロックを、字句ごとに色分けする（ADR 0188）。インラインのコードと、ほかの言語は、そのまま出す。
// 閉じていないコードブロックも、届いている分だけを色分けする。
const highlightedCode: Components["code"] = ({ className, children }) => {
  const isRust =
    className !== undefined && /(^|\s)language-rust(\s|$)/.test(className);
  const isC =
    className !== undefined && /(^|\s)language-c(\s|$)/.test(className);
  if ((!isRust && !isC) || typeof children !== "string") {
    return <code className={className}>{children}</code>;
  }
  const tokenize = isC ? tokenizeC : tokenizeRust;
  const parts: ReactNode[] = tokenize(children).map((token, index) =>
    token.cls === null ? (
      token.text
    ) : (
      <span key={index} className={token.cls}>
        {token.text}
      </span>
    ),
  );
  return <code className={className}>{parts}</code>;
};

function components(onBg: boolean, highlight: boolean): Components {
  return {
    // コードブロックは、デザインシステムの CodeBlock の面にする（地の面の上では pg-code--on-bg）。
    pre: ({ children }) => (
      <pre className={onBg ? "pg-code pg-code--on-bg" : "pg-code"}>
        {children}
      </pre>
    ),
    a: link,
    ...(highlight ? { code: highlightedCode } : {}),
  };
}

const PLAIN = components(false, false);
const PLAIN_ON_BG = components(true, false);
const HIGHLIGHT = components(false, true);
const HIGHLIGHT_ON_BG = components(true, true);

export function Markdown({
  source,
  onBg = false,
  highlight = false,
}: {
  source: string;
  // 地の面の上に置くか。
  onBg?: boolean;
  // `rust` のコードブロックを色分けするか。質疑応答の回答だけが使う。問題文・解説は色分けしない。
  highlight?: boolean;
}) {
  const map = highlight
    ? onBg
      ? HIGHLIGHT_ON_BG
      : HIGHLIGHT
    : onBg
      ? PLAIN_ON_BG
      : PLAIN;
  return (
    <div className={onBg ? "pg-prose pg-prose--on-bg" : "pg-prose"}>
      <ReactMarkdown skipHtml remarkPlugins={REMARK_PLUGINS} components={map}>
        {source}
      </ReactMarkdown>
    </div>
  );
}
