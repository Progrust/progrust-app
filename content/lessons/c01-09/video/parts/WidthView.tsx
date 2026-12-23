// シーン width（読む文字数の上限）の見た目の部品。
//
// 見出しの下、左にコード（read。前のシーンと同じ位置）、右の列は 2 段で、上の段に read-input-long と図（同じ
// 位置で入れ替える）、下の段に read-output-long と callout A・B（同じ位置で入れ替える）を置く。図は、箱 16 を
// 8 つずつ 2 段に並べる。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「読む文字数に、上限を付ける」とコード（シーンの先頭）
//   2: 5 行目のほかを淡くし（x1 の「5 行目」）、15 にマーカー（x1 の「15」）
//   3: 淡くしたのを戻し（15 のマーカーは残す）、read-input-long（x2 の文頭）、続けて read-output-long
//      （x2 の「15 文字目」）
//   4: 入力を図に入れ替え、4 行目の 16 にマーカー（x3 の文頭）。続けて、添字 15 の箱に主役の輪郭（x3 の「'\0'」。
//      \0 と淡い塗りは、図と一緒に出す）
//   5: マーカーと輪郭を消し、出力を callout A に入れ替える（x4 の「配列に収まらず」）
//   6: callout B に入れ替え（x5 の「いつも」）、16 と 15 にもう一度マーカー（x5 の「1 小さい」。x6 では変えない）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -51）。前のシーンと同じ。シーンのあいだ動かさない。
//
// 動きの指示:
//   入力・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図と輪郭は、不透明度だけで現れる（12 フレーム）。入れ替えは、前のものが 8 フレームで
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
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 6;

export const camera: CameraView = { ...BODY_CAMERA, y: -51 };

export const CODE_LINES = lineRange(1, 8);

export function codeKeep(state: number): number[] | undefined {
  return state === 2 ? [5] : undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mLimit", line: 5, text: "15", from: 2, to: 4 },
  { key: "mSize", line: 4, text: "16", from: 4, to: 4 },
  { key: "mLimit2", line: 5, text: "15", from: 6 },
  { key: "mSize2", line: 4, text: "16", from: 6 },
];

// 図の寸法。
const W = 420;
const H = 172;
const CELL_X = 2;
// 上の段の添字が下の段の箱に近づかないように、段の間を取る（箱の高さは 42）。
const NAME_Y = 10;
const CELL_Y = 24;
const ROW = 76;
const CELL_W = 52;
const CELL_H = 42;
const UPPER = ["a", "b", "c", "d", "e", "f", "g", "h"];
const LOWER = ["i", "j", "k", "l", "m", "n", "o", NUL];

// p（省ける）: 動きの進み具合。キーは input・output・fig・calloutA・calloutB（現れる）、inputOut・outputOut・
// calloutAOut（消える）、MARKS の key（マーカー）、outline（添字 15 の輪郭）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function WidthView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const outline = pv(p, "outline", state === 4 ? 1 : 0);
  return (
    <Stage>
      <h1>読む文字数に、上限を付ける</h1>
      <div className="pos-code">
        <CodeBlock
          block="read"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div className="swap upper-172">
          <div style={inOut(at("input", 3), at("inputOut", 4))}>
            <CodeBlock block="read-input-long" />
          </div>
          <div className="swap-over">
            <figure className="diagram" style={fade(at("fig", 4))}>
              <svg
                viewBox={`0 0 ${W} ${H}`}
                width={W}
                height={H}
                role="img"
                aria-label={
                  "char の要素が 16 個の配列 name。添字 0 から 14 に a から o の 15 文字、添字 15 に '\\0' が入っている"
                }
              >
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
                  chars={UPPER}
                />
                <CharCells
                  x={CELL_X}
                  y={CELL_Y + ROW}
                  w={CELL_W}
                  h={CELL_H}
                  chars={LOWER}
                  first={8}
                />
                {outline > 0 ? (
                  <rect
                    className="stroke-primary"
                    x={CELL_X + 7 * CELL_W}
                    y={CELL_Y + ROW}
                    width={CELL_W}
                    height={CELL_H}
                    rx={8}
                    strokeWidth={3}
                    style={fade(outline)}
                  />
                ) : null}
              </svg>
            </figure>
          </div>
        </div>
        <div className="swap">
          <div style={inOut(at("output", 3), at("outputOut", 5))}>
            <CodeBlock block="read-output-long" />
          </div>
          <div className="swap-over stack">
            <div
              className="callout ng"
              style={inOut(at("calloutA", 5), at("calloutAOut", 6))}
            >
              上限が無いと、長い単語で
              <br />
              範囲の外に書き込みます。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout tip" style={reveal(at("calloutB", 6))}>
              <code>%s</code> には、要素数より
              <br />1 小さい上限を書きます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
