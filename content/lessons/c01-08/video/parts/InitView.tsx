// シーン init（配列の初期化）の見た目の部品。
//
// 見出しの下、左にコード（init）、右の列に、上に配列の図、下に init-output と callout A〜C（同じ位置で
// 入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「足りない値は、0 で初期化される」だけ（シーンの先頭）
//   2: ＋ コード（i1 の「これは」）
//   3: 4 行目の {12, 30} にマーカー。図（12・30 だけ値があり、残りは空）を出す（i1 の「先頭の 2 つ」）
//   4: 前のマーカーを消し、5〜7 行目を残して淡くする（i2 の文頭）。6 行目の pages[i] にマーカー（「6 行目」）
//   5: マーカーを消し、淡くしたのを戻す。init-output を出す（i3 の文頭）。添字 2〜4 の箱に 0（「0 でした」）
//   6: 出力を callout A に入れ替える（i4 の「= {0}」）
//   7: callout B に入れ替える（i5 の「要素の値は」）
//   8: 見出し 2「要素数は、後から変えられない」（i6 の文頭）と callout C（「Python」）に入れ替える
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・5: コードと出力が現れる（16 フレーム、下から 16px）。状態 4・5: 淡くする・戻す（8 フレーム）。
//   状態 3・4: マーカーを 12 フレームで描き、消すときは 8 フレーム。
//   図の部品は、不透明度だけで現れる（12 フレーム）。状態 5: 0 と淡い塗りは、左から順に 6 フレームずつずらす。
//   状態 6〜8: 前のものが 8 フレームで消えてから、同じ位置に次の callout が現れる（16 フレーム）。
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

export const states = 8;

export const camera: CameraView = { ...BODY_CAMERA, y: -35 };

export const CODE_LINES = lineRange(1, 9);

export function codeKeep(state: number): number[] | undefined {
  return state === 4 ? [5, 6, 7] : undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mInit", line: 4, text: "{12, 30}", from: 3, to: 3 },
  { key: "mElem", line: 6, text: "pages[i]", from: 4, to: 4 },
];

// 図の寸法（declare と同じ）。
const W = 404;
const H = 122;
const CELL_X = 2;
const CELL_Y = 30;
const CELL_W = 80;
const CELL_H = 60;

// p（省ける）: 動きの進み具合。キーは code・output・calloutA〜C（現れる）、outputOut・calloutAOut・calloutBOut（消える）、
// MARKS の key（マーカー）、headOut・headIn（見出し）。図: fig（名前・箱・値 12 と 30・添字）・z2〜z4（0 と淡い塗り）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function InitView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const zero = (i: number) => (i >= 2 ? at(`z${i}`, 5) : 0);
  return (
    <Stage>
      <SwapHeading
        first="足りない値は、0 で初期化される"
        second="要素数は、後から変えられない"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="init"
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
            aria-label="配列 pages の 5 つの要素。添字 0 と 1 は書いた値の 12 と 30 で、添字 2 から 4 は 0 で初期化される"
          >
            <g style={fade(at("fig", 3))}>
              <text className="code" x={CELL_X} y={12} dominantBaseline="central">
                pages
              </text>
              <ArrayCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                accentT={zero}
                indexT={() => 1}
                value={(i, cx, cy) =>
                  i < 2 ? (
                    <CellValue x={cx} y={cy} text={PAGES[i]} />
                  ) : (
                    <CellValue x={cx} y={cy} text="0" accent t={zero(i)} />
                  )
                }
              />
            </g>
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 5), at("outputOut", 6))}>
            <CodeBlock block="init-output" />
          </div>
          <div className="swap-over stack">
            <div
              className="callout tip"
              style={inOut(at("calloutA", 6), at("calloutAOut", 7))}
            >
              <code>= {"{0}"}</code> と書くと、
              <br />
              全部の要素が 0 になります。
            </div>
          </div>
          <div className="swap-over stack">
            <div
              className="callout warn"
              style={inOut(at("calloutB", 7), at("calloutBOut", 8))}
            >
              初期化しない配列の要素は、
              <br />
              値が決まっていません。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutC", 8))}>
              宣言したときの要素数のまま、
              <br />
              伸び縮みしません。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
