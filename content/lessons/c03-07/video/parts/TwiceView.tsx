// シーン twice（両方を解放する）の見た目の部品。
//
// 左にコード twice（x 72・y 149・幅 684）、右に図（x 788・y 149・幅 347・高さ 320）。
// 下段（x 72・y 500・幅 1063）は、twice-run・twice-submit・callout（warn）のどれか 1 つ。
//
// 状態:
//   1: 見出し「両方を解放すると、二重解放になる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図の全体（2 つの枠、上の並びと 7・12・18、2 本の矢印）（c1 の「次は」）
//   3: 上の並びを章カラーの太い輪郭で囲む（c2 の「領域は 1 つ」）
//   4: 輪郭を消す。20 行目の free(weekday.hours) にマーカー。上の並びが破線になり、数が消え、2 本の矢印が赤くなる
//      （c2 の「20 行目」）
//   5: 21 行目の free(holiday.hours) にマーカー。続けて「× 2 回解放した」（c2 の「21 行目」、言葉は「もう一度」）
//   6: 下段に twice-run（c3 の「SIGABRT」）
//   7: 下段を twice-submit に替える（c5 の「下のように」）
//   8: 20 行目と 21 行目のマーカーを消し、21 行目に波線（c6 の「21 行目」）
//   9: 下段を callout に替える。波線を消す。図を状態 2 の形に戻す（c7 の「しかし」）
//   10: 見出しを「別々に変えるには、領域も 2 つ要る」に替える（c7 の「別々の時刻表」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: share と同じ。解放された形と赤い矢印は重ね合わせで 16 フレーム。元の形に戻すのも同じ。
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

export const states = 10;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m20", line: 20, text: "free(weekday.hours)", from: 4, to: 7 },
  { key: "m21", line: 21, text: "free(holiday.hours)", from: 5, to: 7 },
];

const ERRORS: readonly StateMark[] = [
  { key: "wave", line: 21, text: "free(holiday.hours)", from: 8, to: 8 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS と ERRORS の key・figure・outline・outlineOut・freed・
// note・noteOut・restore・run・runOut・submit・submitOut・warn、headIn2・headOut2。
export default function TwiceView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 2);
  // 解放された形（破線・赤い矢印）と、元の形に戻すのは、どちらも重ね合わせ。
  const freed = at("freed", 4) * (1 - at("restore", 9));
  return (
    <Stage>
      <Headings
        texts={[
          "両方を解放すると、二重解放になる",
          "別々に変えるには、領域も 2 つ要る",
        ]}
        from={[1, 10]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={684} style={reveal(at("code", 2))}>
        <CodeBlock
          block="twice"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
        />
      </Place>
      <Place x={788} y={149} width={347}>
        <TablesFigure
          label="同じ領域を、weekday と holiday の両方から解放している"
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
            outline: at("outline", 3) * (1 - at("outlineOut", 4)),
          }}
          upperArrow={{ line: figure, head: figure, bad: freed }}
          shareArrow={{ line: figure, head: figure, bad: freed }}
          notes={[
            {
              lines: ["2 回解放した"],
              t: at("note", 5) * (1 - at("noteOut", 9)),
            },
          ]}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 7))}
      >
        <CodeBlock block="twice-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 7), at("submitOut", 9))}
      >
        <CodeBlock block="twice-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("warn", 9))}>
        <div className="callout warn">
          解放を 1 回にしても、休日を変えると、平日も変わります。
        </div>
      </Place>
    </Stage>
  );
}
