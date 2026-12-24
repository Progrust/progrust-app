// シーン caller（呼び出し元が場所を用意する）の見た目の部品。
//
// 左にコード（caller。幅 580）、右の列に図（高さ 252。下が main で areas の 3 つの箱、上が fill で areas（ポインタ）と
// count）。図の下（y 433）で、caller-output → callout を同じ位置で入れ替える。
//
// 状態:
//   1: 見出し「呼び出し元が、場所を用意して渡す」だけ（シーンの先頭。c1・c2 では変えない。見出しは変えない）
//   2: ＋ コード（c3 の「これは」）
//   3: 10 行目を残し、areas[3] にマーカー。図の枠と main（areas は 0・0・0）（c4 の「10 行目」）
//   4: 11 行目を残し、areas, 3 にマーカー（c4 の「11 行目」）。fill の箱と、main の areas の先頭への矢印
//      （「fill に渡します」）
//   5: 5 行目を残し、areas[i] にマーカー（c5 の「5 行目」）。main の areas が左から順に 1・4・9 に変わる
//      （「書き込みます」）
//   6: マーカーを消し、fill の箱と矢印が消える（c6 の「消える」）。main の areas が主役（「main の areas」）
//   7: 主役を消し、12 行目を残して caller-output（c7 の「実行すると」）
//   8: 淡くしたのを戻し（c8 の文頭で出力を消す）、callout（tip）（「残す場所を」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。箱は上から 10px 下りながら 12 フレームで
//   積む。矢印は線を 18 フレームで描く。値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる
//   （左から 7 フレームずつずらす）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Diagram,
  FrameBox,
  StackRegion,
  Variable,
  type BoxPos,
} from "../components/StackDiagram";
import {
  bodyCamera,
  dimLines,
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

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 12);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [10];
  if (state === 4) return [11];
  if (state === 5 || state === 6) return [5];
  if (state === 7) return [12];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mArray", line: 10, text: "areas[3]", from: 3, to: 3 },
  { key: "mPass", line: 11, text: "areas, 3", from: 4, to: 4 },
  { key: "mWrite", line: 5, text: "areas[i]", from: 5, to: 5 },
];

const HEIGHT = 252;
const FILL: BoxPos = { x: 12, y: 40, w: 427, h: 64 };
const MAIN: BoxPos = { x: 12, y: 176, w: 427, h: 64 };
const AREAS_X = 178;
const COUNT_X = 338;
const CELL_W = 56;
const VALUES = [1, 4, 9];

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS の key、main（枠と main）・fill（積む）・fillOut・line・
// head（矢印）・old0〜old2（0 が消える）・new0〜new2（新しい値）・primary（main の areas）・output・outputOut・
// callout。codeDim（省ける）: コードの行を淡くする度合い。
export default function CallerView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const fillOut = at("fillOut", 6);
  return (
    <Stage>
      <h1>呼び出し元が、場所を用意して渡す</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="caller"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={HEIGHT}
          label="fill の areas は main の配列 areas の先頭を指し、fill が書き込んだ値は、fill が戻った後も main に残る"
        >
          <StackRegion height={HEIGHT} t={at("main", 3)} />
          <FrameBox pos={MAIN} name="main" inT={at("main", 3)}>
            <Variable
              name="areas"
              x={AREAS_X}
              y={MAIN.y + 12}
              w={CELL_W}
              cells={VALUES.map((value, i) => [
                { id: "0", text: "0", t: 1 - at(`old${i}`, 5) },
                { id: "new", text: String(value), t: at(`new${i}`, 5) },
              ])}
              primary={pv(p, "primary", state === 6 ? 1 : 0)}
            />
          </FrameBox>
          <FrameBox pos={FILL} name="fill" inT={at("fill", 4)} outT={fillOut}>
            <Variable name="areas" x={AREAS_X} y={FILL.y + 12} />
            <Variable
              name="count"
              x={COUNT_X}
              y={FILL.y + 12}
              cells={[[{ id: "3", text: "3" }]]}
            />
          </FrameBox>
          <Arrow
            x1={AREAS_X + CELL_W / 2}
            y1={FILL.y + 32}
            x2={AREAS_X + CELL_W / 2}
            y2={MAIN.y + 10}
            line={at("line", 4)}
            head={at("head", 4)}
            t={1 - fillOut}
          />
        </Diagram>
      </div>
      <div className="pos-right top-433">
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 8))}>
            <CodeBlock block="caller-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 8))}>
              結果を残す場所は、
              <br />
              呼び出し元が用意します。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
