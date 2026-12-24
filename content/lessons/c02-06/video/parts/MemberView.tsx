// シーン member（ポインタのメンバー）の見た目の部品。
//
// 前半は、コードの位置にコード diary だけを置き、その下に callout A。後半は、コードを member に入れ替え、
// 右の列に図（左にスタックの main の構造体 diary、右にヒープの 3 つの要素）。図の下（y 433）に member-output。
//
// 状態:
//   1: 見出し 1「日数が変わる記録を、構造体にする」だけ
//   2: ＋ コード diary（m1 の「毎日編んだ」）
//   3: days（5 行目）にマーカー（m2 の「メンバーの days」）
//   4: int *rows（6 行目）にマーカー（m2 の「もう 1 つの rows」）
//   5: callout A（tip）（m3 の「ポインタにしておけば」）
//   6: callout A を消し、コード diary を member に入れ替える（m4 の「これは」）
//   7: 10 行目を残し、{3, NULL} にマーカー。スタックの枠、main、diary（3・NULL）
//      （m5 の「10 行目では」。NULL の文字は「NULL を」）
//   8: 11 行目を残し、calloc(3, sizeof(int)) にマーカー（m6 の「11 行目で」）
//   9: ヒープの枠と 3 つの箱（0・0・0）（m6 の「ヒープに」）
//   10: rows の NULL が消えて点になり、矢印を引く（m6 の「アドレスを」）
//   11: 見出し 2「段数の並びは、構造体の外にある」。3 つの箱に主役の輪郭（m7 の「diary の中に」。輪郭は
//       「段数の並びは」）
//   12: 主役の輪郭を先頭の箱だけにする。15 行目を残し、diary.rows[0] にマーカー。先頭の箱が 20 に変わる
//       （m8 の「15 行目の」。値は「20 を」）
//   13: 16 行目を残し、diary.rows[0] にマーカー。member-output（m8 の「16 行目で」）
//   14: 見出し 3「指す先は、自分で解放する」。member-output と主役の輪郭を消す。17 行目を残し、free(diary.rows) に
//       マーカー。3 つの箱を破線と灰の値にし、下に「解放した」（m9 の「17 行目で」。「解放した」は文の最後）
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

export const states = 14;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(9, 17);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 6) return undefined;
  if (state === 7) return [10];
  if (state <= 11) return [11];
  if (state === 12) return [15];
  if (state === 13) return [16];
  return [17];
}

export const DIARY_MARKS: readonly StateMark[] = [
  { key: "mDays", line: 5, text: "days", from: 3 },
  { key: "mRows", line: 6, text: "int *rows", from: 4 },
];

export const MARKS: readonly StateMark[] = [
  { key: "mInit", line: 10, text: "{3, NULL}", from: 7 },
  { key: "mCalloc", line: 11, text: "calloc(3, sizeof(int))", from: 8 },
  { key: "mWrite", line: 15, text: "diary.rows[0]", from: 12 },
  { key: "mRead", line: 16, text: "diary.rows[0]", from: 13 },
  { key: "mFree", line: 17, text: "free(diary.rows)", from: 14 },
];

const H = 260;
// 左のスタックの枠（幅 190）、間 48、右のヒープの枠（幅 177）。
const STACK_W = 190;
const HEAP_X = 238;
const HEAP_W = 177;
// main のスタックフレームの箱と、構造体 diary の箱。
const MAIN = { x: 10, y: 38, width: 170, height: 214 };
const DIARY = { x: 20, y: 110, width: 150, height: 130 };
const NAME_X = 30;
const VALUE_X = 96;
const VALUE_W = 64;
const DAYS_Y = 144;
const ROWS_Y = 204;
const DOT_X = VALUE_X + VALUE_W / 2;
// ヒープの要素の箱。
const CELL_X = 254;
const CELL_W = 48;
const CELL_H = 40;

