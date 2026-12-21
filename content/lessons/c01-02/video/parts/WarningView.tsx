// シーン warning（警告）の見た目の部品。
//
// 見出しの下、左にコード（escape）、右に実行結果（escape-output）、コードの下に clang の出力（escape-build）を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「警告は、誤りかもしれない箇所を知らせる」（w1。シーンの先頭から出ている）
//   2: ＋ コード（w2）。4 行目の \j にマーカー（w2 の「バックスラッシュジェイ」）
//   3: ＋ clang の出力（w3）
//   4: コードは 4 行目、出力は 1 行目だけを残して、ほかを淡くする（w4）
//   5: 淡くしたのを戻す（w5）
//   6: ＋ 実行結果（w6）
//   7: 見出しを「警告は、放っておかずに直す」に入れ替える（w8）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（幅 1012）、y 64〜556。1.16 倍。左右の余白をそろえ、上下の余白をそろえた。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。マーカーは 12 フレームで描く。
//   状態 3: 出力を上から 2 フレームに 1 行ずつ出す。
//   状態 4・5: 淡くする・戻す（8 フレーム）。
//   状態 6: 実行結果が現れる（16 フレーム、下から 16px）。
//   状態 7: 見出しの入れ替え（前の見出しが 8 フレームで消え、6 フレーム後に次の見出しが 16 フレームで現れる）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  dimLines,
  fade,
  headingStyle,
  pv,
  reveal,
  Stage,
  type Dim,
  type HeadingSwap,
  type Prog,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = { x: 26, y: 0, scale: 1.16 };

export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  4: { code: [4], output: [1] },
};

export const CODE_LINES = [1, 2, 3, 4, 5, 6];
export const OUT_LINES = [1, 2, 3];

// p（省ける）: 動きの進み具合。キーは code・build・run（コード、clang の出力、実行結果の現れ方）、mark（マーカー）。
// heading・codeDim・outDim・outShown（省ける）: 見出しの入れ替え、淡くする度合い、出力を上から何行目まで出したか。
export default function WarningView({
  state,
  p,
  heading,
  codeDim,
  outDim,
  outShown,
}: {
  state: number;
  p?: Prog;
  heading?: HeadingSwap;
  codeDim?: Dim;
  outDim?: Dim;
  outShown?: number;
}) {
  const second = heading?.second ?? state >= 7;
  const keep = KEEP[state];
  return (
    <Stage>
      <h1 style={headingStyle(heading)}>
        {second ? "警告は、放っておかずに直す" : "警告は、誤りかもしれない箇所を知らせる"}
      </h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock
          block="escape"
          marks={
            state >= 2 ? [{ line: 4, text: "\\j", progress: pv(p, "mark", 1) }] : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right" style={reveal(pv(p, "run", state >= 6 ? 1 : 0))}>
        <CodeBlock block="escape-output" />
      </div>
      <div
        className="pos-below6 w-full"
        style={fade(pv(p, "build", state >= 3 ? 1 : 0))}
      >
        <CodeBlock
          block="escape-build"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
