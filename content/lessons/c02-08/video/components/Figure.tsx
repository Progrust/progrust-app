// literal・copy・check・join・compare の図が共通に使う形。1 文字を 1 つの箱にする。
// ヒープの枠、文字の箱、ポインタの点と矢印。svg の中で使う。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の中の補足の文字（18px）。
export const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 文字の箱の幅と高さ。
export const CELL_W = 44;
export const CELL_H = 40;

export function Figure({
  label,
  width,
  height,
  children,
}: {
  label: string;
  width: number;
  height: number;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// 灰の角丸の枠と、名前（(nameX, nameY) は名前の左の端と中心の高さ）。
export function Region({
  x,
  y,
  width,
  height,
  name,
  nameX,
  nameY,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  name: string;
  nameX: number;
  nameY: number;
}) {
  return (
    <g>
      <rect
        className="fill-muted"
        stroke="none"
        x={x}
        y={y}
        width={width}
        height={height}
        rx={20}
      />
      <text
        className="fill-muted"
        x={nameX}
        y={nameY}
        dominantBaseline="central"
        style={SMALL}
      >
        {name}
      </text>
    </g>
  );
}

// 値の文字。同じ位置で入れ替える値は、重ねて、現れ具合 t で切り替える。muted は灰の文字の値（中身が決まっていない
// 「?」）。
export type Value = { text: string; t?: number; muted?: boolean };

// 1 文字の箱。(x, cy) は左の端と中心の高さ。freed は解放された度合い（破線の灰の箱になる）、primary は
// 章カラーの輪郭、ng は赤の輪郭の度合い。
export function Cell({
  x,
  cy,
  width = CELL_W,
  values = [],
  freed = 0,
  primary = 0,
  ng = 0,
}: {
  x: number;
  cy: number;
  width?: number;
  values?: readonly Value[];
  freed?: number;
  primary?: number;
  ng?: number;
}) {
  const shape = { x, y: cy - CELL_H / 2, width, height: CELL_H, rx: 8 };
  return (
    <g>
      {freed < 1 ? (
        <rect className="fill-surface" {...shape} style={fade(1 - freed)} />
      ) : null}
      {freed > 0 ? (
        <rect
          className="fill-surface stroke-muted"
          strokeDasharray="8 6"
          {...shape}
          style={fade(freed)}
        />
      ) : null}
      {values.map(({ text, t = 1, muted = false }, i) => (
        <g key={i} style={fade(t)}>
          {!muted && freed < 1 ? (
            <text
              className="code"
              x={x + width / 2}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(1 - freed)}
            >
              {text}
            </text>
          ) : null}
          {muted || freed > 0 ? (
            <text
              className="code fill-muted"
              x={x + width / 2}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(muted ? 1 : freed)}
            >
              {text}
            </text>
          ) : null}
        </g>
      ))}
      {primary > 0 ? (
        <rect
          className="stroke-primary"
          {...shape}
          fill="none"
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
      {ng > 0 ? (
        <rect
          className="stroke-ng"
          {...shape}
          fill="none"
          strokeWidth={3}
          style={fade(ng)}
        />
      ) : null}
    </g>
  );
}

// 名前の文字（変数名）。
export function Name({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: string;
}) {
  return (
    <text className="code" x={x} y={y} dominantBaseline="central">
      {children}
    </text>
  );
}

// ポインタの変数の箱（40×40。左の端 x、中心の高さ cy）と、中の点。
export function Pointer({ x, cy }: { x: number; cy: number }) {
  return (
    <g>
      <rect
        className="fill-surface"
        x={x}
        y={cy - CELL_H / 2}
        width={CELL_H}
        height={CELL_H}
        rx={8}
      />
      <circle cx={x + CELL_H / 2} cy={cy} r={2.5} strokeWidth={5} />
    </g>
  );
}

// 矢印。(x1, y1) は根元（点）、(x2, y2) は先。向きは右か下（水平か垂直の線）。line は線、head は矢じりの現れ具合。
export function Arrow({
  x1,
  y1,
  x2,
  y2,
  line = 1,
  head = 1,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  line?: number;
  head?: number;
}) {
  if (line <= 0) {
    return null;
  }
  const dash =
    line < 1
      ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
      : {};
  const headD =
    y1 === y2
      ? `M ${x2 - 9} ${y2 - 8} L ${x2} ${y2} L ${x2 - 9} ${y2 + 8}`
      : `M ${x2 - 8} ${y2 - 9} L ${x2} ${y2} L ${x2 + 8} ${y2 - 9}`;
  return (
    <g>
      <path
        d={`M ${x1} ${y1} L ${x2} ${y2}`}
        fill="none"
        strokeWidth={3}
        {...dash}
      />
      <path d={headD} fill="none" strokeWidth={3} style={fade(head)} />
    </g>
  );
}
