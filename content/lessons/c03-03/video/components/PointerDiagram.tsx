// stale・reuse・write・null・limit の図が共通に使う形（幅 431・高さ 256）。
// 中央の灰色の枠がヒープで、隙間なく並んだ 3 つの箱が、int 3 つ分の領域（左から 1〜3 日目）。
// 左上が spring のポインタ、左下が summer か best のポインタ。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties } from "react";
import { fade } from "./Stage";

const FIG_W = 431;
const FIG_H = 256;

// 図の中の 18px の補足。
const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const CELL_X = 140;
const CELL_Y = 112;
const CELL_W = 84;
const CELL_H = 48;
const RX = 8;
// 「ヒープ」と日の名前は、18px の文字どうしが詰まって見えないように、上下に離す。
const HEAP_Y = 71;
const DAY_Y = 99;
const UNDER_Y = 180;

// ポインタの箱。spring は上、summer と best は下。
const BOX_X = 84;
const BOX_W = 64;
const BOX_H = 40;
const DOT_X = BOX_X + BOX_W / 2;
const NAME_X = BOX_X - 8;

type Name = "spring" | "summer" | "best";

// ポインタごとの、箱の上端、矢印の線と矢じり。
const SHAPES: Record<Name, { y: number; line: string; head: string }> = {
  spring: {
    y: 4,
    line: "M 116 24 C 116 84 100 124 138 124",
    head: "M 129 116 L 138 124 L 129 132",
  },
  summer: {
    y: 212,
    line: "M 116 232 C 116 184 100 148 138 148",
    head: "M 129 140 L 138 148 L 129 156",
  },
  best: {
    y: 212,
    line: "M 116 232 C 240 232 350 226 350 163",
    head: "M 342 172 L 350 163 L 358 172",
  },
};

export type PointerState = {
  name: Name;
  // 名前・箱・矢印の現れ具合。
  t?: number;
  // 矢印の線と矢じりを引いた割合。
  line?: number;
  head?: number;
  // 赤い矢印になった度合い（解放した領域を指したまま）。
  ng?: number;
  // 矢印が消えた度合いと、箱の中の NULL の現れ具合。
  gone?: number;
  nul?: number;
  // 箱を囲む主役の輪郭。
  outline?: number;
};

