// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1）
//   2〜6: 項目 1〜5 を 1 つずつ足す（s2〜s6 の文頭）
//
// 寄せ（Camera）: 1.2 倍。内容の範囲（いちばん長い項目の右端まで）の左右の余白をそろえる。y は 0。
//
// 動きの指示:
//   状態 2〜6: 各文の先頭で、項目が現れる（16 フレーム、下から 16px）。最後のシーンなので、終わりで消さない。
import type { ReactNode } from "react";
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -37, y: 0, scale: 1.2 };

const ITEMS: readonly ReactNode[] = [
  "配列の名前は、式の中で先頭の要素のアドレスになる",
  <>
    1 を足すと次の要素へ進み、<code>p[i]</code> は <code>*(p + i)</code>{" "}
    と同じ意味になる
  </>,
  "関数にはアドレスだけが渡るので、要素数も渡す",
  "ポインタ同士を引くと、要素いくつ分離れているかが分かる",
  <>
    文字列は先頭の文字を指すポインタで扱い、<code>{"'\\0'"}</code> までたどる
  </>,
];

// p（省ける）: 動きの進み具合。キーは i1〜i5（項目）。
export default function SummaryView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage layout="summary">
      <h1>このレッスンのまとめ</h1>
      <ul className="summary-list">
        {ITEMS.map((item, i) => (
          <li key={i} style={reveal(pv(p, `i${i + 1}`, state >= i + 2 ? 1 : 0))}>
            {item}
          </li>
        ))}
      </ul>
    </Stage>
  );
}
