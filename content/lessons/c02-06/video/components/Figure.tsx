// arrow・pass・member・heap の図が共通に使う形（c02-02・c02-05 の図と同じ見た目）。
// 灰の領域（スタック・ヒープ・関数の枠）、箱、値の箱、ポインタの点と矢印。svg の中で使う。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の幅（右の列の幅）。
export const FIGURE_W = 415;

// 図の中の補足の文字（18px）。
export const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 値の箱の高さ。
export const VALUE_H = 40;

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
        viewBox={`0 0 ${FIGURE_W} ${height}`}
        width={FIGURE_W}
        height={height}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// 灰の領域と、左上の名前。code は、名前が関数の名前のときに等幅にする。
export function Region({
  x,
  width,
  height,
  name,
  code = false,
  t = 1,
}: {
  x: number;
  width: number;
  height: number;
  name: string;
  code?: boolean;
  t?: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      <rect
        className="fill-muted"
        stroke="none"
        x={x}
        y={0}
        width={width}
        height={height}
        rx={20}
      />
      <text
        className={code ? "code fill-muted" : "fill-muted"}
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

// 地の色の箱。freed は、解放して使えなくなった度合い（破線の灰の箱になる）。outline は主役の輪郭。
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
  center = false,
  t = 1,
}: {
  x: number;
  y: number;
  children: string;
  center?: boolean;
  t?: number;
}) {
  return (
    <text
      className="code"
      x={x}
      y={y}
      textAnchor={center ? "middle" : "start"}
      dominantBaseline="central"
      style={fade(t)}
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
      {values.map(({ text, t = 1 }) => (
        <g key={text} style={fade(t)}>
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
}: {
  x: number;
  cy: number;
  width: number;
  values?: readonly Value[];
  freed?: number;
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
      />
      <Values cx={x + width / 2} cy={cy} values={values} muted={freed} />
    </g>
  );
}

// ポインタの値の箱の中の点。線を太くして塗りつぶして見せる。
export function Dot({
  cx,
  cy,
  t = 1,
  className,
}: {
  cx: number;
  cy: number;
  t?: number;
  className?: string;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <circle
      className={className}
      cx={cx}
      cy={cy}
      r={2.5}
      strokeWidth={5}
      style={fade(t)}
    />
  );
}

// 矢印。d は根元（点）から先までの線、(x, y) は先（右向き）。line は線、head は矢じりの現れ具合、
// primary は主役の色を重ねる度合い。
export function Arrow({
  d,
  x,
  y,
  line = 1,
  head = 1,
  primary = 0,
  t = 1,
}: {
  d: string;
  x: number;
  y: number;
  line?: number;
  head?: number;
  primary?: number;
  t?: number;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const dash =
    line < 1
      ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
      : {};
  const headD = `M ${x - 9} ${y - 8} L ${x} ${y} L ${x - 9} ${y + 8}`;
  return (
    <g style={fade(t)}>
      <path d={d} strokeWidth={3} {...dash} />
      <path d={headD} strokeWidth={3} style={fade(head)} />
      {primary > 0 ? (
        <g style={fade(primary)}>
          <path className="stroke-primary" d={d} strokeWidth={3} />
          <path className="stroke-primary" d={headD} strokeWidth={3} />
        </g>
      ) : null}
    </g>
  );
}
