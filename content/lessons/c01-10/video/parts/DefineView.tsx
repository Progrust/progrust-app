// シーン define（構造体の定義とメンバー）の見た目の部品。
//
// 見出しの下、左にコード（define。3 行目から。幅 690）、右の列（幅 341）に、上に図、下（y 423）に define-output と
// callout（同じ位置で入れ替える）を置く。図は、上が型 Plant の枠（破線）、下が変数 mint の枠（実線）。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「複数の値を、1 つの型にまとめる」だけ（シーンの先頭）
//   2: ＋ コード（d1 の「これは」）
//   3: 3〜6 行目を残して淡くし、3 行目の Plant にマーカー（d3 の「3 行目」、マーカーは「名前の Plant」）
//   4: マーカーを消し、型の枠を出す（d4b の「Plant のメンバー」。name の段、height の段の順）
//   5: 6 行目だけを残し、}; にマーカー（d5 の「セミコロン」）
//   6: 9 行目を残し、struct Plant にマーカー。変数の枠（空の 2 段）を出す（d6 の「9 行目」、枠は「変数 mint」）
//   7: マーカーを {"Mint", 12} に変え、変数の枠に Mint、12 を順に入れる（d7 の「波括弧の中」、「Mint」「12」）
//   8: 見出し 2「メンバーは、. で読み書きする」に替え、10 行目を残す（d8 の文頭）。mint.height にマーカー（d8b の
//      「10 行目」）。12 を 15 に入れ替え、その段を主役にする（d8b の「15 に」）
//   9: マーカーと主役を消し、11 行目を残す。define-output を出す（d9 の「実行すると」）
//   10: 淡くしたのを戻し、出力を callout に入れ替える（d10 の「初期化しないと」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図の部品と値は、不透明度だけで現れる（12 フレーム）。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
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
import { BoxValue, StructBox } from "../components/StructBox";

export const states = 10;

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [3, 4, 5, 6];
  if (state === 5) return [6];
  if (state === 6 || state === 7) return [9];
  if (state === 8) return [10];
  if (state === 9) return [11];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mName", line: 3, text: "Plant", from: 3, to: 3 },
  { key: "mSemi", line: 6, text: "};", from: 5, to: 5 },
  { key: "mStruct", line: 9, text: "struct Plant", from: 6, to: 6 },
  { key: "mInit", line: 9, text: '{"Mint", 12}', from: 7, to: 7 },
  { key: "mHeight", line: 10, text: "mint.height", from: 8, to: 8 },
];

// 図の寸法。
const W = 337;
const H = 250;
const BOX_X = 2;
const BOX_W = 333;
const TYPE_Y = 28;
const VAR_Y = 158;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key（マーカー）、
// headOut・headIn（見出し）。図: typeBox・typeName・typeHeight（型の枠と段）・varBox（変数の枠）・mint・height
// （値）・changed（12 → 15）・primary（主役）。codeDim（省ける）: コードの行を淡くする度合い。
export default function DefineView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const changed = at("changed", 8);
  const primary = pv(p, "primary", state === 8 ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="複数の値を、1 つの型にまとめる"
        second="メンバーは、. で読み書きする"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="define"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="型 Plant は、char の配列の name と int の height を持つ。変数 mint には、Mint と 12 が入り、height が 15 に変わる"
          >
            <g style={fade(at("typeBox", 4))}>
              <StructBox
                x={BOX_X}
                y={TYPE_Y}
                w={BOX_W}
                label={
                  <>
                    型 <tspan className="code" dominantBaseline="central">Plant</tspan>
                  </>
                }
                dashed
                nameT={[at("typeName", 4), at("typeHeight", 4)]}
                values={[
                  (cx, cy) => (
                    <text
                      x={cx}
                      y={cy}
                      textAnchor="middle"
                      dominantBaseline="central"
                      style={{
                        fontSize: 18,
                        fontWeight: 500,
                        ...fade(at("typeName", 4)),
                      }}
                    >
                      <tspan className="code" dominantBaseline="central">char</tspan> の配列
                    </text>
                  ),
                  (cx, cy) => (
                    <text
                      className="code"
                      x={cx}
                      y={cy}
                      textAnchor="middle"
                      dominantBaseline="central"
                      style={{ fontSize: 18, ...fade(at("typeHeight", 4)) }}
                    >
                      int
                    </text>
                  ),
                ]}
              />
            </g>
            <g style={fade(at("varBox", 6))}>
              <StructBox
                x={BOX_X}
                y={VAR_Y}
                w={BOX_W}
                label={
                  <>
                    変数 <tspan className="code" dominantBaseline="central">mint</tspan>
                  </>
                }
                primary={primary}
                values={[
                  (cx, cy) => (
                    <BoxValue x={cx} y={cy} t={at("mint", 7)}>
                      Mint
                    </BoxValue>
                  ),
                  (cx, cy) => (
                    <>
                      <BoxValue x={cx} y={cy} t={at("height", 7) * (1 - changed)}>
                        12
                      </BoxValue>
                      <BoxValue x={cx} y={cy} t={changed}>
                        15
                      </BoxValue>
                    </>
                  ),
                ]}
              />
            </g>
          </svg>
        </figure>
      </div>
      <div className="pos-right top-423">
        <div className="swap">
          <div style={inOut(at("output", 9), at("outputOut", 10))}>
            <CodeBlock block="define-output" />
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("callout", 10))}>
              初期化しない変数では、
              <br />
              メンバーの値は
              <br />
              決まっていません。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
