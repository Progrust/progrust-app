// add・index の図（幅 459・高さ 320）。左に構造体の枠 bag（weights・length・capacity）と、その下に heavy。
// 右にヒープの枠。新しい領域が上の段、元の領域が下の段。
// add の heavy はポインタ（下の段の 2 つ目の箱を指す）、index の heavy は矢印の無い、値の入った箱。
import {
  Arrow,
  BoxText,
  Cells,
  CrossNote,
  Figure,
  headRight,
  headUp,
  Note,
  Region,
  swapText,
  VarBox,
  type ArrowPath,
} from "./Diagram";

const WIDTH = 459;
const CELL_W = 44;
const CELL_X = 204;
const UPPER_Y = 68;
const LOWER_Y = 204;
const BOX_X = 112;
const BOX_W = 44;
const WEIGHTS_Y = 40;
const LENGTH_Y = 88;
const CAPACITY_Y = 136;
const HEAVY_Y = 256;
const UPPER_C = UPPER_Y + 24;
const LOWER_C = LOWER_Y + 24;

// weights の矢印。move は 0 で下の段、1 で上の段の左端を指す。
function weightsArrow(move: number): ArrowPath {
  const y = LOWER_C + (UPPER_C - LOWER_C) * move;
  const sx = BOX_X + BOX_W / 2;
  const sy = WEIGHTS_Y + 20;
  const ex = CELL_X - 3;
  return {
    from: [sx, sy],
    line: `M ${sx} ${sy} L 160 ${sy} C 184 ${sy}, 172 ${y}, ${ex} ${y}`,
    head: headRight(ex, y),
  };
}

// heavy の矢印。箱から右へ出て、下の段の 2 つ目の箱の下の辺に下から入る。
const HEAVY_END_X = CELL_X + CELL_W * 1.5;
const HEAVY_END_Y = LOWER_Y + 51;
const HEAVY_ARROW: ArrowPath = {
  from: [BOX_X + BOX_W / 2, HEAVY_Y + 20],
  line: `M ${BOX_X + BOX_W / 2} ${HEAVY_Y + 20} L ${HEAVY_END_X - 18} ${HEAVY_Y + 20} Q ${HEAVY_END_X} ${HEAVY_Y + 20} ${HEAVY_END_X} ${HEAVY_Y + 2} L ${HEAVY_END_X} ${HEAVY_END_Y}`,
  head: headUp(HEAVY_END_X, HEAVY_END_Y),
};

export type BagFigureProps = {
  label: string;
  // 構造体の枠、ヒープの枠、下の段の 4 つの箱と値、weights の矢印。
  base: number;
  // length と capacity の値（4）の現れ具合。
  fours: number;
  // length が 5、capacity が 8 に変わった度合い。
  length5?: number;
  capacity8?: number;
  // 上の段（新しい領域）の現れ具合と、5 つ目の箱の 327。
  upper?: number;
  added?: number;
  // 下の段が解放された度合い。
  freed?: number;
  // weights の矢印が上の段へ移った割合。
  move?: number;
  // heavy。arrow があるとポインタ、value があると値の入った箱。
  heavy: {
    t: number;
    line?: number;
    head?: number;
    bad?: number;
    value?: string;
  };
  // 上の段の 2 つ目の箱の上の「添字 1」と、主役の輪郭（index）。
  indexLabel?: number;
  outline?: number;
  // 図の下の端の、誤りの言葉。
  error?: number;
};

export function BagFigure({
  label,
  base,
  fours,
  length5 = 0,
  capacity8 = 0,
  upper = 0,
  added = 0,
  freed = 0,
  move = 0,
  heavy,
  indexLabel = 0,
  outline = 0,
  error = 0,
}: BagFigureProps) {
  const isPointer = heavy.value === undefined;
  return (
    <Figure width={WIDTH} label={label}>
      {base > 0 ? (
        <g style={{ opacity: base }}>
          <Region x={188} y={0} width={271} height={320} />
          <Note
            x={443}
            y={22}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <rect x={0} y={24} width={168} height={168} rx={12} />
          <text
            className="code"
            x={84}
            y={10}
            textAnchor="middle"
            dominantBaseline="central"
          >
            bag
          </text>
          <VarBox name="weights" x={BOX_X} y={WEIGHTS_Y} width={BOX_W} />
          <VarBox name="length" x={BOX_X} y={LENGTH_Y} width={BOX_W}>
            <BoxText
              x={BOX_X}
              y={LENGTH_Y}
              width={BOX_W}
              text="4"
              t={fours * swapText(length5)[0]}
            />
            <BoxText
              x={BOX_X}
              y={LENGTH_Y}
              width={BOX_W}
              text="5"
              t={swapText(length5)[1]}
            />
          </VarBox>
          <VarBox name="capacity" x={BOX_X} y={CAPACITY_Y} width={BOX_W}>
            <BoxText
              x={BOX_X}
              y={CAPACITY_Y}
              width={BOX_W}
              text="4"
              t={fours * swapText(capacity8)[0]}
            />
            <BoxText
              x={BOX_X}
              y={CAPACITY_Y}
              width={BOX_W}
              text="8"
              t={swapText(capacity8)[1]}
            />
          </VarBox>
          <Note
            x={CELL_X}
            y={LOWER_Y - 14}
            text="解放された"
            className="fill-muted"
            t={freed}
          />
          <Cells
            x={CELL_X}
            y={LOWER_Y}
            width={CELL_W}
            values={[
              { text: "310", t: 1 },
              { text: "342", t: 1 },
              { text: "298", t: 1 },
              { text: "305", t: 1 },
            ]}
            freed={freed}
          />
          <Arrow arrow={weightsArrow(move)} />
        </g>
      ) : null}
      {upper > 0 ? (
        <g style={{ opacity: upper }}>
          <Cells
            x={CELL_X}
            y={UPPER_Y}
            width={CELL_W}
            values={[
              { text: "310", t: 1 },
              { text: "342", t: 1 },
              { text: "298", t: 1 },
              { text: "305", t: 1 },
              { text: "327", t: added },
            ]}
            outline={outline}
            outlineAt={1}
          />
          <Note
            x={CELL_X + CELL_W * 5 + 17}
            y={UPPER_C}
            text="…"
            anchor="middle"
          />
        </g>
      ) : null}
      <Note
        x={CELL_X + CELL_W * 1.5}
        y={UPPER_Y - 14}
        text="添字 1"
        anchor="middle"
        t={indexLabel}
      />
      <VarBox name="heavy" x={BOX_X} y={HEAVY_Y} width={BOX_W} t={heavy.t}>
        {heavy.value !== undefined ? (
          <BoxText
            x={BOX_X}
            y={HEAVY_Y}
            width={BOX_W}
            text={heavy.value}
            t={1}
          />
        ) : null}
      </VarBox>
      {isPointer && heavy.t > 0 ? (
        <Arrow
          arrow={HEAVY_ARROW}
          line={heavy.line}
          head={heavy.head}
          bad={heavy.bad}
        />
      ) : null}
      <CrossNote x={CELL_X} y={302} text="ダングリングポインタ" t={error} />
    </Figure>
  );
}
