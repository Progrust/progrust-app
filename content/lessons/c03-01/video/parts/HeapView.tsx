// シーン heap（ヒープの値の入れ忘れ）の見た目の部品。
//
// 左にコード seats（x 72・y 149・幅 616）。右の列（x 720・幅 415）に、図（y 149）、または seats-run（y 149）と
// seats-submit（y 273）。右の列の下段（y 433）に callout。
//
// 状態:
//   1: H1「入れていない席の値は、決まっていない」だけ（シーンの先頭）
//   2: ＋ コード seats（h1 の「これは」）。5 行目の malloc にマーカー、＋ 図（箱は全部「?」）（h1 の「確保し」）
//   3: 9 行目を残して淡くし、seats[11] = 1 にマーカー。図の 12 番の箱が 1 になり、輪郭が付く（h2 の「9 行目」）
//   4: 12 行目を残して淡くし、seats[i] == 0 にマーカー。図の 11 番と 13 番に赤の輪郭と「× 値を入れていない」
//      （図は h3 の「何も入れない」、コードは h3 の「12 行目」）
//   5: H2「「実行」では、正しく見える」に替え、図をしまって seats-run（h4 の「39」）
//   6: H3「「提出」では、誤った出力になる」に替え、＋ seats-submit（h5 の「空席が 0」）
//   7: 出力を 2 つともしまい、図を戻す（12 番は 1、ほかは「?」）（h7 の「確保した領域」）
//   8: 図の 11 番と 13 番の「?」を「≠ 0」に変える（h7 の「0 ではない値」）
//   9: H4「入れ忘れの報告は、出ない」に替える（h8 の「報告は」）
//   10: ＋ callout（warn）。5 行目を残して淡くし、malloc にマーカー（h9 の「malloc」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・図・出力・callout は現れる（16 フレーム）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム、
//   マーカーは 12 フレーム。値の入れ替えは、古い値が消えてから、新しい値が現れる。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { SeatsDiagram } from "../components/SeatsDiagram";
import {
  bodyCamera,
  dimLines,
  fade,
  Headings,
  inOut,
  lineRange,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(5, 14);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9];
  if (state === 4) return [12];
  if (state >= 10) return [5];
  return undefined;
}

const MARKS: readonly StateMark[] = [
  { key: "mAlloc", line: 5, text: "malloc", from: 2, to: 2 },
  { key: "mOne", line: 9, text: "seats[11] = 1", from: 3, to: 3 },
  { key: "mZero", line: 12, text: "seats[i] == 0", from: 4, to: 4 },
  { key: "mAgain", line: 5, text: "malloc", from: 10 },
];

// p（省ける）: 動きの進み具合。キーは code・diagram（図が現れる）・diagramOut（しまう）・back（図が戻る）・one（1 が
// 現れる）・oneOut（12 番の「?」が消える）・wrong（赤の輪郭と注記）・filled（「≠ 0」が現れる）・filledOut（11 番と
// 13 番の「?」が消える）・run・runOut・submit・submitOut・callout、MARKS の key、headOut2〜4・headIn2〜4（見出し）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function HeapView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const first = pv(p, "diagram", state >= 2 ? 1 : 0);
  const firstOut = at("diagramOut", 5);
  const back = at("back", 7);
  const diagramStyle =
    back > 0
      ? reveal(back)
      : firstOut > 0
        ? fade(1 - firstOut)
        : reveal(first);
  // 赤の輪郭と注記は、図と一緒にしまい、戻すときは付けない。
  const wrong = back > 0 ? 0 : at("wrong", 4);
  return (
    <Stage>
      <Headings
        texts={[
          "入れていない席の値は、決まっていない",
          "「実行」では、正しく見える",
          "「提出」では、誤った出力になる",
          "入れ忘れの報告は、出ない",
        ]}
        from={[5, 6, 9]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={616} style={reveal(at("code", 2))}>
        <CodeBlock
          block="seats"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </Place>
      <Place x={720} y={149} width={415} style={diagramStyle}>
        <SeatsDiagram
          one={at("one", 3)}
          oneOut={at("oneOut", 3)}
          wrong={wrong}
          filled={at("filled", 8)}
          filledOut={at("filledOut", 8)}
        />
      </Place>
      <Place
        x={720}
        y={149}
        width={415}
        style={inOut(at("run", 5), at("runOut", 7))}
      >
        <CodeBlock block="seats-run" />
      </Place>
      <Place
        x={720}
        y={273}
        width={415}
        style={inOut(at("submit", 6), at("submitOut", 7))}
      >
        <CodeBlock block="seats-submit" />
      </Place>
      <Place x={720} y={433} width={415} style={reveal(at("callout", 10))}>
        <div className="callout warn">
          すべての要素に
          <br />
          値を入れてから読みます。
        </div>
      </Place>
    </Stage>
  );
}
