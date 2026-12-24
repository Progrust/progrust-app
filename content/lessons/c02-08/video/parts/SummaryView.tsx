// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1）
//   2〜6: 項目 1〜5（s2〜s6 の文頭）
//
// 寄せ（Camera）: 1.2 倍。内容の範囲（いちばん長い項目の右端まで）の左右の余白をそろえる。
//
// 動きの指示:
//   状態 2〜6: 項目が現れる（16 フレーム、下から 16px）。最後のシーンなので、終わりで消さない。
import type { ReactNode } from "react";
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -89, y: -16, scale: 1.2 };

const ITEMS: readonly ReactNode[] = [
  "文字列リテラルは、書き換えてはいけない",
  <>
    複製は、文字数 + 1 の大きさを確保して、<code>strcpy</code> で写す
  </>,
  <>
    <code>strcat</code> は、文字列の終わりに、別の文字列をつなぐ
  </>,
  "書き込み先の大きさは、自分で確かめる",
  <>
    文字列の中身は、<code>strcmp</code> で比べる。同じなら 0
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
