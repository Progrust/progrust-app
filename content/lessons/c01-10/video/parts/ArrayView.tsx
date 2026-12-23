// シーン array（構造体の配列）の見た目の部品。
//
// 見出しの下、左にコード（array。8 行目から。幅 690）、右の列（幅 341）に、上に図、下（y 373）に array-output を置く。
// 図は、上から、配列の名前 plants の段、欄の見出し name・height の段、構造体の枠 3 つ（隙間なく縦に積む）で、枠の左に
// 添字を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「構造体も、配列に並べられる」だけ（シーンの先頭）
//   2: ＋ コード（a1 の「これは」）
//   3: 9 行目を残して淡くし、Plant plants[3] にマーカー。図の plants と、空の段 3 つと添字を出す（a2 の「9 行目」、
//      図は「3 つ並べた」）
//   4: マーカーを消し、10〜12 行目を残す。図の段に、上から順に値を入れる（a3 の「10 行目」）
//   5: 欄の上に name・height を出し、添字 0 の段を主役の枠にする（a4 の「1 つの鉢植え」）
//   6: 段の主役を消し、見出し 2「添字で要素を、. でメンバーを選ぶ」に替える。16 行目を残す（a5 の文頭）
//   7: 16 行目の plants[i].name にマーカー。添字 1 の段の name の欄を主役にする（a6 の「plants[i].name」、欄は
//      「2 番目」）
//   8: マーカーと主役を消し、淡くしたのを戻す。array-output を出す（a7 の「実行すると」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -20）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コードと出力は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで描き、
//   消すときは 8 フレーム。図の部品と値は、不透明度だけで現れる（12 フレーム）。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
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
import { BoxValue, NOTE } from "../components/StructBox";

export const states = 8;

export const camera: CameraView = { ...BODY_CAMERA, y: -20 };

export const CODE_LINES = lineRange(8, 17);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9];
  if (state === 4 || state === 5) return [10, 11, 12];
  if (state === 6 || state === 7) return [16];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mDecl", line: 9, text: "Plant plants[3]", from: 3, to: 3 },
  { key: "mName", line: 16, text: "plants[i].name", from: 7, to: 7 },
];

// 図の寸法。
const W = 337;
const H = 200;
const BOX_X = 35;
const BOX_W = 301;
const NAME_W = 180;
const BOX_Y = 52;
const ROW = 48;
const RX = 8;

const PLANTS = [
  { name: "Mint", height: "12" },
  { name: "Basil", height: "20" },
  { name: "Sage", height: "8" },
] as const;

const NAME_CX = BOX_X + NAME_W / 2;
const HEIGHT_CX = BOX_X + NAME_W + (BOX_W - NAME_W) / 2;

// p（省ける）: 動きの進み具合。キーは code・output（現れる）、MARKS の key（マーカー）、headOut・headIn（見出し）。
// 図: boxes（plants と枠と添字）・v0〜v2（値）・heads（name・height）・first（添字 0 の段の主役）・second（添字 1 の
// name の欄の主役）。codeDim（省ける）: コードの行を淡くする度合い。
export default function ArrayView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const first = pv(p, "first", state === 5 ? 1 : 0);
  const second = pv(p, "second", state === 7 ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="構造体も、配列に並べられる"
        second="添字で要素を、. でメンバーを選ぶ"
        outT={at("headOut", 6)}
        inT={at("headIn", 6)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="array"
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
            aria-label="配列 plants に、name と height を持つ構造体が 3 つ並ぶ"
          >
            <g style={fade(at("boxes", 3))}>
              <text className="code" x={0} y={13} dominantBaseline="central">
                plants
              </text>
              {PLANTS.map((plant, i) => {
                const y = BOX_Y + ROW * i;
                return (
                  <g key={plant.name}>
                    <rect x={BOX_X} y={y} width={BOX_W} height={ROW} rx={RX} />
                    <path d={`M ${BOX_X + NAME_W} ${y} V ${y + ROW}`} />
                    <text
                      className="code fill-muted"
                      x={BOX_X / 2}
                      y={y + ROW / 2}
                      textAnchor="middle"
                      dominantBaseline="central"
                      style={{ fontSize: 18 }}
                    >
                      {i}
                    </text>
                    <BoxValue x={NAME_CX} y={y + ROW / 2} t={at(`v${i}`, 4)}>
                      {plant.name}
                    </BoxValue>
                    <BoxValue x={HEIGHT_CX} y={y + ROW / 2} t={at(`v${i}`, 4)}>
                      {plant.height}
                    </BoxValue>
                  </g>
                );
              })}
            </g>
            <g style={fade(at("heads", 5))}>
              {[
                { label: "name", x: NAME_CX },
                { label: "height", x: HEIGHT_CX },
              ].map(({ label, x }) => (
                <text
                  key={label}
                  className="code"
                  x={x}
                  y={39}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={NOTE}
                >
                  {label}
                </text>
              ))}
            </g>
            {first > 0 ? (
              <rect
                className="stroke-primary"
                x={BOX_X}
                y={BOX_Y}
                width={BOX_W}
                height={ROW}
                rx={RX}
                strokeWidth={3}
                style={fade(first)}
              />
            ) : null}
            {second > 0 ? (
              <rect
                className="stroke-primary"
                x={BOX_X}
                y={BOX_Y + ROW}
                width={NAME_W}
                height={ROW}
                rx={RX}
                strokeWidth={3}
                style={fade(second)}
              />
            ) : null}
          </svg>
        </figure>
      </div>
      <div className="pos-right top-373" style={reveal(at("output", 8))}>
        <CodeBlock block="array-output" />
      </div>
    </Stage>
  );
}
