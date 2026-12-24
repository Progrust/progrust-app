// シーン compare（文字列を比べる）の見た目の部品。
//
// 左にコード compare（幅 616）。右の上に図（上の段は input の 5 つの箱、下の段は answer の箱と矢印と 5 つの箱）、
// 後で表に替える。右の下（上 433）に compare-output → callout。
//
// 状態:
//   1: H1 だけ
//   2: ＋ コード（p1 の「これは」）
//   3: 8 行目を残し、strcmp(input, answer) にマーカー。図（p2 の「8 行目」）
//   4: 上下の同じ位置の箱に、先頭から順に章カラーの輪郭（p2 の「先頭の文字から順に」）
//   5: 8・9 行目を残し、compare-output（p3 の「出力されます」）
//   6: 8 行目を残し、== 0 にマーカー（p4 の「== 0」）
//   7: H2。== 0 のマーカーを消し（8 行目は残し、マーカーは無し）、輪郭を消し、アドレス 0x1000・0x2000。
//      compare-output を消し、callout（p5 の「strcmp を使わずに」「アドレスを比べます」「中身ではなく」）
//   8: H3。strcmp(input, answer) にもう一度マーカー（状態 11 まで）。図と callout を消し、表の見出しの行だけ
//      （p6 の「中身が違うとき」）
//   9: 表の 1 行目（p7 の「hama と yama」）
//   10: 表の 2 行目（p7 の「逆に渡すと」）
//   11: 表の 3 行目（p7 の「負か 0 か正か」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: 現れる・入れ替える・描く・淡くする。図の部品は不透明度だけ。箱の輪郭は 6 フレームずつずらす。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Cell,
  CELL_H,
  CELL_W,
  Figure,
  Name,
  Pointer,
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

export const CODE_LINES = lineRange(5, 12);

export function codeKeep(state: number): number[] | undefined {
  if (state === 5) return [8, 9];
  if (state >= 3) return [8];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mStrcmp", line: 8, text: "strcmp(input, answer)", from: 3, to: 5 },
  { key: "mZero", line: 8, text: "== 0", from: 6 },
  {
    key: "mStrcmp2",
    line: 8,
    text: "strcmp(input, answer)",
    from: 8,
    to: 11,
  },
];

// 図の位置。名前、answer の箱、5 つの箱。上下の段の箱はそろえる。
const NAME_X = 0;
const PTR_X = 84;
const CELL_X = 160;
const UPPER_Y = 58;
const LOWER_Y = 148;
const CHARS = ["h", "a", "m", "a", "\\0"];

const ROWS: readonly (readonly [string, string])[] = [
  ['"hama", "yama"', "負"],
  ['"yama", "hama"', "正"],
  ['"hama", "hama"', "0"],
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、figure・line・head、o0〜o4（輪郭）・outlineOut、
// output・outputOut、address、callout・calloutOut、figureOut、table、r1〜r3、headOut2・headIn2・headOut3・headIn3。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function CompareView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const outlineOut = at("outlineOut", 7);
  const address = at("address", 7);
  return (
    <Stage>
      <Headings
        texts={[
          "文字列の中身は、strcmp で比べる",
          "== は、アドレスを比べる",
          "違うときは、負か正かで順番が分かる",
        ]}
        from={[7, 8]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="compare"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right" style={fade(1 - at("figureOut", 8))}>
        <Figure
          width={415}
          height={172}
          label={
            state >= 7
              ? "配列の input と、answer の指す先は、同じ hama でも、アドレスが 0x1000 と 0x2000 で違う"
              : "配列の input の hama と、ポインタの answer が指す hama を、先頭の文字から順に比べる"
          }
        >
          <g style={fade(at("figure", 3))}>
            <Name x={NAME_X} y={UPPER_Y}>
              input
            </Name>
            <Name x={NAME_X} y={LOWER_Y}>
              answer
            </Name>
            <Pointer x={PTR_X} cy={LOWER_Y} />
            {[UPPER_Y, LOWER_Y].map((cy) =>
              CHARS.map((c, i) => (
                <Cell
                  key={`${cy}-${i}`}
                  x={CELL_X + i * CELL_W}
                  cy={cy}
                  values={[{ text: c }]}
                />
              )),
            )}
            <text
              className="code"
              x={CELL_X + CHARS.length * CELL_W + 8}
              y={UPPER_Y}
              dominantBaseline="central"
            >
              …
            </text>
            <Arrow
              x1={PTR_X + CELL_H / 2}
              y1={LOWER_Y}
              x2={CELL_X - 4}
              y2={LOWER_Y}
              line={at("line", 3)}
              head={at("head", 3)}
            />
          </g>
          {/* 上下の同じ位置の箱の輪郭。 */}
          {CHARS.map((_, i) => (
            <g key={i} style={fade(at(`o${i}`, 4) * (1 - outlineOut))}>
              {[UPPER_Y, LOWER_Y].map((cy) => (
                <rect
                  key={cy}
                  className="stroke-primary"
                  x={CELL_X + i * CELL_W}
                  y={cy - CELL_H / 2}
                  width={CELL_W}
                  height={CELL_H}
                  rx={8}
                  fill="none"
                  strokeWidth={3}
                />
              ))}
            </g>
          ))}
          <g style={fade(address)}>
            {(
              [
                [UPPER_Y, "0x1000"],
                [LOWER_Y, "0x2000"],
              ] as const
            ).map(([cy, text]) => (
              <text
                key={text}
                className="code"
                x={CELL_X + CELL_W / 2}
                y={cy - 36}
                textAnchor="middle"
                dominantBaseline="central"
              >
                {text}
              </text>
            ))}
          </g>
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 5), at("outputOut", 7))}
      >
        <CodeBlock block="compare-output" />
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("callout", 7), at("calloutOut", 8))}
      >
        <div className="callout ng">
          <code>input == answer</code> は、
          <br />
          中身を比べていません。
        </div>
      </div>
      <div className="pos-right" style={reveal(at("table", 8))}>
        <table>
          <thead>
            <tr>
              <th>比べる 2 つ</th>
              <th>戻り値</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([pair, result], i) => (
              <tr key={pair} style={reveal(at(`r${i + 1}`, 9 + i), 0)}>
                <td>
                  <code>{pair}</code>
                </td>
                <td>{result}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Stage>
  );
}
