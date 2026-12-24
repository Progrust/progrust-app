// move・record・add・grow の図が共通に使う形（c02-06 の図と同じ見た目）。
// ヒープの枠、箱、値の箱、ポインタの点と矢印、解放された領域。svg の中で使う。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の幅（右の列の幅）と高さ。
export const FIGURE_W = 415;
export const FIGURE_H = 270;

// 図の中の補足の文字（18px）。
export const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 要素の箱と値の箱の高さ。
export const VALUE_H = 40;

export function Figure({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${FIGURE_W} ${FIGURE_H}`}
        width={FIGURE_W}
        height={FIGURE_H}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// 灰の領域と、左上の名前。
export function Region({
  x,
  width,
  name,
}: {
  x: number;
  width: number;
  name: string;
}) {
  return (
    <g>
      <rect
        className="fill-muted"
        stroke="none"
        x={x}
        y={0}
        width={width}
        height={FIGURE_H}
        rx={20}
      />
      <text
        className="fill-muted"
        x={x + 16}
        y={22}
        dominantBaseline="central"
        style={SMALL}
      >
        {name}
      </text>
    </g>
  );
}

// 地の色の箱。freed は、解放された度合い（破線の灰の箱になる）。outline は主役の輪郭。
export function Box({
  x,
  y,
  width,
  height,
  rx = 12,
  freed = 0,
  outline = 0,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  rx?: number;
  freed?: number;
  outline?: number;
}) {
  const shape = { x, y, width, height, rx };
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
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          {...shape}
          fill="none"
          strokeWidth={3}
          style={fade(outline)}
        />
      ) : null}
    </g>
  );
}

// 名前の文字（変数名・メンバー名）。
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

// 補足の文字（18px）。中央ぞろえ。
export function Note({
  x,
  y,
  children,
  t = 1,
}: {
  x: number;
  y: number;
  children: string;
  t?: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <text
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...SMALL, ...fade(t) }}
    >
      {children}
    </text>
  );
}

// 値の文字。同じ位置で入れ替える値は、重ねて、現れ具合 t で切り替える。muted は灰の文字にする度合い。
export type Value = { text: string; t?: number };

export function Values({
  cx,
  cy,
  values,
  muted = 0,
}: {
  cx: number;
  cy: number;
  values: readonly Value[];
  muted?: number;
}) {
  return (
    <g>
      {values.map(({ text, t = 1 }, i) => (
        <g key={i} style={fade(t)}>
          {muted < 1 ? (
            <text
              className="code"
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(1 - muted)}
            >
              {text}
            </text>
          ) : null}
          {muted > 0 ? (
            <text
              className="code fill-muted"
              x={cx}
              y={cy}
              textAnchor="middle"
              dominantBaseline="central"
              style={fade(muted)}
            >
              {text}
            </text>
          ) : null}
        </g>
      ))}
    </g>
  );
}

// 値の箱（左の端 x、中心の高さ cy）と、中の値。
export function ValueBox({
  x,
  cy,
  width,
  values = [],
  freed = 0,
  outline = 0,
}: {
  x: number;
  cy: number;
  width: number;
  values?: readonly Value[];
  freed?: number;
  outline?: number;
}) {
  return (
    <g>
      <Box
        x={x}
        y={cy - VALUE_H / 2}
        width={width}
        height={VALUE_H}
        rx={8}
        freed={freed}
        outline={outline}
      />
      <Values cx={x + width / 2} cy={cy} values={values} muted={freed} />
    </g>
  );
}

// 横に並べた要素の箱。(x, cy) は先頭の箱の左の端と中心の高さ。cells[i] は i 番目の箱の中の値（空きは []）。
export function Cells({
  x,
  cy,
  width,
  cells,
  freed = 0,
}: {
  x: number;
  cy: number;
  width: number;
  cells: readonly (readonly Value[])[];
  freed?: number;
}) {
  return (
    <g>
      {cells.map((values, i) => (
        <ValueBox
          key={i}
          x={x + i * width}
          cy={cy}
          width={width}
          values={values}
          freed={freed}
        />
      ))}
    </g>
  );
}

// ポインタの値の箱の中の点。線を太くして塗りつぶして見せる。
export function Dot({
  cx,
  cy,
  t = 1,
  muted = 0,
}: {
  cx: number;
  cy: number;
  t?: number;
  muted?: number;
}) {
  if (t <= 0) {
    return null;
  }
  const circle = { cx, cy, r: 2.5, strokeWidth: 5 };
  return (
    <g style={fade(t)}>
      {muted < 1 ? <circle {...circle} style={fade(1 - muted)} /> : null}
      {muted > 0 ? (
        <circle className="stroke-muted" {...circle} style={fade(muted)} />
      ) : null}
    </g>
  );
}

// 矢印。d は根元（点）から先までの線、(x, y) は先（右向き）。line は線、head は矢じりの現れ具合、
// freed は、指す先が解放されて灰の破線になる度合い。
export function Arrow({
  d,
  x,
  y,
  line = 1,
  head = 1,
  freed = 0,
}: {
  d: string;
  x: number;
  y: number;
  line?: number;
  head?: number;
  freed?: number;
}) {
  if (line <= 0) {
    return null;
  }
  const dash =
    line < 1
      ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
      : {};
  const headD = `M ${x - 9} ${y - 8} L ${x} ${y} L ${x - 9} ${y + 8}`;
  return (
    <g>
      {freed < 1 ? (
        <g style={fade(1 - freed)}>
          <path d={d} fill="none" strokeWidth={3} {...dash} />
          <path d={headD} fill="none" strokeWidth={3} style={fade(head)} />
        </g>
      ) : null}
      {freed > 0 ? (
        <g style={fade(freed)}>
          <path
            className="stroke-muted"
            d={d}
            fill="none"
            strokeWidth={3}
            strokeDasharray="8 6"
          />
          <path
            className="stroke-muted"
            d={headD}
            fill="none"
            strokeWidth={3}
          />
        </g>
      ) : null}
    </g>
  );
}
