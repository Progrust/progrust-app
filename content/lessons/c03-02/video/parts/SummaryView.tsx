// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1 の「まとめ」）
//   2〜6: 項目 1〜5（s2 の「範囲の外」、s3 の「隣の変数」、s4 の「最後の添字」、s5 の「文字列」、s6 の「長さ」）
//
// 寄せ（Camera）: 1.2 倍。内容の範囲（いちばん長い項目の右端まで）の左右の余白をそろえる。
//
// 動きの指示:
//   状態 2〜6: 項目が現れる（16 フレーム、下から 16px）。最後のシーンなので、終わりで消さない。
import type { ReactNode } from "react";
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -103, y: -8, scale: 1.2 };

const ITEMS: readonly ReactNode[] = [
  "範囲の外を読み書きしても、C は止めない",
  "隣の変数が書き換わることも、異常終了することもある",
  "最後の添字は、要素数より 1 小さい",
  <>
    文字列を入れる領域には、<code>'\0'</code> の 1 バイトも要る
  </>,
  "長さを確かめない書き込みは、攻撃に使われうる",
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
