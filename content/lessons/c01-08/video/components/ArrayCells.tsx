// 配列の図の共通部品（declare・init・count・func・range）。要素 1 つを角の箱 1 つにして、隙間なく横に並べ、
// 箱の中に値、箱の下に添字を置く。svg の中で使う。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 本のページ数（declare の 3 番目の値は、書き換える前の値）。
export const PAGES = ["12", "30", "8", "25", "40"] as const;

const RX = 8;

// 図の中の 18px の補足。
export const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 添字（18px の補足の文字、等幅）。
const INDEX: CSSProperties = { ...NOTE, fontFamily: "var(--font-mono)" };

// 箱の中の値。
export function CellValue({
  x,
  y,
  text,
  t = 1,
  accent = false,
}: {
  x: number;
  y: number;
  text: string;
  t?: number;
  accent?: boolean;
}) {
  return (
    <text
      className={accent ? "code fill-accent" : "code"}
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      style={fade(t)}
    >
      {text}
    </text>
  );
}

// 箱の下の添字。y は、箱の下の辺。
export function CellIndex({
  x,
  y,
  index,
  t = 1,
}: {
  x: number;
  y: number;
  index: number;
  t?: number;
}) {
  return (
    <text
      className="fill-muted"
      x={x}
      y={y + 18}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...INDEX, ...fade(t) }}
    >
      {index}
    </text>
  );
}

// 左上が (x, y) の、幅 w・高さ h の箱を 5 つ並べる。
// value(i, cx, cy) は箱の中身、indexT(i) は添字の現れ具合、primaryT(i) は主役の輪郭の現れ具合、
// accentT(i) は淡い塗りの現れ具合。
export function ArrayCells({
  x,
  y,
  w,
  h,
  value,
  indexT,
  primaryT,
  accentT,
}: {
  x: number;
  y: number;
  w: number;
  h: number;
  value: (i: number, cx: number, cy: number) => ReactNode;
  indexT?: (i: number) => number;
  primaryT?: (i: number) => number;
  accentT?: (i: number) => number;
}) {
  const cells = PAGES.map((_, i) => ({ i, left: x + i * w }));
  return (
    <>
      {cells.map(({ i, left }) =>
        accentT === undefined || accentT(i) <= 0 ? null : (
          <rect
            key={`a${i}`}
            className="fill-accent"
            stroke="none"
            x={left}
            y={y}
            width={w}
            height={h}
            rx={RX}
            style={fade(accentT(i))}
          />
        ),
      )}
      {cells.map(({ i, left }) => (
        <rect key={`b${i}`} x={left} y={y} width={w} height={h} rx={RX} />
      ))}
      {cells.map(({ i, left }) =>
        primaryT === undefined || primaryT(i) <= 0 ? null : (
          <rect
            key={`p${i}`}
            className="stroke-primary"
            x={left}
            y={y}
            width={w}
            height={h}
            rx={RX}
            strokeWidth={3}
            style={fade(primaryT(i))}
          />
        ),
      )}
      {cells.map(({ i, left }) => (
        <g key={`v${i}`}>
          {value(i, left + w / 2, y + h / 2)}
          {indexT === undefined ? null : (
            <CellIndex x={left + w / 2} y={y + h} index={i} t={indexT(i)} />
          )}
        </g>
      ))}
    </>
  );
}
