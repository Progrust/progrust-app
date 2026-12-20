// シーン gc（ガベージコレクション）の見た目の部品。
//
// 見出しの下に図、その下に callout（info）を置く。位置を固定して組む（../lesson.css の gc-figure・gc-below）。
// 図: 左に箱「プログラム」、右に縦に並んだ箱「データ A」「データ B」。「プログラム」から両方へ矢印（使っている）。
// 「データ B」の右に、箱「ガベージコレクション（GC）」（主役の箱）と、そこから「データ B」への矢印を置く。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 図（「プログラム」「データ A」「データ B」と矢印 2 本）
//   3: 「データ B」への矢印が消える
//   4: 「データ B」が無効の箱（破線、文字は灰）になり、「解放」と添える
//   5: ＋ 箱「ガベージコレクション（GC）」と、その箱から「データ B」への矢印
//   6: ＋ callout
// 「データ A」と「プログラム」→「データ A」の矢印は、最後まで残す。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜958（GC の箱の右端まで）、y 64〜445。倍率 1.32（幅で決まる上限 1280 ÷ (886 + 80)）、左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている（g1 のあいだはこのまま）。
//   状態 2: g2 の「プログラムが」で、図を出す。箱「プログラム」→ 箱「データ A」「データ B」→ 矢印 2 本の順に、
//           6 フレームずつずらす（箱は 12 フレーム、不透明度だけ。矢印は根元から描く、18 フレーム）。
//   状態 3: g2 の「使われなくなると」で、「データ B」への矢印が消える（12 フレーム）。
//   状態 4: g2 の「解放されます」で、「データ B」をその場で入れ替える（通常の箱が消え、無効の箱と「解放」が現れる。
//           消える 8 フレーム、現れる 16 フレーム）。
//   状態 5: g3 の「ガベージコレクション」で、箱「ガベージコレクション（GC）」が現れ（12 フレーム、不透明度だけ）、
//           続けて「データ B」への矢印を根元から描く（18 フレーム）。
//   状態 6: g5 の「その代わり」で、callout が現れる（16 フレーム、下から 16px）。
//   g4 では画面を変えない。
import type { CameraView } from "../../../../../src/video";
import { drawn, fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 30, y: -18, scale: 1.32 };

const PAD = 2;
const BOX_H = 72;
const PROGRAM = { x: PAD, y: 60, w: 170 };
const DATA_X = PROGRAM.x + PROGRAM.w + 110;
const DATA_W = 200;
const DATA_A_Y = PAD;
const DATA_B_Y = PAD + BOX_H + 48;
const GC = { x: DATA_X + DATA_W + 80, y: DATA_B_Y, w: 322 };
const WIDTH = GC.x + GC.w + PAD;
const HEIGHT = DATA_B_Y + BOX_H + PAD;