function ArrowShape({
  name,
  line,
  head,
  ng,
  t,
}: {
  name: Name;
  line: number;
  head: number;
  ng: boolean;
  t: number;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const shape = SHAPES[name];
  const stroke = ng ? "stroke-ng" : undefined;
  return (
    <g style={fade(t)}>
      {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
      <circle
        className={stroke}
        cx={DOT_X}
        cy={shape.y + BOX_H / 2}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        className={stroke}
        d={shape.line}
        strokeWidth={3}
        {...(line < 1
          ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
          : {})}
      />
      <path
        className={stroke}
        d={shape.head}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

function Pointer({
  name,
  t = 1,
  line = 1,
  head = 1,
  ng = 0,
  gone = 0,
  nul = 0,
  outline = 0,
}: PointerState) {
  if (t <= 0) {
    return null;
  }
  const { y } = SHAPES[name];
  const cy = y + BOX_H / 2;
  const arrow = 1 - gone;
  return (
    <g style={fade(t)}>
      <text
        className="code"
        x={NAME_X}
        y={cy}
        textAnchor="end"
        dominantBaseline="central"
      >
        {name}
      </text>
      <rect
        className="fill-surface"
        x={BOX_X}
        y={y}
        width={BOX_W}
        height={BOX_H}
        rx={RX}
      />
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          x={BOX_X}
          y={y}
          width={BOX_W}
          height={BOX_H}
          rx={RX}
          strokeWidth={3}
          style={fade(outline)}
        />
      ) : null}
      {nul > 0 ? (
        <text
          className="code"
          x={DOT_X}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          style={fade(nul)}
        >
          NULL
        </text>
      ) : null}
      <ArrowShape
        name={name}
        line={line}
        head={head}
        ng={false}
        t={arrow * (1 - ng)}
      />
      <ArrowShape name={name} line={line} head={head} ng t={arrow * ng} />
    </g>
  );
}

// 箱の中の値。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。muted は灰の文字。
export type CellValue = { id: string; text: string; t: number; muted?: boolean };

// 赤い 18px の「ダングリングポインタ」。
function Dangling({ x, y, t }: { x: number; y: number; t: number }) {
  return t > 0 ? (
    <text
      className="fill-ng"
      x={x}
      y={y}
      dominantBaseline="central"
      style={{ fontSize: 18, ...fade(t) }}
    >
      ダングリングポインタ
    </text>
  ) : null;
}

// 箱の列の下の言葉。箱の列の左端から左寄せで置く。
function Under({ text, t }: { text: string; t: number }) {
  return t > 0 ? (
    <text
      x={CELL_X}
      y={UNDER_Y}
      dominantBaseline="central"
      style={{ ...NOTE, ...fade(t) }}
    >
      {text}
    </text>
  ) : null;
}

export function PointerDiagram({
  label,
  cells = [[], [], []],
  freed = 0,
  freedLabel = 0,
  summerLabel = 0,
  outline = 0,
  badCell = 0,
  spring,
  second,
  springDangling = 0,
  bestDangling = 0,
}: {
  label: string;
  cells?: readonly (readonly CellValue[])[];
  // 箱が解放した領域（破線と灰の枠）になった度合い。
  freed?: number;
  freedLabel?: number;
  summerLabel?: number;
  // 3 つの箱の全体を囲む主役の輪郭。
  outline?: number;
  // 1 つ目の箱の赤い輪郭。
  badCell?: number;
  spring: PointerState;
  second?: PointerState;
  springDangling?: number;
  bestDangling?: number;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${FIG_W} ${FIG_H}`}
        width={FIG_W}
        height={FIG_H}
        role="img"
        aria-label={label}
      >
        <rect
          className="fill-muted"
          stroke="none"
          x={96}
          y={56}
          width={335}
          height={140}
          rx={20}
        />
        <text
          className="fill-muted"
          x={415}
          y={HEAP_Y}
          textAnchor="end"
          dominantBaseline="central"
          style={NOTE}
        >
          ヒープ
        </text>
        {cells.map((_, i) => (
          <text
            key={i}
            x={CELL_X + i * CELL_W + CELL_W / 2}
            y={DAY_Y}
            textAnchor="middle"
            dominantBaseline="central"
            style={NOTE}
          >
            {`${i + 1} 日目`}
          </text>
        ))}
        {cells.map((_, i) => (
          <g key={i}>
            <rect
              className="fill-surface"
              stroke="none"
              x={CELL_X + i * CELL_W}
              y={CELL_Y}
              width={CELL_W}
              height={CELL_H}
              rx={RX}
            />
            {freed < 1 ? (
              <rect
                x={CELL_X + i * CELL_W}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={RX}
                style={fade(1 - freed)}
              />
            ) : null}
            {freed > 0 ? (
              <rect
                className="stroke-muted"
                strokeDasharray="8 6"
                x={CELL_X + i * CELL_W}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={RX}
                style={fade(freed)}
              />
            ) : null}
          </g>
        ))}
        {cells.map((values, i) =>
          values.map((value) =>
            value.t > 0 ? (
              <text
                key={`${i}-${value.id}`}
                className={value.muted === true ? "code fill-muted" : "code"}
                x={CELL_X + i * CELL_W + CELL_W / 2}
                y={CELL_Y + CELL_H / 2}
                textAnchor="middle"
                dominantBaseline="central"
                style={fade(value.t)}
              >
                {value.text}
              </text>
            ) : null,
          ),
        )}
        {outline > 0 ? (
          <rect
            className="stroke-primary"
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W * cells.length}
            height={CELL_H}
            rx={RX}
            strokeWidth={3}
            style={fade(outline)}
          />
        ) : null}
        {badCell > 0 ? (
          <rect
            className="stroke-ng"
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W}
            height={CELL_H}
            rx={RX}
            strokeWidth={3}
            style={fade(badCell)}
          />
        ) : null}
        <Under text="解放した" t={freedLabel} />
        <Under text="夏の 3 日分" t={summerLabel} />
        <Pointer {...spring} />
        {second === undefined ? null : <Pointer {...second} />}
        <Dangling x={162} y={24} t={springDangling} />
        <Dangling x={170} y={246} t={bestDangling} />
      </svg>
    </figure>
  );
}
