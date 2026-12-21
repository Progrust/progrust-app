// シーン const（const を付けた変数）の見た目の部品。
//
// 見出しの下、左にコード（const）、右の列に callout、コードの下に clang の出力（const-build）を置く。
// 出力の 1 行目は長く、ブロックに入りきらないので、右端をぼかして消す（fade-right）。読ませる部分
// （cannot assign to variable 'max_level' with const-qualified）は、ぼかしの手前に収まる。
//
// 状態:
//   1: 見出し「書き換えない値には、const を付ける」（シーンの先頭から出ている）
//   2: ＋ コード（k2）
//   3: 4 行目の const にマーカー（k3 の「コンストを付けると」）
//   4: ＋ clang の出力。5 行目の max_level に波線（k4）
//   5: コードは 4・5 行目、出力は 1 行目だけを残して、ほかを淡くする（k5）
//   6: 淡くしたのを戻し、callout（ok）を出す（k6）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1135（幅 1063）、y 64〜624。1.12 倍。左右の余白をそろえ、上下の余白をそろえた（41 ずつ）。
//   コードが 8 行で、下の出力までの高さが overflow・uninit（7 行）より 32 高く、y = 0 では下の余白が 40 に足りない。
//   そのため y を 23 にして、上下の余白を 40 以上でそろえた（柱は映る範囲に入っている）。
//   callout は、列の幅いっぱいにして（SwapCallout）、右端を下の出力の右端にそろえる。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3: マーカーを 12 フレームで描く。
//   状態 4: 出力を上から 2 フレームに 1 行ずつ出す。波線を 12 フレームで描く。
//   状態 5・6: 淡くする・戻す（8 フレーム）。状態 6: callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { SwapCallout } from "../components/SwapCallout";
import { dimLines, fade, pv, reveal, Stage, type Dim, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 32, y: 23, scale: 1.12 };

export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  5: { code: [4, 5], output: [1] },
};

export const CODE_LINES = [1, 2, 3, 4, 5, 6, 7, 8];
export const OUT_LINES = [1, 2, 3];

// callout は要点の 1 文だけにし、const を付ける理由（実行する前に気づける）はナレーションで言う。
// p（省ける）: 動きの進み具合。キーは code・build・callout（現れる）、mark（マーカー）、err（波線）。
// codeDim・outDim・outShown（省ける）: 淡くする度合い、出力を上から何行目まで出したか。
export default function ConstView({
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
      <h1>書き換えない値には、const を付ける</h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock
          block="const"
          marks={
            state >= 3 ? [{ line: 4, text: "const", progress: pv(p, "mark", 1) }] : []
          }
          errors={
            state >= 4
              ? [{ line: 5, text: "max_level", progress: pv(p, "err", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right wide">
        <SwapCallout
          items={[
            {
              kind: "ok",
              text: (
                <>
                  <code>const</code> を付ければ、
                  <br />
                  誤った書き換えをコンパイラが止めます。
                </>
              ),
              t: pv(p, "callout", state >= 6 ? 1 : 0),
            },
          ]}
        />
      </div>
      <div
        className="pos-below8 w-wide fade-right"
        style={fade(pv(p, "build", state >= 4 ? 1 : 0))}
      >
        <CodeBlock
          block="const-build"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
