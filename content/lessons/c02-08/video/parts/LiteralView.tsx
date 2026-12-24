// シーン literal（文字列リテラルは書き換えられない）の見た目の部品。
//
// 左にコード literal（幅 580）、右（左 684・幅 451）に図。下（上 500・幅 1063）に、literal-run → literal-report →
// callout を同じ位置で入れ替えて置く。図は、name の箱から、横に並んだ 5 つの箱（h a m a \0）の先頭を指す矢印。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ コード（l1 の「これは」）
//   3: 4 行目を残して淡くし、"hama" にマーカー。図（l2 の「4 行目」）
//   4: 5 行目を残し、name[0] = 'y' にマーカー。図の先頭の箱に章カラーの輪郭（l2 の「5 行目」）
//   5: literal-run を出す（l3 の「何も出力されずに」）
//   6: literal-run を消し、literal-report を出す（l5 の「メモリの検査」で消し、「下のように」で出す）
//   7: 先頭の箱の輪郭を赤に替え、× と「書き換えてはいけない」（l7 の「書き換えてはいけません」）
//   8: literal-report を消し、callout。4 行目を残し、5 行目のマーカーを消す（l8 の「const」）
//   9: 4・5 行目を残し、name[0] = 'y' にもう一度マーカー（l8 の「5 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: コード・出力・callout は現れる。下のブロックは入れ替える。マーカーは描く。矢印は線を描く。
//   赤い輪郭と × は不透明度で現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Cell,
  CELL_H,
  CELL_W,
  Figure,
  Name,
  Pointer,
  SMALL,
} from "../components/Figure";
import {
  bodyCamera,
  dimLines,
  fade,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(1, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 8) return [4];
  if (state >= 4 && state <= 7) return [5];
  if (state === 9) return [4, 5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mHama", line: 4, text: '"hama"', from: 3 },
  { key: "mWrite", line: 5, text: "name[0] = 'y'", from: 4, to: 7 },
  { key: "mAgain", line: 5, text: "name[0] = 'y'", from: 9 },
];

// 図の位置。name の名前、ポインタの箱、5 つの箱。
const NAME_X = 34;
const PTR_X = 94;
const CELL_X = 198;
const CY = 80;
const CHARS = ["h", "a", "m", "a", "\\0"];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、figure・line・head、primary（章カラーの輪郭）・
// ng（赤の輪郭と × と文言）、run・runOut・report・reportOut・callout。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function LiteralView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const ng = at("ng", 7);
  return (
    <Stage>
      <h1>文字列リテラルは、書き換えてはいけない</h1>
      <div className="pos-code narrow" style={reveal(at("code", 2))}>
        <CodeBlock
          block="literal"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right wide">
        <Figure
          width={451}
          height={160}
          label={
            state >= 7
              ? "ポインタの name が文字列リテラル hama の先頭の h を指す。この先頭の文字は書き換えてはいけない"
              : "ポインタの name が、文字列リテラル hama の先頭の h を指す。文字は h、a、m、a と終端の順に並ぶ"
          }
        >
          <g style={fade(at("figure", 3))}>
            <text
              x={CELL_X + (CELL_W * CHARS.length) / 2}
              y={36}
              textAnchor="middle"
              dominantBaseline="central"
              style={SMALL}
            >
              文字列リテラル
            </text>
            <Name x={NAME_X} y={CY}>
              name
            </Name>
            <Pointer x={PTR_X} cy={CY} />
            {CHARS.map((c, i) => (
              <Cell
                key={i}
                x={CELL_X + i * CELL_W}
                cy={CY}
                values={[{ text: c }]}
              />
            ))}
            <Arrow
              x1={PTR_X + CELL_H / 2}
              y1={CY}
              x2={CELL_X - 4}
              y2={CY}
              line={at("line", 3)}
              head={at("head", 3)}
            />
          </g>
          {/* 先頭の箱の輪郭。章カラーから赤へ替える。ほかの箱の線の上に重ねるため、後で描く。 */}
          <g style={fade(1 - ng)}>
            <rect
              className="stroke-primary"
              x={CELL_X}
              y={CY - CELL_H / 2}
              width={CELL_W}
              height={CELL_H}
              rx={8}
              fill="none"
              strokeWidth={3}
              style={fade(at("primary", 4))}
            />
          </g>
          <g style={fade(ng)}>
            <rect
              className="stroke-ng"
              x={CELL_X}
              y={CY - CELL_H / 2}
              width={CELL_W}
              height={CELL_H}
              rx={8}
              fill="none"
              strokeWidth={3}
            />
            <path
              className="stroke-ng"
              d={`M ${CELL_X} 119 l 14 14 M ${CELL_X + 14} 119 l -14 14`}
              strokeWidth={3}
            />
            <text
              className="fill-ng"
              x={CELL_X + 22}
              y={126}
              dominantBaseline="central"
            >
              書き換えてはいけない
            </text>
          </g>
        </Figure>
      </div>
      <div
        className="pos-bottom"
        style={inOut(at("run", 5), at("runOut", 6))}
      >
        <CodeBlock block="literal-run" />
      </div>
      <div
        className="pos-bottom"
        style={inOut(at("report", 6), at("reportOut", 8))}
      >
        <CodeBlock block="literal-report" />
      </div>
      <div className="pos-bottom" style={reveal(at("callout", 8))}>
        <div className="callout tip">
          文字列リテラルを指すポインタには、<code>const</code>{" "}
          を付けて、書き換えを防ぎます。
        </div>
      </div>
    </Stage>
  );
}
