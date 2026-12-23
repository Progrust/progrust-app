// ポインタの図の共通の形（pointer・deref・change・null）。変数 1 つを、角の丸い箱（幅 150・高さ 60）1 つで描く。
// 箱の上に変数の名前、箱の中に値、living と bedroom の箱の下にアドレスを置く。ポインタの箱は、中にアドレスを書き、
// 箱の右の辺から、指す先の箱の左の辺へ矢印を引く。svg の中で使う。
import type { CSSProperties, ReactNode } from "react";
import { drawn, fade } from "./Stage";

export const BOX_W = 150;
export const BOX_H = 60;
const RX = 12;

// 図の幅（右の列の幅）と、ポインタの箱・指す先の箱の左の端。間は 130 ほど空ける。
export const DIAGRAM_W = 451;
export const ROOM_X = 11;
export const TARGET_X = 291;

// 箱の下のアドレス（18px の等幅）。
const ADDRESS: CSSProperties = { fontSize: 18 };

// 箱の中の値。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。
export type BoxText = { text: string; t?: number };

// 左上が (x, y) の、変数の箱。t は全体の現れ具合、primary は主役の輪郭の現れ具合。
export function VarBox({
  x,
  y,
  name,
  values,
  address,
  t = 1,
  primary = 0,
}: {
  x: number;
  y: number;
  name: string;
  values: readonly BoxText[];
  address?: string;
  t?: number;
  primary?: number;
}) {
  const cx = x + BOX_W / 2;
  return (
    <g style={fade(t)}>
      <text className="code" x={cx} y={y - 16} textAnchor="middle" dominantBaseline="central">
        {name}
      </text>
      <rect x={x} y={y} width={BOX_W} height={BOX_H} rx={RX} />
      {primary > 0 ? (
        <rect
          className="stroke-primary"
          x={x}
          y={y}
          width={BOX_W}
          height={BOX_H}
          rx={RX}
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
      {values.map(({ text, t: valueT = 1 }) => (
        <text
          key={text}
          className="code"
          x={cx}
          y={y + BOX_H / 2}
          textAnchor="middle"
          dominantBaseline="central"
          style={fade(valueT)}
        >
          {text}
        </text>
      ))}
      {address === undefined ? null : (
        <text
          className="code fill-muted"
          x={cx}
          y={y + BOX_H + 20}
          textAnchor="middle"
          dominantBaseline="central"
          style={ADDRESS}
        >
          {address}
        </text>
      )}
    </g>
  );
}

// ポインタの箱の右の辺（高さ fromY）から、指す先の箱の左の辺（高さ toY）への矢印。両端は水平に出入りする。
// line は線、head は矢じりの現れ具合、primary は主役の色の現れ具合。
export function PointerArrow({
  fromY,
  toY,
  line = 1,
  head = 1,
  primary = 0,
}: {
  fromY: number;
  toY: number;
  line?: number;
  head?: number;
  primary?: number;
}) {
  const x1 = ROOM_X + BOX_W + 2;
  const x2 = TARGET_X - 5;
  const mid = (x1 + x2) / 2;
  const d = `M ${x1} ${fromY} C ${mid} ${fromY} ${mid} ${toY} ${x2} ${toY}`;
  const tip = `M ${x2 - 9} ${toY - 8} L ${x2} ${toY} L ${x2 - 9} ${toY + 8}`;
  return (
    <g>
      <path d={d} strokeWidth={3} {...drawn(line)} />
      <path d={tip} strokeWidth={3} style={fade(head)} />
      {primary > 0 ? (
        <g style={fade(primary)}>
          <path className="stroke-primary" d={d} strokeWidth={3} />
          <path className="stroke-primary" d={tip} strokeWidth={3} />
        </g>
      ) : null}
    </g>
  );
}

// 図（figure > svg）。
export function PointerFigure({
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
        viewBox={`0 0 ${DIAGRAM_W} ${height}`}
        width={DIAGRAM_W}
        height={height}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}
