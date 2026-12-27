// シーン broken（取り決めを破る）の見た目の部品。
//
// 左にコード broken（x 72・y 149・幅 660）、右に図（take と同じ部品・同じ位置）。
// 下段（x 72・y 500・幅 1063）は、broken-run・broken-submit のどちらか 1 つ。
//
// 状態:
//   1: 見出し「取り決めを破っても、コンパイルは通る」だけ（シーンの先頭）
//   2: ＋ コード（b2 の「これは」）
//   3: 28 行目の keep_temps にマーカー。図は take の状態 8 と同じ絵（「借りている」の札は後から）
//      （b3 の「28 行目」、札は「借りているだけ」）
//   4: 30 行目の free(temps) にマーカー。続けて、領域が破線になって値が消え、2 本の矢印が赤に替わる
//      （b3 の「30 行目」、図は「解放し」）
//   5: 31 行目の free(tank.temps) にもマーカー。図に「× 二重解放」（b3 の「31 行目」、図は「もう一度」）
//   6: 下段に broken-run（b5 の「異常終了」）
//   7: 下段を broken-submit に替える（b7 の「下のように」）
//   8: 31 行目のマーカーを消し、30 行目の free(temps) に波線（マーカーは残す）（b8 の「30 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: 図は現れる。解放された形と赤い矢印は重ね合わせで 16 フレーム。下段は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  Headings,
  inOut,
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

export const states = 8;

export const camera: CameraView = bodyCamera(0);

const MARKS: readonly StateMark[] = [
  { key: "m28", line: 28, text: "keep_temps(&tank, temps, 3)", from: 3, to: 3 },
  { key: "m30", line: 30, text: "free(temps)", from: 4 },
  { key: "m31", line: 31, text: "free(tank.temps)", from: 5, to: 7 },
];

const ERRORS: readonly StateMark[] = [
  { key: "wave", line: 30, text: "free(temps)", from: 8 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS と ERRORS の key・figure・borrow・freed・note・
// run・runOut・submit。
export default function BrokenView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 3);
  const freed = at("freed", 4);
  const { count, upperTemps, lowerTemps } = TANK_LAYOUT;
  return (
    <Stage>
      <Headings
        texts={["取り決めを破っても、コンパイルは通る"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={660} style={reveal(at("code", 2))}>
        <CodeBlock
          block="broken"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
        />
      </Place>
      <Place x={764} y={149} width={371}>
        <FlowFigure
          label="tank が所有する領域を、借りているだけの main の temps から解放してから、もう一度解放している"
          layout={TANK_LAYOUT}
          upper={{
            name: "tank",
            t: figure,
            rows: [
              { name: "count", top: count, values: [{ text: "3", t: 1 }] },
              { name: "temps", top: upperTemps },
            ],
          }}
          lower={{
            name: "main",
            t: figure,
            rows: [{ name: "temps", top: lowerTemps }],
          }}
          heap={figure}
          cells={{
            t: figure,
            values: ["24", "26", "25"].map((text) => ({ text, t: 1 })),
            freed,
          }}
          arrows={[
            {
              path: lowerArrow(lowerTemps),
              line: figure,
              head: figure,
              bad: freed,
            },
            {
              path: upperArrow(upperTemps),
              line: figure,
              head: figure,
              bad: freed,
            },
          ]}
          owner={{ top: upperTemps, t: figure }}
          borrowed={[{ top: lowerTemps, t: at("borrow", 3) }]}
          doubleFree={at("note", 5)}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 7))}
      >
        <CodeBlock block="broken-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("submit", 7))}>
        <CodeBlock block="broken-submit" />
      </Place>
    </Stage>
  );
}
