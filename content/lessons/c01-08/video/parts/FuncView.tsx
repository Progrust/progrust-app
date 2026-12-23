// シーン func（関数に配列を渡す）の見た目の部品。
//
// 見出しの下、左にコード（func。3 行目から。幅 630）、右の列（幅 401）に、上に図、下に func-output と callout B
// （同じ位置で入れ替える）を置く。callout A は、図をまだ出していないので、右の列の上端に置く。図は、上の段が
// main の配列、下の段が sum の引数の values と count で、values の箱から上の段の配列の先頭へ矢印を引く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「配列と一緒に、要素数も渡す」だけ（シーンの先頭）
//   2: ＋ コード（f1 の「これは」）
//   3: 3 行目を残して淡くし、int values[] にマーカー（f2 の「3 行目」）
//   4: マーカーを int count に変える（f3 の「count」）
//   5: ＋ callout A（f4 の「関数の中」）
//   6: callout A とマーカーを消し、13 行目を残して淡くする（f5 の「13 行目」）。pages にマーカーを引き、図の上の段、
//      values の箱、矢印を出す（「pages」）。5 にマーカーを引き、count の箱と値 5 を出す（「要素数の 5」）
//   7: マーカーを消し、淡くしたのを戻す。func-output を出す（f6 の「合計」）
//   8: 見出し 2「配列の要素は、コピーされない」（f7 の「int」）。values の箱、矢印、上の段の箱を主役にする
//      （「values」。f9 でも変えない）
//   9: 出力を callout B に入れ替える（f8 の「関数の中」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・7: コードと出力が現れる（16 フレーム、下から 16px）。状態 3・6・7: 淡くする・戻す（8 フレーム）。
//   状態 3・4・6: マーカーを 12 フレームで描き、消すときは 8 フレーム。
//   図の部品は、不透明度だけで現れる（12 フレーム）。状態 6: 矢印の線を 18 フレームで描き、矢じりは 14 フレーム後
//   から 6 フレーム。状態 8: 主役の輪郭は、不透明度で現れる。状態 9: 出力が 8 フレームで消えてから、callout B。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { ArrayCells, CellValue, NOTE, PAGES } from "../components/ArrayCells";
import {
  BODY_CAMERA,
  dimLines,
  drawn,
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

export const states = 9;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [3];
  if (state === 6) return [13];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mValues", line: 3, text: "int values[]", from: 3, to: 3 },
  { key: "mCount", line: 3, text: "int count", from: 4, to: 5 },
  { key: "mPages", line: 13, text: "pages", from: 6, to: 6 },
  { key: "mFive", line: 13, text: "5", from: 6, to: 6 },
];

// 図の寸法。
const W = 374;
const H = 226;
const CELL_X = 2;
const CELL_Y = 26;
const CELL_W = 74;
const CELL_H = 52;
const ARG_Y = 168;
const ARG_H = 56;
const VALUES_X = CELL_X;
const COUNT_X = 202;
const ARG_W = 170;
// 矢印は、values の箱の上の辺から、上の段の先頭の箱の下の辺の手前まで。両端は垂直に入る。
const TIP_X = CELL_X + CELL_W / 2;
const TIP_Y = CELL_Y + CELL_H + 4;
const ARROW = `M 142 ${ARG_Y} C 142 114, ${TIP_X} 136, ${TIP_X} ${TIP_Y}`;
const HEAD = `M ${TIP_X - 8} ${TIP_Y + 8} L ${TIP_X} ${TIP_Y} L ${TIP_X + 8} ${TIP_Y + 8}`;

// p（省ける）: 動きの進み具合。キーは code・calloutA・output・calloutB（現れる）、calloutAOut・outputOut（消える）、
// MARKS の key（マーカー）、headOut・headIn（見出し）。図: upper（上の段）・values（values の箱と「sum の引数」）・
// line・head（矢印）・count（count の箱と 5）・prim（主役の輪郭）。codeDim（省ける）: コードの行を淡くする度合い。
export default function FuncView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const prim = at("prim", 8);
  const argMid = ARG_Y + ARG_H / 2;
  return (
    <Stage>
      <SwapHeading
        first="配列と一緒に、要素数も渡す"
        second="配列の要素は、コピーされない"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code code-630" style={reveal(at("code", 2))}>
        <CodeBlock
          block="func"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right right-401 stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="sum の引数の values は main の配列 pages と同じ要素を指し、count には要素数の 5 が入る"
          >
            <g style={fade(at("upper", 6))}>
              <text x={CELL_X} y={12} dominantBaseline="central" style={NOTE}>
                <tspan className="code" dominantBaseline="central">main</tspan> の{" "}
                <tspan className="code" dominantBaseline="central">pages</tspan>
              </text>
              <ArrayCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                primaryT={() => prim}
                value={(i, cx, cy) => <CellValue x={cx} y={cy} text={PAGES[i]} />}
              />
            </g>
            <g style={fade(at("values", 6))}>
              <text x={CELL_X} y={ARG_Y - 18} dominantBaseline="central" style={NOTE}>
                <tspan className="code" dominantBaseline="central">sum</tspan> の引数
              </text>
              <rect x={VALUES_X} y={ARG_Y} width={ARG_W} height={ARG_H} rx={12} />
              <rect
                className="stroke-primary"
                x={VALUES_X}
                y={ARG_Y}
                width={ARG_W}
                height={ARG_H}
                rx={12}
                strokeWidth={3}
                style={fade(prim)}
              />
              <text
                className="code"
                x={VALUES_X + ARG_W / 2}
                y={argMid}
                textAnchor="middle"
                dominantBaseline="central"
              >
                values
              </text>
            </g>
            <path d={ARROW} strokeWidth={3} {...drawn(at("line", 6))} />
            <path d={HEAD} strokeWidth={3} style={fade(at("head", 6))} />
            {prim > 0 ? (
              <g style={fade(prim)}>
                <path className="stroke-primary" d={ARROW} strokeWidth={3} />
                <path className="stroke-primary" d={HEAD} strokeWidth={3} />
              </g>
            ) : null}
            <g style={fade(at("count", 6))}>
              <rect x={COUNT_X} y={ARG_Y} width={ARG_W} height={ARG_H} rx={12} />
              <text
                className="code"
                x={COUNT_X + 28}
                y={argMid}
                dominantBaseline="central"
              >
                count
              </text>
              <text
                className="code"
                x={COUNT_X + ARG_W - 24}
                y={argMid}
                textAnchor="end"
                dominantBaseline="central"
              >
                5
              </text>
            </g>
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 9))}>
            <CodeBlock block="func-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout warn" style={reveal(at("calloutB", 9))}>
              要素への代入は、
              <br />
              呼び出し元の配列に届きます。
            </div>
          </div>
        </div>
      </div>
      <div className="pos-right right-401 stack">
        <div
          className="callout warn"
          style={inOut(at("calloutA", 5), at("calloutAOut", 6))}
        >
          関数の中では、<code>sizeof</code> で
          <br />
          要素数を計算できません。
        </div>
      </div>
    </Stage>
  );
}
