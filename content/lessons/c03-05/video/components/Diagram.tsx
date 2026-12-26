// forget・grow・overwrite・early の図が共通に使う形（c03-04 の図と同じ形）。
// ポインタの変数は名前と小さい箱（幅 64・高さ 40）、領域は隙間なく並んだ箱（1 つが int 1 つ）で表す。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の高さ。4 つの図で同じ。
export const FIG_H = 320;

// 図の中の 18px の補足。
const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const RX = 8;
export const CELL_H = 48;
export const BOX_W = 64;
export const BOX_H = 40;

export function Figure({
  width,
  label,
  children,
}: {
  width: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${width} ${FIG_H}`}
        width={width}
        height={FIG_H}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// ヒープやスタックフレームの灰色の枠。
export function Region({
  x,
  y,
  width,
  height,
  t = 1,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  t?: number;
}) {
  return t > 0 ? (
    <rect
      className="fill-muted"
      stroke="none"
      x={x}
      y={y}
      width={width}
      height={height}
      rx={20}
      style={fade(t)}
    />
  ) : null;
}

// 18px の補足の文字。
export function Note({
  x,
  y,
  text,
  anchor = "start",
  className,
  t = 1,
}: {
  x: number;
  y: number;
  text: string;
  anchor?: "start" | "middle" | "end";
  className?: string;
  t?: number;
}) {
  return t > 0 ? (
    <text
      className={className}
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline="central"
      style={{ ...NOTE, ...fade(t) }}
    >
      {text}
    </text>
  ) : null;
}

// 誤りの言葉。文字の前に × を描き、色だけで伝えない。x は × の左端、y は文字の中心。
export function CrossNote({
  x,
  y,
  text,
  t,
}: {
  x: number;
  y: number;
  text: string;
  t: number;
}) {
  return t > 0 ? (
    <g style={fade(t)}>
      <path
        className="stroke-ng"
        d={`M ${x} ${y - 7} l 14 14 M ${x + 14} ${y - 7} l -14 14`}
        strokeWidth={3}
      />
      <text
        className="fill-ng"
        x={x + 22}
        y={y}
        dominantBaseline="central"
        style={{ fontSize: 18 }}
      >
        {text}
      </text>
    </g>
  ) : null;
}

// 領域（隙間なく並んだ箱）。values は箱ごとの値（null は空の箱）と、その現れ具合。
// freed は解放した領域（破線と灰の枠）になった度合い。outline は箱の全体を囲む主役の輪郭。
export type CellValue = { text: string; t: number } | null;

export function Cells({
  x,
  y,
  width,
  values,
  freed = 0,
  outline = 0,
  t = 1,
}: {
  x: number;
  y: number;
  width: number;
  values: readonly CellValue[];
  freed?: number;
  outline?: number;
  t?: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      {values.map((_, i) => (
        <g key={i}>
          <rect
            className="fill-surface"
            stroke="none"
            x={x + i * width}
            y={y}
            width={width}
            height={CELL_H}
            rx={RX}
          />
          {freed < 1 ? (
            <rect
              x={x + i * width}
              y={y}
              width={width}
              height={CELL_H}
              rx={RX}
              style={fade(1 - freed)}
            />
          ) : null}
          {freed > 0 ? (
            <rect
              className="stroke-muted"
              strokeDasharray="8 6"
              x={x + i * width}
              y={y}
              width={width}
              height={CELL_H}
              rx={RX}
              style={fade(freed)}
            />
          ) : null}
        </g>
      ))}
      {values.map((value, i) =>
        value !== null && value.t > 0 ? (
          <text
            key={i}
            className="code"
            x={x + i * width + width / 2}
            y={y + CELL_H / 2}
            textAnchor="middle"
            dominantBaseline="central"
            style={fade(value.t)}
          >
            {value.text}
          </text>
        ) : null,
      )}
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          x={x}
          y={y}
          width={width * values.length}
          height={CELL_H}
          rx={RX}
          strokeWidth={3}
          style={fade(outline)}
        />
      ) : null}
    </g>
  );
}

// 矢印の形。from は根元の点（箱の中）、line は線、head は矢じりの d。
export type ArrowPath = {
  from: readonly [number, number];
  line: string;
  head: string;
};

// ポインタの変数（名前、箱、箱の中の点から出る矢印）。x・y は箱の左上。
// t は名前・箱・矢印の現れ具合、line と head は矢印の線と矢じりを引いた割合。
export function Pointer({
  name,
  x,
  y,
  arrow,
  t = 1,
  line = 1,
  head = 1,
}: {
  name: string;
  x: number;
  y: number;
  arrow: ArrowPath;
  t?: number;
  line?: number;
  head?: number;
}) {
  if (t <= 0) {
    return null;
  }
  const cy = y + BOX_H / 2;
  return (
    <g style={fade(t)}>
      <text
        className="code"
        x={x - 8}
        y={cy}
        textAnchor="end"
        dominantBaseline="central"
      >
        {name}
      </text>
      <rect
        className="fill-surface"
        x={x}
        y={y}
        width={BOX_W}
        height={BOX_H}
        rx={RX}
      />
      {line > 0 ? (
        <g>
          {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
          <circle
            cx={arrow.from[0]}
            cy={arrow.from[1]}
            r={2.5}
            strokeWidth={5}
            style={fade(line * 4)}
          />
          <path
            d={arrow.line}
            strokeWidth={3}
            {...(line < 1
              ? {
                  pathLength: 1,
                  strokeDasharray: "1 1",
                  strokeDashoffset: 1 - line,
                }
              : {})}
          />
          <path d={arrow.head} strokeWidth={3} style={fade(head)} />
        </g>
      ) : null}
    </g>
  );
}
