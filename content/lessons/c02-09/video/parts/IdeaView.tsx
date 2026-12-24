// シーン idea（配列と連結リスト）の見た目の部品。
//
// 見出しと、図 1 つ（左端 72・上端 149・幅 987・高さ 380）。図の上の段が配列、下の段が連結リスト。左の端に段の
// 名前、絵は x 130 から。
//
// 状態:
//   1: H1「配列は、途中を抜くと後ろをずらす」だけ
//   2: ＋ 名前「配列」と、5 つの箱（9・3・7・2・5）（i1 の「配列」）
//   3: 配列の 3 が消え、2 番目の箱が空く（破線の輪郭）（i2 の「3 を抜く」）
//   4: 7・2・5 が 1 つずつ左の箱へ移り、最後の箱が空く（i2 の「後ろの 7」）
//   5: H2「連結リストは、ポインタで次につなぐ」。下の段に、離れた 5 つのノード（右の箱は点だけ）（i3。見出しは
//      文頭、ノードは「1 枚ずつ」）
//   6: 4 本の矢印を、左から順に引く（i3 の「次のカードを指す」）
//   7: 段の名前「連結リスト」（i3 の「連結リスト」）
//   8: 9 のノードに章カラーの輪郭と、その上にラベル「ノード」（i4 の「ノード」）
//   9: 輪郭とラベルを消す。9 の矢印が、3 の上を通って 7 を指す形に替わり、3 のノードと、3 から 7 への矢印が
//      破線の灰になる（i5 の「向け直します」）
//
// 寄せ（Camera）: 1.2 倍（x 32・y 0）。
//
// 動きの指示: 状態 4 は「移る」（6 フレームずつずらす）、矢印は「描く（線・矢印）」、ほかは現れる・消える・入れ替える。
import type { CameraView } from "../../../../../src/video";
import {
  Arrow,
  Box,
  DOT,
  Figure,
  NUM,
  Outline,
  SMALL,
  type Value,
} from "../components/Figure";
import {
  fade,
  Headings,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = { x: 32, y: 0, scale: 1.2 };

const CARDS = ["9", "3", "7", "2", "5"];

// 配列の箱。
const CELL_W = 72;
const CELL_H = 56;
const ARRAY_Y = 76;
const START_X = 130;
// 連結リストのノード。
const LEFT = 56;
const RIGHT = 48;
const NODE_H = 48;
const GAP = 56;
const LIST_Y = 278;
const nodeX = (i: number) => START_X + i * (LEFT + RIGHT + GAP);
const NEXT_CX = LEFT + RIGHT / 2;

// p（省ける）: 動きの進み具合。キーは array（名前と箱）、gone（3 が消える）、shift2〜shift4（7・2・5 が移る）、
// lastEmpty、nodes0〜nodes4、line0〜line3・head0〜head3、listName、mark（輪郭とラベル）、markOut、oldOut
// （9 から 3 への矢印が消える）、skip・skipHead、dash（3 が破線の灰になる）、headOut2・headIn2。
export default function IdeaView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const gone = at("gone", 3);
  const dash = at("dash", 9);
  // i 番目（0 始まり）の値が、1 つ左の箱へ移った度合い。移るのは 7・2・5。
  const shift = (i: number) => (i >= 2 ? at(`shift${i}`, 4) : 0);
  // 配列の箱が空いている度合い。
  const empty = (i: number) => {
    if (i === 1) return gone * (1 - shift(2));
    if (i === 4) return shift(4);
    return 0;
  };
  const mark = at("mark", 8) * (1 - at("markOut", 9));
  return (
    <Stage>
      <Headings
        texts={[
          "配列は、途中を抜くと後ろをずらす",
          "連結リストは、ポインタで次につなぐ",
        ]}
        from={[5]}
        state={state}
        p={p}
      />
      <div className="pos-wide">
        <Figure
          width={987}
          height={380}
          label={
            state >= 9
              ? "連結リストでは、9 の次のポインタが 3 を飛ばして 7 を指し、ほかのノードは動かない"
              : state >= 6
                ? "連結リストは、離れた場所の 9、3、7、2、5 の 5 つのノードを、ポインタで順につないでいる"
                : state >= 5
                  ? "配列から 3 を抜くと後ろがずれる。連結リストでは、5 枚のカードを離れた場所に置く"
                  : state >= 4
                    ? "配列の 3 を抜いた場所へ、後ろの 7、2、5 が 1 つずつ前に移り、最後の箱が空いた"
                    : state >= 3
                      ? "配列の 2 番目の箱から 3 が抜かれ、空いている"
                      : "配列に、9、3、7、2、5 の 5 つが順に並んでいる"
          }
        >
          <g style={fade(at("array", 2))}>
            <text x={0} y={ARRAY_Y} dominantBaseline="central">
              配列
            </text>
            {CARDS.map((_, i) => (
              <rect
                key={i}
                className="fill-surface"
                x={START_X + i * CELL_W}
                y={ARRAY_Y - CELL_H / 2}
                width={CELL_W}
                height={CELL_H}
                style={fade(1 - empty(i))}
              />
            ))}
            {[1, 4].map((i) => (
              <rect
                key={i}
                className="fill-surface stroke-muted"
                strokeDasharray="8 6"
                x={START_X + i * CELL_W}
                y={ARRAY_Y - CELL_H / 2}
                width={CELL_W}
                height={CELL_H}
                style={fade(empty(i))}
              />
            ))}
            {CARDS.map((card, i) => {
              // 7・2・5 は、1 つ左の箱へ移る。
              const x = START_X + (i - shift(i)) * CELL_W;
              return (
                <g key={card} style={fade(i === 1 ? 1 - gone : 1)}>
                  <text
                    className="code"
                    x={x + CELL_W / 2}
                    y={ARRAY_Y}
                    textAnchor="middle"
                    dominantBaseline="central"
                  >
                    {card}
                  </text>
                </g>
              );
            })}
          </g>

          <g style={fade(at("listName", 7))}>
            <text x={0} y={LIST_Y} dominantBaseline="central">
              連結リスト
            </text>
          </g>

          {CARDS.map((card, i) => {
            const t = at(`nodes${i}`, 5);
            const freed = i === 1 ? dash : 0;
            const right: Value[] = i < 4 ? [DOT()] : [];
            return (
              <g key={card} style={fade(t)}>
                <Box
                  x={nodeX(i)}
                  cy={LIST_Y}
                  width={LEFT}
                  height={NODE_H}
                  values={[NUM(card)]}
                  freed={freed}
                />
                <Box
                  x={nodeX(i) + LEFT}
                  cy={LIST_Y}
                  width={RIGHT}
                  height={NODE_H}
                  values={right}
                  freed={freed}
                />
              </g>
            );
          })}

          {[0, 1, 2, 3].map((i) => {
            const x1 = nodeX(i) + NEXT_CX;
            const x2 = nodeX(i + 1) - 3;
            const arrow = {
              d: `M ${x1} ${LIST_Y} L ${x2} ${LIST_Y}`,
              tip: [x2, LIST_Y] as const,
              angle: 0,
              line: at(`line${i}`, 6),
              head: at(`head${i}`, 6),
            };
            // 状態 9 で、9 から 3 への矢印は消え、3 から 7 への矢印は破線の灰になる。
            const out = i === 0 ? at("oldOut", 9) : i === 1 ? dash : 0;
            return (
              <g key={i}>
                <Arrow {...arrow} t={1 - out} />
                {i === 1 ? (
                  <g style={fade(dash)}>
                    <Arrow {...arrow} dashed />
                    <circle
                      className="stroke-muted"
                      cx={x1}
                      cy={LIST_Y}
                      r={2.5}
                      strokeWidth={5}
                    />
                  </g>
                ) : null}
              </g>
            );
          })}

          <Arrow
            d={`M ${nodeX(0) + NEXT_CX} ${LIST_Y} V 220 Q ${nodeX(0) + NEXT_CX} 204 ${nodeX(0) + NEXT_CX + 16} 204 H ${nodeX(2) + LEFT / 2 - 16} Q ${nodeX(2) + LEFT / 2} 204 ${nodeX(2) + LEFT / 2} 220 V ${LIST_Y - NODE_H / 2 - 3}`}
            tip={[nodeX(2) + LEFT / 2, LIST_Y - NODE_H / 2 - 3]}
            angle={90}
            line={at("skip", 9)}
            head={at("skipHead", 9)}
          />

          <Outline
            x={nodeX(0)}
            cy={LIST_Y}
            width={LEFT + RIGHT}
            height={NODE_H}
            tone="primary"
            t={mark}
          />
          <g style={fade(mark)}>
            <text
              className="fill-primary"
              x={nodeX(0) + (LEFT + RIGHT) / 2}
              y={LIST_Y - NODE_H / 2 - 24}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ ...SMALL, fontSize: 20, ...reveal(mark, 8) }}
            >
              ノード
            </text>
          </g>
        </Figure>
      </div>
    </Stage>
  );
}
