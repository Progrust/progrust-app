// シーン memory（メモリの確保と解放）の見た目の部品。
//
// 見出しの下に流れの図（確保する → 使う → 解放する）、その下に箇条書き（誤りの 2 つ）を置く。
// 位置を固定して組む（../lesson.css の flow-figure・flow-below）。図は c-manual と同じ形・同じ位置。
// 箇条書きの後半（「→」から後ろ）は、前半が出た位置から動かさずに、右に足す（場所を取ったまま隠しておく）。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 箱「確保する」
//   3: ＋ 矢印と箱「使う」
//   4: ＋ 矢印と箱「解放する」
//   5: ＋ 箇条書き 1 の前半「解放を忘れる」
//   6: ＋ 箇条書き 1 の後半「→ メモリリーク」
//   7: ＋ 箇条書き 2 の前半「解放した後に使う」
//   8: ＋ 箇条書き 2 の後半「→ 解放後の使用」
// 誤りの名前は strong の c-ng（× が付く）。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。c-manual と同じ値。
//   内容の範囲は x 72〜900（c-manual の callout の右端まで）、y 64〜398。README「寄せ方」の決め方で、
//   左右に 40 以上の余白が残る最大の 1.35 倍にし、左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: m1 の「確保して」で、箱「確保する」が現れる（図の中の部品。12 フレーム、不透明度だけ）。
//   状態 3: m1 の 1 つ目の「使い」（「確保して使い」の「使い」）で、矢印を根元から描き（18 フレーム）、
//           箱「使う」が現れる（12 フレーム）。
//   状態 4: m1 の「解放して」で、矢印を根元から描き、箱「解放する」が現れる（状態 3 と同じ）。
//   状態 5: m2 の「解放を忘れると」で、箇条書き 1 の前半が現れる（16 フレーム、下から 16px）。
//   状態 6: m2 の「メモリリーク」で、箇条書き 1 の後半が現れる（16 フレーム。その場で、不透明度だけ）。
//   状態 7: m3 の「解放した領域を」で、箇条書き 2 の前半が現れる（16 フレーム、下から 16px）。
//   状態 8: m3 の「解放後の使用」で、箇条書き 2 の後半が現れる（16 フレーム。その場で、不透明度だけ）。
//   m4 では画面を変えない。
import type { CameraView } from "../../../../../src/video";
import { FlowDiagram } from "../components/FlowDiagram";
import { pv, reveal, fade, Stage, type Prog } from "../components/Stage";

export const states = 8;

export const camera: CameraView = { x: 12, y: -36, scale: 1.35 };

// p（省ける）: 動きの進み具合。キーは、図は FlowDiagram の p と同じ（box0〜box2・line1・line2・head1・head2）、
// 箇条書きは b1（1 つ目の前半）・b1x（1 つ目の後半）・b2・b2x。
export default function MemoryFlowView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const boxes = state >= 4 ? 3 : state >= 3 ? 2 : state >= 2 ? 1 : 0;
  return (
    <Stage>
      <h1>使い終わったメモリは、解放して返す</h1>
      <div className="flow-figure">
        <FlowDiagram boxes={boxes} p={p} />
      </div>
      <ul className="flow-below">
        <li style={reveal(pv(p, "b1", state >= 5 ? 1 : 0))}>
          解放を忘れる
          <span style={fade(pv(p, "b1x", state >= 6 ? 1 : 0))}>
            {" → "}
            <strong className="c-ng">メモリリーク</strong>
          </span>
        </li>
        <li style={reveal(pv(p, "b2", state >= 7 ? 1 : 0))}>
          解放した後に使う
          <span style={fade(pv(p, "b2x", state >= 8 ? 1 : 0))}>
            {" → "}
            <strong className="c-ng">解放後の使用</strong>
          </span>
        </li>
      </ul>
    </Stage>
  );
}
