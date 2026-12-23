import { render } from "@testing-library/react";
import { expect, it } from "vitest";

import { Markdown } from "./Markdown";

const SOURCE = "```rust\nfn main() {}\n```";

it("色分けを求めなければ、Rust のコードブロックに色のクラスを付けない", () => {
  const { container } = render(<Markdown source={SOURCE} />);
  expect(container.querySelector(".tk-k")).toBeNull();
  expect(container.querySelector("pre.pg-code")).not.toBeNull();
});

it("色分けを求めると、Rust のコードブロックだけに色のクラスを付ける", () => {
  const { container } = render(
    <Markdown
      source={`${SOURCE}\n\n\`\`\`text\nfn\n\`\`\`\n\n\`fn\``}
      highlight
    />,
  );
  expect(container.querySelectorAll(".tk-k")).toHaveLength(1);
});

it("色分けを求めると、C のコードブロックにも色のクラスを付ける", () => {
  const { container } = render(
    <Markdown
      source={"```c\n#include <stdio.h>\nint main(void) { return 0; }\n```"}
      highlight
    />,
  );
  expect(container.querySelector(".tk-a")?.textContent).toBe("#include");
  expect(container.querySelector(".tk-s")?.textContent).toBe("<stdio.h>");
  expect(container.querySelectorAll(".tk-k")).toHaveLength(1);
  expect(container.querySelectorAll(".tk-t")).toHaveLength(2);
});

it("色分けを求めなければ、C のコードブロックに色のクラスを付けない", () => {
  const { container } = render(<Markdown source={"```c\nint x = 1;\n```"} />);
  expect(container.querySelector(".tk-t")).toBeNull();
});

const html = (source: string) =>
  render(<Markdown source={source} />).container.querySelector(".pg-prose")!
    .innerHTML;

it("表を、見出しとセルのある table にする", () => {
  const { container } = render(
    <Markdown
      source={
        "| 番号 | 操作 |\n| --- | --- |\n| `0` | 終わり |\n| `1` | **チャージ**する |"
      }
    />,
  );
  const texts = (selector: string) =>
    [...container.querySelectorAll(selector)].map((cell) => cell.textContent);
  expect(texts("table > thead > tr > th")).toEqual(["番号", "操作"]);
  expect(texts("table > tbody > tr > td")).toEqual([
    "0",
    "終わり",
    "1",
    "チャージする",
  ]);
  expect(container.querySelector("td > code")?.textContent).toBe("0");
  expect(container.querySelector("td > strong")?.textContent).toBe("チャージ");
});

it("表の中でも、生の HTML は捨てる", () => {
  const { container } = render(
    <Markdown
      source={'| a |\n| --- |\n| <b>太字</b><img src="x" onerror="alert(1)"> |'}
    />,
  );
  expect(container.querySelector("td")?.innerHTML).toBe("太字");
});

it("表の中でも、リンクは文字だけを表示する", () => {
  const { container } = render(
    <Markdown source={"| a |\n| --- |\n| [公式](https://example.com) |"} />,
  );
  expect(container.querySelector("td")?.innerHTML).toBe("公式");
});

it.each([
  ["`~` 1 つ", "3~5 と 7~9 の範囲"],
  ["`~~`", "~~消す~~ 文"],
])("取り消し線（%s）は読まず、文字のまま出す", (_, source) => {
  expect(html(source)).toBe(`<p>${source}</p>`);
});

it("タスクリストは読まず、チェックボックスを出さない", () => {
  const { container } = render(<Markdown source={"- [ ] 前\n- [x] 後"} />);
  expect(
    [...container.querySelectorAll("li")].map((item) => item.innerHTML),
  ).toEqual(["[ ] 前", "[x] 後"]);
});

it("脚注は読まず、見出しも画面の中へのリンクも足さない", () => {
  expect(html("本文[^1]です\n\n[^1]: 脚注の 説明")).toBe(
    "<p>本文[^1]です</p>\n<p>[^1]: 脚注の 説明</p>",
  );
});

it("URL とメールアドレスは文字だけを表示し、直後の強調もそのまま効く", () => {
  expect(html("https://example.com/を**見る**こと")).toBe(
    "<p>https://example.com/を<strong>見る</strong>こと</p>",
  );
  expect(html("www.example.com と a@example.com")).toBe(
    "<p>www.example.com と a@example.com</p>",
  );
});
