// idea・node・add・walk・remove・free の図が共通に使う形。ノードは、横に付いた 2 つの箱（左が number、右が
// next）。ポインタの点と矢印、ヒープの枠。svg の中で使う。
// 後から出す部品も、場所は最初から決めてある（出ても、ほかが動かない）。
import type { CSSProperties, ReactNode } from "react";
import { fade } from "./Stage";

// 図の中の補足の文字（18px）。
export const SMALL: CSSProperties = { fontSize: 18, fontWeight: 500 };

// node・add・walk・remove・free の図の大きさと位置。5 つのシーンで同じにする。
export const W = 415;
export const H = 270;
// ノードの置き場所（左の箱の左端）。左・中・右。
export const NODE_X = [20.5, 158.5, 296.5] as const;
export const NODE_Y = 160;
export const LEFT_W = 44;
export const RIGHT_W = 54;
export const BOX_H = 40;
// head の箱（上の段）と、ほかのポインタの変数の箱（下の段）。
export const HEAD_X = 15.5;
export const HEAD_Y = 20;
export const VAR_W = 54;
export const VAR_Y = 240;
// 指すノードの左の箱の真下に置くときの、下の段の箱の左端。
export const varX = (node: number) => NODE_X[node] + LEFT_W / 2 - VAR_W / 2;

export function Figure({
  label,
  width = W,
  height = H,
  children,
}: {
  label: string;
  width?: number;
  height?: number;
  children: ReactNode;
}) {
  return (
    <figure className="diagram">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        width={width}
        height={height}
        role="img"
        aria-label={label}
      >
        {children}
      </svg>
    </figure>
  );
}

// ヒープの灰の角丸の枠と、枠の中の右上の名前。t は現れ具合。
export function Heap({ t = 1 }: { t?: number }) {
  return (
    <g style={fade(t)}>
      <rect
        className="fill-muted"
        stroke="none"
        x={0}
        y={66}
        width={W}
        height={134}
        rx={20}
      />
      <text
        className="fill-muted"
        x={W - 18}
        y={88}
        textAnchor="end"
        dominantBaseline="central"
        style={SMALL}
      >
        ヒープ
      </text>
    </g>
  );
}

// 箱の中身。text が無いものは、ポインタの点（矢印の根元）。同じ位置で入れ替える中身は、重ねて、現れ具合 t で
// 切り替える。muted は灰の文字（中身が決まっていない「?」）。small は 18px の文字（NULL）。
export type Value = {
  text?: string;
  t?: number;
  muted?: boolean;
  small?: boolean;
};

// 同じ箱の中身の入れ替え。進み具合 t の前半で前の中身が消え、後半で次の中身が現れる（重なって読めなくならない）。
export const swapOut = (t: number) => Math.max(0, 1 - 2 * t);
export const swapIn = (t: number) => Math.max(0, 2 * t - 1);

export const DOT = (t = 1): Value => ({ t });
export const NUM = (text: string, t = 1): Value => ({ text, t });
export const NUL = (t = 1): Value => ({ text: "NULL", t, small: true });
export const UNKNOWN = (t = 1): Value => ({ text: "?", t, muted: true });

function Content({
  cx,
  cy,
  values,
  freed,
}: {
  cx: number;
  cy: number;
  values: readonly Value[];
  freed: number;
}) {
  return (
    <>
      {values.map(({ text, t = 1, muted = false, small = false }, i) => {
        if (t <= 0) {
          return null;
        }
        if (text === undefined) {
          // 解放したノードの点は、矢印と一緒に消える。
          return (
            <circle
              key={i}
              cx={cx}
              cy={cy}
              r={2.5}
              strokeWidth={5}
              style={fade(t * (1 - freed))}
            />
          );
        }
        const props = {
          x: cx,
          y: cy,
          textAnchor: "middle",
          dominantBaseline: "central",
          style: small ? { fontSize: 18 } : undefined,
        } as const;
        return (
          <g key={i} style={fade(t)}>
            {!muted && freed < 1 ? (
              <g style={fade(1 - freed)}>
                <text className="code" {...props}>
                  {text}
                </text>
              </g>
            ) : null}
            {muted || freed > 0 ? (
              <g style={fade(muted ? 1 : freed)}>
                <text className="code fill-muted" {...props}>
                  {text}
                </text>
              </g>
            ) : null}
          </g>
        );
      })}
    </>
  );
}

