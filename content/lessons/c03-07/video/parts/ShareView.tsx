// シーン share（コピーしても領域は増えない）の見た目の部品。
//
// 左にコード（x 72・y 149・幅 684。はじめ table、状態 4 から share）、右に図（x 788・y 149・幅 347・高さ 320）。
// 下段（x 72・y 500・幅 1063）は、share-run と callout（info）のどちらか 1 つ。
//
// 状態:
//   1: 見出し「hours は、時刻の並びを指すポインタ」だけ（シーンの先頭）
//   2: コードの位置に table（a1 の「これは」）
//   3: table の 6 行目の *hours にマーカー（a1 の「hours」）
//   4: table を消し、同じ位置に share（a2 の「次は」）
//   5: 図の weekday の枠（count と hours の箱は空）（a3 の「weekday の hours」）
//   6: ヒープの枠、上の並び（中は空）、weekday の hours からの矢印（a3 の「ヒープの領域」）
//   7: 上の並びに 7・12・18 を順に入れ、count に 3（a3 の「7 時」「12 時」「18 時」、count は「3 便」）
//   8: 18 行目の holiday = weekday にマーカー。holiday の枠（count に 3、hours は空）（a4 の「18 行目」）
//   9: 見出しを「コピーしても、領域は増えない」に替える。holiday の hours から上の並びへ矢印を描く
//      （a5 の「アドレスはコピーされます」）
//   10: 18 行目のマーカーを消し、19 行目にマーカー。続けて、上の並びの 7 が 9 に替わる
//       （a6 の「19 行目」、数は「書き込む先」）
//   11: 19 行目のマーカーを消し、20 行目にマーカー。下段に share-run（a7 の「平日の始発」）
//   12: 見出しを「浅いコピーは、指す先を共有する」に替える。下段を callout に替え、20 行目のマーカーを消す
//       （a8 の「メンバーだけを」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: table から share は入れ替える。枠と並びは現れる。矢印は描く。7 から 9 は入れ替える。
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

export const states = 12;

export const camera: CameraView = bodyCamera;

const TABLE_MARKS: readonly StateMark[] = [
  { key: "m6", line: 6, text: "*hours", from: 3 },
];

const MARKS: readonly StateMark[] = [
  { key: "m18", line: 18, text: "holiday = weekday", from: 8, to: 9 },
  { key: "m19", line: 19, text: "holiday.hours[0] = 9", from: 10, to: 10 },
  { key: "m20", line: 20, text: "weekday.hours[0]", from: 11, to: 11 },
];

// p（省ける）: 動きの進み具合。キーは table・tableOut・share・MARKS の key・weekday・heap・line・head・
// v0〜v2（並びの値）・count・holiday・copyLine・copyHead・nine・run・runOut・tip、headIn2・headOut2・headIn3・headOut3。
export default function ShareView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // 7 が 9 に替わるのは、前の数が消えてから。
  const nine = at("nine", 10);
  const value = (i: number) => at(`v${i}`, 7);
  return (
    <Stage>
      <Headings
        texts={[
          "hours は、時刻の並びを指すポインタ",
          "コピーしても、領域は増えない",
          "浅いコピーは、指す先を共有する",
        ]}
        from={[1, 9, 12]}
        state={state}
        p={p}
      />
      <Place
        x={72}
        y={149}
        width={684}
        style={inOut(at("table", 2), at("tableOut", 4))}
      >
        <CodeBlock
          block="table"
          marks={stateMarks(TABLE_MARKS, state, p)}
        />
      </Place>
      <Place x={72} y={149} width={684} style={reveal(at("share", 4))}>
        <CodeBlock block="share" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={788} y={149} width={347}>
        <TablesFigure
          label="weekday と holiday の hours が、ヒープの同じ領域を指している"
          upper={{
            t: at("weekday", 5),
            names: [{ text: "weekday", code: true, t: 1 }],
            count: at("count", 7),
          }}
          lower={{
            t: at("holiday", 8),
            names: [{ text: "holiday", code: true, t: 1 }],
            count: 1,
          }}
          heap={at("heap", 6)}
          upperCells={{
            t: at("heap", 6),
            values: [
              [
                { text: "7", t: value(0) * Math.max(0, 1 - nine * 2) },
                { text: "9", t: Math.max(0, nine * 2 - 1) },
              ],
              [{ text: "12", t: value(1) }],
              [{ text: "18", t: value(2) }],
            ],
          }}
          upperArrow={{ line: at("line", 6), head: at("head", 6) }}
          shareArrow={{ line: at("copyLine", 9), head: at("copyHead", 9) }}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 11), at("runOut", 12))}
      >
        <CodeBlock block="share-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("tip", 12))}>
        <div className="callout info">
          浅いコピーは、メンバーだけをコピーして、指す先は共有します。
        </div>
      </Place>
    </Stage>
  );
}
