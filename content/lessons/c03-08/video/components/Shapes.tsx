// 図（FlowFigure・PairFigure）で使う形。矢印、矢じり、「所有」「借りている」の札、× の言葉。
import { fade } from "./Stage";

// 矢印。line は線の d、head は矢じりの d。
export type ArrowPath = { line: string; head: string };

// (x, y) で終わる、向き angle（度。右が 0、下が 90）の開いた山形の矢じり（辺 10）。
export function arrowHead(x: number, y: number, angle: number): string {
  const wing = (offset: number) => {
    const rad = ((angle + offset) * Math.PI) / 180;
    return `${(x - 10 * Math.cos(rad)).toFixed(1)} ${(y - 10 * Math.sin(rad)).toFixed(1)}`;
  };
  return `M ${wing(40)} L ${x} ${y} L ${wing(-40)}`;
}

// まっすぐな矢印。
export function straight(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
): ArrowPath {
  const angle = (Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI;
  return {
    line: `M ${x1} ${y1} L ${x2} ${y2}`,
    head: arrowHead(x2, y2, angle),
  };
}

// 線を根元から line の割合まで引き、矢じりを head の割合で出す。
// dashed（破線）の矢印は、動きを付けずに全体を描く。
export function ArrowShape({
  arrow,
  line = 1,
  head = 1,
  className,
  dashed = false,
}: {
  arrow: ArrowPath;
  line?: number;
  head?: number;
  className?: string;
  dashed?: boolean;
}) {
  if (line <= 0) {
    return null;
  }
  return (
    <g>
      <path
        className={className}
        d={arrow.line}
        fill="none"
        strokeWidth={3}
        {...(dashed
          ? { strokeDasharray: "8 6" }
          : line < 1
            ? {
                pathLength: 1,
                strokeDasharray: "1 1",
                strokeDashoffset: 1 - line,
              }
            : {})}
      />
      <path
        className={className}
        d={arrow.head}
        fill="none"
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// ポインタの箱の真上の札。右端を箱の右端（right）にそろえる。top は箱の上端。
export function Tag({
  right,
  top,
  text,
  className,
  t,
}: {
  right: number;
  top: number;
  text: string;
  className: string;
  t: number;
}) {
  return t > 0 ? (
    <text
      className={className}
      x={right}
      y={top - 14}
      textAnchor="end"
      dominantBaseline="central"
      style={{ fontSize: 18, ...fade(t) }}
    >
      {text}
    </text>
  ) : null;
}

// 誤りの言葉。文字の前に × を描き、色だけで伝えない。(x, y) は × の左端と、言葉の中央の高さ。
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
