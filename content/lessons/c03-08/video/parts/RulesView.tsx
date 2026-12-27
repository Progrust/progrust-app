// シーン rules（取り決めをコメントに書く）の見た目の部品。
//
// コード rules だけ（x 72・y 149・幅 1023。11 行で下端は 572）。
//
// 状態:
//   1: 見出し「型を見ても、誰が解放するのか分からない」だけ（シーンの先頭）
//   2: ＋ コード（コメントの 4 行を差し込んでいない形）（c1 の「これは」）
//   3: 10 行目と 13 行目の先頭の int * にマーカー（c2 の「どちらも」）
//   4: 16 行目の const にマーカー（c3 の「const」）
//   5: マーカーを消し、見出しを「取り決めは、コメントに書く」に替える（c4 の「コメントに」）
//   6: 9 行目のコメントを差し込む（c5 の「read_temps」）
//   7: 12 行目のコメントを差し込む（c5 の「find_highest」）
//   8: 15 行目のコメントを差し込む（c6 の「print_temps」）
//   9: 18 行目のコメントを差し込む（c6 の「keep_temps」）
//
// 寄せ（Camera）: 1.16 倍（x 32・y 0）。
//
// 動きの指示: コメントは差し込む（行の間を開けて、入力する）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = { x: 32, y: 0, scale: 1.16 };

const MARKS: readonly StateMark[] = [
  { key: "m10", line: 10, text: "int *", from: 3, to: 3 },
  { key: "m13", line: 13, text: "int *", from: 3, to: 3 },
  { key: "m16", line: 16, text: "const", from: 4, to: 4 },
];

// コメントの行と、差し込む状態。
const COMMENTS: readonly (readonly [number, number])[] = [
  [9, 6],
  [12, 7],
  [15, 8],
  [18, 9],
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・open{行}・type{行}（差し込み）、headIn2・headOut2。
export default function RulesView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "型を見ても、誰が解放するのか分からない",
          "取り決めは、コメントに書く",
        ]}
        from={[1, 5]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={1023} style={reveal(at("code", 2))}>
        <CodeBlock
          block="rules"
          marks={stateMarks(MARKS, state, p)}
          lines={Object.fromEntries(
            COMMENTS.map(([line, from]) => [
              line,
              { open: at(`open${line}`, from), typed: at(`type${line}`, from) },
            ]),
          )}
        />
      </Place>
    </Stage>
  );
}
