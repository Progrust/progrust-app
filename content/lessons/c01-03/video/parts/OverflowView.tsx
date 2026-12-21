// シーン overflow（範囲に収まらない値）の見た目の部品。
//
// 見出しの下、左にコード（overflow）、コードの下に clang の出力（overflow-build）、右の列に callout と実行結果
// （overflow-output）を置く。出力の 1 行目は長く、ブロックに入りきらないので、右端をぼかして消す（fade-right）。
// 1 行目の後半（changes value from 3000000000 to -1294967296）は、callout に引いて見せる（意味はナレーションで言う）。
// 見出しのほかのブロックは、同時に 3 つまでにする。右の列の 1 段目は、callout（後半の引用）が消えた後に、同じ位置に
// 実行結果を出す。最後に clang の出力をしまい、実行結果の下に long を使う callout を出す。
//
// 状態:
//   1: 見出し「範囲に収まらない値を入れると、別の値になる」（シーンの先頭）
//   2: ＋ コード（o2）
//   3: 4 行目の 3000000000 にマーカー（o2 の「三十億を」）
//   4: ＋ clang の出力（o3）
//   5: コードは 4 行目、出力は 1 行目だけを残して淡くし、callout（1 行目の後半の引用）を出す（o4）
//   6: callout を消し、同じ位置に実行結果を出す。コードは 5 行目だけを残し、出力はすべて淡くする（o5 の「五行目の出力は」）
//   7: コードは 4 行目、出力は 1 行目だけを残して淡くする（o6。出力の 1 行目の前半を読む）
//   8: 淡くしたのを戻し、clang の出力をしまって、実行結果の下に callout「大きな値には、long を使う」を出す（o7）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1135（幅 1063）、y 64〜592。1.12 倍。左右の余白をそろえた。下の余白は 51。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: マーカーを 12 フレームで描く。
//   状態 4: 出力を上から 2 フレームに 1 行ずつ出す。
//   状態 5・6・7・8: 淡くする・入れ替える・戻す（8 フレーム）。
//   状態 5: callout が現れる（16 フレーム）。
//   状態 6: callout が 8 フレームで消えてから、実行結果が現れる（16 フレーム）。
//   状態 8: clang の出力が 8 フレームで消え、callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { SwapCallout } from "../components/SwapCallout";
import {
  dimLines,
  fade,
  inOut,
  pv,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = { x: 32, y: 0, scale: 1.12 };

export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  5: { code: [4], output: [1] },
  6: { code: [5], output: [] },
  7: { code: [4], output: [1] },
};

export const CODE_LINES = [1, 2, 3, 4, 5, 6, 7];
export const OUT_LINES = [1, 2, 3];

// p（省ける）: 動きの進み具合。キーは code・build・run（現れる）、mark（マーカー）、c1・c2（callout が現れる）、
// c1Out・buildOut（消える）。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、出力を上から何行目まで出したか。
export default function OverflowView({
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
  const buildOut = pv(p, "buildOut", state >= 8 ? 1 : 0);
  return (
    <Stage>
      <h1>範囲に収まらない値を入れると、別の値になる</h1>
      <div
        className="pos-code"
        style={inOut(pv(p, "code", state >= 2 ? 1 : 0), 0)}
      >
        <CodeBlock
          block="overflow"
          marks={
            state >= 3
              ? [{ line: 4, text: "3000000000", progress: pv(p, "mark", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right wide stack">
        {/* 1 段目: 実行結果と、その上に重ねる callout（後半の引用）。callout が消えてから実行結果を出す。 */}
        <div style={{ position: "relative" }}>
          <div style={inOut(pv(p, "run", state >= 6 ? 1 : 0), 0)}>
            <CodeBlock block="overflow-output" />
          </div>
          <div
            className="swap-callout"
            style={{ position: "absolute", left: 0, right: 0, top: 0 }}
          >
            <div
              className="callout info"
              style={inOut(
                pv(p, "c1", state === 5 ? 1 : 0),
                pv(p, "c1Out", state >= 6 ? 1 : 0),
              )}
            >
              警告の 1 行目は、後半がこう続きます。
              <br />
              <code>changes value from 3000000000</code>
              <br />
              <code>to -1294967296</code>
            </div>
          </div>
        </div>
        <SwapCallout
          items={[
            {
              kind: "tip",
              text: <>大きな値には、long を使います。</>,
              t: pv(p, "c2", state >= 8 ? 1 : 0),
            },
          ]}
        />
      </div>
      <div
        className="pos-below7 w-wide fade-right"
        style={fade(buildOut > 0 ? 1 - buildOut : pv(p, "build", state >= 4 ? 1 : 0))}
      >
        <CodeBlock
          block="overflow-build"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
