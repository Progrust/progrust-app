// シーン split（複数の結果を返す）の見た目の部品。
//
// 左にコード（split。幅 580）、右の列（x 684・幅 451）に図。図は、右の列が main の hours・minutes（値とアドレス）、
// 左の列が split の h・m で、指す先への矢印を持つ。右の列の下（y 458）で、split-output → callout を同じ位置で
// 入れ替える。
//
// 状態:
//   1: 見出し「結果が 2 つなら、ポインタを 2 つ渡す」だけ（シーンの先頭）
//   2: ＋ コード（m1 の「これは」。m2 では変えない）
//   3: 9・10 行目を残して淡くし、図の main の列（0 と 0）（m3 の「9 行目」）
//   4: 11 行目を残し、&hours と &minutes にマーカー。h と m の箱と、2 本の矢印（m3 の「11 行目」。箱と矢印は
//      「アドレスを」）
//   5: 前のマーカーを消し、4 行目を残す。*h にマーカー。hours が 0 → 2 で主役に（m4 の「4 行目」。値は「2 に」）
//   6: 5 行目を残し、*m にマーカー。hours の主役を消し、minutes が 0 → 30 で主役に（m5 の「5 行目」。値は「30 に」）
//   7: マーカーと主役を消し、12 行目を残す。split-output（m6 の「実行すると」）
//   8: 3・11 行目を残し、int total と 150 にマーカー（m7 の「3 行目」）
//   9: マーカーを消し、淡くしたのを戻す。出力を callout に入れ替える（m8 の「scanf は」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の箱は不透明度だけで現れる
//   （12 フレーム）。矢印は線を 18 フレームで描く。値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで
//   現れる。主役は 12 フレームで現れ、8 フレームで消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BOX_H,
  ColumnLabel,
  LEFT_X,
  PointerArrow,
  PointerFigure,
  RIGHT_X,
  TOP_Y,
  VarBox,
} from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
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

export const states = 9;

export const camera: CameraView = bodyCamera(0);

export const CODE_LINES = lineRange(3, 12);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9, 10];
  if (state === 4) return [11];
  if (state === 5) return [4];
  if (state === 6) return [5];
  if (state === 7) return [12];
  if (state === 8) return [3, 11];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mHours", line: 11, text: "&hours", from: 4, to: 4 },
  { key: "mMinutes", line: 11, text: "&minutes", from: 4, to: 4 },
  { key: "mH", line: 4, text: "*h", from: 5, to: 5 },
  { key: "mM", line: 5, text: "*m", from: 6, to: 6 },
  { key: "mTotal", line: 3, text: "int total", from: 8, to: 8 },
  { key: "m150", line: 11, text: "150", from: 8, to: 8 },
];

// 図の寸法。
const H = 276;
const Y1 = TOP_Y;
const Y2 = 186;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key、
// main（main の列）・split（h と m）・line・head（矢印）、oldH・newH（hours の値）、oldM・newM（minutes の値）、
// pHours・pMinutes（主役）。codeDim（省ける）: コードの行を淡くする度合い。
export default function SplitView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>結果が 2 つなら、ポインタを 2 つ渡す</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="split"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="split の h は main の hours を、m は minutes を指し、指す先に 2 と 30 を書き込む"
        >
          <ColumnLabel x={RIGHT_X} name="main" t={at("main", 3)} />
          <VarBox
            x={RIGHT_X}
            y={Y1}
            name="hours"
            values={[
              { text: "0", t: 1 - at("oldH", 5) },
              { text: "2", t: at("newH", 5) },
            ]}
            address="0x1004"
            t={at("main", 3)}
            primary={pv(p, "pHours", state === 5 ? 1 : 0)}
          />
          <VarBox
            x={RIGHT_X}
            y={Y2}
            name="minutes"
            values={[
              { text: "0", t: 1 - at("oldM", 6) },
              { text: "30", t: at("newM", 6) },
            ]}
            address="0x1000"
            t={at("main", 3)}
            primary={pv(p, "pMinutes", state === 6 ? 1 : 0)}
          />
          <ColumnLabel x={LEFT_X} name="split" t={at("split", 4)} />
          <VarBox
            x={LEFT_X}
            y={Y1}
            name="h"
            values={[{ text: "0x1004" }]}
            t={at("split", 4)}
          />
          <VarBox
            x={LEFT_X}
            y={Y2}
            name="m"
            values={[{ text: "0x1000" }]}
            t={at("split", 4)}
          />
          <PointerArrow
            fromY={Y1 + BOX_H / 2}
            toY={Y1 + BOX_H / 2}
            line={at("line", 4)}
            head={at("head", 4)}
          />
          <PointerArrow
            fromY={Y2 + BOX_H / 2}
            toY={Y2 + BOX_H / 2}
            line={at("line", 4)}
            head={at("head", 4)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-458">
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 9))}>
            <CodeBlock block="split-output" />
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("callout", 9))}>
              scanf は、値をポインタで、
              <br />
              個数を戻り値で返します。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
