// シーン join（文字列をつなぐ）の見た目の部品。
//
// 左にコード join（幅 616・11 行）。右の上に図（name の箱と、ヒープの枠の中の 9 つの箱）、右の下（上 433）に
// join-output → callout。
//
// 状態:
//   1: H1 だけ
//   2: ＋ コード。14 行目の strcat にマーカー（j1 の「これは」）
//   3: 8・9 行目を残し、strlen(head)・strlen(tail) + 1 にマーカー。図（「?」の 9 つの箱）（j2 の「8 行目」）
//   4: 箱の下に「4 + 4 + 1 = 9 バイト」（j2 の「4 と 4 と 1」）
//   5: 13 行目を残し、strcpy にマーカー。1〜4 つ目が k i t a、5 つ目が \0（j3 の「13 行目」「kita を写します」「'\0' は」）
//   6: 14 行目を残し、strcat にマーカー。5 つ目の箱に章カラーの輪郭（j4 の「14 行目」「'\0' を先頭から探し」）
//   7: 5〜8 つ目が h a m a、9 つ目が \0 に替わり、輪郭は 9 つ目へ移る（j5 の「h に変わり」「新しい」）
//   8: 15 行目を残し、join-output（j5 の「出力」）
//   9: join-output を消し、callout。14 行目を残し、strcat にマーカー。輪郭を消す（j6 の「いきなり」）
//   10: H2。13 行目を残し、strcpy にマーカー（j6b の「はじめの 1 つ」）
//   11: 8・9 行目を残し、strlen(head)・strlen(tail) + 1 にマーカー（j7 の「つないだ後の大きさ」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: 輪郭が 5 つ目から 9 つ目へ移るのは「移る」。ほかは現れる・入れ替える・描く・淡くする。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Cell,
  CELL_H,
  Figure,
  Name,
  Pointer,
  Region,
  SMALL,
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

export const states = 11;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(6, 16);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4 || state === 11) return [8, 9];
  if (state === 5 || state === 10) return [13];
  if (state === 6 || state === 7 || state === 9) return [14];
  if (state === 8) return [15];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mFirst", line: 14, text: "strcat", from: 2 },
  { key: "mHead", line: 8, text: "strlen(head)", from: 3, to: 4 },
  { key: "mTail", line: 9, text: "strlen(tail) + 1", from: 3, to: 4 },
  { key: "mStrcpy", line: 13, text: "strcpy", from: 5 },
  { key: "mStrcat", line: 14, text: "strcat", from: 6, to: 9 },
  { key: "mStrcpy2", line: 13, text: "strcpy", from: 10 },
  { key: "mHead2", line: 8, text: "strlen(head)", from: 11 },
  { key: "mTail2", line: 9, text: "strlen(tail) + 1", from: 11 },
];

// 図の位置。9 つの箱は幅 42 にして、ヒープの枠に収める。
const W = 42;
const CELL_X = 18.5;
const CELL_Y = 142;
const PTR_CX = CELL_X + W / 2;
const PTR_Y = 20;
const SECOND = ["h", "a", "m", "a"];
const FIRST = ["k", "i", "t", "a"];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、figure・line・head、bytes、q0〜q8（箱の「?」が消える）、
// v0〜v4（1〜5 つ目に k i t a \0 が現れる）、zeroOut（5 つ目の \0 が消える）、w0〜w4（5〜9 つ目に h a m a \0 が
// 現れる）、outline（章カラーの輪郭）・move（5 つ目から 9 つ目へ移る）・outlineOut、output・outputOut、callout、
// headOut2・headIn2。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function JoinView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const move = at("move", 7);
  const outline = at("outline", 6) * (1 - at("outlineOut", 9));
  return (
    <Stage>
      <Headings
        texts={[
          "strcat は、終端の '\\0' の場所からつなぐ",
          "はじめの 1 つは、strcpy で写す",
        ]}
        from={[10]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="join"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          width={415}
          height={216}
          label={
            state >= 7
              ? "ポインタの name が指すヒープの 9 つの箱に、kita の後ろへ hama がつながり、最後に終端が付いて kitahama になった"
              : state >= 5
                ? "ヒープの 9 つの箱の先頭に kita と終端が写され、残りの 4 つは中身が決まっていない"
                : "ポインタの name が、ヒープの中身の決まっていない 9 バイトの先頭を指す"
          }
        >
          <g style={fade(at("figure", 3))}>
            <Region
              x={0}
              y={62}
              width={415}
              height={150}
              name="ヒープ"
              nameX={70}
              nameY={86}
            />
            <Name x={PTR_CX + CELL_H / 2 + 12} y={PTR_Y}>
              name
            </Name>
            <Pointer x={PTR_CX - CELL_H / 2} cy={PTR_Y} />
            {Array.from({ length: 9 }, (_, i) => {
              // 1〜5 つ目は状態 5 で「?」から k i t a \0 に、5〜9 つ目は状態 7 で h a m a \0 に替わる。
              const values = [
                { text: "?", muted: true, t: 1 - at(`q${i}`, i <= 4 ? 5 : 7) },
              ];
              if (i <= 4) {
                values.push({
                  text: i < 4 ? FIRST[i] : "\\0",
                  muted: false,
                  t: at(`v${i}`, 5) * (i === 4 ? 1 - at("zeroOut", 7) : 1),
                });
              }
              if (i >= 4) {
                values.push({
                  text: i < 8 ? SECOND[i - 4] : "\\0",
                  muted: false,
                  t: at(`w${i - 4}`, 7),
                });
              }
              return (
                <Cell
                  key={i}
                  x={CELL_X + i * W}
                  cy={CELL_Y}
                  width={W}
                  values={values}
                />
              );
            })}
            <Arrow
              x1={PTR_CX}
              y1={PTR_Y}
              x2={PTR_CX}
              y2={CELL_Y - CELL_H / 2 - 4}
              line={at("line", 3)}
              head={at("head", 3)}
            />
            <rect
              className="stroke-primary"
              x={CELL_X + W * 4 + W * 4 * move}
              y={CELL_Y - CELL_H / 2}
              width={W}
              height={CELL_H}
              rx={8}
              fill="none"
              strokeWidth={3}
              style={fade(outline)}
            />
            <text
              x={415 / 2}
              y={188}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(at("bytes", 4)) }}
            >
              4 + 4 + 1 = 9 バイト
            </text>
          </g>
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 8), at("outputOut", 9))}
      >
        <CodeBlock block="join-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("callout", 9))}>
        <div className="callout warn">
          確保した直後の領域には、
          <br />
          <code>strcat</code> を使えません。
        </div>
      </div>
    </Stage>
  );
}
