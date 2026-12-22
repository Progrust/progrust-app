// シーン assign（= と == の取り違え）の見た目の部品。
//
// 見出しの下、左にコード（assign。4 行目から）、その下に内容の幅いっぱいの clang の警告（assign-build）、
// 右の列に assign-output と callout（同じ位置で入れ替える）を置く。警告の 1 行目はブロックに入りきらないので、
// 右端の [-Wparentheses] の辺りをぼかして消す（fade-right）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「条件に = と書くと、代入になる」だけ（シーンの先頭）
//   2: ＋ コード（q1）
//   3: ＋ assign-output（q2 の「残り 0 個」）
//   4: 5 行目の = に波線（q3 の「代入の =」。最後まで残す）
//   5: 5 行目と 7・8 行目を残して、4・6・9 行目を淡くする（q4 の「else」）
//   6: 淡くしたのを戻し、＋ assign-build（1 行ずつ出す。q5 の「下のような」）
//   7: 警告の 1 行目と 4 行目を残して、2・3 行目を淡くする（q6 の「1 行目」）
//   8: 警告の淡くしたのを戻し、出力を callout に入れ替える（q7 の「実行は」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: 出力が現れる（16 フレーム）。
//   状態 4: 波線を 12 フレームで描く。状態 5〜8: 淡くする・戻す（8 フレーム）。
//   状態 6: 警告を上から 2 フレームに 1 行ずつ出す。状態 8: 出力が 8 フレームで消えてから、
//   同じ位置に callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  fade,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = cameraAtY(0);

export const CODE_LINES = lineRange(4, 9);
export const OUT_LINES = lineRange(1, 4);

export function codeKeep(state: number): number[] | undefined {
  return state === 5 ? [5, 7, 8] : undefined;
}

export function outKeep(state: number): number[] | undefined {
  return state === 7 ? [1, 4] : undefined;
}

// p（省ける）: 動きの進み具合。キーは code・output・build・callout（現れる）、outputOut（消える）、wave（波線）。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、警告を上から何行目まで出したか。
export default function AssignView({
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
      <h1>条件に = と書くと、代入になる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="assign"
          errors={
            state >= 4
              ? [{ line: 5, text: "=", progress: pv(p, "wave", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <div className="swap">
          <div style={inOut(at("output", 3), at("outputOut", 8))}>
            <CodeBlock block="assign-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout warn" style={reveal(at("callout", 8))}>
              警告が出ても、
              <br />
              実行はできてしまいます。
            </div>
          </div>
        </div>
      </div>
      <div className="pos-build fade-right" style={fade(at("build", 6))}>
        <CodeBlock
          block="assign-build"
          lines={dimLines(OUT_LINES, outKeep(state), outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
