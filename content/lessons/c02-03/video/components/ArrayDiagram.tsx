// name・add・param・diff の図の共通の形。右の列（幅 451）の中で、上の段に int の配列（角の丸い箱を横に 5 つ。
// 幅 84・高さ 52・間 6）、下の段にポインタの箱（幅 150・高さ 52）を置く。ポインタの箱の上の辺から、指す先の要素の
// 箱の下の辺へ矢印を引く。進むことを表す印は、要素の箱の下に、箱の中央から次の箱の中央へ向かう曲がった矢印で描く。
// svg の中で使う。
import type { CSSProperties, ReactNode } from "react";
import { drawn, fade } from "./Stage";

export const DIAGRAM_W = 451;
export const DIAGRAM_H = 204;

const CELL_W = 84;
const CELL_H = 52;
const CELL_STEP = 90;
const CELL_Y = 52;
const RX = 12;

export const POINTER_W = 150;
const POINTER_H = 52;
const POINTER_Y = 148;

// 要素の番号（小数なら間の位置）から、箱の左の端と中央。
const cellX = (i: number) => i * CELL_STEP;
export const cellCenter = (i: number) => cellX(i) + CELL_W / 2;

// 左に置いたポインタの箱（name・add・param）の矢印の根元。要素の下の添字に重ならないように、左の端の近くにする。
export const LEFT_FROM = 30;

// ポインタの矢印が箱に着く位置。左寄り（左の端から 20）と、右寄り（右の端から 20）。
export const leftTip = (i: number) => cellX(i) + 20;
export const rightTip = (i: number) => cellX(i) + CELL_W - 20;

const VALUES = [12, 25, 31, 18, 27];

// 補足の小さい文字（18px）。
const SMALL: CSSProperties = { fontSize: 18 };
const NOTE: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 同じ位置で入れ替える文字は、重ねて、現れ具合で切り替える。
export type SwapText = { text: string; t?: number };

// 要素の上のアドレス。
export type Address = { index: number; text: string; t?: number };

// 配列 fish の段。name は配列の名前、scope は名前の右に添える関数の名前。primary は要素ごとの主役の輪郭の現れ具合。
export function ArrayRow({
  t = 1,
  scope,
  scopeT = 1,
  primary = [],
  addresses = [],
  indexT = 0,
}: {
  t?: number;
  scope?: string;
  scopeT?: number;
  primary?: readonly number[];
  addresses?: readonly Address[];
  indexT?: number;
}) {
  return (
    <g>
      <g style={fade(t)}>
        <text className="code" x={0} y={12} dominantBaseline="central">
          fish
        </text>
        {scope === undefined ? null : (
          <text
            className="code fill-muted"
            x={62}
            y={12}
            dominantBaseline="central"
            style={{ ...SMALL, ...fade(scopeT) }}
          >
            {scope}
          </text>
        )}
        {VALUES.map((value, i) => (
          <g key={value}>
            <rect x={cellX(i)} y={CELL_Y} width={CELL_W} height={CELL_H} rx={RX} />
            <text
              className="code"
              x={cellCenter(i)}
              y={CELL_Y + CELL_H / 2}
              textAnchor="middle"
              dominantBaseline="central"
            >
              {value}
            </text>
          </g>
        ))}
      </g>
      {primary.map((p, i) =>
        p > 0 ? (
          <rect
            key={i}
            className="stroke-primary"
            x={cellX(i)}
            y={CELL_Y}
            width={CELL_W}
            height={CELL_H}
            rx={RX}
            strokeWidth={3}
            style={fade(p)}
          />
        ) : null,
      )}
      {addresses.map(({ index, text, t: addressT = 1 }) => (
        <text
          key={text}
          className="code fill-muted"
          x={cellCenter(index)}
          y={38}
          textAnchor="middle"
          dominantBaseline="central"
          style={{ ...SMALL, ...fade(addressT) }}
        >
          {text}
        </text>
      ))}
      {indexT > 0
        ? VALUES.map((value, i) => (
            <text
              key={value}
              className="code fill-muted"
              x={cellCenter(i)}
              y={122}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(indexT) }}
            >
              {i}
            </text>
          ))
        : null}
    </g>
  );
}

