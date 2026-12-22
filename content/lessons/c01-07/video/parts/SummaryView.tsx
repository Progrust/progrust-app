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

export const camera: CameraView = { x: -83, y: 0, scale: 1.2 };

const ITEMS = [
  <>関数の定義には、戻り値の型と、引数ごとの型を書く</>,
  <>
    値を返さない関数は、戻り値の型を <code>void</code> にする
  </>,
  <>後ろで定義する関数は、先にプロトタイプ宣言を書く</>,
  <>引数には値のコピーが渡り、呼び出し元の変数は変わらない</>,
  <>ローカル変数は、宣言から、囲む波括弧の終わりまで使える</>,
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
