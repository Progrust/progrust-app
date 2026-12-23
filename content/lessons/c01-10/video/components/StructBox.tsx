// 構造体の図の共通部品（define・copy・func）。角の丸い枠 1 つが構造体 1 つで、中を横線で 2 段（1 段 44）に分け、
// 縦線で左右に分ける。左の欄（幅 120）にメンバーの名前、右の欄に値を置く。枠の左上の外に、ラベルを置く。
// svg の中で使う。
import type { CSSProperties, ReactNode } from "react";
import { drawn, fade } from "./Stage";

const NAME_W = 120;
const ROW = 44;
const RX = 12;

export const BOX_H = ROW * 2;

// 図の中の 18px の補足。
export const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const NAMES = ["name", "height"] as const;

// 右の欄の文字（値）。(x, y) は欄の中央。
export function BoxValue({
  x,
  y,
  t = 1,
  children,
}: {
  x: number;
  y: number;
  t?: number;
  children: ReactNode;
}) {
  return (
    <text
      className="code"
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      style={fade(t)}
    >
      {children}
    </text>
  );
}

// 左上が (x, y) の、幅 w の構造体の枠。(x, y) の上に label を置く。
//   dashed: 型の枠（破線）。 fill: name の段の淡い塗りの現れ具合。 primary: height の段を主役にする度合い。
//   nameT: 段ごとのメンバーの名前の現れ具合。 values: 段ごとの右の欄の中身（欄の中央の座標を受け取る）。
export function StructBox({
  x,
  y,
  w,
  label,
  dashed = false,
  fill = 0,
  primary = 0,
  nameT = [1, 1],
  values,
}: {
  x: number;
  y: number;
  w: number;
  label: ReactNode;
  dashed?: boolean;
  fill?: number;
  primary?: number;
  nameT?: readonly [number, number];
  values?: readonly ((cx: number, cy: number) => ReactNode)[];
}) {
  const line = dashed
    ? { className: "stroke-muted", strokeDasharray: "8 6" }
    : {};
  const right = x + w;
  const mid = y + ROW;
  const bottom = y + BOX_H;
  const topRow = `M ${x} ${mid} V ${y + RX} Q ${x} ${y} ${x + RX} ${y} H ${right - RX} Q ${right} ${y} ${right} ${y + RX} V ${mid} Z`;
  const bottomRow = `M ${x} ${mid} H ${right} V ${bottom - RX} Q ${right} ${bottom} ${right - RX} ${bottom} H ${x + RX} Q ${x} ${bottom} ${x} ${bottom - RX} Z`;
  return (
    <g>
      <text x={x} y={y - 16} dominantBaseline="central" style={NOTE}>
        {label}
      </text>
      {fill > 0 ? (
        <path className="fill-accent" stroke="none" d={topRow} style={fade(fill)} />
      ) : null}
      <rect x={x} y={y} width={w} height={BOX_H} rx={RX} {...line} />
      <path d={`M ${x} ${mid} H ${right} M ${x + NAME_W} ${y} V ${bottom}`} {...line} />
      {primary > 0 ? (
        <path
          className="stroke-primary"
          d={bottomRow}
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
      {NAMES.map((name, i) => {
        const props = {
          x: x + NAME_W / 2,
          y: y + ROW * i + ROW / 2,
          textAnchor: "middle" as const,
          dominantBaseline: "central" as const,
          fontSize: 18,
        };
        const over = i === 0 ? fill : 0;
        return (
          <g key={name} style={fade(nameT[i])}>
            <text className="code" {...props} style={fade(1 - over)}>
              {name}
            </text>
            {over > 0 ? (
              <text className="code fill-accent" {...props} style={fade(over)}>
                {name}
              </text>
            ) : null}
          </g>
        );
      })}
      {values?.map((value, i) => (
        <g key={NAMES[i]}>
          {value(x + NAME_W + (w - NAME_W) / 2, y + ROW * i + ROW / 2)}
        </g>
      ))}
    </g>
  );
}

// 上の枠の下の辺から、下の枠の上の辺への矢印と「コピー」。line は線、head は矢じりとラベルの現れ具合。
export function CopyArrow({
  x,
  from,
  to,
  line,
  head,
}: {
  x: number;
  from: number;
  to: number;
  line: number;
  head: number;
}) {
  return (
    <g>
      <path d={`M ${x} ${from} V ${to}`} strokeWidth={3} {...drawn(line)} />
      <path
        d={`M ${x - 8} ${to - 8} L ${x} ${to} L ${x + 8} ${to - 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
      <text
        x={x + 16}
        y={(from + to) / 2}
        dominantBaseline="central"
        style={{ ...NOTE, ...fade(head) }}
      >
        コピー
      </text>
    </g>
  );
}
