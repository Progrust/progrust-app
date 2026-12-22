// シーン forget（& を忘れたとき）の見た目の部品。
//
// 見出しの下、左にコード（forget。3 行目から）、その下に内容の幅いっぱいの clang の警告（forget-build）、
// 右の列に callout を置く。警告の 1 行目はブロックに入りきらないので、右端の [-Wformat] の辺りをぼかして消す
// （fade-right）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「& を忘れても、実行できてしまう」だけ（シーンの先頭）
//   2: ＋ コード（g1）
//   3: 5 行目の steps に波線（g1 の「steps」。最後の状態まで残す）
//   4: ＋ clang の警告（g2 の「下のような」）
//   5: 警告の 1 行目と、コードの 5 行目だけを残して淡くする（g3。g4 では変えない）
//   6: 淡くしたのを戻し、callout を出す（g5 の「何が」。g6 では変えない）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: 波線を 12 フレームで描く。
//   状態 4: 警告を上から 2 フレームに 1 行ずつ出す。状態 5・6: 淡くする・戻す（8 フレーム）。
//   状態 6: callout が現れる（16 フレーム、下から 16px）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  fade,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 6;

export const camera: CameraView = cameraAtY(0);

export const CODE_LINES = [3, 4, 5, 6, 7, 8];
export const OUT_LINES = [1, 2, 3];

export function codeKeep(state: number): number[] | undefined {
  return state === 5 ? [5] : undefined;
}

export function outKeep(state: number): number[] | undefined {
  return state === 5 ? [1] : undefined;
}

// p（省ける）: 動きの進み具合。キーは code・build・callout（現れる）、wave（波線）。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、警告を上から何行目まで出したか。
export default function ForgetView({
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
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>&amp; を忘れても、実行できてしまう</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="forget"
          errors={
            state >= 3
              ? [{ line: 5, text: "steps", progress: pv(p, "wave", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <div className="callout ng" style={reveal(at("callout", 6))}>
          <code>&amp;</code> を忘れたまま実行すると、
          <br />
          何が起きるかは
          <br />
          決まっていません。
        </div>
      </div>
      <div className="pos-build fade-right" style={fade(at("build", 4))}>
        <CodeBlock
          block="forget-build"
          lines={dimLines(OUT_LINES, outKeep(state), outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
