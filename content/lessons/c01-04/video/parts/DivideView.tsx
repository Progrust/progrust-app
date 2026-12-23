// シーン divide（整数の除算と剰余）の見た目の部品。
//
// 見出しの下、左にコード（divide）、右の列に、上から図と実行結果（divide-output）を置く。
// 図は、135 秒を表す横長の帯を、長さの比 60:60:15 で 3 つに区切ったもの。1・2 つ目は補助の箱、3 つ目は主役の箱。
// 1・2 つ目の上に括弧の線と「min は 2」、3 つ目の上に「sec は 15」（右端をそろえる）、下に「15 秒」。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出しだけ（シーンの先頭。v1）
//   2: ＋ コード（v2）
//   3: 5 行目の / にマーカー（v3 の「除算です」）
//   4: ＋ 図の帯の 3 つの区切りと「min は 2」（v4 の「二になります」）
//   5: マーカーを 6 行目の % に移す（v5 の「割った余り」）
//   6: ＋ 「sec は 15」（v5 の「残りは十五」）
//   7: マーカーを 7 行目の %d（2 つ）と min・sec に移す（v6。min・sec は「左から順に」）
//   8: マーカーを消し、図の下に実行結果を出す（v7）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。シーンのあいだ動かさない。
//   ほかのシーンより内容が低く（下端 508）、y 0 では下の空きが 100 を超えるので、上の空き 99・下の空き 100 に分ける。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。
//   状態 3・5: マーカーを 12 フレームで描く。
//   状態 4: 図の区切りを、左から 6 フレームずつずらして、不透明度だけで現れさせる。
//   状態 6: 「sec は 15」が不透明度だけで現れる。
//   状態 7: %d の 2 つを先に描き、「左から順に」で min・sec を描く。
//   状態 8: 実行結果が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import { CAMERA, fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 8;

export const camera: CameraView = { ...CAMERA, y: -35 };

// マーカー。key は進み具合のキー。
const DIV = [{ key: "mDiv", mark: { line: 5, text: "/" } }];
const MOD = [{ key: "mMod", mark: { line: 6, text: "%" } }];
const MARKS: Record<number, { key: string; mark: MarkSpec }[]> = {
  3: DIV,
  4: DIV,
  5: MOD,
  6: MOD,
  7: [
    { key: "mD1", mark: { line: 7, text: "%d", nth: 1 } },
    { key: "mD2", mark: { line: 7, text: "%d", nth: 2 } },
    { key: "mMin", mark: { line: 7, text: "min" } },
    { key: "mSec", mark: { line: 7, text: "sec" } },
  ],
};

// 図の寸法。帯の長さは 135 秒。区切りの間を GAP 空ける。
const W = 479;
const H = 142;
const GAP = 4;
const UNIT = (W - GAP * 2) / 135;
const BOX_Y = 48;
const BOX_H = 56;
const SEGMENTS = [
  { x: 0, w: 60 * UNIT },
  { x: 60 * UNIT + GAP, w: 60 * UNIT },
  { x: 120 * UNIT + GAP * 2, w: 15 * UNIT },
];
const TWO_END = SEGMENTS[1].x + SEGMENTS[1].w;

// p（省ける）: 動きの進み具合。キーは code・out（現れる）、mDiv・mMod・mD1・mD2・mMin・mSec（マーカー）、
// seg0〜seg2（図の区切り）、lmin・lsec（図のラベル）。
export default function DivideView({ state, p }: { state: number; p?: Prog }) {
  const marks = (MARKS[state] ?? []).map(({ key, mark }) => ({
    ...mark,
    progress: pv(p, key, 1),
  }));
  const seg = (i: number) => fade(pv(p, `seg${i}`, state >= 4 ? 1 : 0));
  const third = SEGMENTS[2];
  return (
    <Stage>
      <h1>整数同士の除算は、小数を切り捨てる</h1>
      <div
        className="pos-code divide-code"
        style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}
      >
        <CodeBlock block="divide" marks={marks} />
      </div>
      <div className="pos-right divide-right stack">
        <figure className="diagram" style={{ alignItems: "flex-start" }}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="135 秒は、60 秒が 2 つと、残りの 15 秒に分かれる"
          >
            {[0, 1].map((i) => (
              <g key={i} style={seg(i)}>
                <rect
                  className="fill-accent stroke-accent"
                  x={SEGMENTS[i].x + 1}
                  y={BOX_Y}
                  width={SEGMENTS[i].w - 2}
                  height={BOX_H}
                  rx={12}
                />
                <text
                  className="fill-accent"
                  x={SEGMENTS[i].x + SEGMENTS[i].w / 2}
                  y={BOX_Y + BOX_H / 2}
                  textAnchor="middle"
                  dominantBaseline="central"
                >
                  60 秒
                </text>
              </g>
            ))}
            <g style={seg(2)}>
              <rect
                className="fill-primary"
                stroke="none"
                x={third.x}
                y={BOX_Y}
                width={third.w}
                height={BOX_H}
                rx={12}
              />
              <text
                className="fill-primary"
                x={third.x + third.w / 2}
                y={BOX_Y + BOX_H + 22}
                textAnchor="middle"
                dominantBaseline="central"
              >
                15 秒
              </text>
            </g>
            <g style={fade(pv(p, "lmin", state >= 4 ? 1 : 0))}>
              <path d={`M 2 ${BOX_Y - 8} V ${BOX_Y - 18} H ${TWO_END - 2} V ${BOX_Y - 8}`} />
              <text
                x={TWO_END / 2}
                y={12}
                textAnchor="middle"
                dominantBaseline="central"
              >
                <tspan className="code" dominantBaseline="central">min</tspan> は 2
              </text>
            </g>
            <text
              x={W}
              y={12}
              textAnchor="end"
              dominantBaseline="central"
              style={fade(pv(p, "lsec", state >= 6 ? 1 : 0))}
            >
              <tspan className="code" dominantBaseline="central">sec</tspan> は 15
            </text>
          </svg>
        </figure>
        <div style={reveal(pv(p, "out", state >= 8 ? 1 : 0))}>
          <CodeBlock block="divide-output" />
        </div>
      </div>
    </Stage>
  );
}