// 1 つの箱。(x, cy) は左の端と中心の高さ。freed は解放された度合い（破線の灰の箱になる）。
export function Box({
  x,
  cy,
  width,
  height = BOX_H,
  values = [],
  freed = 0,
}: {
  x: number;
  cy: number;
  width: number;
  height?: number;
  values?: readonly Value[];
  freed?: number;
}) {
  const shape = { x, y: cy - height / 2, width, height, rx: 8 };
  return (
    <g>
      {freed < 1 ? (
        <rect className="fill-surface" {...shape} style={fade(1 - freed)} />
      ) : null}
      {freed > 0 ? (
        <rect
          className="fill-surface stroke-muted"
          strokeDasharray="8 6"
          {...shape}
          style={fade(freed)}
        />
      ) : null}
      <Content cx={x + width / 2} cy={cy} values={values} freed={freed} />
    </g>
  );
}

// 輪郭（章カラー・赤）。ノードや箱に重ねる。t は現れ具合。
export function Outline({
  x,
  cy,
  width,
  height = BOX_H,
  tone,
  t,
}: {
  x: number;
  cy: number;
  width: number;
  height?: number;
  tone: "primary" | "ng";
  t: number;
}) {
  if (t <= 0) {
    return null;
  }
  return (
    <rect
      className={tone === "ng" ? "stroke-ng" : "stroke-primary"}
      x={x}
      y={cy - height / 2}
      width={width}
      height={height}
      rx={8}
      fill="none"
      strokeWidth={3}
      style={fade(t)}
    />
  );
}

// 図の置き場所 place のノード。left は number の箱、right は next の箱の中身。
export function Node({
  place,
  left,
  right,
  t = 1,
  freed = 0,
}: {
  place: number;
  left: readonly Value[];
  right: readonly Value[];
  t?: number;
  freed?: number;
}) {
  if (t <= 0) {
    return null;
  }
  const x = NODE_X[place];
  return (
    <g style={fade(t)}>
      <Box x={x} cy={NODE_Y} width={LEFT_W} values={left} freed={freed} />
      <Box
        x={x + LEFT_W}
        cy={NODE_Y}
        width={RIGHT_W}
        values={right}
        freed={freed}
      />
    </g>
  );
}

