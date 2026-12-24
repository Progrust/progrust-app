// シーン use（使って解放する）の見た目の部品。
//
// 左にコード（use。幅 616）、右の列に図（alloc の最後の形。「12 バイト」は出さない）。図の下（y 433）に、
// use-output → callout（同時には映さない）。
//
// 状態:
//   1: 見出し 1「配列と同じ書き方で、読み書きできる」と図（シーンの先頭）
//   2: ＋ コード（u1 の「これは」）
//   3: 12 行目を残し、plan[i] にマーカー（u2 の「12 行目」）
//   4: 箱に、左から 5・10・15（u3 の「1 日目が 5 回」から順に）
//   5: 14 行目を残し、plan[days - 1] にマーカー。use-output（u3 の「実行すると」）
//   6: 見出し 2「使い終わったら、自分で解放する」。use-output を消し、15 行目を残し、free(plan) にマーカー
//      （u4 の「使い終わったら」）
//   7: ヒープの 3 つの箱を破線と灰の文字にし、「解放した」（u4 の「解放と呼びます」）
//   8: callout（warn）（u6 の「メモリリーク」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる。出力が消えるのは 8 フレーム。見出しは入れ替える。淡くするのは 8 フレーム。
//   値は 12 フレームで、左から順に現れる。箱は 14 フレームで破線に変わる。plan からの矢印は、解放の後も残す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  CellsLabel,
  Diagram,
  FrameBox,
  HeapCells,
  HeapRegion,
  StackRegion,
  varCenter,
  VarRow,
} from "../components/HeapDiagram";
import {
  bodyCamera,
  dimLines,
  Headings,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(11, 16);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 2) return undefined;
  if (state <= 4) return [12];
  if (state === 5) return [14];
  return [15];
}

export const MARKS: readonly StateMark[] = [
  { key: "mIndex", line: 12, text: "plan[i]", from: 3, to: 4 },
  { key: "mLast", line: 14, text: "plan[days - 1]", from: 5, to: 5 },
  { key: "mFree", line: 15, text: "free(plan)", from: 6 },
];

const MAIN_TOP = 98;
const VALUES = ["5", "10", "15"];

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS の key、v0〜v2（値）・output・outputOut・freed
// （破線の箱と灰の値、「解放した」）・callout、headOut2・headIn2（見出し）。codeDim（省ける）: 行を淡くする度合い。
export default function UseView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const freed = at("freed", 7);
  return (
    <Stage>
      <Headings
        texts={[
          "配列と同じ書き方で、読み書きできる",
          "使い終わったら、自分で解放する",
        ]}
        from={[6]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="use"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="スタックの main の変数 plan が指す、ヒープの 3 つの要素に、5、10、15 が入る。解放すると、3 つの要素は使えなくなる">
          <StackRegion />
          <HeapRegion />
          <FrameBox top={MAIN_TOP} vars={2} name="main">
            <VarRow
              top={MAIN_TOP}
              name="days"
              values={[{ id: "3", text: "3", t: 1 }]}
            />
            <VarRow top={MAIN_TOP} row={1} name="plan" />
          </FrameBox>
          <HeapCells
            cells={VALUES.map((text, i) => [
              { id: "v", text, t: at(`v${i}`, 4) * (1 - freed) },
              { id: "m", text, t: at(`v${i}`, 4) * freed, muted: true },
            ])}
            freed={freed}
          />
          <CellsLabel count={3} text="解放した" t={freed} />
          <Arrow y1={varCenter(MAIN_TOP, 1)} />
        </Diagram>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 5), at("outputOut", 6))}
      >
        <CodeBlock block="use-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("callout", 8))}>
        <div className="callout warn">
          解放しないままにすると、メモリリークになります。
        </div>
      </div>
    </Stage>
  );
}
