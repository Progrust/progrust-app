// シーン deep（指す先まで複製する関数）の見た目の部品。
//
// 左にコード copy（x 72・y 149・幅 684。y 540 まで）、右に図（x 788・y 149・幅 347・高さ 320）。下段は使わない。
//
// 状態:
//   1: 見出し「深いコピーは、指す先も複製する」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図の上の枠「元の時刻表」・上の並び（7・12・18）・矢印・ヒープの枠（d2 の「これは」）
//   3: 9 行目の from にマーカー。図に「from」の札（d2 の「from」）
//   4: 9 行目のマーカーを消し、下の枠「to」が現れる（箱は空）。続けて 10 行目の from->count にマーカーと count に 3、
//      続けて 10 行目の NULL にもマーカーと、hours の箱に NULL（d3 の「10 行目」「count」「NULL」）
//   5: 10 行目のマーカーを消し、11 行目にマーカー。続けて下の並び（中は空）。続けて NULL が消え、下の並びへ矢印
//      （d4 の「11 行目」「新しく確保」「そのアドレス」）
//   6: 11 行目のマーカーを消し、14 行目にマーカー。下の並びに 7・12・18 を順に入れる（d5 の「14 行目」「1 つずつ」）
//   7: 14 行目のマーカーを消し、17 行目にマーカー。続けて下の枠の名前が「受け取った側」に替わる
//      （d6 の「17 行目」「受け取った側」）
//   8: 17 行目のマーカーを消し、12 行目にマーカー。下の並びと、下の枠からの矢印が消える（d7 の「確保に失敗」）。
//      続けて下の枠の hours の箱に NULL（d7 の「NULL」）。失敗したときの形で、枠の名前と count の 3 は残す
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: share と同じ。下の並びの数は、6〜8 フレームずつずらして入れる。名前は入れ替える。
// 下の並びと矢印は、その場で消える。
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
  { key: "m9", line: 9, text: "from", from: 3, to: 3 },
  { key: "m10count", line: 10, text: "from->count", from: 4, to: 4 },
  { key: "m10null", line: 10, text: "NULL", from: 4, to: 4 },
  {
    key: "m11",
    line: 11,
    text: "malloc(from->count * sizeof(int))",
    from: 5,
    to: 5,
  },
  { key: "m14", line: 14, text: "to.hours[i] = from->hours[i]", from: 6, to: 6 },
  { key: "m17", line: 17, text: "return to", from: 7, to: 7 },
  { key: "m12", line: 12, text: "to.hours != NULL", from: 8 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・figure・from・to・count・nullText・lower・
// nullOut・line・head・v0〜v2・rename・failed（下の並びと矢印が消える）・nullBack（NULL がまた現れる）。
export default function DeepView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 2);
  const rename = at("rename", 7);
  // 確保に失敗したときの形（状態 8）では、下の並びと矢印を消す。
  const kept = 1 - at("failed", 8);
  return (
    <Stage>
      <Headings
        texts={["深いコピーは、指す先も複製する"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={684} style={reveal(at("code", 2))}>
        <CodeBlock block="copy" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={788} y={149} width={347}>
        <TablesFigure
          label="元の時刻表の指す先を、新しく確保した領域に複製している"
          upper={{
            t: figure,
            names: [{ text: "元の時刻表", code: false, t: 1 }],
            count: 1,
          }}
          lower={{
            t: at("to", 4),
            names: [
              { text: "to", code: true, t: Math.max(0, 1 - rename * 2) },
              {
                text: "受け取った側",
                code: false,
                t: Math.max(0, rename * 2 - 1),
              },
            ],
            count: at("count", 4),
            // 状態 4 で現れ、状態 5 で矢印に替わる。状態 8 でまた現れる。
            nullText:
              at("nullText", 4) * (1 - at("nullOut", 5)) + at("nullBack", 8),
          }}
          heap={figure}
          fromTag={at("from", 3)}
          upperCells={{
            t: figure,
            values: [
              [{ text: "7", t: 1 }],
              [{ text: "12", t: 1 }],
              [{ text: "18", t: 1 }],
            ],
          }}
          lowerCells={{
            t: at("lower", 5) * kept,
            values: [
              [{ text: "7", t: at("v0", 6) }],
              [{ text: "12", t: at("v1", 6) }],
              [{ text: "18", t: at("v2", 6) }],
            ],
          }}
          upperArrow={{ line: figure, head: figure }}
          deepArrow={{ line: at("line", 5), head: at("head", 5), t: kept }}
        />
      </Place>
    </Stage>
  );
}
