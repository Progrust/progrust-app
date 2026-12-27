// move・stay の図（幅 391・高さ 320）。左にポインタの変数 bag（上）と heavy（下）、右にヒープの枠。
// ヒープの枠の中は、新しい領域が上の段、元の領域が下の段。stay は、上の段を使わない。
// bag の矢印は下の段から上の段へ移り、heavy の矢印は下の段の 2 つ目の箱に残る（2 本は交差しない）。
import {
  Arrow,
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

const WIDTH = 391;
const CELL_W = 46;
const CELL_X = 156;
const UPPER_Y = 68;
const LOWER_Y = 204;
const BOX_X = 68;
const BOX_W = 52;
const BAG_Y = 140;
const HEAVY_Y = 256;
// 上の段と下の段の、矢印が指す高さ（箱の中央）。
const UPPER_C = UPPER_Y + 24;
const LOWER_C = LOWER_Y + 24;

// bag の矢印。move は 0 で下の段、1 で上の段を指す。
function bagArrow(move: number): ArrowPath {
  const y = LOWER_C + (UPPER_C - LOWER_C) * move;
  const sx = BOX_X + BOX_W / 2;
  const sy = BAG_Y + 20;
  const ex = CELL_X - 3;
  return {
    from: [sx, sy],
    line: `M ${sx} ${sy} L 122 ${sy} C 142 ${sy}, 128 ${y}, ${ex} ${y}`,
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

export type PointerFigureProps = {
  label: string;
  // 下の段（元の領域）の 2 つの箱と値、その上の「2 個分」の現れ具合。
  lower: number;
  count: number;
  // 下の段の右に増える 2 つの空の箱と、「4 個分」（stay）。
  extra?: number;
  // 下の段の 2 つ目の箱を囲む主役の輪郭（stay）。
  outline?: number;
  // 下の段が解放された度合い（破線、値が消え、「解放された」）。
  freed?: number;
  // 上の段（新しい領域）と「100 個分」の現れ具合（move）。
  upper?: number;
  bag: { t: number; line: number; head: number; move: number };
  heavy: { t: number; line: number; head: number; bad: number };
  // 図の下の端の、誤りの言葉。
  error: { text: string; t: number };
};

export function PointerFigure({
  label,
  lower,
  count,
  extra = 0,
  outline = 0,
  freed = 0,
  upper = 0,
  bag,
  heavy,
  error,
}: PointerFigureProps) {
  return (
    <Figure width={WIDTH} label={label}>
      <Region x={140} y={0} width={251} height={320} />
      <Note x={375} y={22} text="ヒープ" anchor="end" className="fill-muted" />
      {upper > 0 ? (
        <g style={{ opacity: upper }}>
          <Note x={CELL_X} y={UPPER_Y - 14} text="100 個分" />
          <Cells
            x={CELL_X}
            y={UPPER_Y}
            width={CELL_W}
            values={[
              { text: "310", t: 1 },
              { text: "342", t: 1 },
              null,
              null,
            ]}
          />
          <Note
            x={CELL_X + CELL_W * 4.5}
            y={UPPER_C}
            text="…"
            anchor="middle"
          />
        </g>
      ) : null}
      {lower > 0 ? (
        <g>
          <Note
            x={CELL_X}
            y={LOWER_Y - 14}
            text="2 個分"
            t={count * swapText(freed)[0] * swapText(extra)[0]}
          />
          <Note
            x={CELL_X}
            y={LOWER_Y - 14}
            text="4 個分"
            t={swapText(extra)[1]}
          />
          <Note
            x={CELL_X}
            y={LOWER_Y - 14}
            text="解放された"
            className="fill-muted"
            t={swapText(freed)[1]}
          />
          <Cells
            x={CELL_X}
            y={LOWER_Y}
            width={CELL_W}
            values={[
              { text: "310", t: 1 },
              { text: "342", t: 1 },
              null,
              null,
            ]}
            t={[lower, lower, extra, extra]}
            freed={freed}
            outline={outline}
            outlineAt={1}
          />
        </g>
      ) : null}
      <VarBox name="bag" x={BOX_X} y={BAG_Y} width={BOX_W} t={bag.t} />
      <VarBox name="heavy" x={BOX_X} y={HEAVY_Y} width={BOX_W} t={heavy.t} />
      {bag.t > 0 ? (
        <Arrow arrow={bagArrow(bag.move)} line={bag.line} head={bag.head} />
      ) : null}
      {heavy.t > 0 ? (
        <Arrow
          arrow={HEAVY_ARROW}
          line={heavy.line}
          head={heavy.head}
          bad={heavy.bad}
        />
      ) : null}
      <CrossNote x={CELL_X} y={302} text={error.text} t={error.t} />
    </Figure>
  );
}
