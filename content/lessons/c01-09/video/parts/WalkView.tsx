// シーン walk（1 文字ずつたどる）の見た目の部品。
//
// 見出しの下、左にコード（walk。幅 630）、右の列（幅 401）に、上に配列の図、下に walk-output と callout A・B
// （同じ位置で入れ替える）を置く。図は、いま見ている要素に主役の輪郭と「i」のラベルを置き、2 つは一緒に動く。
// name と「i」が重ならないように、箱の上を 2 段にする（上の段に name、下の段に「i」）。まだ出していないものは、
// 場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「'\0' まで、1 文字ずつたどる」だけ（シーンの先頭）
//   2: ＋ コード（w1 の「これは」）
//   3: 図を出す（輪郭と「i」は添字 0。w2 の「配列なので」）。6 行目のほかを淡くし、name[i] にマーカー（w2 の
//      「name[i]」）、続けて %c にマーカー（w2 の「%c」）
//   4: 6 行目のマーカーを消し、5 行目だけを残して、name[i] != '\0' にマーカー（w3 の「5 行目」）
//   5: 淡くしたのとマーカーを戻し、walk-output を上から 1 行ずつ出して、輪郭と「i」を添字 0 → 3 へ移す（w4 の
//      「実行すると」から「出力されます」までの間）
//   6: 輪郭と「i」を添字 4 へ移す（w4 の「i が 4」）。5 行目の name[i] != '\0' にマーカー（w4 の「繰り返しが」）
//   7: マーカーを消し、出力を callout A に入れ替える（w5 の「終わりの印」）
//   8: callout B に入れ替える（w6 の「文字列どうし」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図は、不透明度だけで現れる（12 フレーム）。状態 5・6: 輪郭と「i」は、1 つの箱に
//   つき 8〜10 フレームで移る。出力の行は、輪郭が移るのに合わせて 1 行ずつ出す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CharCells, NUL } from "../components/CharCells";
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
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = { ...BODY_CAMERA, y: -35 };

export const CODE_LINES = lineRange(1, 9);
export const OUTPUT_LINES = lineRange(1, 4);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [6];
  if (state === 4) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mElem", line: 6, text: "name[i]", from: 3, to: 3 },
  { key: "mFormat", line: 6, text: "%c", from: 3, to: 3 },
  { key: "mCond", line: 5, text: "name[i] != '\\0'", from: 4, to: 4 },
  { key: "mStop", line: 5, text: "name[i] != '\\0'", from: 6, to: 6 },
];

// 図の寸法。
const W = 384;
const H = 142;
const CELL_X = 2;
const NAME_Y = 12;
const I_Y = 38;
const CELL_Y = 52;
const CELL_W = 76;
const CELL_H = 60;
const CHARS = ["K", "u", "r", "o", NUL];

// p（省ける）: 動きの進み具合。キーは code・output・calloutA・calloutB（現れる）、outputOut・calloutAOut（消える）、
// MARKS の key（マーカー）。図: fig（図の全体）・pos（輪郭と「i」の位置。添字 0〜4 の間の数）・rows（出した出力の
// 行の数）。codeDim（省ける）: コードの行を淡くする度合い。
export default function WalkView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const pos = pv(p, "pos", state >= 6 ? 4 : state === 5 ? 3 : 0);
  const rows = pv(p, "rows", state >= 5 ? 4 : 0);
  const current = CELL_X + pos * CELL_W;
  return (
    <Stage>
      <h1>{"'\\0' まで、1 文字ずつたどる"}</h1>
      <div className="pos-code code-630" style={reveal(at("code", 2))}>
        <CodeBlock
          block="walk"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right right-401 stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label={
              "配列 name の要素を、添字 0 から順に見ていき、添字 4 の '\\0' で終わる"
            }
          >
            <g style={fade(at("fig", 3))}>
              <text
                className="code"
                x={CELL_X}
                y={NAME_Y}
                dominantBaseline="central"
              >
                name
              </text>
              <CharCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                chars={CHARS}
              />
              <rect
                className="stroke-primary"
                x={current}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                strokeWidth={3}
              />
              <text
                className="code fill-primary"
                x={current + CELL_W / 2}
                y={I_Y}
                textAnchor="middle"
                dominantBaseline="central"
              >
                i
              </text>
            </g>
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 5), at("outputOut", 7))}>
            <CodeBlock
              block="walk-output"
              lines={Object.fromEntries(
                OUTPUT_LINES.map((n) => [n, { typed: n <= rows ? 1 : 0 }]),
              )}
            />
          </div>
          <div className="swap-over stack">
            <div
              className="callout info"
              style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
            >
              <code>{"'\\0'"}</code> で終わりが分かるので、
              <br />
              要素数が無くても読めます。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout warn" style={reveal(at("calloutB", 8))}>
              <code>==</code> では、文字列どうしの
              <br />
              中身を比べられません。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
