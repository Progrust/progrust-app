// return・take・broken の図（幅 371。高さは return が 272、take・broken が 250）。
//
// 左に角の丸い枠を上下に 2 つ（関数か構造体の名前と、変数の名前と箱の段）。右にヒープの灰色の枠があり、
// int の箱が 3 つ並ぶ。領域を所有しているポインタの箱は主役の色で塗り、真上に「所有」の札を付ける。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import { fade } from "./Stage";
import { ArrowShape, arrowHead, CrossNote, straight, Tag } from "./Shapes";
import type { ArrowPath } from "./Shapes";

const WIDTH = 371;

// 左の枠と、変数の箱。
const FRAME_X = 1;
const FRAME_W = 153;
const NAME_RIGHT = 90;
const BOX_X = 96;
const BOX_W = 52;
const BOX_H = 36;
const BOX_RIGHT = BOX_X + BOX_W;

// ヒープの枠と、int の箱。
const HEAP_X = 182;
const CELL_X = 210;
const CELL_W = 48;
const CELL_Y = 132;
const CELL_H = 36;

// 段の箱の上端。return と take・broken で、枠の高さと段が違う。
export const RETURN_LAYOUT = {
  height: 272,
  upper: { y: 28, h: 70 },
  lower: { y: 138, h: 134 },
  upperTemps: 56,
  lowerTemps: 166,
  highest: 230,
} as const;

export const TANK_LAYOUT = {
  height: 250,
  upper: { y: 28, h: 112 },
  lower: { y: 180, h: 70 },
  count: 34,
  upperTemps: 98,
  lowerTemps: 208,
} as const;

// 箱の段の中央の高さ。
const mid = (top: number) => top + BOX_H / 2;

// 変数の箱の右の辺から、1 つ目の int の箱の左の辺へのまっすぐな矢印。
export function upperArrow(boxTop: number): ArrowPath {
  return straight(BOX_RIGHT, mid(boxTop), CELL_X - 2, 142);
}

export function lowerArrow(boxTop: number): ArrowPath {
  return straight(BOX_RIGHT, mid(boxTop), CELL_X - 2, 158);
}

// highest から: 右へ進み、2 つ目の箱の真下で上へ曲がって、下の辺に入る。
export function highestArrow(boxTop: number): ArrowPath {
  const y = mid(boxTop);
  const x = CELL_X + CELL_W + CELL_W / 2;
  const end = CELL_Y + CELL_H + 3;
  return {
    line: `M ${BOX_RIGHT} ${y} L ${x - 16} ${y} Q ${x} ${y} ${x} ${y - 16} L ${x} ${end}`,
    head: arrowHead(x, end, -90),
  };
}

export type RowState = {
  name: string;
  // 箱の上端。
  top: number;
  // 箱の中の値（入れ替えるときは 2 つ重ねる）。
  values?: readonly { text: string; t: number }[];
};

export type FrameState = {
  name: string;
  // 枠（名前・段を含む）の現れ具合。
  t: number;
  rows: readonly RowState[];
};

export type ArrowState = {
  path: ArrowPath;
  line: number;
  head: number;
  // 無効（赤）になった度合い。重ね合わせで替える。
  bad?: number;
  // 矢印全体の不透明度（消すときに下げる）。
  t?: number;
};

export type FlowFigureProps = {
  label: string;
  layout: typeof RETURN_LAYOUT | typeof TANK_LAYOUT;
  upper: FrameState;
  lower: FrameState;
  // ヒープの灰色の枠の現れ具合。
  heap: number;
  // int の箱 3 つ。t は箱の現れ具合、values は値ごとの現れ具合、freed は解放された（破線になった）度合い。
  cells: {
    t: number;
    values: readonly { text: string; t: number }[];
    freed?: number;
  };
  arrows: readonly ArrowState[];
  // 所有の印（主役の色の塗りと「所有」の札）。top は印の付く箱の上端（移るあいだは途中の値）。
  owner: { top: number; t: number };
  // 「借りている」の札。
  borrowed?: readonly { top: number; t: number }[];
  // 「× 二重解放」の現れ具合。
  doubleFree?: number;
};