// 「プログラム」の右端から、データの箱の左端へ、水平に入って水平に出る矢印。
function UseArrow({
  toY,
  line = 1,
  head = 1,
}: {
  toY: number;
  // 線を根元から描く進み具合と、矢じりの現れ方（省くと、描き終わった矢印）。
  line?: number;
  head?: number;
}) {
  const x1 = PROGRAM.x + PROGRAM.w + 12;
  const y1 = PROGRAM.y + BOX_H / 2;
  const x2 = DATA_X - 12;
  const y2 = toY + BOX_H / 2;
  const mid = (x1 + x2) / 2;
  return (
    <g>
      <path
        d={`M${x1} ${y1} C ${mid} ${y1}, ${mid} ${y2}, ${x2} ${y2}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M${x2 - 10} ${y2 - 8} L ${x2} ${y2} L ${x2 - 10} ${y2 + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// p（省ける）: 動きの進み具合。キーは prog・A・B（箱の不透明度。B は通常の箱）、lineA・headA・lineB・headB（矢印を
// 根元から描く）、arrowB（「データ B」への矢印の不透明度。消えるとき 1 → 0）、Bfreed（無効の箱）、gc（箱）・gcLine・gcHead
// （GC から「データ B」への矢印）、callout。
export default function GcView({ state, p }: { state: number; p?: Prog }) {
  const up = state >= 2 ? 1 : 0;
  const freed = state >= 4;
  const bMid = DATA_B_Y + BOX_H / 2;
  const gcArrowStart = GC.x - 12;
  const gcArrowEnd = DATA_X + DATA_W + 12;
  return (
    <Stage>
      <h1>Python などでは、解放が自動で行われる</h1>
      <figure className="diagram gc-figure">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          width={WIDTH}
          height={HEIGHT}
          role="img"
          aria-label="プログラムがデータ A と B を使い、どこからも使われなくなった B を、ガベージコレクション（GC）が実行中に解放する"
        >
          {/* プログラム */}
          <g style={fade(pv(p, "prog", up))}>
          <rect
            className="fill-accent stroke-accent"
            x={PROGRAM.x}
            y={PROGRAM.y}
            width={PROGRAM.w}
            height={BOX_H}
            rx={12}
          />
          <text
            className="fill-accent"
            x={PROGRAM.x + PROGRAM.w / 2}
            y={PROGRAM.y + BOX_H / 2}
            textAnchor="middle"
            dominantBaseline="central"
          >
            プログラム
          </text>
          </g>

          {/* データ A（最後まで残す） */}
          <g style={fade(pv(p, "A", up))}>
          <rect
            className="fill-accent stroke-accent"
            x={DATA_X}
            y={DATA_A_Y}
            width={DATA_W}
            height={BOX_H}
            rx={12}
          />
          <text
            className="fill-accent"
            x={DATA_X + 28}
            y={DATA_A_Y + BOX_H / 2}
            dominantBaseline="central"
          >
            データ A
          </text>
          </g>
          <UseArrow
            toY={DATA_A_Y}
            line={pv(p, "lineA", up)}
            head={pv(p, "headA", up)}
          />

          {/* データ B（使われている間） */}
          <g style={fade(pv(p, "B", state >= 2 && !freed ? 1 : 0))}>
            <rect
              className="fill-accent stroke-accent"
              x={DATA_X}
              y={DATA_B_Y}
              width={DATA_W}
              height={BOX_H}
              rx={12}
            />
            <text
              className="fill-accent"
              x={DATA_X + 28}
              y={bMid}
              dominantBaseline="central"
            >
              データ B
            </text>
          </g>
          <g style={fade(pv(p, "arrowB", state === 2 ? 1 : 0))}>
            <UseArrow
              toY={DATA_B_Y}
              line={pv(p, "lineB", 1)}
              head={pv(p, "headB", 1)}
            />
          </g>

          {/* データ B（解放された後。無効の箱） */}
          <g style={fade(pv(p, "Bfreed", freed ? 1 : 0))}>
            <rect
              className="fill-surface stroke-muted"
              strokeDasharray="8 6"
              x={DATA_X}
              y={DATA_B_Y}
              width={DATA_W}
              height={BOX_H}
              rx={12}
            />
            <text
              className="fill-muted"
              x={DATA_X + 28}
              y={bMid}
              dominantBaseline="central"
            >
              データ B
            </text>
            <text
              className="fill-muted"
              x={DATA_X + DATA_W - 22}
              y={bMid}
              textAnchor="end"
              dominantBaseline="central"
              fontSize={18}
              fontWeight={500}
            >
              解放
            </text>
          </g>

          {/* ガベージコレクション（GC）と、データ B への矢印 */}
          <g>
            <g style={fade(pv(p, "gc", state >= 5 ? 1 : 0))}>
            <rect
              className="fill-primary"
              stroke="none"
              x={GC.x}
              y={GC.y}
              width={GC.w}
              height={BOX_H}
              rx={12}
            />
            <text
              className="fill-on"
              x={GC.x + GC.w / 2}
              y={bMid}
              textAnchor="middle"
              dominantBaseline="central"
            >
              ガベージコレクション（GC）
            </text>
            </g>
            <path
              className="stroke-primary"
              d={`M${gcArrowStart} ${bMid} L ${gcArrowEnd} ${bMid}`}
              strokeWidth={3}
              {...drawn(pv(p, "gcLine", state >= 5 ? 1 : 0))}
            />
            <path
              className="stroke-primary"
              d={`M${gcArrowEnd + 10} ${bMid - 8} L ${gcArrowEnd} ${bMid} L ${gcArrowEnd + 10} ${bMid + 8}`}
              strokeWidth={3}
              style={fade(pv(p, "gcHead", state >= 5 ? 1 : 0))}
            />
          </g>
        </svg>
      </figure>
      <div
        className="gc-below"
        style={reveal(pv(p, "callout", state >= 6 ? 1 : 0))}
      >
        <div className="callout info">
          解放後の使用は起きませんが、実行中に調べる仕事が加わります。
        </div>
      </div>
    </Stage>
  );
}
