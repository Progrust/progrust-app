// heap の図（幅 415・高さ 232）。ヒープの領域の枠の中に、横に並んだ 3 つの箱（11 番・12 番・13 番の席）と、
// その左右の「…」を描く。箱の下は、「値を入れていない」の注記のために空けておく。
import { fade } from "./Stage";

export const DIAGRAM_W = 415;
export const DIAGRAM_H = 232;

const CELL_W = 72;
const CELL_H = 56;
const CELL_GAP = 12;
const CELL_X = (DIAGRAM_W - (CELL_W * 3 + CELL_GAP * 2)) / 2;
const CELL_Y = 92;
const NOTE_Y = 188;

const cellX = (i: number) => CELL_X + i * (CELL_W + CELL_GAP);

// 箱の中の文字。同じ位置で入れ替える値は、重ねて、現れ具合で切り替える。
function CellText({ i, text, t }: { i: number; text: string; t: number }) {
  return t > 0 ? (
    <text
      className="code"
      x={cellX(i) + CELL_W / 2}
      y={CELL_Y + CELL_H / 2}
      textAnchor="middle"
      dominantBaseline="central"
      style={fade(t)}
    >
      {text}
    </text>
  ) : null;
}

// one は、12 番の箱が 1 になった度合い（「?」と入れ替わる）。wrong は、11 番と 13 番の赤の輪郭と注記の現れ具合。
// filled は、11 番と 13 番の「?」が「≠ 0」に変わった度合い。oneOut は、12 番の「?」が消える度合い。
export function SeatsDiagram({
  one,
  oneOut,
  wrong,
  filled,
  filledOut,
}: {
  one: number;
  oneOut: number;
  wrong: number;
  filled: number;
  filledOut: number;
}) {
  const noteX = DIAGRAM_W / 2;
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${DIAGRAM_W} ${DIAGRAM_H}`}
        width={DIAGRAM_W}
        height={DIAGRAM_H}
        role="img"
        aria-label="40 席分の領域のうち、12 番の席だけに 1 が入り、ほかの席の値は決まっていない"
      >
        <rect
          className="fill-muted"
          stroke="none"
          x={0}
          y={0}
          width={DIAGRAM_W}
          height={DIAGRAM_H}
          rx={20}
        />
        <text
          className="fill-muted"
          x={28}
          y={30}
          dominantBaseline="central"
          style={{ fontSize: 18, fontWeight: 500 }}
        >
          ヒープ
        </text>
        {["11 番", "12 番", "13 番"].map((label, i) => (
          <text
            key={label}
            x={cellX(i) + CELL_W / 2}
            y={CELL_Y - 22}
            textAnchor="middle"
            dominantBaseline="central"
          >
            {label}
          </text>
        ))}
        {[cellX(0) - 30, cellX(2) + CELL_W + 30].map((x) => (
          <text
            key={x}
            x={x}
            y={CELL_Y + CELL_H / 2}
            textAnchor="middle"
            dominantBaseline="central"
          >
            …
          </text>
        ))}
        {[0, 1, 2].map((i) => (
          <rect
            key={i}
            className="fill-surface"
            x={cellX(i)}
            y={CELL_Y}
            width={CELL_W}
            height={CELL_H}
            rx={8}
          />
        ))}
        {[0, 2].map((i) => (
          <g key={i}>
            <CellText i={i} text="?" t={1 - filledOut} />
            <CellText i={i} text="≠ 0" t={filled} />
          </g>
        ))}
        <CellText i={1} text="?" t={1 - oneOut} />
        <CellText i={1} text="1" t={one} />
        {one > 0 ? (
          <rect
            className="stroke-primary"
            x={cellX(1)}
            y={CELL_Y}
            width={CELL_W}
            height={CELL_H}
            rx={8}
            strokeWidth={3}
            fill="none"
            style={fade(one)}
          />
        ) : null}
        {wrong > 0 ? (
          <g style={fade(wrong)}>
            {[0, 2].map((i) => (
              <rect
                key={i}
                className="stroke-ng"
                x={cellX(i)}
                y={CELL_Y}
                width={CELL_W}
                height={CELL_H}
                rx={8}
                strokeWidth={3}
                fill="none"
              />
            ))}
            <path
              className="stroke-ng"
              d={`M ${noteX - 100} ${NOTE_Y - 7} l 14 14 M ${noteX - 86} ${NOTE_Y - 7} l -14 14`}
              strokeWidth={3}
              fill="none"
            />
            <text
              className="fill-ng"
              x={noteX - 76}
              y={NOTE_Y}
              dominantBaseline="central"
            >
              値を入れていない
            </text>
          </g>
        ) : null}
      </svg>
    </figure>
  );
}
