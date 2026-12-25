// neighbor・crash・nul・overflow の図が共通に使う形。メモリの上で続いている箱を、隙間なく横に並べる。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の中の 18px の補足。
export const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const RX = 8;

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

// 中央に置く文字。kind は、等幅（code）か、ふつうの文字。
export function Label({
  x,
  y,
  text,
  t = 1,
  code = false,
  className,
  style,
}: {
  x: number;
  y: number;
  text: string;
  t?: number;
  code?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  if (t <= 0) {
    return null;
  }
  const names = [code ? "code" : undefined, className]
    .filter((c) => c !== undefined)
    .join(" ");
  return (
    <text
      className={names === "" ? undefined : names}
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...style, ...fade(t) }}
    >
      {text}
    </text>
  );
}

// 箱の中の値。同じ位置で入れ替える値は、重ねて、現れ具合 t で切り替える。
export type Value = { text: string; t?: number };

export function CellValues({
  cx,
  cy,
  values,
}: {
  cx: number;
  cy: number;
  values: readonly Value[];
}) {
  return (
    <>
      {values.map(({ text, t = 1 }, i) => (
        <Label key={i} x={cx} y={cy} text={text} t={t} code />
      ))}
    </>
  );
}

// 箱の枠。kind は、章カラー（primary）か赤（ng）の太い輪郭。
export function Outline({
  x,
  y,
  width,
  height,
  kind,
  t,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "primary" | "ng";
  t: number;
}) {
  return t > 0 ? (
    <rect
      className={kind === "ng" ? "stroke-ng" : "stroke-primary"}
      x={x}
      y={y}
      width={width}
      height={height}
      rx={RX}
      strokeWidth={3}
      fill="none"
      style={fade(t)}
    />
  ) : null;
}

// 左上が (x, y) の、幅 w・高さ h の箱を count 個、隙間なく並べる。
export function Row({
  x,
  y,
  w,
  h,
  count,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  count: number;
}) {
  return (
    <>
      {Array.from({ length: count }, (_, i) => (
        <rect key={i} x={x + i * w} y={y} width={w} height={h} rx={RX} />
      ))}
    </>
  );
}
