// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（5 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ
//   2〜6: 項目 1〜5 を 1 つずつ足す
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜746、y 64〜525。5 項目なので 1.2 倍（高さで決まる）。左右の余白をそろえた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている（s1）。
//   状態 2: s2 の先頭で、項目 1 が現れる（18 フレーム、下から 16px）。
//   状態 3: s3 の先頭で、項目 2 が現れる（同じ）。
//   状態 4: s4 の先頭で、項目 3 が現れる（同じ）。
//   状態 5: s5 の先頭で、項目 4 が現れる（同じ）。
//   状態 6: s6 の先頭で、項目 5 が現れる（同じ）。
//   最後のシーンなので、終わりで消さない。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: -124, y: 0, scale: 1.2 };

const ITEMS = [
  "GC のある言語は、実行中に自動で解放する",
  "C は、解放をコードに書き、誤りは見逃されやすい",
  "Rust は、GC なしで、多くの誤りを実行前に止める",
  "C で体験した誤りを、Rust の章で振り返る",
  "C の演習は、提出でメモリの誤りを検査する",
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
