// alloc・use・function・contents の図の共通の形（幅 415・高さ 252）。左の枠がスタック（x 0・幅 160）、
// 右の枠がヒープ（x 224・幅 191）。スタックの中に、スタックフレームの箱を縦に積む（1 段目は関数の名前、
// 2 段目からは変数を 1 つ 1 段）。ヒープの中に、確保した領域の要素の箱を横に並べる。
// 後から出す箱や段も、場所は最初から空けてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

export const DIAGRAM_W = 415;
export const DIAGRAM_H = 252;

// 図の中の補足の文字（18px）。
const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// 箱が現れるときに、下から上がる距離。
const LIFT = 10;

// スタックフレームの箱の左端と幅。変数の名前の左端と、値の箱の左端と大きさ。
const FRAME_X = 12;
const FRAME_W = 136;
const NAME_X = 24;
const VALUE_X = 96;
const VALUE_SIZE = 40;

// ヒープの要素の箱。
const CELL_X = 236;
const CELL_Y = 106;
const CELL_W = 56;
const CELL_H = 40;
// 箱の下の言葉の中心の高さ。
const CELL_LABEL_Y = 170;

export function Diagram({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${DIAGRAM_W} ${DIAGRAM_H}`}
        width={DIAGRAM_W}
        height={DIAGRAM_H}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// 領域の枠と、左上の名前。
function Region({
  x,
  width,
  name,
  t,
}: {
  x: number;
  width: number;
  name: string;
  t: number;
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
        height={DIAGRAM_H}
        rx={20}
      />
      <text
        className="fill-muted"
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

export function StackRegion({ t = 1 }: { t?: number }) {
  return <Region x={0} width={160} name="スタック" t={t} />;
}

export function HeapRegion({ t = 1 }: { t?: number }) {
  return <Region x={224} width={191} name="ヒープ" t={t} />;
}

// 値の箱の中の文字 1 つ。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。
export type Value = { id: string; text: string; t: number; muted?: boolean };

// スタックフレームの箱。top は上端、vars は空けておく変数の段の数（1 か 2）。
export function FrameBox({
  top,
  vars,
  name,
  t = 1,
  children,
}: {
  top: number;
  vars: 1 | 2;
  name: string;
  t?: number;
  children?: ReactNode;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)} transform={`translate(0 ${(1 - Math.min(1, t)) * LIFT})`}>
      <rect
        className="fill-surface"
        x={FRAME_X}
        y={top}
        width={FRAME_W}
        height={vars === 1 ? 94 : 142}
        rx={12}
      />
      <text className="code" x={NAME_X} y={top + 22} dominantBaseline="central">
        {name}
      </text>
      {children}
    </g>
  );
}

// 変数の値の箱の中心の高さ。row は 0 始まりの段。
export function varCenter(top: number, row: 0 | 1): number {
  return top + 62 + row * 48;
}

// 変数の 1 段。左に名前、右に値の箱。
export function VarRow({
  top,
  row = 0,
  name,
  t = 1,
  values = [],
}: {
  top: number;
  row?: 0 | 1;
  name: string;
  t?: number;
  values?: readonly Value[];
}) {
  if (t <= 0) {
    return null;
  }
  const cy = varCenter(top, row);
  return (
    <g style={fade(t)}>
      <text className="code" x={NAME_X} y={cy} dominantBaseline="central">
        {name}
      </text>
      <rect
        x={VALUE_X}
        y={cy - VALUE_SIZE / 2}
        width={VALUE_SIZE}
        height={VALUE_SIZE}
        rx={8}
      />
      {values.map((value) =>
        value.t > 0 ? (
          <text
            key={value.id}
            className="code"
            x={VALUE_X + VALUE_SIZE / 2}
            y={cy}
            textAnchor="middle"
            dominantBaseline="central"
            style={fade(value.t)}
          >
            {value.text}
          </text>
        ) : null,
      )}
    </g>
  );
}

// ヒープの要素の箱。cells は箱ごとの値。freed は、解放して使えなくなった度合い（破線と灰の文字になる）。
// outline は、全部の箱を囲む主役の輪郭、outlineAt は、1 つの箱（番号は 0 始まり）の主役の輪郭。
export function HeapCells({
  cells,
  t = 1,
  freed = 0,
  outline = 0,
  outlineAt,
}: {
  cells: readonly (readonly Value[])[];
  t?: number;
  freed?: number;
  outline?: number;
  outlineAt?: { index: number; t: number };
}) {
  if (t <= 0) {
    return null;
  }
  const f = Math.min(1, Math.max(0, freed));
  return (
    <g style={fade(t)} transform={`translate(0 ${(1 - Math.min(1, t)) * LIFT})`}>
      {cells.map((values, i) => {
        const x = CELL_X + i * CELL_W;
        return (
          <g key={i}>
            {f < 1 ? (
              <rect
                className="fill-surface"
                x={x}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                style={fade(1 - f)}
              />
            ) : null}
            {f > 0 ? (
              <rect
                className="fill-surface stroke-muted"
                strokeDasharray="8 6"
                x={x}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                style={fade(f)}
              />
            ) : null}
            {values.map((value) =>
              value.t > 0 ? (
                <text
                  key={value.id}
                  className={value.muted === true ? "code fill-muted" : "code"}
                  x={x + CELL_W / 2}
                  y={CELL_Y + CELL_H / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                  style={fade(value.t)}
                >
                  {value.text}
                </text>
              ) : null,
            )}
          </g>
        );
      })}
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          x={CELL_X}
          y={CELL_Y}
          width={CELL_W * cells.length}
          height={CELL_H}
          rx={8}
          strokeWidth={3}
          style={fade(outline)}
        />
      ) : null}
      {outlineAt !== undefined && outlineAt.t > 0 ? (
        <rect
          className="stroke-primary"
          x={CELL_X + outlineAt.index * CELL_W}
          y={CELL_Y}
          width={CELL_W}
          height={CELL_H}
          rx={8}
          strokeWidth={3}
          style={fade(outlineAt.t)}
        />
      ) : null}
    </g>
  );
}

// 要素の箱の下の言葉（「12 バイト」「解放した」）。count は箱の数。
export function CellsLabel({
  count,
  text,
  t,
}: {
  count: number;
  text: string;
  t: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <text
      x={CELL_X + (CELL_W * count) / 2}
      y={CELL_LABEL_Y}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...SMALL, ...fade(t) }}
    >
      {text}
    </text>
  );
}

// ポインタの値の箱の中心（y1）から、ヒープの先頭の要素の箱の左端への矢印。両端は水平に出入りする。
// line は線、head は矢じりの現れ具合。
export function Arrow({
  y1,
  line = 1,
  head = 1,
  t = 1,
}: {
  y1: number;
  line?: number;
  head?: number;
  t?: number;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const x1 = VALUE_X + VALUE_SIZE / 2;
  const x2 = CELL_X - 4;
  const y2 = CELL_Y + CELL_H / 2;
  const mid = (x1 + x2) / 2;
  return (
    <g style={fade(t)}>
      {/* 根元の丸い点。線を太くして塗りつぶして見せる。 */}
      <circle
        cx={x1}
        cy={y1}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        d={`M ${x1} ${y1} C ${mid} ${y1} ${mid} ${y2} ${x2} ${y2}`}
        strokeWidth={3}
        {...(line < 1
          ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
          : {})}
      />
      <path
        d={`M ${x2 - 9} ${y2 - 8} L ${x2} ${y2} L ${x2 - 9} ${y2 + 8}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}
