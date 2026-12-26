// twice・reuse・null・alias・middle・local の図が共通に使う形。
// ポインタの変数は名前と小さい箱（幅 64・高さ 40）、領域は隙間なく並んだ 3 つの箱（int 3 つ分）で表す。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

export const FIG_W = 431;

// 図の中の 18px の補足。
export const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const RX = 8;
export const CELL_H = 48;
export const BOX_W = 64;
export const BOX_H = 40;

export function Figure({
  height,
  label,
  children,
}: {
  height: number;
  label: string;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${FIG_W} ${height}`}
        width={FIG_W}
        height={height}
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

// 18px の補足の文字。muted は灰の文字。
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

// 箱の中の値。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。muted は灰の文字。
export type CellValue = { id: string; text: string; t: number; muted?: boolean };

// 領域（隙間なく並んだ 3 つの箱）。freed は解放した領域（破線と灰の枠）になった度合い。
// outline は 3 つの箱の全体を囲む主役の輪郭。
export function Cells({
  x,
  y,
  width,
  values = [[], [], []],
  freed = 0,
  outline = 0,
}: {
  x: number;
  y: number;
  width: number;
  values?: readonly (readonly CellValue[])[];
  freed?: number;
  outline?: number;
}) {
  return (
    <g>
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
      {values.map((cell, i) =>
        cell.map((value) =>
          value.t > 0 ? (
            <text
              key={`${i}-${value.id}`}
              className={value.muted === true ? "code fill-muted" : "code"}
              x={x + i * width + width / 2}
              y={y + CELL_H / 2}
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

function ArrowLayer({
  path,
  line,
  head,
  ng,
  t,
}: {
  path: ArrowPath;
  line: number;
  head: number;
  ng: boolean;
  t: number;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const stroke = ng ? "stroke-ng" : undefined;
  return (
    <g style={fade(t)}>
      {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
      <circle
        className={stroke}
        cx={path.from[0]}
        cy={path.from[1]}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        className={stroke}
        d={path.line}
        strokeWidth={3}
        {...(line < 1
          ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
          : {})}
      />
      <path
        className={stroke}
        d={path.head}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

export type PointerState = {
  // 名前・箱・矢印の現れ具合。
  t?: number;
  // 矢印の線と矢じりを引いた割合。
  line?: number;
  head?: number;
  // 赤い矢印になった度合い。
  ng?: number;
  // 矢印が消えた度合いと、箱の中の NULL の現れ具合。
  gone?: number;
  nul?: number;
};

// ポインタの変数（名前、箱、箱の中の点から出る矢印）。x・y は箱の左上。
export function Pointer({
  name,
  x,
  y,
  arrow,
  t = 1,
  line = 1,
  head = 1,
  ng = 0,
  gone = 0,
  nul = 0,
}: PointerState & {
  name: string;
  x: number;
  y: number;
  arrow: ArrowPath;
}) {
  if (t <= 0) {
    return null;
  }
  const cy = y + BOX_H / 2;
  const shown = 1 - gone;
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
      {nul > 0 ? (
        <text
          className="code"
          x={x + BOX_W / 2}
          y={cy}
          textAnchor="middle"
          dominantBaseline="central"
          style={fade(nul)}
        >
          NULL
        </text>
      ) : null}
      <ArrowLayer
        path={arrow}
        line={line}
        head={head}
        ng={false}
        t={shown * (1 - ng)}
      />
      <ArrowLayer path={arrow} line={line} head={head} ng t={shown * ng} />
    </g>
  );
}
