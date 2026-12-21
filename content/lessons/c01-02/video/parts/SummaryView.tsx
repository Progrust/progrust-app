// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1）
//   2〜6: 項目 1〜5 を 1 つずつ足す（s2〜s6）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   5 項目なので 1.2 倍。内容の範囲は x 72〜870 ほど、y 64〜525。左右の余白をそろえた。
//
// 動きの指示:
//   状態 2〜6: 各文の先頭で、項目が現れる（18 フレーム、下から 16px）。
//   最後のシーンなので、終わりで消さない。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -62, y: 0, scale: 1.2 };

const ITEMS = [
  <>コンパイルして実行ファイルを作ってから、実行する</>,
  <>
    main から始まり、printf で出力し、<code>\n</code> で改行する
  </>,
  <>main の戻り値が終了コードになり、0 は正常な終了を表す</>,
  <>誤りは、コンパイルエラー・警告・実行時エラーの 3 つに分かれる</>,
  <>警告は、実行できても放っておかずに直す</>,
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
