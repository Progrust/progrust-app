// シーン mismatch（書式と型が合わないとき）の見た目の部品。
//
// 見出しの下、左にコード（mismatch。3 行目から）、その下に clang の警告（mismatch-build）、右の列に、上から
// 実行結果（mismatch-output）と callout を置く。同時に出すブロックを 3 つまでにするため、callout を出すときに
// clang の警告をしまう。警告の 1 行目（95 字）はブロックに入りきらないので、右端の [-Wformat] をぼかして消す
// （fade-right）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「書式と型が合わないと、正しく出力されない」（シーンの先頭）
//   2: ＋ コード（m1）
//   3: 5 行目の %d と length に波線（m1 の「パーセントディー」）。最後の状態まで残す
//   4: ＋ clang の警告（m2）
//   5: 警告の 1 行目と、コードの 5 行目だけを残して淡くする（m3）
//   6: 警告の 4 行目だけを残して淡くする。コードはそのまま（m4）
//   7: 淡くしたのをすべて戻し、実行結果を出す（m5。m6 では変えない）
//   8: 警告をしまい、callout を出す（m7 の「何が」）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。
//   状態 3: 波線を 12 フレームで描く（%d を先に、4 フレーム遅れて length）。
//   状態 4: 警告を上から 2 フレームに 1 行ずつ出す。状態 5〜7: 淡くする・入れ替える・戻す（8 フレーム）。
//   状態 7: 実行結果が現れる（16 フレーム）。状態 8: 警告が 8 フレームで消え、callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  CAMERA,
  dimLines,
  fade,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = CAMERA;

export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  5: { code: [5], output: [1] },
  6: { code: [5], output: [4] },
};

export const CODE_LINES = [3, 4, 5, 6, 7];
export const OUT_LINES = [1, 2, 3, 4];

// p（省ける）: 動きの進み具合。キーは code・build・run・callout（現れる）、buildOut（消える）、errSpec・errArg（波線）。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、警告を上から何行目まで出したか。
export default function MismatchView({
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
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const buildOut = at("buildOut", 8);
  return (
    <Stage>
      <h1>書式と型が合わないと、正しく出力されない</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="mismatch"
          errors={
            state >= 3
              ? [
                  { line: 5, text: "%d", progress: pv(p, "errSpec", 1) },
                  { line: 5, text: "length", progress: pv(p, "errArg", 1) },
                ]
              : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("run", 7))}>
          <CodeBlock block="mismatch-output" />
        </div>
        <div className="callout ng" style={reveal(at("callout", 8))}>
          型の合わない書式で、
          <br />
          何が出力されるかは決まっていません。
        </div>
      </div>
      <div
        className="pos-below5 fade-right"
        style={fade(buildOut > 0 ? 1 - buildOut : at("build", 4))}
      >
        <CodeBlock
          block="mismatch-build"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
