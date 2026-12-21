// シーン newline（printf と改行）の見た目の部品。左右 2 列（two-column。列 500・間 40 に詰める）。
//
// 左の列に \n の無いプログラム（nl-without）とその出力、右の列に 4 行目の文字列の終わりに \n を足した
// プログラム（nl-with）とその出力を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「printf は、自動では改行しない」（n1。シーンの先頭から出ている）
//   2: ＋ 左のコード（n2）
//   3: ＋ 左の出力（n3）
//   4: ＋ 右のコード。右の 4 行目の \n にマーカー（n4）
//   5: ＋ 右の出力（n5）
//   6: 見出しを「改行は、エスケープシーケンスで表す」に入れ替える（n7）
//   7: 左右の 5 行目の \n にマーカーを足す（n8）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1112（2 列 500 + 間 40）、y 64〜560。1.12 倍（幅で決まる）。左右の余白をそろえ、
//   下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2〜5: コードと出力が現れる（16 フレーム、下から 16px）。マーカーは 12 フレームで描く。
//   状態 6: 見出しの入れ替え（前の見出しが 8 フレームで消え、6 フレーム後に次の見出しが 16 フレームで現れる）。
//   状態 7: マーカーを、左、右の順に 6 フレームずらして描く。
import {
  CodeBlock,
  type CameraView,
  type MarkSpec,
} from "../../../../../src/video";
import {
  headingStyle,
  pv,
  reveal,
  Stage,
  type HeadingSwap,
  type Prog,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = { x: 20, y: -9, scale: 1.12 };

// p（省ける）: 動きの進み具合。キーは lcode・lout・rcode・rout（コードと出力）、m4（右の 4 行目のマーカー）、
// m5l・m5r（左右の 5 行目のマーカー）。heading（省ける）: 見出しの入れ替えの途中の見え方。
export default function NewlineView({
  state,
  p,
  heading,
}: {
  state: number;
  p?: Prog;
  heading?: HeadingSwap;
}) {
  const second = heading?.second ?? state >= 6;
  const leftMarks: MarkSpec[] =
    state >= 7 ? [{ line: 5, text: "\\n", progress: pv(p, "m5l", 1) }] : [];
  const rightMarks: MarkSpec[] = [
    ...(state >= 4 ? [{ line: 4, text: "\\n", progress: pv(p, "m4", 1) }] : []),
    ...(state >= 7 ? [{ line: 5, text: "\\n", progress: pv(p, "m5r", 1) }] : []),
  ];
  return (
    <Stage layout="two-column" className="newline-stage">
      <h1 style={headingStyle(heading)}>
        {second ? "改行は、エスケープシーケンスで表す" : "printf は、自動では改行しない"}
      </h1>
      <div className="col">
        <div style={reveal(pv(p, "lcode", state >= 2 ? 1 : 0))}>
          <CodeBlock block="nl-without" marks={leftMarks} />
        </div>
        <div style={reveal(pv(p, "lout", state >= 3 ? 1 : 0))}>
          <CodeBlock block="nl-without-output" />
        </div>
      </div>
      <div className="col">
        <div style={reveal(pv(p, "rcode", state >= 4 ? 1 : 0))}>
          <CodeBlock block="nl-with" marks={rightMarks} />
        </div>
        <div style={reveal(pv(p, "rout", state >= 5 ? 1 : 0))}>
          <CodeBlock block="nl-with-output" />
        </div>
      </div>
    </Stage>
  );
}
