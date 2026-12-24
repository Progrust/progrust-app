// シーン heap（構造体をヒープに置く）の見た目の部品。
//
// 左にコード（heap、後半は heap-use。幅 616）、右の列に図（左にスタックの main の変数 diary、右にヒープの
// 名前のない構造体の箱と、その下の 3 つの要素）。図の下（y 433）に、heap-output か callout B。
//
// 状態:
//   1: 見出し 1「構造体ごと、ヒープに置く」だけ
//   2: ＋ callout A（info。コードの位置）（h1 の「関数から戻った」）
//   3: callout A を消し、コード heap を出す（h2 の「これは」）
//   4: 10 行目を残し、malloc(sizeof(Diary)) にマーカー（h3 の「10 行目で」）
//   5: ヒープの枠と構造体の箱（値は空）（h3 の「構造体 1 つ分」）
//   6: スタックの枠と main の diary、矢印 1（h3 の「アドレスを」）
//   7: 14 行目を残し、diary->days にマーカー。days に 3（h4 の「14 行目の」。値は「値を入れます」）
//   8: 15 行目を残し、diary->rows にマーカー（h5 の「15 行目では」）
//   9: 3 つの箱（0・0・0）（h5 の「別に確保し」）
//   10: 構造体の rows に点、矢印 2（h5 の「アドレスを」）
//   11: 全部の行を通常の濃さに戻す。2 本の矢印を主役の色にする（h6 の「これで」。矢印 1 は「構造体を指し」、
//       矢印 2 は「並びを指す」）
//   12: 矢印を元の色に戻す。16〜19 行目を残し、free(diary)（17 行目）にマーカー（h7 の「2 つ目の確保」。
//       マーカーは「17 行目で」）
//   13: コード heap を heap-use に入れ替える（h8 の「次は」）
//   14: 20 行目を残し、diary->rows[0] にマーカー。先頭の箱が 20 に変わる（h8 の「20 行目で」。値は 2 つ目の「20」）
//   15: 21 行目を残し、diary->rows[0] にマーカー。heap-output（h8 の「21 行目で」）
//   16: 見出し 2「指す先が先、構造体が後」。heap-output を消し、22・23 行目を残す（h9 の「使い終わったら」）
//   17: free(diary->rows)（22 行目）にマーカー。3 つの箱を破線と灰の値にし、「解放した」（h9 の「22 行目で」）
//   18: free(diary)（23 行目）にマーカー（22 行目のマーカーは残す）。構造体の箱も破線と灰の値にし、「解放した」。
//       矢印 2 を消す（h9 の「23 行目で」）
//   19: callout B（warn）（h10 の「構造体を先に」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる。コードの入れ替えは、前が消えてから次が現れる。見出しは入れ替える。
//   図の部品は 12 フレームで現れる。矢印は線を描く。値は、前の値が消えてから、次の値が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Box,
  Dot,
  Figure,
  Name,
  Region,
  SMALL,
  ValueBox,
  Values,
} from "../components/Figure";
import {
  bodyCamera,
  dimLines,
  fade,
  Headings,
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

export const states = 19;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(9, 19);
export const USE_LINES = lineRange(20, 24);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 3 || state === 11) return undefined;
  if (state <= 6) return [10];
  if (state === 7) return [14];
  if (state <= 10) return [15];
  return [16, 17, 18, 19];
}

export function useKeep(state: number): number[] | undefined {
  if (state <= 13) return undefined;
  if (state === 14) return [20];
  if (state === 15) return [21];
  return [22, 23];
}

export const MARKS: readonly StateMark[] = [
  { key: "mMalloc", line: 10, text: "malloc(sizeof(Diary))", from: 4 },
  { key: "mDays", line: 14, text: "diary->days", from: 7 },
  { key: "mRows", line: 15, text: "diary->rows", from: 8 },
  { key: "mFreeEarly", line: 17, text: "free(diary)", from: 12 },
];

export const USE_MARKS: readonly StateMark[] = [
  { key: "mWrite", line: 20, text: "diary->rows[0]", from: 14 },
  { key: "mRead", line: 21, text: "diary->rows[0]", from: 15 },
  { key: "mFreeRows", line: 22, text: "free(diary->rows)", from: 17, to: 18 },
  { key: "mFreeDiary", line: 23, text: "free(diary)", from: 18 },
];

const H = 270;
// 左のスタックの枠（幅 160）、間 48、右のヒープの枠（残りの幅）。
const STACK_W = 160;
const HEAP_X = 208;
const HEAP_W = 207;
// main のスタックフレームの箱と、ポインタの変数 diary。
const MAIN = { x: 10, y: 34, width: 140, height: 94 };
const PTR_X = 94;
const PTR_W = 44;
const PTR_Y = 96;
const DOT1_X = PTR_X + PTR_W / 2;
// ヒープの構造体の箱。
const STRUCT = { x: 222, y: 44, width: 180, height: 104 };
const NAME_X = 238;
const VALUE_X = 320;
const VALUE_W = 68;
const DAYS_Y = 71;
const ROWS_Y = 121;
const DOT2_X = VALUE_X + VALUE_W / 2;
// ヒープの 3 つの要素の箱。
const CELL_X = 262;
const CELL_W = 48;
const CELL_H = 40;
const CELL_CY = 216;

