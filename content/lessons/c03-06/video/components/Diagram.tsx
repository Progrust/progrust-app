// move・stay・add・index の図が共通に使う形（c03-05 の Diagram.tsx と同じ作り）。
// ポインタの変数は名前と小さい箱（高さ 40）、領域は隙間なく並んだ箱（1 つが int 1 つ）で表す。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の高さ。4 つの図で同じ。
export const FIG_H = 320;

// 同じ位置の文字を入れ替えるときの、[前の文字, 次の文字] の不透明度。前が消えてから次が現れる（重ねて見せない）。
export function swapText(t: number): readonly [number, number] {
  return [Math.max(0, 1 - t * 2), Math.max(0, t * 2 - 1)];
}

// 図の中の 18px の補足。
const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

const RX = 8;
export const CELL_H = 48;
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

// ヒープの灰色の枠。
export function Region({
  x,
  y,
  width,
  height,
}: {
  x: number;
  y: number;
  width: number;
  height: number;
}) {
  return (
    <rect
      className="fill-muted"
      stroke="none"
      x={x}
      y={y}
      width={width}
      height={height}
      rx={20}
    />
  );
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

// 箱の中の値。t は現れ具合。
export type CellValue = { text: string; t: number } | null;

// 領域（隙間なく並んだ箱）。values は箱ごとの値（null は空の箱）。
// freed は解放した領域（破線）になった度合いで、値は同じ割合で消える。
// t は箱ごとの現れ具合（省くと 1）。outline は、outlineAt 番目（0 から）の箱を囲む主役の輪郭。
export function Cells({
  x,
  y,
  width,
  values,
  freed = 0,
  t,
  outline = 0,
  outlineAt = 0,
}: {
  x: number;
  y: number;
  width: number;
  values: readonly CellValue[];
  freed?: number;
  t?: readonly number[];
  outline?: number;
  outlineAt?: number;
}) {
  return (
    <g>
      {values.map((value, i) => {
        const shown = t === undefined ? 1 : (t[i] ?? 1);
        if (shown <= 0) {
          return null;
        }
        const left = x + i * width;
        return (
          <g key={i} style={fade(shown)}>
            <rect
              className="fill-surface"
              stroke="none"
              x={left}
              y={y}
              width={width}
              height={CELL_H}
              rx={RX}
            />
            {freed < 1 ? (
              <rect
                x={left}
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
                x={left}
                y={y}
                width={width}
                height={CELL_H}
                rx={RX}
                style={fade(freed)}
              />
            ) : null}
            {value !== null && value.t > 0 && freed < 1 ? (
              <text
                className="code"
                x={left + width / 2}
                y={y + CELL_H / 2}
                textAnchor="middle"
                dominantBaseline="central"
                style={fade(value.t * (1 - freed))}
              >
                {value.text}
              </text>
            ) : null}
          </g>
        );
      })}
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          x={x + outlineAt * width}
          y={y}
          width={width}
          height={CELL_H}
          rx={RX}
          strokeWidth={4}
          style={fade(outline)}
        />
      ) : null}
    </g>
  );
}

// 変数（またはメンバー）の名前と箱。x・y は箱の左上。名前は箱の左に右寄せで書く。
export function VarBox({
  name,
  x,
  y,
  width,
  t = 1,
  children,
}: {
  name: string;
  x: number;
  y: number;
  width: number;
  t?: number;
  children?: ReactNode;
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
        width={width}
        height={BOX_H}
        rx={RX}
      />
      {children}
    </g>
  );
}

// 箱の中の値の文字（中央）。
export function BoxText({
  x,
  y,
  width,
  text,
  t,
}: {
  x: number;
  y: number;
  width: number;
  text: string;
  t: number;
}) {
  return t > 0 ? (
    <text
      className="code"
      x={x + width / 2}
      y={y + BOX_H / 2}
      textAnchor="middle"
      dominantBaseline="central"
      style={fade(t)}
    >
      {text}
    </text>
  ) : null;
}

// 矢印の形。from は根元の点（箱の中）、line は線、head は矢じりの d。
export type ArrowPath = {
  from: readonly [number, number];
  line: string;
  head: string;
};

// 右を向いて (x, y) で終わる矢じり。
export function headRight(x: number, y: number): string {
  return `M ${x - 9} ${y - 8} L ${x} ${y} L ${x - 9} ${y + 8}`;
}

// 上を向いて (x, y) で終わる矢じり。
export function headUp(x: number, y: number): string {
  return `M ${x - 8} ${y + 9} L ${x} ${y} L ${x + 8} ${y + 9}`;
}

function ArrowShape({
  arrow,
  line,
  head,
  className,
}: {
  arrow: ArrowPath;
  line: number;
  head: number;
  className?: string;
}) {
  return (
    <g>
      {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
      <circle
        className={className}
        cx={arrow.from[0]}
        cy={arrow.from[1]}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        className={className}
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
      <path
        className={className}
        d={arrow.head}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// 矢印。line と head は線と矢じりを引いた割合。bad は無効（赤）になった度合いで、重ね合わせで替える。
export function Arrow({
  arrow,
  line = 1,
  head = 1,
  bad = 0,
}: {
  arrow: ArrowPath;
  line?: number;
  head?: number;
  bad?: number;
}) {
  if (line <= 0) {
    return null;
  }
  return (
    <g>
      {bad < 1 ? <ArrowShape arrow={arrow} line={line} head={head} /> : null}
      {bad > 0 ? (
        <g style={fade(bad)}>
          <ArrowShape
            arrow={arrow}
            line={line}
            head={head}
            className="stroke-ng"
          />
        </g>
      ) : null}
    </g>
  );
}
