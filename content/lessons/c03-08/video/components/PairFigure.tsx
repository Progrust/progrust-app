// pair の図（幅 371・高さ 266）。
//
// 左に main の枠と tank の箱。右のヒープの枠の中の、上に構造体の枠「Tank」（count と temps）、下に int の箱 3 つ。
// 領域が 2 つなので、所有の印も 2 つ（main の tank と、構造体の temps）。
import { fade } from "./Stage";
import { ArrowShape, arrowHead, CrossNote, straight, Tag } from "./Shapes";
import type { ArrowPath } from "./Shapes";

const WIDTH = 371;
const HEIGHT = 266;

const HEAP_X = 148;

// main の枠と tank の箱。
const TANK_BOX = { x: 60, y: 62, width: 52, height: 36 };
// 構造体の枠と、中の 2 つの箱。
const STRUCT = { x: 188, y: 34, width: 130, height: 112 };
const COUNT_BOX = { x: 260, y: 40, width: 52, height: 36 };
const TEMPS_BOX = { x: 260, y: 104, width: 52, height: 36 };
// int の箱。
const CELL_X = 200;
const CELL_Y = 186;
const CELL_W = 48;
const CELL_H = 36;

// tank の箱の右の辺から、構造体の枠の左の辺へ。
const TANK_ARROW: ArrowPath = straight(
  TANK_BOX.x + TANK_BOX.width,
  80,
  STRUCT.x - 2,
  80,
);

// temps の箱の下の辺から下へ出て左へ曲がり、1 つ目の int の箱の真上で下へ曲がって、上の辺に入る。
const TEMPS_ARROW: ArrowPath = {
  line: "M 286 140 L 286 150 Q 286 160 276 160 L 234 160 Q 224 160 224 170 L 224 183",
  head: arrowHead(224, 183, 90),
};

export type PairFigureProps = {
  label: string;
  // main の枠、ヒープの枠、構造体の枠の現れ具合。
  main: number;
  heap: number;
  struct: number;
  // int の箱 3 つと、値（箱ごとに 2 つ重ねると、入れ替えられる）。
  cells: {
    t: number;
    values: readonly (readonly { text: string; t: number }[])[];
  };
  tankArrow: { line: number; head: number };
  tempsArrow: { line: number; head: number };
  // 所有の印。
  tankOwner: number;
  tempsOwner: number;
  // 「もしも、構造体だけを解放したら」の絵になった度合い（構造体の枠と中の箱と 2 本の矢印が破線・灰）。
  whatIf?: number;
  // 「× 残る」の現れ具合。
  left?: number;
  // 水温の並びを解放した度合い（int の箱が破線になり、値と 2 本目の矢印が消える）。
  freedTemps?: number;
  // 構造体を解放した度合い（枠と中の箱が破線になり、中の値と 1 本目の矢印が消える）。
  freedTank?: number;
};

type Rect = { x: number; y: number; width: number; height: number };

// 実線の箱と、破線・灰の箱を重ね合わせる。
function Box({
  rect,
  rx,
  dashed,
}: {
  rect: Rect;
  rx: number;
  dashed: number;
}) {
  return (
    <g>
      <rect className="fill-surface" stroke="none" {...rect} rx={rx} />
      {dashed < 1 ? (
        <rect {...rect} rx={rx} style={fade(1 - dashed)} />
      ) : null}
      {dashed > 0 ? (
        <rect
          className="stroke-muted"
          strokeDasharray="8 6"
          {...rect}
          rx={rx}
          style={fade(dashed)}
        />
      ) : null}
    </g>
  );
}

function Arrow({
  arrow,
  state,
  dashed,
  t,
}: {
  arrow: ArrowPath;
  state: { line: number; head: number };
  dashed: number;
  t: number;
}) {
  if (state.line <= 0 || t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      {dashed < 1 ? (
        <g style={fade(1 - dashed)}>
          <ArrowShape arrow={arrow} line={state.line} head={state.head} />
        </g>
      ) : null}
      {dashed > 0 ? (
        <g style={fade(dashed)}>
          <ArrowShape arrow={arrow} dashed className="stroke-muted" />
        </g>
      ) : null}
    </g>
  );
}

