// share・after・twice・deep・use の図（幅 347・高さ 320）。5 つのシーンで、同じ位置に同じ形で描く。
//
// 左に構造体の角の丸い枠を上下に 2 つ（それぞれに count と hours の段）。右にヒープの灰色の枠があり、
// 上の並び（weekday の hours と同じ高さ）と下の並び（holiday の hours と同じ高さ）を置く。1 つの箱が int 1 つ。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import { fade } from "./Stage";

const WIDTH = 347;
const HEIGHT = 320;

const FRAME_W = 132;
const FRAME_H = 96;
const UPPER_FRAME_Y = 34;
const LOWER_FRAME_Y = 194;
// 段の箱（左上の x と、大きさ）。NULL が入る幅にする。
const BOX_X = 74;
const BOX_W = 52;
const BOX_H = 40;
const ROW_1 = 6;
const ROW_2 = 50;

const HEAP_X = 162;
const CELL_X = 182;
const CELL = 48;
const UPPER_CELL_Y = UPPER_FRAME_Y + ROW_2 - 4;
const LOWER_CELL_Y = LOWER_FRAME_Y + ROW_2 - 4;

const RX = 8;

const UPPER_HOURS_Y = UPPER_FRAME_Y + ROW_2 + BOX_H / 2;
const LOWER_HOURS_Y = LOWER_FRAME_Y + ROW_2 + BOX_H / 2;
const ARROW_X = BOX_X + BOX_W / 2;

type ArrowPath = {
  from: readonly [number, number];
  line: string;
  head: string;
};

// 右を向いて (x, y) で終わる矢じり。
function headRight(x: number, y: number): string {
  return `M ${x - 9} ${y - 8} L ${x} ${y} L ${x - 9} ${y + 8}`;
}

// 上を向いて (x, y) で終わる矢じり。
function headUp(x: number, y: number): string {
  return `M ${x - 8} ${y + 9} L ${x} ${y} L ${x + 8} ${y + 9}`;
}

// 同じ高さの並びの左端へ、まっすぐ向かう矢印。
function straight(y: number): ArrowPath {
  const end = CELL_X - 3;
  return {
    from: [ARROW_X, y],
    line: `M ${ARROW_X} ${y} L ${end} ${y}`,
    head: headRight(end, y),
  };
}

const UPPER_ARROW = straight(UPPER_HOURS_Y);
const DEEP_ARROW = straight(LOWER_HOURS_Y);

// 浅いコピー: holiday の hours から右へ出て、上へ曲がり、上の並びの 1 つ目の箱の下の辺に入る。
const SHARE_X = CELL_X + CELL / 2;
const SHARE_END_Y = UPPER_CELL_Y + CELL + 3;
const SHARE_ARROW: ArrowPath = {
  from: [ARROW_X, LOWER_HOURS_Y],
  line: `M ${ARROW_X} ${LOWER_HOURS_Y} L ${SHARE_X - 16} ${LOWER_HOURS_Y} Q ${SHARE_X} ${LOWER_HOURS_Y} ${SHARE_X} ${LOWER_HOURS_Y - 16} L ${SHARE_X} ${SHARE_END_Y}`,
  head: headUp(SHARE_X, SHARE_END_Y),
};

// 矢印の描き方。line と head は線と矢じりを引いた割合。bad は無効（赤）になった度合い、
// dim は使い終わった（灰）度合いで、どちらも重ね合わせで替える。t は矢印全体の不透明度（消すときに下げる）。
export type ArrowState = {
  line: number;
  head: number;
  bad?: number;
  dim?: number;
  t?: number;
};

