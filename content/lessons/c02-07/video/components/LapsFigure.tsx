// record・add・grow の図（同じ配置）。左に構造体 Laps の箱（times・length・capacity の行）、右にヒープの枠
// （上の段が元の領域、下の段が広げた後の領域）。times の矢印は、上の段の先頭か、下の段の先頭を指す。
// 出すものの現れ具合は、すべて props（0〜1）で受け取る。
import {
  Arrow,
  Box,
  Cells,
  Dot,
  Figure,
  Name,
  Note,
  Region,
  ValueBox,
  type Value,
} from "./Figure";
import { fade } from "./Stage";

// 構造体の箱と、行の位置。
const STRUCT = { x: 0, y: 34, width: 190, height: 214 };
const NAME_X = 14;
const VALUE_X = 122;
const VALUE_W = 56;
const TIMES_Y = 70;
const LENGTH_Y = 130;
const CAPACITY_Y = 196;
const DOT_X = VALUE_X + VALUE_W / 2;
// ヒープの枠と、要素の箱。
const HEAP_X = 214;
const HEAP_W = 201;
export const CELL_W = 44;
export const CELL_X = 227;
const UPPER_Y = TIMES_Y;
const LOWER_Y = 190;

export type LapsFigureProps = {
  label: string;
  // 構造体の箱（「Laps」）。
  struct: number;
  // times の行（名前と値の箱と点）と、矢印の線・矢じり。
  times: number;
  line: number;
  head: number;
  // ヒープの枠と上の段の箱。
  heap: number;
  upper: readonly (readonly Value[])[];
  // length と capacity の行と値。outline は値の箱の主役の輪郭。
  length: number;
  lengthValues: readonly Value[];
  capacity: number;
  capacityValues: readonly Value[];
  outline?: number;
  // 行の名前の下の「長さ」「容量」。
  lengthNote?: number;
  capacityNote?: number;
  // 4 つ目の箱の下の「空き」。
  emptyNote?: number;
  // 上の段の先頭の 2 つの箱の下の、添字の 0 と 1。
  indexes?: number;
  // 下の段の箱、上の段が解放された度合い、矢印が下の段へ移った度合い。
  lower?: number;
  lowerCells?: readonly (readonly Value[])[];
  freed?: number;
  moved?: number;
};

export default function LapsFigure({
  label,
  struct,
  times,
  line,
  head,
  heap,
  upper,
  length,
  lengthValues,
  capacity,
  capacityValues,
  outline = 0,
  lengthNote = 0,
  capacityNote = 0,
  emptyNote = 0,
  indexes = 0,
  lower = 0,
  lowerCells = [],
  freed = 0,
  moved = 0,
}: LapsFigureProps) {
  // 矢印の先の高さ。moved が 0 のときは水平の線、1 のときは下の段の先頭へ曲がる。
  const endY = UPPER_Y + (LOWER_Y - UPPER_Y) * moved;
  const endX = CELL_X - 4;
  const d = `M ${DOT_X} ${TIMES_Y} C ${DOT_X + 62} ${TIMES_Y} ${endX - 40} ${endY} ${endX} ${endY}`;
  return (
    <Figure label={label}>
      <g style={fade(heap)}>
        <Region x={HEAP_X} width={HEAP_W} name="ヒープ" />
        <Cells
          x={CELL_X}
          cy={UPPER_Y}
          width={CELL_W}
          cells={upper}
          freed={freed}
        />
        <Note x={CELL_X + CELL_W} y={UPPER_Y + 38} t={freed}>
          解放された
        </Note>
        <Note x={CELL_X + CELL_W * 3.5} y={UPPER_Y + 38} t={emptyNote}>
          空き
        </Note>
        <Note x={CELL_X + CELL_W * 0.5} y={UPPER_Y + 38} t={indexes}>
          0
        </Note>
        <Note x={CELL_X + CELL_W * 1.5} y={UPPER_Y + 38} t={indexes}>
          1
        </Note>
      </g>
      <g style={fade(lower)}>
        <Cells x={CELL_X} cy={LOWER_Y} width={CELL_W} cells={lowerCells} />
      </g>
      <g style={fade(struct)}>
        <Name x={NAME_X} y={16}>
          Laps
        </Name>
        <Box {...STRUCT} />
      </g>
      <g style={fade(times)}>
        <Name x={NAME_X} y={TIMES_Y}>
          times
        </Name>
        <ValueBox x={VALUE_X} cy={TIMES_Y} width={VALUE_W} />
        <Dot cx={DOT_X} cy={TIMES_Y} />
      </g>
      <g style={fade(length)}>
        <Name x={NAME_X} y={LENGTH_Y}>
          length
        </Name>
        <ValueBox
          x={VALUE_X}
          cy={LENGTH_Y}
          width={VALUE_W}
          values={lengthValues}
          outline={outline}
        />
        <Note x={NAME_X + 18} y={LENGTH_Y + 26} t={lengthNote}>
          長さ
        </Note>
      </g>
      <g style={fade(capacity)}>
        <Name x={NAME_X} y={CAPACITY_Y}>
          capacity
        </Name>
        <ValueBox
          x={VALUE_X}
          cy={CAPACITY_Y}
          width={VALUE_W}
          values={capacityValues}
          outline={outline}
        />
        <Note x={NAME_X + 18} y={CAPACITY_Y + 28} t={capacityNote}>
          容量
        </Note>
      </g>
      <Arrow d={d} x={endX} y={endY} line={line} head={head} />
    </Figure>
  );
}
