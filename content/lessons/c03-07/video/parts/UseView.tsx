// シーン use（深いコピーを使う）の見た目の部品。
//
// 左にコード use（x 72・y 149・幅 684。y 540 まで）、右に図（x 788・y 149・幅 347・高さ 320）、
// 図の下に出力 use-run（x 788・y 493・幅 347）。
//
// 状態:
//   1: 見出し「領域が 2 つなので、別々に変えられる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図の weekday の枠・上の並び（7・12・18）・矢印・ヒープの枠（u1 の「これは」）
//   3: 29 行目の copy_table(&weekday) にマーカー。holiday の枠（count に 3）、下の並び（7・12・18）、矢印
//      （u2 の「29 行目」、図は「新しい領域」）
//   4: 2 つの並びを章カラーの太い輪郭で囲む（u2 の「領域は 2 つ」）
//   5: 輪郭と 29 行目のマーカーを消し、34 行目にマーカー。下の並びの 7 が 9 に替わる（u3 の「34 行目」「9 時」）
//   6: 34 行目のマーカーを消す。図の下に use-run（u4 の「平日は」）
//   7: 37 行目にマーカー。上の並びが破線になり、数が消え、矢印は灰（u5 の「37 行目」）
//   8: 38 行目にもマーカー。下の並びが破線になり、数が消え、矢印は灰（u5 の「38 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: share と同じ。解放された形と灰の矢印は、重ね合わせで 16 フレーム。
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
import { TablesFigure } from "../components/TablesFigure";

export const states = 8;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m29", line: 29, text: "copy_table(&weekday)", from: 3, to: 4 },
  { key: "m34", line: 34, text: "holiday.hours[0] = 9", from: 5, to: 5 },
  { key: "m37", line: 37, text: "free(weekday.hours)", from: 7 },
  { key: "m38", line: 38, text: "free(holiday.hours)", from: 8 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・figure・holiday・lower・line・head・
// outline・outlineOut・nine・run・freedUpper・freedLower。
export default function UseView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 2);
  const nine = at("nine", 5);
  const freedUpper = at("freedUpper", 7);
  const freedLower = at("freedLower", 8);
  const outline = at("outline", 4) * (1 - at("outlineOut", 5));
  return (
    <Stage>
      <Headings
        texts={["領域が 2 つなので、別々に変えられる"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={684} style={reveal(at("code", 2))}>
        <CodeBlock block="use" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={788} y={149} width={347}>
        <TablesFigure
          label="weekday と holiday の hours が、別々の領域を指している"
          upper={{
            t: figure,
            names: [{ text: "weekday", code: true, t: 1 }],
            count: 1,
          }}
          lower={{
            t: at("holiday", 3),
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
            freed: freedUpper,
            outline,
          }}
          lowerCells={{
            t: at("lower", 3),
            values: [
              [
                { text: "7", t: Math.max(0, 1 - nine * 2) },
                { text: "9", t: Math.max(0, nine * 2 - 1) },
              ],
              [{ text: "12", t: 1 }],
              [{ text: "18", t: 1 }],
            ],
            freed: freedLower,
            outline,
          }}
          upperArrow={{ line: figure, head: figure, dim: freedUpper }}
          deepArrow={{
            line: at("line", 3),
            head: at("head", 3),
            dim: freedLower,
          }}
        />
      </Place>
      <Place x={788} y={493} width={347} style={reveal(at("run", 6))}>
        <CodeBlock block="use-run" />
      </Place>
    </Stage>
  );
}
