// シーン after（片方を解放してから使う）の見た目の部品。
//
// 左にコード after（x 72・y 149・幅 684）、右に図（x 788・y 149・幅 347・高さ 320）。
// 下段（x 72・y 500・幅 1063）は、after-run と after-submit のどちらか 1 つ。
//
// 状態:
//   1: 見出し「片方を解放すると、もう片方も使えない」だけ（シーンの先頭）
//   2: ＋ コード（b1 の「これは」）
//   3: 図の全体（2 つの枠、上の並びと 7・12・18、2 本の矢印）（b2 の「同じ領域」）
//   4: 19 行目の free(weekday.hours) にマーカー。続けて、上の並びが破線になり、数が消え、weekday の矢印が赤くなる
//      （b3 の「19 行目」、図は「解放した」）
//   5: holiday の矢印が赤くなり、「× ダングリングポインタ」（b3 の「holiday」）
//   6: 19 行目のマーカーを消し、20 行目の holiday.hours[0] にマーカー（b4 の「20 行目」）
//   7: 下段に after-run（b4 の「4 時と」）
//   8: 下段を after-submit に替える（b6 の「下のように」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: share と同じ。解放された形と赤い矢印は、重ね合わせで 16 フレーム。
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
import { TablesFigure } from "../components/TablesFigure";

export const states = 8;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m19", line: 19, text: "free(weekday.hours)", from: 4, to: 5 },
  { key: "m20", line: 20, text: "holiday.hours[0]", from: 6 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・figure・freed・bad・run・runOut・submit。
export default function AfterView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 3);
  const freed = at("freed", 4);
  const bad = at("bad", 5);
  return (
    <Stage>
      <Headings
        texts={["片方を解放すると、もう片方も使えない"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={684} style={reveal(at("code", 2))}>
        <CodeBlock block="after" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={788} y={149} width={347}>
        <TablesFigure
          label="weekday の hours を解放すると、holiday の hours も解放された領域を指す"
          upper={{
            t: figure,
            names: [{ text: "weekday", code: true, t: 1 }],
            count: 1,
          }}
          lower={{
            t: figure,
            names: [{ text: "holiday", code: true, t: 1 }],
            count: 1,
          }}
          heap={figure}
          upperCells={{
            t: figure,
            values: [
              [{ text: "7", t: 1 }],
              [{ text: "12", t: 1 }],
              [{ text: "18", t: 1 }],
            ],
            freed,
          }}
          upperArrow={{ line: figure, head: figure, bad: freed }}
          shareArrow={{ line: figure, head: figure, bad }}
          notes={[{ lines: ["ダングリング", "ポインタ"], t: bad }]}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 7), at("runOut", 8))}
      >
        <CodeBlock block="after-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("submit", 8))}>
        <CodeBlock block="after-submit" />
      </Place>
    </Stage>
  );
}