function Frame({
  box,
  frame,
}: {
  box: { y: number; h: number };
  frame: FrameState;
}) {
  if (frame.t <= 0) {
    return null;
  }
  return (
    <g style={fade(frame.t)}>
      <text className="code" x={4} y={box.y - 14} dominantBaseline="central">
        {frame.name}
      </text>
      <rect x={FRAME_X} y={box.y} width={FRAME_W} height={box.h} rx={12} />
      {frame.rows.map((row) => (
        <g key={row.name}>
          <text
            className="code"
            x={NAME_RIGHT}
            y={mid(row.top)}
            textAnchor="end"
            dominantBaseline="central"
          >
            {row.name}
          </text>
          <rect
            className="fill-surface"
            x={BOX_X}
            y={row.top}
            width={BOX_W}
            height={BOX_H}
            rx={8}
          />
          {row.values?.map((v) =>
            v.t > 0 ? (
              <text
                key={v.text}
                className="code"
                x={BOX_X + BOX_W / 2}
                y={mid(row.top)}
                textAnchor="middle"
                dominantBaseline="central"
                style={{
                  ...(v.text === "NULL" ? { fontSize: 18 } : {}),
                  ...fade(v.t),
                }}
              >
                {v.text}
              </text>
            ) : null,
          )}
        </g>
      ))}
    </g>
  );
}

function Cells({ cells }: { cells: FlowFigureProps["cells"] }) {
  const { t, values, freed = 0 } = cells;
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      {values.map((value, i) => {
        const x = CELL_X + i * CELL_W;
        const rect = { x, y: CELL_Y, width: CELL_W, height: CELL_H, rx: 8 };
        return (
          <g key={i}>
            <rect className="fill-surface" stroke="none" {...rect} />
            {freed < 1 ? <rect {...rect} style={fade(1 - freed)} /> : null}
            {freed > 0 ? (
              <rect
                className="stroke-muted"
                strokeDasharray="8 6"
                {...rect}
                style={fade(freed)}
              />
            ) : null}
            {value.t * (1 - freed) > 0 ? (
              <text
                className="code"
                x={x + CELL_W / 2}
                y={CELL_Y + CELL_H / 2}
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
    </g>
  );
}

function Arrow({ arrow }: { arrow: ArrowState }) {
  const { path, line, head, bad = 0, t = 1 } = arrow;
  if (line <= 0 || t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      {bad < 1 ? <ArrowShape arrow={path} line={line} head={head} /> : null}
      {bad > 0 ? (
        <g style={fade(bad)}>
          <ArrowShape
            arrow={path}
            line={line}
            head={head}
            className="stroke-ng"
          />
        </g>
      ) : null}
    </g>
  );
}

export function FlowFigure({
  label,
  layout,
  upper,
  lower,
  heap,
  cells,
  arrows,
  owner,
  borrowed = [],
  doubleFree = 0,
}: FlowFigureProps) {
  const { height } = layout;
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${WIDTH} ${height}`}
        width={WIDTH}
        height={height}
        role="img"
        aria-label={label}
      >
        {heap > 0 ? (
          <g style={fade(heap)}>
            <rect
              className="fill-muted"
              stroke="none"
              x={HEAP_X}
              y={0}
              width={WIDTH - HEAP_X}
              height={height}
              rx={20}
            />
            <text
              className="fill-muted"
              x={WIDTH - 14}
              y={22}
              textAnchor="end"
              dominantBaseline="central"
              style={{ fontSize: 18, fontWeight: 500 }}
            >
              ヒープ
            </text>
          </g>
        ) : null}
        <Frame box={layout.upper} frame={upper} />
        <Frame box={layout.lower} frame={lower} />
        {owner.t > 0 ? (
          <rect
            className="fill-primary"
            stroke="none"
            x={BOX_X}
            y={owner.top}
            width={BOX_W}
            height={BOX_H}
            rx={8}
            style={fade(owner.t)}
          />
        ) : null}
        <Tag
          right={BOX_RIGHT}
          top={owner.top}
          text="所有"
          className="fill-primary"
          t={owner.t}
        />
        {borrowed.map((b) => (
          <Tag
            key={b.top}
            right={BOX_RIGHT}
            top={b.top}
            text="借りている"
            className="fill-muted"
            t={b.t}
          />
        ))}
        <Cells cells={cells} />
        {arrows.map((arrow, i) => (
          <Arrow key={i} arrow={arrow} />
        ))}
        <CrossNote x={CELL_X} y={192} text="二重解放" t={doubleFree} />
      </svg>
    </figure>
  );
}
