// シーン take（ポインタを受け取る関数）の見た目の部品。
//
// 左にコード take（x 72・y 149・幅 660。9 行で下端は 508）、右に図（x 764・y 149・幅 371・高さ 250）。
//
// 状態:
//   1: 見出し「貸すだけなら、所有者は変わらない」だけ（シーンの先頭）
//   2: ＋ コード（k1 の「これは」）
//   3: 22 行目の Tank tank にマーカー。図に枠「tank」（count は 0、temps は NULL）（k2 の「22 行目」）
//   4: 27 行目の print_temps(temps, 3) にマーカー。図に枠「main」、ヒープ、24・26・25、main の temps からの
//      矢印と所有の印（k3 の「27 行目」）
//   5: 見出しを「所有を渡すと、受け取った側が解放する」に替える。28 行目の keep_temps にマーカー（k4 の「28 行目」）
//   6: tank の count が 3、temps の NULL が消えて、同じ領域への矢印（k4 の「tank に入れる」）
//   7: 所有の印が main の temps から tank の temps へ移る（k4 の「所有も」）
//   8: main の temps の箱の真上に「借りている」の札（k5 の「借りているだけ」）
//   9: 30 行目の free(tank.temps) にマーカー（k6 の「30 行目」）
//   10: 27 行目と 28 行目の両方にマーカー（k7 の「2 つの関数」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。シーンのあいだ動かさない。
//
// 動きの指示: 枠と箱は現れる。矢印は描く。所有の印は移る。count の 0 と 3 は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";
import {
  FlowFigure,
  lowerArrow,
  TANK_LAYOUT,
  upperArrow,
} from "../components/FlowFigure";

export const states = 10;

export const camera: CameraView = bodyCamera(-35);

const MARKS: readonly StateMark[] = [
  { key: "m22", line: 22, text: "Tank tank", from: 3, to: 3 },
  { key: "m27", line: 27, text: "print_temps(temps, 3)", from: 4, to: 4 },
  { key: "m28", line: 28, text: "keep_temps(&tank, temps, 3)", from: 5, to: 8 },
  { key: "m30", line: 30, text: "free(tank.temps)", from: 9, to: 9 },
  { key: "both27", line: 27, text: "print_temps(temps, 3)", from: 10 },
  { key: "both28", line: 28, text: "keep_temps(&tank, temps, 3)", from: 10 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・tank（上の枠）・main（下の枠とヒープと領域）・
// line・head（main の矢印）・owner・three（count の 3）・nullOut・tankLine・tankHead・move・borrow、
// headIn2・headOut2。
export default function TakeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const main = at("main", 4);
  const move = at("move", 7);
  // count の 0 と 3 は、前の数が消えてから、次の数が現れる。
  const three = at("three", 6);
  const { count, upperTemps, lowerTemps } = TANK_LAYOUT;
  return (
    <Stage>
      <Headings
        texts={[
          "貸すだけなら、所有者は変わらない",
          "所有を渡すと、受け取った側が解放する",
        ]}
        from={[1, 5]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={660} style={reveal(at("code", 2))}>
        <CodeBlock block="take" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={764} y={149} width={371}>
        <FlowFigure
          label="main が所有していた領域の所有が tank に渡り、main の temps は借りている"
          layout={TANK_LAYOUT}
          upper={{
            name: "tank",
            t: at("tank", 3),
            rows: [
              {
                name: "count",
                top: count,
                values: [
                  { text: "0", t: Math.max(0, 1 - three * 2) },
                  { text: "3", t: Math.max(0, three * 2 - 1) },
                ],
              },
              {
                name: "temps",
                top: upperTemps,
                values: [{ text: "NULL", t: 1 - at("nullOut", 6) }],
              },
            ],
          }}
          lower={{
            name: "main",
            t: main,
            rows: [{ name: "temps", top: lowerTemps }],
          }}
          heap={main}
          cells={{
            t: main,
            values: ["24", "26", "25"].map((text) => ({ text, t: 1 })),
          }}
          arrows={[
            {
              path: lowerArrow(lowerTemps),
              line: at("line", 4),
              head: at("head", 4),
            },
            {
              path: upperArrow(upperTemps),
              line: at("tankLine", 6),
              head: at("tankHead", 6),
            },
          ]}
          owner={{
            top: lowerTemps + (upperTemps - lowerTemps) * move,
            t: at("owner", 4),
          }}
          borrowed={[{ top: lowerTemps, t: at("borrow", 8) }]}
        />
      </Place>
    </Stage>
  );
}
