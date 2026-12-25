// シーン count（要素数の計算）の見た目の部品。
//
// 見出しの下、左にコード（count。幅 690）、右の列（幅 341）に、上に配列の図、下に count-output を置く。
// 図は、箱の並びの上に配列全体の線と「全体 20 バイト」、下に添字 0 の箱の幅の線と「1 つ 4 バイト」、図の説明に
// 割り算を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「C の配列は、要素数を覚えていない」だけ（シーンの先頭）
//   2: ＋ コード（n1 の「これは」）
//   3: 4 行目を残して淡くする（n2 の文頭）。4 行目の [] にマーカー（「角括弧」）
//   4: マーカーを消し、図の箱と値と添字を出す（n3 の「値が並んでいる」）
//   5: 見出し 2「全体の大きさを割って、要素数を求める」。5 行目を残して淡くする（n4 の「5 行目」）
//   6: sizeof(pages) にマーカー（n5 の文頭）。図に全体の線と「全体 20 バイト」（「20 バイト」）
//   7: マーカーを sizeof(pages[0]) に変え、添字 0 の箱を主役にする（n6 の「先頭の」）。「1 つ 4 バイト」
//      （「4 バイト」）、図の説明（「要素数の 5」）
//   8: マーカーと箱の主役を消し、淡くしたのを戻す。6 行目の count にマーカー。count-output を出す
//      （n7 の「5 つの要素」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・8: コードと出力が現れる（16 フレーム、下から 16px）。状態 3・5・8: 淡くする・戻す（8 フレーム）。
//   状態 3・6・7・8: マーカーを 12 フレームで描き、消すときは 8 フレーム。
//   図の部品は、不透明度だけで現れる（12 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { ArrayCells, CellValue, PAGES } from "../components/ArrayCells";
import {
  BODY_CAMERA,
  dimLines,
  fade,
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

export const CODE_LINES = lineRange(1, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [4];
  if (state >= 5 && state <= 7) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mBracket", line: 4, text: "[]", from: 3, to: 3 },
  { key: "mWhole", line: 5, text: "sizeof(pages)", from: 6, to: 6 },
  { key: "mFirst", line: 5, text: "sizeof(pages[0])", from: 7, to: 7 },
  { key: "mCount", line: 6, text: "count", from: 8 },
];

// 図の寸法。上の文字（中心 y=12・20px）と全体の線の間を空ける。
const W = 314;
const H = 156;
const CELL_X = 2;
const CELL_Y = 44;
const CELL_W = 62;
const CELL_H = 48;
const CELL_END = CELL_X + CELL_W * 5;
const TOTAL_Y = 33;
const ONE_Y = 124;

// p（省ける）: 動きの進み具合。キーは code・output（現れる）、MARKS の key（マーカー）、headOut・headIn（見出し）。
// 図: fig（名前・箱・値・添字）・total（全体の線とラベル）・box0（主役の輪郭）・one（1 つの線とラベル）・
// caption（図の説明）。codeDim（省ける）: コードの行を淡くする度合い。
export default function CountView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const box0 = pv(p, "box0", state === 7 ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="C の配列は、要素数を覚えていない"
        second="全体の大きさを割って、要素数を求める"
        outT={at("headOut", 5)}
        inT={at("headIn", 5)}
      />
      <div className="pos-code code-690" style={reveal(at("code", 2))}>
        <CodeBlock
          block="count"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right right-341 stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="int の要素が 5 つ並んだ配列 pages。配列全体の大きさは 20 バイトで、要素 1 つは 4 バイト"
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
                primaryT={(i) => (i === 0 ? box0 : 0)}
                indexT={() => 1}
                value={(i, cx, cy) => <CellValue x={cx} y={cy} text={PAGES[i]} />}
              />
            </g>
            <g style={fade(at("total", 6))}>
              <path
                d={`M ${CELL_X} ${TOTAL_Y + 6} V ${TOTAL_Y} H ${CELL_END} V ${TOTAL_Y + 6}`}
              />
              <text
                x={(CELL_X + CELL_END) / 2 + 24}
                y={12}
                textAnchor="middle"
                dominantBaseline="central"
              >
                全体 20 バイト
              </text>
            </g>
            <g style={fade(at("one", 7))}>
              <path
                d={`M ${CELL_X} ${ONE_Y - 6} V ${ONE_Y} H ${CELL_X + CELL_W} V ${ONE_Y - 6}`}
              />
              <text x={CELL_X} y={ONE_Y + 20} dominantBaseline="central">
                1 つ 4 バイト
              </text>
            </g>
          </svg>
          <figcaption style={fade(at("caption", 7))}>
            20 バイト ÷ 4 バイト = 5 個
          </figcaption>
        </figure>
        <div style={reveal(at("output", 8))}>
          <CodeBlock block="count-output" />
        </div>
      </div>
    </Stage>
  );
}