function ArrowShape({
  arrow,
  line,
  head,
  className,
}: {
  arrow: ArrowPath;
  line: number;
  head: number;
  className?: string;
}) {
  return (
    <g>
      {/* 根元の丸い点。線の色で、線を太くして塗りつぶして見せる。 */}
      <circle
        className={className}
        cx={arrow.from[0]}
        cy={arrow.from[1]}
        r={2.5}
        strokeWidth={5}
        style={fade(line * 4)}
      />
      <path
        className={className}
        d={arrow.line}
        fill="none"
        strokeWidth={3}
        {...(line < 1
          ? {
              pathLength: 1,
              strokeDasharray: "1 1",
              strokeDashoffset: 1 - line,
            }
          : {})}
      />
      <path
        className={className}
        d={arrow.head}
        fill="none"
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

function Arrow({ arrow, state }: { arrow: ArrowPath; state: ArrowState }) {
  const { line, head, bad = 0, dim = 0, t = 1 } = state;
  if (line <= 0 || t <= 0) {
    return null;
  }
  const over = Math.max(bad, dim);
  return (
    <g style={fade(t)}>
      {over < 1 ? (
        <ArrowShape arrow={arrow} line={line} head={head} />
      ) : null}
      {over > 0 ? (
        <g style={fade(over)}>
          <ArrowShape
            arrow={arrow}
            line={line}
            head={head}
            className={bad > 0 ? "stroke-ng" : "stroke-muted"}
          />
        </g>
      ) : null}
    </g>
  );
}

// 箱の中の値の文字（中央）。
function CenterText({
  x,
  y,
  text,
  t,
  size,
}: {
  x: number;
  y: number;
  text: string;
  t: number;
  size?: number;
}) {
  return t > 0 ? (
    <text
      className="code"
      x={x}
      y={y}
      textAnchor="middle"
      dominantBaseline="central"
      style={{ ...(size === undefined ? {} : { fontSize: size }), ...fade(t) }}
    >
      {text}
    </text>
  ) : null;
}

// 構造体の枠の名前。code は等幅で書くか。
export type FrameName = { text: string; code: boolean; t: number };

export type FrameState = {
  // 枠の現れ具合。
  t: number;
  // 枠の上の名前。2 つ重ねると、入れ替えられる。
  names: readonly FrameName[];
  // count の箱の 3、hours の箱の「NULL」の現れ具合。
  count: number;
  nullText?: number;
};

function Frame({ y, frame }: { y: number; frame: FrameState }) {
  if (frame.t <= 0) {
    return null;
  }
  const rows = [
    { name: "count", y: y + ROW_1 },
    { name: "hours", y: y + ROW_2 },
  ];
  return (
    <g style={fade(frame.t)}>
      {frame.names.map((n) =>
        n.t > 0 ? (
          <text
            key={n.text}
            className={n.code ? "code" : undefined}
            x={4}
            y={y - 14}
            dominantBaseline="central"
            style={fade(n.t)}
          >
            {n.text}
          </text>
        ) : null,
      )}
      <rect x={0} y={y} width={FRAME_W} height={FRAME_H} rx={12} />
      {rows.map((row) => (
        <g key={row.name}>
          <text
            className="code"
            x={BOX_X - 6}
            y={row.y + BOX_H / 2}
            textAnchor="end"
            dominantBaseline="central"
          >
            {row.name}
          </text>
          <rect
            className="fill-surface"
            x={BOX_X}
            y={row.y}
            width={BOX_W}
            height={BOX_H}
            rx={RX}
          />
        </g>
      ))}
      <CenterText
        x={ARROW_X}
        y={y + ROW_1 + BOX_H / 2}
        text="3"
        t={frame.count}
      />
      <CenterText
        x={ARROW_X}
        y={y + ROW_2 + BOX_H / 2}
        text="NULL"
        size={18}
        t={frame.nullText ?? 0}
      />
    </g>
  );
}

export type CellsState = {
  // 箱 3 つの並びの現れ具合。
  t: number;
  // 箱ごとの値。同じ箱に 2 つ重ねると、入れ替えられる。
  values: readonly (readonly { text: string; t: number }[])[];
  // 解放された領域（破線）になった度合い。値は同じ割合で消える。
  freed?: number;
  // 並びを囲む主役の輪郭の現れ具合。
  outline?: number;
};

function Cells({ y, cells }: { y: number; cells: CellsState }) {
  const { t, values, freed = 0, outline = 0 } = cells;
  if (t <= 0) {
    return null;
  }
  return (
    <g style={fade(t)}>
      {values.map((cell, i) => {
        const left = CELL_X + i * CELL;
        return (
          <g key={i}>
            <rect
              className="fill-surface"
              stroke="none"
              x={left}
              y={y}
              width={CELL}
              height={CELL}
              rx={RX}
            />
            {freed < 1 ? (
              <rect
                x={left}
                y={y}
                width={CELL}
                height={CELL}
                rx={RX}
                style={fade(1 - freed)}
              />
            ) : null}
            {freed > 0 ? (
              <rect
                className="stroke-muted"
                strokeDasharray="8 6"
                x={left}
                y={y}
                width={CELL}
                height={CELL}
                rx={RX}
                style={fade(freed)}
              />
            ) : null}
            {cell.map((value) => (
              <CenterText
                key={value.text}
                x={left + CELL / 2}
                y={y + CELL / 2}
                text={value.text}
                t={value.t * (1 - freed)}
              />
            ))}
          </g>
        );
      })}
      {outline > 0 ? (
        <rect
          className="stroke-primary"
          fill="none"
          x={CELL_X - 6}
          y={y - 6}
          width={CELL * values.length + 12}
          height={CELL + 12}
          rx={12}
          strokeWidth={4}
          style={fade(outline)}
        />
      ) : null}
    </g>
  );
}

// 誤りの言葉。ヒープの枠の中の下の段（浅いコピーでは空いている）の、holiday の矢印より右に置く。
// 幅に入らない言葉は、行に分ける。文字の前に × を描き、色だけで伝えない。
const NOTE_X = 212;
const NOTE_LINE = 24;

function CrossNote({ lines, t }: { lines: readonly string[]; t: number }) {
  // 行の全体を、下の段の高さの中央にそろえる。
  const top =
    LOWER_CELL_Y + CELL / 2 - ((lines.length - 1) * NOTE_LINE) / 2;
  return t > 0 ? (
    <g style={fade(t)}>
      <path
        className="stroke-ng"
        d={`M ${NOTE_X} ${top - 7} l 14 14 M ${NOTE_X + 14} ${top - 7} l -14 14`}
        strokeWidth={3}
      />
      {lines.map((line, i) => (
        <text
          key={line}
          className="fill-ng"
          x={NOTE_X + 22}
          y={top + i * NOTE_LINE}
          dominantBaseline="central"
          style={{ fontSize: 18 }}
        >
          {line}
        </text>
      ))}
    </g>
  ) : null;
}

export type TablesFigureProps = {
  label: string;
  upper: FrameState;
  lower: FrameState;
  // ヒープの灰色の枠の現れ具合。
  heap: number;
  upperCells: CellsState;
  lowerCells?: CellsState;
  // 上の枠の hours から、上の並びへの矢印。
  upperArrow: ArrowState;
  // 下の枠の hours からの矢印。share は上の並びへ（浅いコピー）、deep は下の並びへ（深いコピー）。
  shareArrow?: ArrowState;
  deepArrow?: ArrowState;
  // 上の枠を指す「from」の札。
  fromTag?: number;
  // 誤りの言葉（lines は行ごとの文字）。
  notes?: readonly { lines: readonly string[]; t: number }[];
};

export function TablesFigure({
  label,
  upper,
  lower,
  heap,
  upperCells,
  lowerCells,
  upperArrow,
  shareArrow,
  deepArrow,
  fromTag = 0,
  notes = [],
}: TablesFigureProps) {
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
              y={22}
              textAnchor="end"
              dominantBaseline="central"
              style={{ fontSize: 18, fontWeight: 500 }}
            >
              ヒープ
            </text>
          </g>
        ) : null}
        <Frame y={UPPER_FRAME_Y} frame={upper} />
        <Frame y={LOWER_FRAME_Y} frame={lower} />
        {fromTag > 0 ? (
          <g style={fade(fromTag)}>
            <rect
              className="fill-accent stroke-accent"
              x={110}
              y={2}
              width={48}
              height={24}
              rx={6}
            />
            <text
              className="code fill-accent"
              x={134}
              y={14}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontSize: 18 }}
            >
              from
            </text>
            <path
              className="stroke-accent"
              fill="none"
              d="M 122 26 L 122 32 M 117 28 L 122 33 L 127 28"
              strokeWidth={2}
            />
          </g>
        ) : null}
        <Cells y={UPPER_CELL_Y} cells={upperCells} />
        {lowerCells !== undefined ? (
          <Cells y={LOWER_CELL_Y} cells={lowerCells} />
        ) : null}
        <Arrow arrow={UPPER_ARROW} state={upperArrow} />
        {shareArrow !== undefined ? (
          <Arrow arrow={SHARE_ARROW} state={shareArrow} />
        ) : null}
        {deepArrow !== undefined ? (
          <Arrow arrow={DEEP_ARROW} state={deepArrow} />
        ) : null}
        {notes.map((note) => (
          <CrossNote key={note.lines.join("")} lines={note.lines} t={note.t} />
        ))}
      </svg>
    </figure>
  );
}
