// シーン range（範囲の外の添字）の見た目の部品。
//
// 見出しの下、左にコード（range）、右の列に、上に配列の図、下に range-output を置く。コードの下には、内容の幅
// いっぱいで range-report を置く。図は、5 つの箱の右に続けて、配列の外を表す点線の箱（添字 5）を足す。図は最後に
// callout に入れ替える。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「範囲の外の添字でも、動いてしまう」だけ（シーンの先頭）
//   2: ＋ コード（r1 の「これは」）
//   3: 5 行目の <= にマーカー（r1 の「<=」）
//   4: 5・6 行目を残して淡くし、図（箱 5 つと添字）を出す（r2 の文頭）。6 行目の pages[i] に波線（「6 行目」）。
//      点線の箱（「点線の箱」）と「配列の外」（「配列の外」）
//   5: 淡くしたのを戻す。range-output を出す（r3 の「実行すると」）。出力の 6 行目を残して淡くする
//      （「入れた覚えのない」。r4 では変えない）
//   6: 見出し 2「C は、添字の範囲を検査しない」。出力の淡くしたのを戻す（r5 の文頭）
//   7: range-output を消し（r6 の「メモリの検査」）、range-report を出す。コードは 6 行目を残して淡くする
//      （「下のように」。r7 では変えない）
//   8: 図を callout に入れ替え、コードの淡くしたのを戻す（r8 の文頭）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・5・7: コードと出力と報告が現れる（16 フレーム、下から 16px）。状態 4・5・7・8: 淡くする・戻す
//   （8 フレーム）。状態 3: マーカーを 12 フレームで描く。状態 4: 波線を 12 フレームで描く。
//   図の部品は、不透明度だけで現れる（12 フレーム）。状態 7: 出力が 8 フレームで消える。状態 8: 図が 8 フレームで
//   消えてから、同じ位置に callout が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  ArrayCells,
  CellIndex,
  CellValue,
  PAGES,
} from "../components/ArrayCells";
import {
  BODY_CAMERA,
  dimLines,
  fade,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(1, 9);
export const OUTPUT_LINES = lineRange(1, 6);

export function codeKeep(state: number): number[] | undefined {
  if (state === 4) return [5, 6];
  if (state === 7) return [6];
  return undefined;
}

export function outputKeep(state: number): number[] | undefined {
  return state === 5 ? [6] : undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mCond", line: 5, text: "<=", from: 3 },
];

export const WAVES: readonly StateMark[] = [
  { key: "wave", line: 6, text: "pages[i]", from: 4 },
];

// 図の寸法。
const W = 431;
const H = 124;
const CELL_X = 3;
const CELL_Y = 30;
const CELL_W = 68;
const CELL_H = 60;
const OUT_X = CELL_X + CELL_W * 5;
const OUT_MID = OUT_X + CELL_W / 2;
// × と「配列の外」（点線の箱の上）。
const CROSS_X = OUT_MID - 49;
const CROSS_Y = 5;
const LABEL_X = CROSS_X + 20;

// p（省ける）: 動きの進み具合。キーは code・output・report・callout（現れる）、outputOut・figOut（消える）、
// MARKS・WAVES の key、headOut・headIn（見出し）。図: fig（名前・箱・値・添字）・outBox（点線の箱と添字 5）・
// outLabel（配列の外）。codeDim・outputDim（省ける）: コードと出力の行を淡くする度合い。
export default function RangeView({
  state,
  p,
  codeDim,
  outputDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  outputDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="範囲の外の添字でも、動いてしまう"
        second="C は、添字の範囲を検査しない"
        outT={at("headOut", 6)}
        inT={at("headIn", 6)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="range"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(WAVES, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <figure className="diagram" style={fade(1 - at("figOut", 8))}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="添字 0 から 4 の要素を持つ配列 pages の右に、配列の外に当たる添字 5 の場所がある"
          >
            <g style={fade(at("fig", 4))}>
              <text className="code" x={CELL_X} y={12} dominantBaseline="central">
                pages
              </text>
              <ArrayCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                indexT={() => 1}
                value={(i, cx, cy) => <CellValue x={cx} y={cy} text={PAGES[i]} />}
              />
            </g>
            <g style={fade(at("outBox", 4))}>
              <rect
                className="stroke-ng"
                x={OUT_X}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                strokeDasharray="8 6"
              />
              <CellValue x={OUT_MID} y={CELL_Y + CELL_H / 2} text="?" />
              <CellIndex x={OUT_MID} y={CELL_Y + CELL_H} index={5} />
            </g>
            <g style={fade(at("outLabel", 4))}>
              <path
                className="stroke-ng"
                d={`M ${CROSS_X} ${CROSS_Y} l 14 14 M ${CROSS_X + 14} ${CROSS_Y} l -14 14`}
                strokeWidth={3}
              />
              <text
                className="fill-ng"
                x={LABEL_X}
                y={12}
                dominantBaseline="central"
              >
                配列の外
              </text>
            </g>
          </svg>
        </figure>
        <div style={inOut(at("output", 5), at("outputOut", 7))}>
          <CodeBlock
            block="range-output"
            lines={dimLines(OUTPUT_LINES, outputKeep(state), outputDim)}
          />
        </div>
      </div>
      <div className="pos-right stack">
        <div className="callout warn" style={reveal(at("callout", 8))}>
          使ってよい添字は、0 から、
          <br />
          要素数より 1 小さい数までです。
        </div>
      </div>
      <div className="pos-report" style={reveal(at("report", 7))}>
        <CodeBlock block="range-report" />
      </div>
    </Stage>
  );
}
