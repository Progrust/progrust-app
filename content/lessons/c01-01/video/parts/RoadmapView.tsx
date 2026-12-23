// シーン why-c（C から学ぶ理由）の見た目の部品。
//
// 見出しの下に、道のりの図を置く。左から右へ 4 つの箱を矢印でつなぐ。
// 左の 3 つの箱は薄い領域「C の章」に、右の 1 つは領域「Rust の章」に入れる（領域は fill-muted、名前は左上に 18px）。
// 「メモリの誤りの体験」は主役の箱（fill-primary）、ほかは補助の箱（fill-accent）。箱のラベルは 2 行（20px）。
// 図の大きさは変わらないので、図の中の部品を出しても、ほかは動かない。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 領域と名前「C の章」、箱「C の基本の書き方」
//   3: ＋ 矢印と箱「ポインタとメモリの仕組み」
//   4: ＋ 矢印と箱「メモリの誤りの体験」
//   5: ＋ 領域と名前「Rust の章」、矢印と箱「Rust での振り返り」
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜992（領域「Rust の章」の右端まで）、y 64〜317。倍率 1.28（幅で決まる上限 1280 ÷ (920 + 80)）、
//   左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている（w1・w2 のあいだはこのまま）。
//   状態 2: w3 の「C の章」で、領域「C の章」が現れる（図の中の部品。12 フレーム、不透明度だけ）。
//           箱「C の基本の書き方」は、別に、w3 の「C の基本の書き方」で現れる（12 フレーム、不透明度だけ。p の box0）。
//   状態 3: w3 の「ポインタ」で、矢印を根元から描き（18 フレーム）、箱が現れる（12 フレーム、不透明度だけ）。
//   状態 4: w4 の「メモリの誤り」で、矢印を根元から描き、箱が現れる（状態 3 と同じ）。
//   状態 5: w5 の「Rust の章」で、領域「Rust の章」が現れ、続けて矢印を根元から描き、箱が現れる（状態 3 と同じ）。
import type { CameraView } from "../../../../../src/video";
import { drawn, fade, pv, Stage, type Prog } from "../components/Stage";

export const states = 5;

export const camera: CameraView = { x: 32, y: -91, scale: 1.28 };

const BOX_W = 172;
const BOX_H = 96;
const IN_GAP = 48;
const REGION_PAD = 20;
const REGION_GAP = 56;
const LABEL_H = 52;
const REGION_H = LABEL_H + BOX_H + REGION_PAD;
const C_REGION_W = REGION_PAD * 2 + BOX_W * 3 + IN_GAP * 2;
const RUST_REGION_X = C_REGION_W + REGION_GAP;
const RUST_REGION_W = REGION_PAD * 2 + BOX_W;
const WIDTH = RUST_REGION_X + RUST_REGION_W;
const HEIGHT = REGION_H;
const BOX_Y = LABEL_H;
const MID_Y = BOX_Y + BOX_H / 2;

const BOXES = [
  { x: REGION_PAD, lines: ["C の基本の", "書き方"], main: false },
  { x: REGION_PAD + BOX_W + IN_GAP, lines: ["ポインタと", "メモリの仕組み"], main: false },
  { x: REGION_PAD + (BOX_W + IN_GAP) * 2, lines: ["メモリの誤りの", "体験"], main: true },
  { x: RUST_REGION_X + REGION_PAD, lines: ["Rust での", "振り返り"], main: false },
];

function Region({ x, w, name }: { x: number; w: number; name: string }) {
  return (
    <g>
      <rect className="fill-muted" stroke="none" x={x} y={0} width={w} height={REGION_H} rx={20} />
      <text
        className="fill-muted"
        x={x + 28}
        y={28}
        dominantBaseline="central"
        fontSize={18}
      >
        {name}
      </text>
    </g>
  );
}

function Box({ x, lines, main }: { x: number; lines: string[]; main: boolean }) {
  return (
    <g>
      <rect
        className={main ? "fill-primary" : "fill-accent stroke-accent"}
        stroke={main ? "none" : undefined}
        x={x}
        y={BOX_Y}
        width={BOX_W}
        height={BOX_H}
        rx={12}
      />
      <text
        className={main ? "fill-on" : "fill-accent"}
        textAnchor="middle"
        dominantBaseline="central"
      >
        <tspan x={x + BOX_W / 2} y={MID_Y - 13} dominantBaseline="central">
          {lines[0]}
        </tspan>
        <tspan x={x + BOX_W / 2} y={MID_Y + 13} dominantBaseline="central">
          {lines[1]}
        </tspan>
      </text>
    </g>
  );
}

// 前の箱の右端から、次の箱の左端への矢印。
function Arrow({
  from,
  to,
  line,
  head,
}: {
  from: number;
  to: number;
  // 線を根元から描く進み具合と、矢じりの現れ方。
  line: number;
  head: number;
}) {
  const x1 = from + BOX_W + 8;
  const x2 = to - 8;
  return (
    <g>
      <path
        d={`M${x1} ${MID_Y} L ${x2} ${MID_Y}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M${x2 - 10} ${MID_Y - 8} L ${x2} ${MID_Y} L ${x2 - 10} ${MID_Y + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// p（省ける）: 動きの進み具合。キーは regionC・regionR（領域）、box0〜box3（箱の不透明度）、line1〜line3・head1〜head3
// （矢印を根元から描く）。
export default function RoadmapView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage>
      <h1>C で誤りを体験してから、Rust を学ぶ</h1>
      <figure className="diagram roadmap-figure">
        <svg
          viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
          width={WIDTH}
          height={HEIGHT}
          role="img"
          aria-label="C の章で C の基本の書き方、ポインタとメモリの仕組みを学び、メモリの誤りを体験してから、Rust の章で振り返る"
        >
          <g style={fade(pv(p, "regionC", state >= 2 ? 1 : 0))}>
            <Region x={0} w={C_REGION_W} name="C の章" />
          </g>
          <g style={fade(pv(p, "regionR", state >= 5 ? 1 : 0))}>
            <Region x={RUST_REGION_X} w={RUST_REGION_W} name="Rust の章" />
          </g>
          {BOXES.map((box, i) => (
            <g key={box.lines.join("")}>
              {i > 0 && (
                <Arrow
                  from={BOXES[i - 1].x}
                  to={box.x}
                  line={pv(p, `line${i}`, state >= i + 2 ? 1 : 0)}
                  head={pv(p, `head${i}`, state >= i + 2 ? 1 : 0)}
                />
              )}
              <g style={fade(pv(p, `box${i}`, state >= i + 2 ? 1 : 0))}>
                <Box x={box.x} lines={box.lines} main={box.main} />
              </g>
            </g>
          ))}
        </svg>
      </figure>
    </Stage>
  );
}