function CodeText({
  x,
  y,
  text,
  anchor = "middle",
  t = 1,
}: {
  x: number;
  y: number;
  text: string;
  anchor?: "start" | "middle" | "end";
  t?: number;
}) {
  return t > 0 ? (
    <text
      className="code"
      x={x}
      y={y}
      textAnchor={anchor}
      dominantBaseline="central"
      style={fade(t)}
    >
      {text}
    </text>
  ) : null;
}

export function PairFigure({
  label,
  main,
  heap,
  struct,
  cells,
  tankArrow,
  tempsArrow,
  tankOwner,
  tempsOwner,
  whatIf = 0,
  left = 0,
  freedTemps = 0,
  freedTank = 0,
}: PairFigureProps) {
  const structDashed = Math.max(whatIf, freedTank);
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        width={WIDTH}
        height={HEIGHT}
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
              height={HEIGHT}
              rx={20}
            />
            <text
              className="fill-muted"
              x={WIDTH - 14}
              y={20}
              textAnchor="end"
              dominantBaseline="central"
              style={{ fontSize: 18, fontWeight: 500 }}
            >
              ヒープ
            </text>
          </g>
        ) : null}
        {main > 0 ? (
          <g style={fade(main)}>
            <CodeText x={4} y={20} text="main" anchor="start" />
            <rect x={1} y={34} width={117} height={70} rx={12} />
            <CodeText x={54} y={80} text="tank" anchor="end" />
            <rect className="fill-surface" {...TANK_BOX} rx={8} />
          </g>
        ) : null}
        {struct > 0 ? (
          <g style={fade(struct)}>
            <CodeText x={STRUCT.x + 4} y={20} text="Tank" anchor="start" />
            <Box rect={STRUCT} rx={12} dashed={structDashed} />
            <CodeText x={254} y={58} text="count" anchor="end" />
            <Box rect={COUNT_BOX} rx={8} dashed={structDashed} />
            <CodeText x={286} y={58} text="3" t={1 - structDashed} />
            <CodeText x={254} y={122} text="temps" anchor="end" />
            <Box rect={TEMPS_BOX} rx={8} dashed={structDashed} />
          </g>
        ) : null}
        {tankOwner > 0 ? (
          <rect
            className="fill-primary"
            stroke="none"
            {...TANK_BOX}
            rx={8}
            style={fade(tankOwner)}
          />
        ) : null}
        <Tag
          right={TANK_BOX.x + TANK_BOX.width}
          top={TANK_BOX.y}
          text="所有"
          className="fill-primary"
          t={tankOwner}
        />
        {tempsOwner > 0 ? (
          <rect
            className="fill-primary"
            stroke="none"
            {...TEMPS_BOX}
            rx={8}
            style={fade(tempsOwner)}
          />
        ) : null}
        <Tag
          right={TEMPS_BOX.x + TEMPS_BOX.width}
          top={TEMPS_BOX.y}
          text="所有"
          className="fill-primary"
          t={tempsOwner}
        />
        {cells.t > 0 ? (
          <g style={fade(cells.t)}>
            {cells.values.map((values, i) => {
              const x = CELL_X + i * CELL_W;
              return (
                <g key={i}>
                  <Box
                    rect={{ x, y: CELL_Y, width: CELL_W, height: CELL_H }}
                    rx={8}
                    dashed={freedTemps}
                  />
                  {values.map((v) => (
                    <CodeText
                      key={v.text}
                      x={x + CELL_W / 2}
                      y={CELL_Y + CELL_H / 2}
                      text={v.text}
                      t={v.t * (1 - freedTemps)}
                    />
                  ))}
                </g>
              );
            })}
          </g>
        ) : null}
        <Arrow
          arrow={TANK_ARROW}
          state={tankArrow}
          dashed={whatIf}
          t={1 - freedTank}
        />
        <Arrow
          arrow={TEMPS_ARROW}
          state={tempsArrow}
          dashed={whatIf}
          t={1 - freedTemps}
        />
        <CrossNote x={CELL_X} y={242} text="残る" t={left} />
      </svg>
    </figure>
  );
}
