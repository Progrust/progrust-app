// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1）
//   2〜6: 項目 1〜5 を 1 つずつ足す（s2〜s6）
//
// 寄せ（Camera）: 5 項目なので 1.2 倍。内容の範囲（いちばん長い項目の右端まで）の左右の余白をそろえる。y は 0。
//
// 動きの指示:
//   状態 2〜6: 各文の先頭で、項目が現れる（18 フレーム、下から 16px）。
//   最後のシーンなので、終わりで消さない。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -173, y: 0, scale: 1.2 };

const ITEMS = [
  "整数同士の除算は、小数を切り捨てる",
  "計算の型は、計算する値の型で決まる",
  "値の型は、暗黙の型変換やキャストで変わる",
  "printf の書式は、値の型に合わせる",
  "符号付き整数のあふれは、結果が決まらない",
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
          <li key={item} style={reveal(pv(p, `i${i + 1}`, state >= i + 2 ? 1 : 0))}>
            {item}
          </li>
        ))}
      </ul>
    </Stage>
  );
}
