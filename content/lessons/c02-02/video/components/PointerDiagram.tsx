// copy・swap・scanf・split・const の図の共通の形（c02-01 の図と同じ見た目）。変数 1 つを、角の丸い箱（幅 150・
// 高さ 60）1 つで描く。箱の上に変数の名前、箱の中に値、下にアドレスを置く。左の列は呼び出された関数の変数、
// 右の列は main の変数で、列の上に関数の名前を置く。ポインタの箱は中にアドレスを書き、右の辺から指す先の箱の
// 左の辺へ矢印を引く。svg の中で使う。
import type { CSSProperties, ReactNode } from "react";
import { drawn, fade } from "./Stage";

export const BOX_W = 150;
export const BOX_H = 60;
const RX = 12;

// 図の幅（右の列の幅）と、左の列・右の列の箱の左の端。
export const DIAGRAM_W = 451;
export const LEFT_X = 11;
export const RIGHT_X = 291;

// いちばん上の箱の上端。列の名前と変数の名前を、この上に置く。
export const TOP_Y = 58;

// 箱の下のアドレスと、列の名前（18px）。
const SMALL: CSSProperties = { fontSize: 18 };

// 列の上の、関数の名前。
export function ColumnLabel({
  x,
  name,
  t = 1,
}: {
  x: number;
  name: string;
  t?: number;
}) {
  return (
    <text
      className="code fill-muted"
      x={x + BOX_W / 2}
      y={10}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...SMALL, ...fade(t) }}
    >
      {name}
    </text>
  );
}

// 箱の中の値。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。
export type BoxText = { text: string; t?: number };

// 左上が (x, y) の、変数の箱。t は全体の現れ具合、primary は主役の輪郭の現れ具合。name が変数の名前で
// ないときは、plainName にする（等幅の書体にしない）。
export function VarBox({
  x,
  y,
  name,
  plainName = false,
  values,
  address,
  t = 1,
  primary = 0,
}: {
  x: number;
  y: number;
  name: string;
  plainName?: boolean;
  values: readonly BoxText[];
  address?: string;
  t?: number;
  primary?: number;
}) {
  const cx = x + BOX_W / 2;
  return (
    <g style={fade(t)}>
      <text
        className={plainName ? undefined : "code"}
        x={cx}
        y={y - 16}
        textAnchor="middle"
        dominantBaseline="central"
      >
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
          y={y + BOX_H + 18}
          textAnchor="middle"
          dominantBaseline="central"
          style={SMALL}
        >
          {address}
        </text>
      )}
    </g>
  );
}

// 矢印。両端は水平に出入りする。line は線、head は矢じりの現れ具合。
function Arrow({
  x1,
  y1,
  x2,
  y2,
  line,
  head,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  line: number;
  head: number;
}) {
  const mid = (x1 + x2) / 2;
  const back = x2 > x1 ? -9 : 9;
  return (
    <g>
      <path
        d={`M ${x1} ${y1} C ${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M ${x2 + back} ${y2 - 8} L ${x2} ${y2} L ${x2 + back} ${y2 + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// ポインタの箱（左の列。高さ fromY）の右の辺から、指す先の箱（右の列。高さ toY）の左の辺への矢印。
export function PointerArrow({
  fromY,
  toY,
  line = 1,
  head = 1,
}: {
  fromY: number;
  toY: number;
  line?: number;
  head?: number;
}) {
  return (
    <Arrow
      x1={LEFT_X + BOX_W + 2}
      y1={fromY}
      x2={RIGHT_X - 5}
      y2={toY}
      line={line}
      head={head}
    />
  );
}

// 値のコピーの矢印。右の列の箱の左の辺から、左の列の箱の右の辺へ（右から左）。
export function CopyArrow({
  y,
  line = 1,
  head = 1,
}: {
  y: number;
  line?: number;
  head?: number;
}) {
  return (
    <Arrow
      x1={RIGHT_X - 2}
      y1={y}
      x2={LEFT_X + BOX_W + 5}
      y2={y}
      line={line}
      head={head}
    />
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
