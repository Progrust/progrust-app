// シーン include（コンパイルエラー: #include の忘れ）の見た目の部品。
//
// 見出しの下、左にコード（noinclude）、右に callout、コードの下に clang の出力（noinclude-output）を置く。
// 出力の 1 行目（error: の行）と 4 行目（note: の行）は長く、ブロックに入りきらないので、右端をぼかして消す
// （fade-right）。4 行目の読ませる部分（include the header <stdio.h>）は、ぼかしの手前に収まる。
//
// 状態:
//   1: 見出しとコード（f1。シーンの先頭から出ている）
//   2: ＋ 出力。2 行目の printf に波線（f2）
//   3: コードは 2 行目、出力は 4 行目（note: の行）だけを残して、ほかを淡くする（f3。f4 も同じ）
//   4: 淡くしたのを戻し、callout を出す（f5）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（幅 1012）、y 64〜520。1.16 倍。左右の余白をそろえ、下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2: 出力を上から 2 フレームに 1 行ずつ出す。波線を 12 フレームで描く（「プリントエフ」の言葉で）。
//   状態 3: 淡くする（8 フレーム）。状態 4: 戻す（8 フレーム）。callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  dimLines,
  fade,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 4;

export const camera: CameraView = { x: 26, y: -18, scale: 1.16 };

export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  3: { code: [2], output: [4] },
};

export const CODE_LINES = [1, 2, 3, 4];
export const OUT_LINES = [1, 2, 3, 4];

// p（省ける）: 動きの進み具合。キーは out（出力の現れ方）、err（波線）、callout。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、出力を上から何行目まで出したか。
export default function IncludeView({
  state,
  p,
  codeDim,
  outDim,
  outShown,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  outDim?: Dim;
  outShown?: number;
}) {
  const keep = KEEP[state];
  return (
    <Stage>
      <h1>#include が無いと、コンパイルエラーになる</h1>
      <div className="pos-code" style={reveal(pv(p, "code", 1))}>
        <CodeBlock
          block="noinclude"
          errors={
            state >= 2
              ? [{ line: 2, text: "printf", progress: pv(p, "err", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right">
        <div
          className="callout ng"
          style={reveal(pv(p, "callout", state >= 4 ? 1 : 0))}
        >
          stdio.h を取り込まないと、printf を呼び出せません。
        </div>
      </div>
      <div
        className="pos-below4 w-full fade-right"
        style={fade(pv(p, "out", state >= 2 ? 1 : 0))}
      >
        <CodeBlock
          block="noinclude-output"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