// p（省ける）: 動きの進み具合。キーは code（diary のブロック）・callout・calloutOut・codeOut（diary が消える）・
// codeMember（member が現れる）・output・outputOut、DIARY_MARKS と MARKS の key、stack・null（NULL の文字）・heap・
// nullOut・dot・line・head（矢印）・outline（3 つの箱の輪郭）・first（先頭の箱だけの輪郭）・outlineOut（輪郭が消える）・
// old0・new20（値）・freed、headOut2・headIn2・headOut3・headIn3（見出し）。codeDim（省ける）: 行を淡くする度合い。
export default function MemberView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const freed = at("freed", 14);
  const first = at("first", 12);
  const out = 1 - at("outlineOut", 14);
  const all = at("outline", 11) * (1 - first);
  return (
    <Stage>
      <Headings
        texts={[
          "日数が変わる記録を、構造体にする",
          "段数の並びは、構造体の外にある",
          "指す先は、自分で解放する",
        ]}
        from={[11, 14]}
        state={state}
        p={p}
      />
      <div
        className="pos-code"
        style={inOut(at("code", 2), at("codeOut", 6))}
      >
        <CodeBlock block="diary" marks={stateMarks(DIARY_MARKS, state, p)} />
      </div>
      <div
        className="pos-code top-372"
        style={inOut(at("callout", 5), at("calloutOut", 6))}
      >
        <div className="callout tip">
          ポインタなら、要素数を後から決められます。
        </div>
      </div>
      <div className="pos-code" style={reveal(at("codeMember", 6))}>
        <CodeBlock
          block="member"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          height={H}
          label="スタックの構造体 diary には days と rows があり、rows がヒープの 3 つの要素の先頭を指す"
        >
          <g style={fade(at("stack", 7))}>
            <Region x={0} width={STACK_W} height={H} name="スタック" />
            <Box {...MAIN} />
            <Name x={MAIN.x + 12} y={MAIN.y + 20}>
              main
            </Name>
            <Name x={DIARY.x + DIARY.width / 2} y={DIARY.y - 16} center>
              diary
            </Name>
            <Box {...DIARY} />
            <Name x={NAME_X} y={DAYS_Y}>
              days
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={DAYS_Y}
              width={VALUE_W}
              values={[{ text: "3" }]}
            />
            <Name x={NAME_X} y={ROWS_Y}>
              rows
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={ROWS_Y}
              width={VALUE_W}
              values={[
                { text: "NULL", t: at("null", 7) * (1 - at("nullOut", 10)) },
              ]}
            />
            <Dot cx={DOT_X} cy={ROWS_Y} t={at("dot", 10)} />
          </g>
          <g style={fade(at("heap", 9))}>
            <Region x={HEAP_X} width={HEAP_W} height={H} name="ヒープ" />
            {[0, 1, 2].map((i) => (
              <g key={i}>
                <Box
                  x={CELL_X + i * CELL_W}
                  y={ROWS_Y - CELL_H / 2}
                  width={CELL_W}
                  height={CELL_H}
                  rx={8}
                  freed={freed}
                />
                <Values
                  cx={CELL_X + i * CELL_W + CELL_W / 2}
                  cy={ROWS_Y}
                  values={
                    i === 0
                      ? [
                          { text: "0", t: 1 - at("old0", 12) },
                          { text: "20", t: at("new20", 12) },
                        ]
                      : [{ text: "0" }]
                  }
                  muted={freed}
                />
              </g>
            ))}
            {all * out > 0 ? (
              <rect
                className="stroke-primary"
                x={CELL_X}
                y={ROWS_Y - CELL_H / 2}
                width={CELL_W * 3}
                height={CELL_H}
                rx={8}
                strokeWidth={3}
                style={fade(all * out)}
              />
            ) : null}
            {first * out > 0 ? (
              <rect
                className="stroke-primary"
                x={CELL_X}
                y={ROWS_Y - CELL_H / 2}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                strokeWidth={3}
                style={fade(first * out)}
              />
            ) : null}
            <text
              x={CELL_X + (CELL_W * 3) / 2}
              y={ROWS_Y + 40}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(freed) }}
            >
              解放した
            </text>
          </g>
          <Arrow
            d={`M ${DOT_X} ${ROWS_Y} L ${CELL_X - 4} ${ROWS_Y}`}
            x={CELL_X - 4}
            y={ROWS_Y}
            line={at("line", 10)}
            head={at("head", 10)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 13), at("outputOut", 14))}
      >
        <CodeBlock block="member-output" />
      </div>
    </Stage>
  );
}
