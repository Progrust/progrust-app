// シーン declare（配列の宣言と添字）の見た目の部品。
//
// 見出しの下、左にコード（declare）、右の列に、上に配列の図、下に declare-output と callout（同じ位置で
// 入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「配列は、同じ型の値を並べる」だけ（シーンの先頭）
//   2: ＋ コード（d1 の「これは」。d2 では変えない）
//   3: 4 行目のほかを淡くし、4 行目の int・pages・5 にマーカー（d3。言葉ごとに引く）
//   4: マーカーを消し、図（名前 pages、箱、値）を出す（d4 の「先頭の要素」）
//   5: 見出し 2「要素は、0 から数える添字で指す」（d5 の文頭）。箱の下に添字（d5 の「0 から」）。淡くしたのを戻す
//   6: 5 行目だけを残し、pages[0] にマーカー。添字 0 の箱を主役にする（d6 の「5 行目」）
//   7: 6 行目だけを残し、pages[2] にマーカー（d7 の文頭）。主役が添字 2 の箱に変わり（「pages[2]」）、値が 8 から
//      10 に入れ替わる（「10 に」）
//   8: 5・7 行目を残し、declare-output を出す。箱の主役とマーカーを消す（d8 の「先頭の」）
//   9: 淡くしたのを戻す。出力を callout に入れ替え（d9 の「要素数が」）、添字 4 の箱を主役にする（「最後の」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・8: コードと出力が現れる（16 フレーム、下から 16px）。状態 3・5〜9: 淡くする・戻す（8 フレーム）。
//   状態 3・6・7: マーカーを 12 フレームで描き、消すときは 8 フレーム。
//   図の部品は、不透明度だけで現れる（12 フレーム）。状態 4: 値は左から順に 5 フレームずつずらす。状態 5: 添字も
//   左から順に 5 フレームずつ。状態 6〜9: 主役の輪郭は、不透明度で入れ替える。状態 7: 8 が消えて（8 フレーム）から
//   10 が現れる。状態 9: 出力が 8 フレームで消えてから、同じ位置に callout が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { ArrayCells, CellValue, PAGES } from "../components/ArrayCells";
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

export const camera: CameraView = { ...BODY_CAMERA, y: -35 };

export const CODE_LINES = lineRange(1, 9);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [4];
  if (state === 6) return [5];
  if (state === 7) return [6];
  if (state === 8) return [5, 7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mInt", line: 4, text: "int", from: 3, to: 3 },
  { key: "mPages", line: 4, text: "pages", from: 3, to: 3 },
  { key: "mCount", line: 4, text: "5", from: 3, to: 3 },
  { key: "mFirst", line: 5, text: "pages[0]", from: 6, to: 6 },
  { key: "mThird", line: 6, text: "pages[2]", from: 7, to: 7 },
];

// 図の寸法。
const W = 404;
const H = 122;
const CELL_X = 2;
const CELL_Y = 30;
const CELL_W = 80;
const CELL_H = 60;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key（マーカー）、
// headOut・headIn（見出し）。図: fig（名前と箱）・v0〜v4（値）・i0〜i4（添字）・box0・box2・box4（主役の輪郭）・
// oldOut（8 が消える）・newIn（10 が現れる）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function DeclareView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const only = (key: string, s: number) => pv(p, key, state === s ? 1 : 0);
  const primary = [
    only("box0", 6),
    0,
    only("box2", 7),
    0,
    at("box4", 9),
  ];
  return (
    <Stage>
      <SwapHeading
        first="配列は、同じ型の値を並べる"
        second="要素は、0 から数える添字で指す"
        outT={at("headOut", 5)}
        inT={at("headIn", 5)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="declare"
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
            aria-label="int の要素が 5 つ並んだ配列 pages。値は 12、30、8、25、40 で、添字は 0 から 4。3 番目の値は、代入の後に 10 になる"
          >
            <g style={fade(at("fig", 4))}>
              <text className="code" x={CELL_X} y={12} dominantBaseline="central">
                pages
              </text>
              <ArrayCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                primaryT={(i) => primary[i]}
                indexT={(i) => at(`i${i}`, 5)}
                value={(i, cx, cy) =>
                  i === 2 ? (
                    <>
                      <CellValue
                        x={cx}
                        y={cy}
                        text={PAGES[i]}
                        t={at("v2", 4) * (1 - at("oldOut", 7))}
                      />
                      <CellValue x={cx} y={cy} text="10" t={at("newIn", 7)} />
                    </>
                  ) : (
                    <CellValue x={cx} y={cy} text={PAGES[i]} t={at(`v${i}`, 4)} />
                  )
                }
              />
            </g>
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 9))}>
            <CodeBlock block="declare-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("callout", 9))}>
              要素数が 5 なら、
              <br />
              添字は 0 から 4 までです。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
