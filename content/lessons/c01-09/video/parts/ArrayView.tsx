// シーン array（文字列と終端の '\0'）の見た目の部品。
//
// 見出しの下、左にコード（array）、右の列に、上に配列の図、下に callout A・B と array-output（同じ位置で
// 入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「文字列は、char の配列に入れる」だけ（シーンの先頭）
//   2: ＋ コード（a1 の「これは」）
//   3: 4 行目の "Kuro" にマーカー。4 行目のほかを淡くする（a2 の「"Kuro"」）
//   4: マーカーを消し、図（name と、空の箱 5 つ。a3 の「右の図」）を出し、K・u・r・o を左から 1 つずつ入れる
//      （a3 の「1 文字ずつ」）
//   5: 添字 0〜4 を出し（a4 の「5 つ」）、5 つ目の箱に \0 と淡い塗り（a4 の「'\0'」）
//   6: 見出し 2「'\0' が、文字列の終わりを表す」（a5 の文頭）。淡くしたのを戻す。callout A（a5 の「値は 0」）
//   7: callout B に入れ替える（a6 の「覚えていない」）
//   8: 4 行目のほかを淡くし（a7 の文頭）、[] にマーカー（a7 の「要素数も」）
//   9: 5 行目を残し、%s にマーカー（a8 の「5 行目」）。callout B を array-output に入れ替える（a8 の「順に
//      出力します」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -60）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図の部品は、不透明度だけで現れる（12 フレーム）。入れ替えは、前のものが 8 フレームで
//   消えてから、次のものが現れる。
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
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = { ...BODY_CAMERA, y: -60 };

export const CODE_LINES = lineRange(1, 7);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [4];
  if (state === 8) return [4];
  if (state === 9) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mLiteral", line: 4, text: '"Kuro"', from: 3, to: 3 },
  { key: "mBrackets", line: 4, text: "[]", from: 8, to: 8 },
  { key: "mFormat", line: 5, text: "%s", from: 9 },
];

// 図の寸法。
const W = 404;
const H = 122;
const CELL_X = 2;
const CELL_Y = 30;
const CELL_W = 80;
const CELL_H = 60;
const CHARS = ["K", "u", "r", "o", NUL];

// p（省ける）: 動きの進み具合。キーは code・calloutA・calloutB・output（現れる）、calloutAOut・calloutBOut（消える）、
// MARKS の key（マーカー）、headOut・headIn（見出し）。図: fig（名前と箱）・c0〜c4（文字）・i0〜i4（添字）。
// codeDim（省ける）: コードの行を淡くする度合い。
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
  return (
    <Stage>
      <SwapHeading
        first="文字列は、char の配列に入れる"
        second={"'\\0' が、文字列の終わりを表す"}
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
      <div className="pos-right stack">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label={
              "char の要素が 5 つ並んだ配列 name。K、u、r、o の後ろの、添字 4 の要素に、終わりを表す '\\0' が入っている"
            }
          >
            <g style={fade(at("fig", 4))}>
              <text className="code" x={CELL_X} y={12} dominantBaseline="central">
                name
              </text>
              <CharCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                chars={CHARS}
                charT={(i) => at(`c${i}`, i < 4 ? 4 : 5)}
                indexT={(i) => at(`i${i}`, 5)}
              />
            </g>
          </svg>
        </figure>
        <div className="swap">
          <div
            className="callout info"
            style={inOut(at("calloutA", 6), at("calloutAOut", 7))}
          >
            <code>{"'\\0'"}</code> の値は 0 です。
            <br />
            文字の <code>{"'0'"}</code> とは別のものです。
          </div>
          <div className="swap-over stack">
            <div
              className="callout info"
              style={inOut(at("calloutB", 7), at("calloutBOut", 9))}
            >
              要素数を覚えていないので、
              <br />
              終わりの印が要ります。
            </div>
          </div>
          <div className="swap-over" style={reveal(at("output", 9))}>
            <CodeBlock block="array-output" />
          </div>
        </div>
      </div>
    </Stage>
  );
}