// 矢印の線と矢じり。d は線の形、tip は先の位置、angle は先の向き（度。右が 0、下が 90）。line は線、head は
// 矢じりの現れ具合。dashed は破線の灰の矢印（解放された・たどらないもの）。
export function Arrow({
  d,
  tip,
  angle,
  line = 1,
  head = 1,
  t = 1,
  dashed = false,
}: {
  d: string;
  tip: readonly [number, number];
  angle: number;
  line?: number;
  head?: number;
  t?: number;
  dashed?: boolean;
}) {
  if (line <= 0 || t <= 0) {
    return null;
  }
  const dash = dashed
    ? { strokeDasharray: "8 6" }
    : line < 1
      ? { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - line }
      : {};
  const className = dashed ? "stroke-muted" : undefined;
  return (
    <g style={fade(t)}>
      <path
        className={className}
        d={d}
        fill="none"
        strokeWidth={3}
        {...dash}
      />
      <path
        className={className}
        d="M -9 -8 L 0 0 L -9 8"
        transform={`translate(${tip[0]} ${tip[1]}) rotate(${angle})`}
        fill="none"
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

// 置き場所 from のノードの next から、右の置き場所 to のノードの左の端への、水平の矢印。
export function NextArrow({
  from,
  to,
  line = 1,
  head = 1,
  t = 1,
}: {
  from: number;
  to: number;
  line?: number;
  head?: number;
  t?: number;
}) {
  const x1 = NODE_X[from] + LEFT_W + RIGHT_W / 2;
  const x2 = NODE_X[to] - 3;
  return (
    <Arrow
      d={`M ${x1} ${NODE_Y} L ${x2} ${NODE_Y}`}
      tip={[x2, NODE_Y]}
      angle={0}
      line={line}
      head={head}
      t={t}
    />
  );
}

// 左のノードの next から、中の置き場所を飛び越えて、右のノードの左の箱の上の辺へ下りる矢印。
export function SkipArrow({
  line = 1,
  head = 1,
}: {
  line?: number;
  head?: number;
}) {
  const x1 = NODE_X[0] + LEFT_W + RIGHT_W / 2;
  const x2 = NODE_X[2] + LEFT_W / 2;
  const top = 112;
  const end = NODE_Y - BOX_H / 2 - 3;
  return (
    <Arrow
      d={`M ${x1} ${NODE_Y} V ${top + 16} Q ${x1} ${top} ${x1 + 16} ${top} H ${x2 - 16} Q ${x2} ${top} ${x2} ${top + 16} V ${end}`}
      tip={[x2, end]}
      angle={90}
      line={line}
      head={head}
    />
  );
}

// 名前の文字（変数名）。
export function Name({
  x,
  y,
  children,
}: {
  x: number;
  y: number;
  children: string;
}) {
  return (
    <text className="code" x={x} y={y} dominantBaseline="central">
      {children}
    </text>
  );
}

// head の箱（上の段）と名前、head から置き場所へ下りる矢印。values は箱の中身。at は指す置き場所（移る途中は、
// 0〜2 の間の値）。arrow は矢印の不透明度。outline は章カラーの輪郭。
export function Head({
  values,
  at = 0,
  t = 1,
  line = 1,
  head = 1,
  arrow = 1,
  outline = 0,
}: {
  values: readonly Value[];
  at?: number;
  t?: number;
  line?: number;
  head?: number;
  arrow?: number;
  outline?: number;
}) {
  if (t <= 0) {
    return null;
  }
  const x1 = HEAD_X + VAR_W / 2;
  // 置き場所は等間隔なので、番号から左の箱の中央の x を求める。
  const x2 = NODE_X[0] + LEFT_W / 2 + at * (NODE_X[1] - NODE_X[0]);
  const y2 = NODE_Y - BOX_H / 2 - 3;
  const angle = (Math.atan2(y2 - HEAD_Y, x2 - x1) * 180) / Math.PI;
  return (
    <g style={fade(t)}>
      <Box x={HEAD_X} cy={HEAD_Y} width={VAR_W} values={values} />
      <Outline
        x={HEAD_X}
        cy={HEAD_Y}
        width={VAR_W}
        tone="primary"
        t={outline}
      />
      <Name x={HEAD_X + VAR_W + 8} y={HEAD_Y}>
        head
      </Name>
      <Arrow
        d={`M ${x1} ${HEAD_Y} L ${x2} ${y2}`}
        tip={[x2, y2]}
        angle={angle}
        line={line}
        head={head}
        t={arrow}
      />
    </g>
  );
}

// 下の段のポインタの変数（箱、右の名前、真上のノードへの矢印）。at は指す置き場所（移る途中は、0〜2 の間の値）。
export function Var({
  name,
  at,
  values = [DOT()],
  t = 1,
  line = 1,
  head = 1,
  arrow = 1,
}: {
  name: string;
  at: number;
  values?: readonly Value[];
  t?: number;
  line?: number;
  head?: number;
  arrow?: number;
}) {
  if (t <= 0) {
    return null;
  }
  const x = varX(0) + at * (NODE_X[1] - NODE_X[0]);
  const cx = x + VAR_W / 2;
  const end = NODE_Y + BOX_H / 2 + 3;
  return (
    <g style={fade(t)}>
      <Box x={x} cy={VAR_Y} width={VAR_W} values={values} />
      <Name x={x + VAR_W + 8} y={VAR_Y}>
        {name}
      </Name>
      <Arrow
        d={`M ${cx} ${VAR_Y} L ${cx} ${end}`}
        tip={[cx, end]}
        angle={-90}
        line={line}
        head={head}
        t={arrow}
      />
    </g>
  );
}
