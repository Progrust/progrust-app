// 同じ位置で入れ替える callout（README「1 画面に載せる量」「動きの種類と速さ」の「入れ替える」）。
// items を同じ位置に重ねて置き、それぞれの進み具合（t: 現れる、out: 消える。0〜1）で出す。
// 場所は、最初の callout の大きさで取る（後の callout は、その上に重ねる。下にはほかのものを置かない）。
// どの callout も列の幅いっぱいにし（lesson.css の .swap-callout）、入れ替えても箱の幅が変わらないようにする。
import type { ReactNode } from "react";
import { inOut } from "./Stage";

export function SwapCallout({
  items,
}: {
  items: readonly {
    kind: "info" | "tip" | "warn" | "ng" | "ok";
    text: ReactNode;
    t: number;
    out?: number;
  }[];
}) {
  return (
    <div className="swap-callout" style={{ position: "relative", width: "100%" }}>
      {items.map((item, i) => (
        <div
          key={i}
          className={`callout ${item.kind}`}
          style={{
            ...(i === 0 ? {} : { position: "absolute", left: 0, right: 0, top: 0 }),
            ...inOut(item.t, item.out ?? 0),
          }}
        >
          {item.text}
        </div>
      ))}
    </div>
  );
}
