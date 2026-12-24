// シーン check（書き込み先の大きさを確かめる）の見た目の部品。
//
// 左にコード check（幅 616）。右の上に図（上の段は必要な 9 バイト、下の段は 8 バイトの sign）、右の下（上 400）に
// check-output → callout。
//
// 状態:
//   1: H1 だけ
//   2: ＋ コード（k2 の「これは」。k1 は画面を変えない）
//   3: 9 行目を残し、strcpy にマーカー。図の下の段（k2 の「sign に入るときだけ」）
//   4: H2。8 行目を残し、strlen(name) + 1 にマーカー（k3 の「8 行目」「必要な大きさ」）
//   5: sizeof(sign) にもマーカー（k3 の「書き込み先の sign」）
//   6: 図の上の段（k4 の「8 文字なので」）
//   7: 9 つ目の位置に、赤い破線の枠と ×（k4 の「入りません」）
//   8: 12 行目を残し、"入りません\n" にマーカー。check-output（k5 の「12 行目」「出力されます」）
//   9: 6 行目と 8 行目を残し、sign[8] と sizeof(sign) にマーカー。check-output を消す（k6 の「sign は配列」）
//   10: callout（k6 の「malloc」）
//   11: H3（k7 の「確保した大きさ」。k8 は画面を変えない）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: 箱は左から 4 フレームずつずらして現れる。ほかは現れる・入れ替える・描く・淡くする。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Cell,
  CELL_H,
  CELL_W,
  Figure,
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

export const CODE_LINES = lineRange(5, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9];
  if (state >= 4 && state <= 7) return [8];
  if (state === 8) return [12];
  if (state >= 9) return [6, 8];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mStrcpy", line: 9, text: "strcpy", from: 3 },
  { key: "mNeed", line: 8, text: "strlen(name) + 1", from: 4, to: 7 },
  { key: "mSizeof", line: 8, text: "sizeof(sign)", from: 5, to: 7 },
  { key: "mFull", line: 12, text: '"入りません\\n"', from: 8 },
  { key: "mSign", line: 6, text: "sign[8]", from: 9, to: 11 },
  { key: "mSizeof2", line: 8, text: "sizeof(sign)", from: 9, to: 11 },
];

// 図の位置。上下の段の箱の左の端をそろえる。
const CELL_X = 9;
const UPPER_Y = 46;
const LOWER_Y = 134;
const NEED = ["k", "i", "t", "a", "h", "a", "m", "a", "\\0"];
const SIGN_SIZE = 8;

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、lower・s0〜s7（下の段の箱）、upper・u0〜u8（上の段の
// 箱）、ng、output・outputOut、callout、headOut2・headIn2・headOut3・headIn3。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function CheckView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const ngX = CELL_X + SIGN_SIZE * CELL_W;
  return (
    <Stage>
      <Headings
        texts={[
          "strcpy は、大きさを確かめない",
          "終端の '\\0' の分まで入るかを確かめる",
          "確保した大きさは、自分で覚えておく",
        ]}
        from={[4, 11]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="check"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          width={415}
          height={162}
          label={
            state >= 7
              ? "kitahama は終端を含めて 9 バイトが必要で、8 バイトの配列 sign には 9 つ目の終端が入らない"
              : state >= 6
                ? "kitahama は終端を含めて 9 バイトが必要で、配列 sign は 8 バイトである"
                : "配列 sign は 8 バイトで、箱が 8 つ並ぶ"
          }
        >
          <g style={fade(at("lower", 3))}>
            <text
              x={CELL_X}
              y={LOWER_Y - 34}
              dominantBaseline="central"
              style={SMALL}
            >
              <tspan className="code" dominantBaseline="central">
                sign
              </tspan>
              : 8 バイト
            </text>
          </g>
          {Array.from({ length: SIGN_SIZE }, (_, i) => (
            <g key={i} style={fade(at(`s${i}`, 3))}>
              <Cell x={CELL_X + i * CELL_W} cy={LOWER_Y} />
            </g>
          ))}
          <g style={fade(at("upper", 6))}>
            <text
              x={CELL_X}
              y={UPPER_Y - 34}
              dominantBaseline="central"
              style={SMALL}
            >
              必要: 9 バイト
            </text>
          </g>
          {NEED.map((c, i) => (
            <g key={i} style={fade(at(`u${i}`, 6))}>
              <Cell x={CELL_X + i * CELL_W} cy={UPPER_Y} values={[{ text: c }]} />
            </g>
          ))}
          <g style={fade(at("ng", 7))}>
            <rect
              className="stroke-ng"
              x={ngX}
              y={LOWER_Y - CELL_H / 2}
              width={CELL_W}
              height={CELL_H}
              rx={8}
              fill="none"
              strokeWidth={3}
              strokeDasharray="8 6"
            />
            <path
              className="stroke-ng"
              d={`M ${ngX + 15} ${LOWER_Y - 7} l 14 14 M ${ngX + 29} ${LOWER_Y - 7} l -14 14`}
              strokeWidth={3}
            />
          </g>
        </Figure>
      </div>
      <div
        className="pos-right top-400"
        style={inOut(at("output", 8), at("outputOut", 9))}
      >
        <CodeBlock block="check-output" />
      </div>
      <div className="pos-right top-400" style={reveal(at("callout", 10))}>
        <div className="callout warn">
          ヒープの領域の大きさは、
          <br />
          <code>sizeof</code> では分かりません。
        </div>
      </div>
    </Stage>
  );
}
