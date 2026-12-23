// シーン length（文字数と配列の大きさ）の見た目の部品。
//
// 見出しの下、左にコード（length）、右の列に、上に配列の図、下に length-output と callout A〜C（同じ位置で
// 入れ替える）を置く。図は、箱 8 つと添字の下に、幅を示す線を 2 段置く。まだ出していないものは、場所を取った
// まま隠しておく。
//
// 状態:
//   1: 見出し「配列の大きさと、文字数は違う」だけ（シーンの先頭）
//   2: ＋ コード（l1 の「これは」）。図（name、箱 8 つ、K・u・r・o、添字）と、5 行目の 8 のマーカー（l1 の
//      「要素数が 8」）
//   3: 8 のマーカーを消し、添字 4〜7 の箱に \0 と淡い塗りを、左から順に入れる（l2 の「残りの要素」）
//   4: 2・6 行目を残して淡くする。6 行目の strlen(name)（l3 の「6 行目の strlen」）、2 行目の <string.h>
//      （l3 の「2 行目」）の順にマーカー
//   5: <string.h> のマーカーを消し、6 行目だけを残す。図に「文字数 4」の線を左から描く（l4 の「先頭の要素から」）。
//      文字は l4 の「文字数は 4」
//   6: 7 行目だけを残し、sizeof(name) にマーカー（l5 の「7 行目」）。「大きさ 8 バイト」の線（l5 の「配列全体」）。
//      length-output（l5 の「8 バイト」）
//   7: 見出し 2「配列には、文字数 + 1 以上の要素が要る」（l6 の文頭）。淡くしたのとマーカーを戻し、添字 4 の箱に
//      主役の輪郭。出力を callout A に入れ替える（l6 の「1 つ多い」）
//   8: 輪郭を消し、callout B に入れ替える（l7 の「終わりが分からず」）
//   9: callout C に入れ替える（l8 の「日本語の文字」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、消すときは 8 フレーム。図の部品は、不透明度だけで現れる（12 フレーム）。状態 3: 左から 6 フレームずつ
//   ずらす。線は 18 フレームで左から描く。入れ替えは、前のものが 8 フレームで消えてから、次のものが現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CharCells, NOTE, NUL } from "../components/CharCells";
import {
  BODY_CAMERA,
  dimLines,
  drawn,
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
  if (state === 4) return [2, 6];
  if (state === 5) return [6];
  if (state === 6) return [7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mSize", line: 5, text: "8", from: 2, to: 2 },
  { key: "mStrlen", line: 6, text: "strlen(name)", from: 4, to: 5 },
  { key: "mHeader", line: 2, text: "<string.h>", from: 4, to: 4 },
  { key: "mSizeof", line: 7, text: "sizeof(name)", from: 6, to: 6 },
];

// 図の寸法。
const W = 420;
const H = 196;
const CELL_X = 2;
const CELL_Y = 30;
const CELL_W = 52;
const CELL_H = 52;
const CHARS = ["K", "u", "r", "o", NUL, NUL, NUL, NUL];
// 幅を示す線の高さ（上の段: 文字数、下の段: 大きさ）。
const COUNT_Y = 120;
const SIZE_Y = 163;
const TICK = 6;

// 幅を示す線 1 本と、その下の文字。t は線を左から描く進み具合、labelT は文字の現れ具合。
function Span({
  to,
  y,
  t,
  label,
  labelT,
  primary = false,
}: {
  to: number;
  y: number;
  t: number;
  label: string;
  labelT: number;
  primary?: boolean;
}) {
  const from = CELL_X;
  const className = primary ? "stroke-primary" : undefined;
  return (
    <>
      <path
        className={className}
        d={`M ${from} ${y} H ${to}`}
        {...drawn(t)}
      />
      <path
        className={className}
        d={`M ${from} ${y - TICK} V ${y + TICK}`}
        style={fade(t > 0 ? 1 : 0)}
      />
      <path
        className={className}
        d={`M ${to} ${y - TICK} V ${y + TICK}`}
        style={fade(t >= 1 ? 1 : 0)}
      />
      <text
        x={(from + to) / 2}
        y={y + 20}
        textAnchor="middle"
        dominantBaseline="central"
        style={{ ...NOTE, ...fade(labelT) }}
      >
        {label}
      </text>
    </>
  );
}

// p（省ける）: 動きの進み具合。キーは code・output・calloutA〜C（現れる）、outputOut・calloutAOut・calloutBOut
// （消える）、MARKS の key（マーカー）、headOut・headIn（見出し）。図: fig（名前・箱・K u r o・添字）・z4〜z7
// （\0 と淡い塗り）・countLine・countLabel（線と文字）・sizeLine（線と文字）・outline（添字 4 の輪郭）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function LengthView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const outline = pv(p, "outline", state === 7 ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="配列の大きさと、文字数は違う"
        second="配列には、文字数 + 1 以上の要素が要る"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="length"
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
              "char の要素が 8 つ並んだ配列 name。先頭の 4 つが K、u、r、o で、残りの 4 つは '\\0'。文字数は 4、配列全体の大きさは 8 バイト"
            }
          >
            <g style={fade(at("fig", 2))}>
              <text className="code" x={CELL_X} y={12} dominantBaseline="central">
                name
              </text>
              <CharCells
                x={CELL_X}
                y={CELL_Y}
                w={CELL_W}
                h={CELL_H}
                chars={CHARS}
                charT={(i) => (i < 4 ? 1 : at(`z${i}`, 3))}
              />
            </g>
            {outline > 0 ? (
              <rect
                className="stroke-primary"
                x={CELL_X + 4 * CELL_W}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                strokeWidth={3}
                style={fade(outline)}
              />
            ) : null}
            <Span
              to={CELL_X + 4 * CELL_W}
              y={COUNT_Y}
              t={at("countLine", 5)}
              label="文字数 4"
              labelT={at("countLabel", 5)}
              primary
            />
            <Span
              to={CELL_X + 8 * CELL_W}
              y={SIZE_Y}
              t={at("sizeLine", 6)}
              label="大きさ 8 バイト"
              labelT={at("sizeLine", 6)}
            />
          </svg>
        </figure>
        <div className="swap">
          <div style={inOut(at("output", 6), at("outputOut", 7))}>
            <CodeBlock block="length-output" />
          </div>
          <div className="swap-over stack">
            <div
              className="callout tip"
              style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
            >
              4 文字の Kuro を入れるには、
              <br />
              要素が 5 つ以上要ります。
            </div>
          </div>
          <div className="swap-over stack">
            <div
              className="callout warn"
              style={inOut(at("calloutB", 8), at("calloutBOut", 9))}
            >
              <code>{"'\\0'"}</code> が無いと、
              <br />
              配列の外まで読んでしまいます。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutC", 9))}>
              日本語の文字は、1 文字が
              <br />
              複数の char になります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
