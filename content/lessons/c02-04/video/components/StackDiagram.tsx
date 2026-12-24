// frame・recursion・overflow・dangling・caller の図の共通の形。右の列（幅 451）の中で、大きな枠（スタック）に、
// スタックフレームの箱を下から上へ積む。箱は、左に関数の名前、右に変数の小さな箱（名前と、中の値）を横に並べる。
// 箱の位置は部品ごとに決め、出る前から変えない（ほかが動かないようにする）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

export const DIAGRAM_W = 451;

// 図の中の補足の文字（18px）。
export const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 箱が積まれる動きで、上から下りてくる距離。
const DROP = 10;

// 図（figure > svg）。
export function Diagram({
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

// スタックの領域。名前は左上に置く。
export function StackRegion({
  y = 0,
  height,
  t = 1,
  labelX = 20,
}: {
  y?: number;
  height: number;
  t?: number;
  labelX?: number;
}) {
  return (
    <g style={fade(t)}>
      <rect
        className="fill-muted"
        stroke="none"
        x={0}
        y={y}
        width={DIAGRAM_W}
        height={height}
        rx={20}
      />
      <text
        className="fill-muted"
        x={labelX}
        y={y + 25}
        dominantBaseline="central"
        style={SMALL}
      >
        スタック
      </text>
    </g>
  );
}

export type BoxPos = { x: number; y: number; w: number; h: number };

// スタックフレームの箱。inT は積まれる進み具合（上から 10px 下りながら現れる）、outT は消える進み具合。
// primary は主役の輪郭の現れ具合。dead は、戻って消えた（破線の箱になる）進み具合。
export function FrameBox({
  pos,
  name,
  nameX,
  inT = 1,
  outT = 0,
  primary = 0,
  dead = 0,
  children,
}: {
  pos: BoxPos;
  name: string;
  nameX?: number;
  inT?: number;
  outT?: number;
  primary?: number;
  dead?: number;
  children?: ReactNode;
}) {
  const opacity = Math.min(1, Math.max(0, inT)) * Math.min(1, Math.max(0, 1 - outT));
  if (opacity <= 0) {
    return null;
  }
  const { x, y, w, h } = pos;
  const drop = inT < 1 ? -(1 - inT) * DROP : 0;
  return (
    <g style={{ opacity }} transform={`translate(0 ${drop})`}>
      {dead < 1 ? (
        <rect
          className="fill-surface"
          x={x}
          y={y}
          width={w}
          height={h}
          rx={12}
          style={fade(1 - dead)}
        />
      ) : null}
      {dead > 0 ? (
        <rect
          className="fill-surface stroke-muted"
          strokeDasharray="8 6"
          x={x}
          y={y}
          width={w}
          height={h}
          rx={12}
          style={fade(dead)}
        />
      ) : null}
      {primary > 0 ? (
        <rect
          className="stroke-primary"
          x={x}
          y={y}
          width={w}
          height={h}
          rx={12}
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
      <text
        className="code"
        x={nameX ?? x + 16}
        y={y + h / 2}
        dominantBaseline="central"
      >
        {name}
      </text>
      {children}
    </g>
  );
}

// 値 1 つ。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。muted は灰の文字。
export type Value = { id: string; text: string; t?: number; muted?: boolean };

// 変数の箱。箱の左に名前を置く。cells は、横に続けて並べる値の箱（配列は 3 つ）。
export function Variable({
  name,
  x,
  y,
  w = 56,
  h = 40,
  cells = [[]],
  t = 1,
  primary = 0,
}: {
  name: string;
  x: number;
  y: number;
  w?: number;
  h?: number;
  cells?: readonly (readonly Value[])[];
  t?: number;
  primary?: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      <text
        className="code"
        x={x - 8}
        y={y + h / 2}
        textAnchor="end"
        dominantBaseline="central"
      >
        {name}
      </text>
      {cells.map((values, i) => (
        <g key={i}>
          <rect x={x + i * w} y={y} width={w} height={h} rx={8} />
          {values.map(({ id, text, t: valueT = 1, muted = false }) =>
            valueT > 0 ? (
              <text
                key={id}
                className={muted ? "code fill-muted" : "code"}
                x={x + i * w + w / 2}
                y={y + h / 2}
                textAnchor="middle"
                dominantBaseline="central"
                style={fade(valueT)}
              >
                {text}
              </text>
            ) : null,
          )}
        </g>
      ))}
      {primary > 0 ? (
        <rect
          className="stroke-primary"
          x={x}
          y={y}
          width={w * cells.length}
          height={h}
          rx={8}
          strokeWidth={3}
          style={fade(primary)}
        />
      ) : null}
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

// 根元に丸い点を置いた矢印。両端は垂直に出入りする。line は線、head は矢じりの現れ具合。
// ng は、指す先がもう無いポインタ（赤）。
export function Arrow({
  x1,
  y1,
  x2,
  y2,
  line = 1,
  head = 1,
  t = 1,
  ng = false,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  line?: number;
  head?: number;
  t?: number;
  ng?: boolean;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const mid = (y1 + y2) / 2;
  const dx = x2 - bezier(x1, x1, x2, x2, HEAD_FROM);
  const dy = y2 - bezier(y1, mid, mid, y2, HEAD_FROM);
  // 真上を 0 度として、右回りを正にした角度。
  const angle = (Math.atan2(dx, -dy) * 180) / Math.PI;
  const stroke = ng ? "stroke-ng" : undefined;
  return (
    <g style={fade(t)}>
      {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
      <circle
        className={stroke}
        cx={x1}
        cy={y1}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        className={stroke}
        d={`M ${x1} ${y1} C ${x1} ${mid} ${x2} ${mid} ${x2} ${y2}`}
        strokeWidth={3}
        {...(line < 1
          ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
          : {})}
      />
      <path
        className={stroke}
        d={`M ${x2 - 8} ${y2 + 9} L ${x2} ${y2} L ${x2 + 8} ${y2 + 9}`}
        transform={`rotate(${angle} ${x2} ${y2})`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}
