// シーン copy（文字列を複製する）の見た目の部品。
//
// 左にコード copy（幅 616）。右の上に図（上の段は name と文字列リテラル、下の段は copy とヒープの 5 つの箱）、
// 右の下（上 433）に callout → copy-output。
//
// 状態:
//   1: H1 だけ
//   2: ＋ コード（c2 の「これは」。c1 は画面を変えない）
//   3: 図の上の段（c2 の「文字列の name」）
//   4: H2。7 行目を残し、strlen(name) + 1 にマーカー。下の段（ヒープの枠、「?」の箱、copy の箱、矢印）
//      （c3 の「7 行目」）
//   5: 箱の下に「文字 4 + '\0' 1 = 5 バイト」（c4 の「'\0' の分を足して」）
//   6: 8〜10 行目を残し、copy == NULL にマーカー（c5 の「8 行目」）
//   7: H3。11 行目を残し、strcpy にマーカー（c6 の「11 行目」）
//   8: copy, name にマーカー。下の段の「?」が、左から順に h a m a \0 に替わる（c6 の「1 つ目」「順に写されます」）
//   9: callout（c7 の「複製にはなりません」）
//   10: callout を消す。12 行目を残し、copy[0] = 'y' にマーカー。下の段の h が y に替わり、章カラーの輪郭
//       （c8 の「12 行目」）
//   11: copy-output を出す。13 行目も残す（c8 の「出力」）
//   12: 14 行目を残し、free(copy) にマーカー。下の段の箱を破線・灰にし、ラベルを「解放した」に替える（c9 の「14 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: 値の入れ替えは、前が 8 フレームで消えてから、次が 12 フレームで現れる。ほかは現れる・入れ替える・
//   描く・淡くする。箱の値は 5 フレームずつずらす。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Cell,
  CELL_H,
  CELL_W,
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

export const states = 12;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(6, 14);

export function codeKeep(state: number): number[] | undefined {
  if (state === 4 || state === 5) return [7];
  if (state === 6) return [8, 9, 10];
  if (state >= 7 && state <= 9) return [11];
  if (state === 10) return [12];
  if (state === 11) return [12, 13];
  if (state === 12) return [14];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mSize", line: 7, text: "strlen(name) + 1", from: 4, to: 5 },
  { key: "mNull", line: 8, text: "copy == NULL", from: 6 },
  { key: "mStrcpy", line: 11, text: "strcpy", from: 7 },
  { key: "mArgs", line: 11, text: "copy, name", from: 8, to: 9 },
  { key: "mWrite", line: 12, text: "copy[0] = 'y'", from: 10, to: 11 },
  { key: "mFree", line: 14, text: "free(copy)", from: 12 },
];

// 図の位置。名前、ポインタの箱、5 つの箱。上の段と下の段の箱は、縦にそろえる。
const NAME_X = 4;
const PTR_X = 62;
const CELL_X = 166;
const UPPER_Y = 48;
const LOWER_Y = 156;
const CHARS = ["h", "a", "m", "a", "\\0"];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、upper・line1・head1、lower・line2・head2、bytes、
// q0〜q4（「?」が消える）・v0〜v4（文字が現れる）、callout・calloutOut、hOut（下の段の h が消える）・yIn・
// outline、output、freed（下の段の箱）・bytesOut・freedText（ラベルの入れ替え）、
// headOut2・headIn2・headOut3・headIn3。
// codeDim（省ける）: コードの行を淡くする度合い。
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
  const freed = at("freed", 12);
  return (
    <Stage>
      <Headings
        texts={[
          "書き換えたい文字列は、ヒープに複製する",
          "大きさは、文字数に 1 を足した数",
          "strcpy は、終端の '\\0' まで写す",
        ]}
        from={[4, 7]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="copy"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          width={415}
          height={240}
          label={
            state >= 12
              ? "ポインタの name は文字列リテラル hama を指したままで、ヒープに複製した領域は解放された"
              : state >= 10
                ? "文字列リテラルは hama のままで、ポインタの copy が指すヒープの複製は、先頭の文字が y になり yama になった"
                : state >= 8
                  ? "ポインタの copy が指すヒープの領域に、name の指す hama が終端まで写された"
                  : state >= 4
                    ? "ポインタの name は文字列リテラル hama を指し、copy はヒープに確保した中身の決まっていない 5 バイトを指す"
                    : "ポインタの name が、文字列リテラル hama の先頭を指す"
          }
        >
          <g style={fade(at("upper", 3))}>
            <text
              x={CELL_X + (CELL_W * CHARS.length) / 2}
              y={14}
              textAnchor="middle"
              dominantBaseline="central"
              style={SMALL}
            >
              文字列リテラル
            </text>
            <Name x={NAME_X} y={UPPER_Y}>
              name
            </Name>
            <Pointer x={PTR_X} cy={UPPER_Y} />
            {CHARS.map((c, i) => (
              <Cell
                key={i}
                x={CELL_X + i * CELL_W}
                cy={UPPER_Y}
                values={[{ text: c }]}
              />
            ))}
            <Arrow
              x1={PTR_X + CELL_H / 2}
              y1={UPPER_Y}
              x2={CELL_X - 4}
              y2={UPPER_Y}
              line={at("line1", 3)}
              head={at("head1", 3)}
            />
          </g>
          <g style={fade(at("lower", 4))}>
            <Region
              x={144}
              y={90}
              width={264}
              height={146}
              name="ヒープ"
              nameX={162}
              nameY={112}
            />
            <Name x={NAME_X} y={LOWER_Y}>
              copy
            </Name>
            <Pointer x={PTR_X} cy={LOWER_Y} />
            {CHARS.map((c, i) => {
              const values = [
                { text: "?", muted: true, t: 1 - at(`q${i}`, 8) },
                ...(i === 0
                  ? [
                      { text: c, t: at(`v${i}`, 8) * (1 - at("hOut", 10)) },
                      { text: "y", t: at("yIn", 10) },
                    ]
                  : [{ text: c, t: at(`v${i}`, 8) }]),
              ];
              return (
                <Cell
                  key={i}
                  x={CELL_X + i * CELL_W}
                  cy={LOWER_Y}
                  values={values}
                  freed={freed}
                  primary={i === 0 ? at("outline", 10) * (1 - freed) : 0}
                />
              );
            })}
            <Arrow
              x1={PTR_X + CELL_H / 2}
              y1={LOWER_Y}
              x2={CELL_X - 4}
              y2={LOWER_Y}
              line={at("line2", 4)}
              head={at("head2", 4)}
            />
            <text
              x={CELL_X + (CELL_W * CHARS.length) / 2}
              y={204}
              textAnchor="middle"
              dominantBaseline="central"
              style={{
                ...SMALL,
                ...fade(at("bytes", 5) * (1 - at("bytesOut", 12))),
              }}
            >
              文字 4 +{" "}
              <tspan className="code" dominantBaseline="central">
                '\0'
              </tspan>{" "}
              1 = 5 バイト
            </text>
            <text
              x={CELL_X + (CELL_W * CHARS.length) / 2}
              y={204}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(at("freedText", 12)) }}
            >
              解放した
            </text>
          </g>
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("callout", 9), at("calloutOut", 10))}
      >
        <div className="callout warn">
          <code>copy = name</code> では、
          <br />
          アドレスが
          <br />
          コピーされるだけです。
        </div>
      </div>
      <div className="pos-right top-433" style={reveal(at("output", 11))}>
        <CodeBlock block="copy-output" />
      </div>
    </Stage>
  );
}
