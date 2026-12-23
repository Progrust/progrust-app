// シーン copy（値を渡した swap）の見た目の部品。
//
// 左にコード（copy。幅 580）、右の列（x 684・幅 451）に図。図は、右の列が main の day1・day2、左の列が swap の
// a・b で、値のコピーの矢印（右から左）を引く。右の列の下（y 458）で、copy-output → callout を同じ位置で入れ替える。
//
// 状態:
//   1: 見出しだけ（シーンの先頭）
//   2: ＋ コード（c1 の「これは」）
//   3: 10〜12 行目を残して淡くし、12 行目の swap(day1, day2) にマーカー。図の main の列（c2 の「12 行目」。図は
//      「1 日目」）
//   4: 3・12 行目を残す。矢印 2 本と「コピー」、続けて swap の列（c3 の「値のコピー」。箱は「a と b」）
//   5: マーカーを消し、4〜6 行目を残す。a が 12 → 8、b が 8 → 12。2 つの箱を主役に（c4 の「4 行目」。値は
//      「入れ替わり」）
//   6: a と b の主役を消し、day1 と day2 を主役に（c4 の「main の」）
//   7: 主役を消し、13 行目を残す。copy-output（c5 の「実行しても」）
//   8: 淡くしたのを戻し、出力を callout に入れ替える（c6 の「return で」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描く。図の箱は不透明度だけで現れる（12 フレーム）。矢印は線を 18 フレームで描く。
//   値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる。主役は 12 フレームで現れ、8 フレームで
//   消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BOX_H,
  ColumnLabel,
  CopyArrow,
  LEFT_X,
  PointerFigure,
  RIGHT_X,
  TOP_Y,
  VarBox,
} from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
  fade,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = bodyCamera(0);

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [10, 11, 12];
  if (state === 4) return [3, 12];
  if (state === 5 || state === 6) return [4, 5, 6];
  if (state === 7) return [13];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mCall", line: 12, text: "swap(day1, day2)", from: 3, to: 4 },
];

// 図の寸法。
const H = 260;
const Y1 = TOP_Y;
const Y2 = 190;
const MID1 = Y1 + BOX_H / 2;
const MID2 = Y2 + BOX_H / 2;
const LABEL_X = (LEFT_X + RIGHT_X) / 2 + 75;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key、
// main（main の列）・line・head（矢印）・copy（「コピー」）・swap（swap の列）、oldAB・newAB（a と b の値）、
// ab・days（主役）。codeDim（省ける）: コードの行を淡くする度合い。
export default function CopyView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const ab = pv(p, "ab", state === 5 ? 1 : 0);
  const days = pv(p, "days", state === 6 ? 1 : 0);
  const oldAB = 1 - at("oldAB", 5);
  const newAB = at("newAB", 5);
  return (
    <Stage>
      <h1>値を渡しても、呼び出し元は変わらない</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="copy"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="main の day1 と day2 の値が swap の a と b にコピーされ、a と b が入れ替わっても main の変数は変わらない"
        >
          <ColumnLabel x={RIGHT_X} name="main" t={at("main", 3)} />
          <VarBox
            x={RIGHT_X}
            y={Y1}
            name="day1"
            values={[{ text: "12" }]}
            t={at("main", 3)}
            primary={days}
          />
          <VarBox
            x={RIGHT_X}
            y={Y2}
            name="day2"
            values={[{ text: "8" }]}
            t={at("main", 3)}
            primary={days}
          />
          <CopyArrow y={MID1} line={at("line", 4)} head={at("head", 4)} />
          <CopyArrow y={MID2} line={at("line", 4)} head={at("head", 4)} />
          <text
            x={LABEL_X}
            y={MID1 - 18}
            textAnchor="middle"
            dominantBaseline="central"
            style={fade(at("copy", 4))}
          >
            コピー
          </text>
          <ColumnLabel x={LEFT_X} name="swap" t={at("swap", 4)} />
          <VarBox
            x={LEFT_X}
            y={Y1}
            name="a"
            values={[
              { text: "12", t: oldAB },
              { text: "8", t: newAB },
            ]}
            t={at("swap", 4)}
            primary={ab}
          />
          <VarBox
            x={LEFT_X}
            y={Y2}
            name="b"
            values={[
              { text: "8", t: oldAB },
              { text: "12", t: newAB },
            ]}
            t={at("swap", 4)}
            primary={ab}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-458">
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 8))}>
            <CodeBlock block="copy-output" />
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("callout", 8))}>
              <code>return</code> で返せる値は、
              <br />
              1 つだけです。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
