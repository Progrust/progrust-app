// シーン memory（メモリとアドレス）の見た目の部品。
//
// 図だけの画面。見出しの下（x 72・y 149、幅 1040・高さ 196）に、上から、living のラベルの段、1 バイトの箱（幅 104・
// 高さ 80）を隙間なく 10 個、箱の下のアドレス（0x1000〜0x1009）の段、矢印と「living のアドレス」の段を置く。
// 図の下（y 369・幅 1063）に callout。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「メモリは、1 バイトずつの場所の並び」だけ（シーンの先頭）
//   2: ＋ 箱を左から順に出す（m1 の「1 バイトずつ」）
//   3: ＋ 箱の下にアドレスを左から順に出す（m2 の「番号」）
//   4: ＋ callout（m3 の「16 進数」。m3b では変えない）
//   5: 見出し 2「変数は、型の大きさの分の場所を占める」に替え、callout を消す（m4 の文頭）
//   6: living の枠と、枠の上のラベル、値の 26 を出す（m5b の「場所を 4 つ」。m5 では変えない）
//   7: アドレスの 0x1004 を主役の色にし、矢印と「living のアドレス」を出す（m6 の「先頭のアドレス」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −69）。内容の下端（callout の下。約 441）に合わせて、上下の余白をそろえる。
//
// 動きの指示:
//   状態 2・3: 箱とアドレスは、左から 2 フレームずつずらして、不透明度だけで現れる（12 フレーム）。
//   callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。見出しは入れ替える。
//   状態 6・7: 図の部品は不透明度だけで現れる（12 フレーム）。
import type { CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  fade,
  inOut,
  pv,
  Stage,
  SwapHeading,
  type Prog,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = bodyCamera(-69);

// 図の寸法。
const W = 1040;
const H = 196;
const CELLS = 10;
const CELL_W = 104;
const CELL_Y = 36;
const CELL_H = 80;
const RX = 8;
const ADDRESS_Y = CELL_Y + CELL_H + 20;
// living は 0x1004（左から 5 番目の箱）からの 4 バイト。
const FIRST = 4;
const SIZE = 4;
const FRAME_X = FIRST * CELL_W;
const FRAME_W = SIZE * CELL_W;
const FRAME_CX = FRAME_X + FRAME_W / 2;
const FRAME_CY = CELL_Y + CELL_H / 2;
const FIRST_CX = FIRST * CELL_W + CELL_W / 2;

const ADDRESS = { fontSize: 18 } as const;

const address = (i: number) => `0x100${i}`;

// p（省ける）: 動きの進み具合。キーは b0〜b9（箱）・a0〜a9（アドレス）・callout（現れる）・calloutOut（消える）・
// headOut・headIn（見出し）・living（枠・ラベル・26）・first（0x1004 の主役の色・矢印・ラベル）。
export default function MemoryView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const living = at("living", 6);
  const first = at("first", 7);
  const cells = Array.from({ length: CELLS }, (_, i) => i);
  return (
    <Stage>
      <SwapHeading
        first="メモリは、1 バイトずつの場所の並び"
        second="変数は、型の大きさの分の場所を占める"
        outT={at("headOut", 5)}
        inT={at("headIn", 5)}
      />
      <div className="pos-memory">
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="1 バイトの箱が 10 個並び、0x1000 から 0x1009 までのアドレスが付いている。int の変数 living は、0x1004 からの 4 バイトを占める"
          >
            {cells.map((i) => (
              <rect
                key={i}
                x={i * CELL_W}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={RX}
                style={fade(at(`b${i}`, 2))}
              />
            ))}
            {cells.map((i) => (
              <text
                key={i}
                className="code fill-muted"
                x={i * CELL_W + CELL_W / 2}
                y={ADDRESS_Y}
                textAnchor="middle"
                dominantBaseline="central"
                style={{
                  ...ADDRESS,
                  ...fade(at(`a${i}`, 3) * (i === FIRST ? 1 - first : 1)),
                }}
              >
                {address(i)}
              </text>
            ))}

            <g style={fade(living)}>
              <rect
                className="fill-accent stroke-accent"
                x={FRAME_X}
                y={CELL_Y}
                width={FRAME_W}
                height={CELL_H}
                rx={RX}
                strokeWidth={3}
              />
              {[1, 2, 3].map((k) => (
                <path
                  key={k}
                  className="stroke-muted"
                  d={`M ${FRAME_X + k * CELL_W} ${CELL_Y + 3} V ${CELL_Y + CELL_H - 3}`}
                />
              ))}
              {/* 値の後ろの境の線は、値に重ならないように隠す */}
              <rect
                className="fill-accent"
                stroke="none"
                x={FRAME_CX - 22}
                y={FRAME_CY - 16}
                width={44}
                height={32}
              />
              <text
                className="code"
                x={FRAME_CX}
                y={FRAME_CY}
                textAnchor="middle"
                dominantBaseline="central"
              >
                26
              </text>
              <text x={FRAME_CX} y={16} textAnchor="middle" dominantBaseline="central">
                <tspan className="code" dominantBaseline="central">
                  living
                </tspan>
                （
                <tspan className="code" dominantBaseline="central">
                  int
                </tspan>
                、4 バイト）
              </text>
            </g>

            <g style={fade(first)}>
              <text
                className="code fill-primary"
                x={FIRST_CX}
                y={ADDRESS_Y}
                textAnchor="middle"
                dominantBaseline="central"
                style={ADDRESS}
              >
                {address(FIRST)}
              </text>
              <path
                className="stroke-primary"
                d={`M ${FIRST_CX} 168 V 149 M ${FIRST_CX - 8} 157 L ${FIRST_CX} 149 L ${FIRST_CX + 8} 157`}
                strokeWidth={3}
              />
              <text x={FIRST_CX} y={184} textAnchor="middle" dominantBaseline="central">
                <tspan className="code" dominantBaseline="central">
                  living
                </tspan>{" "}
                のアドレス
              </text>
            </g>
          </svg>
        </figure>
      </div>
      <div className="pos-foot foot-memory" style={inOut(at("callout", 4), at("calloutOut", 5))}>
        <div className="callout info">
          <code>0x</code> は、16 進数の印です。図では、短い番号で表します。
        </div>
      </div>
    </Stage>
  );
}
