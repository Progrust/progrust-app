// シーン average（計算の型とキャスト）の見た目の部品。
//
// 見出しの下、左にコード（average）、右の列に、上から実行結果（average-output、2 行）と図を置く。
// 図は、計算の流れを 2 段（上が 6 行目、下が 7 行目）に並べたもの。箱は、上に値、下に型を書く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「計算の型は、計算する値の型で決まる」（シーンの先頭。a1）
//   2: ＋ コード（a2）
//   3: 8 行目の %f にマーカー（a3）
//   4: マーカーを 6 行目の total / count に移し、実行結果を出す。2 行目を淡くする（a4）
//   5: ＋ 図の上の段の「7 int ÷ 2 int」と、→「3 int」（a5）
//   6: ＋ 上の段の →「3.0 double」（a6）
//   7: 状態 6 と同じ画面（a7）
//   8: 見出しを「キャストで、計算の前に型を変える」に入れ替える。マーカーを 7 行目の (double) に移す。
//      下の段の「7.0 double」と「÷」を出す（a8）
//   9: ＋ 下の段の「2.0 double」（a9 の「カウントも」）
//  10: ＋ 下の段の →「3.5 double」。実行結果の 2 行目を戻し、1 行目を淡くする（a9 の「三点五に」）
//  11: ＋ 「2.0 double」の下に「暗黙の型変換」（a10）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4・8: マーカーを 12 フレームで描く。
//   状態 4: 実行結果が 2 行とも通常の濃さで現れ、続けて 2 行目を淡くする（8 フレーム）。
//   状態 5・6・9〜11: 箱は不透明度だけで現れる（12 フレーム）。矢印は線を 18 フレームで描く。
//   状態 8: 見出しを入れ替える。状態 10: 淡くする行を入れ替える（8 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  CAMERA,
  dimLines,
  drawn,
  fade,
  headingStyle,
  pv,
  reveal,
  Stage,
  type Dim,
  type HeadingSwap,
  type Prog,
} from "../components/Stage";

export const states = 11;

export const camera: CameraView = CAMERA;

export const OUT_LINES = [1, 2];

// 実行結果で、通常の濃さで残す行。
export function outKeep(state: number): number[] | undefined {
  if (state >= 10) return [2];
  if (state >= 4) return [1];
  return undefined;
}

function markOf(state: number): { key: string; mark: MarkSpec } | undefined {
  if (state >= 8) return { key: "mCast", mark: { line: 7, text: "(double)" } };
  if (state >= 4) return { key: "mInt", mark: { line: 6, text: "total / count" } };
  if (state >= 3) return { key: "mFmt", mark: { line: 8, text: "%f" } };
  return undefined;
}

// 図の寸法。1 段に箱を 4 つまで、左端と右端をそろえて等しい間隔で並べる。
const W = 443;
const H = 248;
// 型の文字は 18px（1.12 倍で約 20px）にして、「double」と箱の線の間に 6px 以上の余白を残す。
// text.code の大きさはテーマの CSS が 20px に決めているので、属性ではなく style で指定する。
const BOX_W = 88;
const TYPE_SIZE = 18;
const BOX_H = 64;
const STEP = (W - BOX_W) / 3;
const boxX = (i: number) => i * STEP;
const ROW1 = 28;
const ROW2 = 144;

function Box({
  col,
  y,
  value,
  type,
  kind,
  t,
}: {
  col: number;
  y: number;
  value: string;
  type: string;
  // accent: int の値（補助の箱）。primary: double の値（主役の輪郭だけの箱）。
  kind: "accent" | "primary";
  t: number;
}) {
  const x = boxX(col);
  const text = kind === "accent" ? "code fill-accent" : "code";
  return (
    <g style={fade(t)}>
      <rect
        className={kind === "accent" ? "fill-accent stroke-accent" : "stroke-primary"}
        strokeWidth={kind === "accent" ? undefined : 3}
        x={x + 1.5}
        y={y}
        width={BOX_W - 3}
        height={BOX_H}
        rx={12}
      />
      <text
        className={text}
        x={x + BOX_W / 2}
        y={y + 20}
        textAnchor="middle"
        dominantBaseline="central"
      >
        {value}
      </text>
      <text
        className={text}
        x={x + BOX_W / 2}
        y={y + 45}
        textAnchor="middle"
        dominantBaseline="central"
        style={{ fontSize: TYPE_SIZE }}
      >
        {type}
      </text>
    </g>
  );
}