// ポインタの箱。中にアドレス、右に名前（scope があれば、名前の下に関数の名前）を置く。
export function PointerBox({
  x = 0,
  name,
  scope,
  values,
  t = 1,
  primary = 0,
}: {
  x?: number;
  name: string;
  scope?: string;
  values: readonly SwapText[];
  t?: number;
  primary?: number;
}) {
  const textX = x + POINTER_W + 16;
  const midY = POINTER_Y + POINTER_H / 2;
  return (
    <g style={fade(t)}>
      <rect x={x} y={POINTER_Y} width={POINTER_W} height={POINTER_H} rx={RX} />
      {primary > 0 ? (
        <rect
          className="stroke-primary"
          x={x}
          y={POINTER_Y}
          width={POINTER_W}
          height={POINTER_H}
          rx={RX}
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
      {values.map(({ text, t: valueT = 1 }) => (
        <text
          key={text}
          className="code"
          x={x + POINTER_W / 2}
          y={midY}
          textAnchor="middle"
          dominantBaseline="central"
          style={fade(valueT)}
        >
          {text}
        </text>
      ))}
      <text
        className="code"
        x={textX}
        y={scope === undefined ? midY : midY - 11}
        dominantBaseline="central"
      >
        {name}
      </text>
      {scope === undefined ? null : (
        <text
          className="code fill-muted"
          x={textX}
          y={midY + 14}
          dominantBaseline="central"
          style={SMALL}
        >
          {scope}
        </text>
      )}
    </g>
  );
}

// 矢じりの向きを決める、曲線の上の点（0 が根元、1 が先端）。
const HEAD_FROM = 0.85;

// 3 次ベジェ曲線の、t の位置の値。
function bezier(a: number, b: number, c: number, d: number, t: number): number {
  const s = 1 - t;
  return s ** 3 * a + 3 * s ** 2 * t * b + 3 * s * t ** 2 * c + t ** 3 * d;
}

// 下から上へ向かう矢印。両端は垂直に出入りする。line は線、head は矢じりの現れ具合。
// 横に離れた箱からの線は、斜めに入って見える。矢じりが線に重なって欠けないように、先端の手前の点から先端への
// 向きに傾ける。
export function UpArrow({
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
  const mid = (y1 + y2) / 2;
  const dx = x2 - bezier(x1, x1, x2, x2, HEAD_FROM);
  const dy = y2 - bezier(y1, mid, mid, y2, HEAD_FROM);
  // 真上を 0 度として、右回りを正にした角度。
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return (
    <g>
      <path
        d={`M ${x1} ${y1} C ${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M ${x2 - 8} ${y2 + 9} L ${x2} ${y2} L ${x2 + 8} ${y2 + 9}`}
        transform={`rotate(${angle} ${x2} ${y2})`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// ポインタの箱の上の辺（x = fromX）から、要素の箱の下の辺（x = toX）への矢印。
export function PointerArrow({
  fromX,
  toX,
  line = 1,
  head = 1,
}: {
  fromX: number;
  toX: number;
  line?: number;
  head?: number;
}) {
  return (
    <UpArrow
      x1={fromX}
      y1={POINTER_Y - 1}
      x2={toX}
      y2={CELL_Y + CELL_H + 3}
      line={line}
      head={head}
    />
  );
}

// 進むことを表す印。要素 from の中央の下から、次の要素の中央の下へ向かう、曲がった矢印。
export function HopArrow({
  from,
  line = 1,
  head = 1,
  t = 1,
}: {
  from: number;
  line?: number;
  head?: number;
  t?: number;
}) {
  const x1 = cellCenter(from) + 6;
  const x2 = cellCenter(from + 1) - 6;
  const y = CELL_Y + CELL_H + 5;
  return (
    <g className="stroke-accent" style={fade(t)}>
      <path
        d={`M ${x1} ${y} C ${x1 + 16} ${y + 22} ${x2 - 16} ${y + 22} ${x2} ${y}`}
        strokeWidth={3}
        {...drawn(line)}
      />
      <path
        d={`M ${x2 - 9} ${y + 2} L ${x2} ${y} L ${x2 + 1} ${y + 9}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// 図の中の短い注記（「4 バイト」など）。
export function Note({
  x,
  y,
  anchor = "middle",
  t = 1,
  children,
}: {
  x: number;
  y: number;
  anchor?: "start" | "middle";
  t?: number;
  children: string;
}) {
  return (
    <text
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline="central"
      style={{ ...NOTE, ...fade(t) }}
    >
      {children}
    </text>
  );
}

// 図（figure > svg）。
export function Diagram({
  height = DIAGRAM_H,
  label,
  children,
}: {
  height?: number;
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