const ARROW1 = `M ${DOT1_X} ${PTR_Y} L ${STRUCT.x - 4} ${PTR_Y}`;
// 構造体の下を通って左へ回り、先頭の要素の箱の左の端に入る（角を丸めた折れ線）。
const TURN_X = 228;
const TURN_Y = 174;
const ARROW2 = [
  `M ${DOT2_X} ${ROWS_Y}`,
  `V ${TURN_Y - 14}`,
  `Q ${DOT2_X} ${TURN_Y} ${DOT2_X - 14} ${TURN_Y}`,
  `H ${TURN_X + 14}`,
  `Q ${TURN_X} ${TURN_Y} ${TURN_X} ${TURN_Y + 14}`,
  `V ${CELL_CY - 14}`,
  `Q ${TURN_X} ${CELL_CY} ${TURN_X + 14} ${CELL_CY}`,
  `H ${CELL_X - 4}`,
].join(" ");

// p（省ける）: 動きの進み具合。キーは calloutA・calloutAOut・code（heap が現れる）・codeOut（heap が消える）・
// codeUse（heap-use が現れる）・output・outputOut・calloutB、MARKS と USE_MARKS の key、heap（ヒープの枠と構造体の箱）・
// stack・line1・head1（矢印 1）・days（3）・cells・dot2・line2・head2（矢印 2）・glow1・glow2（矢印の主役の色）・
// glowOut（主役の色が消える）・old0・new20（値）・freedRows・freedStruct・arrowOut（矢印 2 が消える）、
// headOut2・headIn2（見出し）。codeDim・useDim（省ける）: コードの行を淡くする度合い。
export default function HeapView({
  state,
  p,
  codeDim,
  useDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  useDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const freedRows = at("freedRows", 17);
  const freedStruct = at("freedStruct", 18);
  const glowOut = at("glowOut", 12);
  return (
    <Stage>
      <Headings
        texts={["構造体ごと、ヒープに置く", "指す先が先、構造体が後"]}
        from={[16]}
        state={state}
        p={p}
      />
      <div
        className="pos-code"
        style={inOut(at("calloutA", 2), at("calloutAOut", 3))}
      >
        <div className="callout info">
          関数から戻った後も使うときや、
          <br />
          数が実行時に決まるときに役立ちます。
        </div>
      </div>
      <div className="pos-code" style={inOut(at("code", 3), at("codeOut", 13))}>
        <CodeBlock
          block="heap"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-code" style={reveal(at("codeUse", 13))}>
        <CodeBlock
          block="heap-use"
          marks={stateMarks(USE_MARKS, state, p)}
          lines={dimLines(USE_LINES, useKeep(state), useDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          height={H}
          label="スタックの diary がヒープの構造体を指し、構造体の rows がヒープの別の領域の 3 つの要素を指す"
        >
          <g style={fade(at("heap", 5))}>
            <Region x={HEAP_X} width={HEAP_W} height={H} name="ヒープ" />
            <Box {...STRUCT} freed={freedStruct} />
            <Name x={NAME_X} y={DAYS_Y}>
              days
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={DAYS_Y}
              width={VALUE_W}
              values={[{ text: "3", t: at("days", 7) }]}
              freed={freedStruct}
            />
            <Name x={NAME_X} y={ROWS_Y}>
              rows
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={ROWS_Y}
              width={VALUE_W}
              freed={freedStruct}
            />
            <Dot
              cx={DOT2_X}
              cy={ROWS_Y}
              t={at("dot2", 10) * (1 - freedStruct)}
            />
            <Dot
              cx={DOT2_X}
              cy={ROWS_Y}
              t={freedStruct}
              className="stroke-muted"
            />
            <text
              x={STRUCT.x + STRUCT.width / 2}
              y={STRUCT.y + STRUCT.height + 20}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(freedStruct) }}
            >
              解放した
            </text>
          </g>
          <g style={fade(at("cells", 9))}>
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <Box
                  x={CELL_X + i * CELL_W}
                  y={CELL_CY - CELL_H / 2}
                  width={CELL_W}
                  height={CELL_H}
                  rx={8}
                  freed={freedRows}
                />
                <Values
                  cx={CELL_X + i * CELL_W + CELL_W / 2}
                  cy={CELL_CY}
                  values={
                    i === 0
                      ? [
                          { text: "0", t: 1 - at("old0", 14) },
                          { text: "20", t: at("new20", 14) },
                        ]
                      : [{ text: "0" }]
                  }
                  muted={freedRows}
                />
              </g>
            ))}
            <text
              x={CELL_X + (CELL_W * 3) / 2}
              y={CELL_CY + 34}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(freedRows) }}
            >
              解放した
            </text>
          </g>
          <g style={fade(at("stack", 6))}>
            <Region x={0} width={STACK_W} height={H} name="スタック" />
            <Box {...MAIN} />
            <Name x={MAIN.x + 12} y={MAIN.y + 22}>
              main
            </Name>
            <Name x={MAIN.x + 12} y={PTR_Y}>
              diary
            </Name>
            <ValueBox x={PTR_X} cy={PTR_Y} width={PTR_W} />
            <Dot cx={DOT1_X} cy={PTR_Y} />
          </g>
          <Arrow
            d={ARROW1}
            x={STRUCT.x - 4}
            y={PTR_Y}
            line={at("line1", 6)}
            head={at("head1", 6)}
            primary={at("glow1", 11) * (1 - glowOut)}
          />
          <Arrow
            d={ARROW2}
            x={CELL_X - 4}
            y={CELL_CY}
            line={at("line2", 10)}
            head={at("head2", 10)}
            primary={at("glow2", 11) * (1 - glowOut)}
            t={1 - at("arrowOut", 18)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 15), at("outputOut", 16))}
      >
        <CodeBlock block="heap-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("calloutB", 19))}>
        <div className="callout warn">
          構造体を先に解放すると、
          <br />
          段数の並びを
          <br />
          解放できなくなります。
        </div>
      </div>
    </Stage>
  );
}