// col - 1 の箱から col の箱への矢印。t は線の進み具合、head は矢じりの現れ具合。
function Arrow({ col, y, t, head }: { col: number; y: number; t: number; head: number }) {
  const from = boxX(col - 1) + BOX_W + 4;
  const to = boxX(col) - 4;
  const cy = y + BOX_H / 2;
  return (
    <g>
      <path d={`M ${from} ${cy} H ${to}`} strokeWidth={3} {...drawn(t)} />
      <path
        d={`M ${to - 8} ${cy - 7} L ${to} ${cy} L ${to - 8} ${cy + 7}`}
        strokeWidth={3}
        style={fade(head)}
      />
    </g>
  );
}

function Divide({ y, t }: { y: number; t: number }) {
  return (
    <text
      x={(BOX_W + boxX(1)) / 2}
      y={y + BOX_H / 2}
      textAnchor="middle"
      dominantBaseline="central"
      style={fade(t)}
    >
      ÷
    </text>
  );
}

// p（省ける）: 動きの進み具合。キーは code・out（現れる）、mFmt・mInt・mCast（マーカー）、
// u7・uDiv・u2（上の段の左の 2 つ）、u3Line・u3Head・u3、u30Line・u30Head・u30、l7・l2・l35Line・l35Head・l35、
// note（「暗黙の型変換」）。
// heading・outDim（省ける）: 見出しの入れ替え、実行結果を淡くする度合い。
export default function AverageView({
  state,
  p,
  heading,
  outDim,
}: {
  state: number;
  p?: Prog;
  heading?: HeadingSwap;
  outDim?: Dim;
}) {
  const second = heading?.second ?? state >= 8;
  const mark = markOf(state);
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1 style={headingStyle(heading)}>
        {second
          ? "キャストで、計算の前に型を変える"
          : "計算の型は、計算する値の型で決まる"}
      </h1>
      <div className="pos-code average-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="average"
          marks={mark ? [{ ...mark.mark, progress: pv(p, mark.key, 1) }] : []}
        />
      </div>
      <div className="pos-right average-right stack">
        <div style={reveal(at("out", 4))}>
          <CodeBlock
            block="average-output"
            lines={dimLines(OUT_LINES, outKeep(state), outDim)}
          />
        </div>
        <figure className="diagram" style={{ alignItems: "flex-start" }}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="6 行目は int のまま割って 3 になってから 3.0 に変わり、7 行目は double に変えてから割って 3.5 になる"
          >
            <text x={0} y={12} dominantBaseline="central" style={fade(at("u7", 5))}>
              6 行目
            </text>
            <Box col={0} y={ROW1} value="7" type="int" kind="accent" t={at("u7", 5)} />
            <Divide y={ROW1} t={at("uDiv", 5)} />
            <Box col={1} y={ROW1} value="2" type="int" kind="accent" t={at("u2", 5)} />
            <Arrow col={2} y={ROW1} t={at("u3Line", 5)} head={at("u3Head", 5)} />
            <Box col={2} y={ROW1} value="3" type="int" kind="accent" t={at("u3", 5)} />
            <Arrow col={3} y={ROW1} t={at("u30Line", 6)} head={at("u30Head", 6)} />
            <Box col={3} y={ROW1} value="3.0" type="double" kind="primary" t={at("u30", 6)} />

            <text x={0} y={ROW2 - 16} dominantBaseline="central" style={fade(at("l7", 8))}>
              7 行目
            </text>
            <Box col={0} y={ROW2} value="7.0" type="double" kind="primary" t={at("l7", 8)} />
            <Divide y={ROW2} t={at("l7", 8)} />
            <Box col={1} y={ROW2} value="2.0" type="double" kind="primary" t={at("l2", 9)} />
            <Arrow col={2} y={ROW2} t={at("l35Line", 10)} head={at("l35Head", 10)} />
            <Box col={2} y={ROW2} value="3.5" type="double" kind="primary" t={at("l35", 10)} />
            <text
              x={boxX(1) + BOX_W / 2}
              y={ROW2 + BOX_H + 22}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={18}
              fontWeight={500}
              style={fade(at("note", 11))}
            >
              暗黙の型変換
            </text>
          </svg>
        </figure>
      </div>
    </Stage>
  );
}
