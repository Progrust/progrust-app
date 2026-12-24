// シーン contents（確保した直後の中身）の見た目の部品。
//
// 左にコード（contents。途中で同じ位置の contents-calloc に入れ替える。違うのは 5 行目だけ）。右の列では、
// 図（y 149）と 2 つの出力（y 149・y 273）を、同じ場所で入れ替える（同時には映さない）。
//
// 状態:
//   1: 見出し 1「確保した直後の中身は、決まっていない」だけ（シーンの先頭）
//   2: ＋ コード contents（c1 の「これは」）
//   3: 5 行目を残し、malloc にマーカー。図（done、矢印、2 つの箱。中は空）（c1 の「malloc で確保し」）
//   4: 9 行目を残し、done[0]・done[1] にマーカー（c1 の「出力してしまう」）
//   5: 図をしまい、contents-run（c2 の「0 と 0」）
//   6: ＋ contents-submit（c3 の「大きな負の値」）
//   7: 2 つの出力を消し、図を戻す。箱の中は「?」。5 行目を残し、malloc にマーカー（c4 の「決まっていない」）
//   8: 見出し 2「calloc なら、全部 0 で始まる」。コードを contents-calloc に入れ替え、全部の行を通常の濃さにする
//      （c6 の「全部を 0 から」）
//   9: 5 行目を残し、calloc にマーカー（c6 の「5 行目」）
//   10: 2, sizeof(int) にマーカー（c7 の「要素数」）
//   11: 箱の「?」が 0 に替わる（c7 の「全部 0」）
//   12: 図をしまい、9 行目を残して、calloc-run（c8 の「実行」）
//   13: ＋ calloc-submit（c8 の「提出」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力は現れる。図と出力の入れ替えは、前が 8 フレームで消えてから、次が現れる。見出しは入れ替える。
//   値の入れ替えは、古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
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
  fade,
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

export const states = 13;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(4, 10);

export function mallocKeep(state: number): number[] | undefined {
  if (state <= 2) return undefined;
  if (state === 3) return [5];
  if (state <= 6) return [9];
  return [5];
}

export function callocKeep(state: number): number[] | undefined {
  if (state <= 8) return undefined;
  if (state <= 11) return [5];
  return [9];
}

const MALLOC_MARKS: readonly StateMark[] = [
  { key: "mMalloc", line: 5, text: "malloc", from: 3, to: 3 },
  { key: "mDone0", line: 9, text: "done[0]", from: 4, to: 6 },
  { key: "mDone1", line: 9, text: "done[1]", from: 4, to: 6 },
  { key: "mAgain", line: 5, text: "malloc", from: 7 },
];

const CALLOC_MARKS: readonly StateMark[] = [
  { key: "mCalloc", line: 5, text: "calloc", from: 9, to: 9 },
  { key: "mArgs", line: 5, text: "2, sizeof(int)", from: 10, to: 11 },
];

const MAIN_TOP = 146;

// p（省ける）: 動きの進み具合。キーは code（contents が現れる）・codeOut・codeCalloc、マーカーの key、
// diagram（図が現れる）・diagramOut（しまう）・back（図が戻る）・diagramOut2（もう一度しまう）・question
// （「?」）・zeroOut（「?」が消える）・zero（0）、run・runOut・submit・submitOut・run2・submit2（出力）、
// headOut2・headIn2（見出し）。mallocDim・callocDim（省ける）: 行を淡くする度合い。
export default function ContentsView({
  state,
  p,
  mallocDim,
  callocDim,
}: {
  state: number;
  p?: Prog;
  mallocDim?: Dim;
  callocDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // 図は、状態 3〜4・7〜11 で映す。
  const first = pv(p, "diagram", state >= 3 ? 1 : 0) * (1 - at("diagramOut", 5));
  const back = pv(p, "back", state >= 7 ? 1 : 0) * (1 - at("diagramOut2", 12));
  const shown = Math.max(first, back);
  // 箱の値は、状態 7 で「?」、状態 11 で 0。
  const question = at("question", 7) * (1 - at("zeroOut", 11));
  const zero = at("zero", 11);
  const cell = [
    { id: "q", text: "?", t: question },
    { id: "0", text: "0", t: zero },
  ];
  // 入れ替えで消える contents は、入れ替える直前の状態のマーカーと淡くした行のままにする。
  const before = Math.min(state, 7);
  return (
    <Stage>
      <Headings
        texts={[
          "確保した直後の中身は、決まっていない",
          "calloc なら、全部 0 で始まる",
        ]}
        from={[8]}
        state={state}
        p={p}
      />
      <div
        className="pos-code"
        style={inOut(at("code", 2), at("codeOut", 8))}
      >
        <CodeBlock
          block="contents"
          marks={stateMarks(MALLOC_MARKS, before, p)}
          lines={dimLines(CODE_LINES, mallocKeep(before), mallocDim)}
        />
      </div>
      <div className="pos-code" style={reveal(at("codeCalloc", 8))}>
        <CodeBlock
          block="contents-calloc"
          marks={stateMarks(CALLOC_MARKS, state, p)}
          lines={dimLines(CODE_LINES, callocKeep(state), callocDim)}
        />
      </div>
      <div className="pos-right" style={fade(shown)}>
        <Diagram label="スタックの main の変数 done が、ヒープの 2 つの要素の先頭を指している。中身は、calloc で確保すると 0 になる">
          <StackRegion />
          <HeapRegion />
          <FrameBox top={MAIN_TOP} vars={1} name="main">
            <VarRow top={MAIN_TOP} name="done" />
          </FrameBox>
          <HeapCells cells={[cell, cell]} />
          <Arrow y1={varCenter(MAIN_TOP, 0)} />
        </Diagram>
      </div>
      <div
        className="pos-right"
        style={inOut(at("run", 5), at("runOut", 7))}
      >
        <CodeBlock block="contents-run" />
      </div>
      <div
        className="pos-right top-273"
        style={inOut(at("submit", 6), at("submitOut", 7))}
      >
        <CodeBlock block="contents-submit" />
      </div>
      <div className="pos-right" style={reveal(at("run2", 12))}>
        <CodeBlock block="calloc-run" />
      </div>
      <div className="pos-right top-273" style={reveal(at("submit2", 13))}>
        <CodeBlock block="calloc-submit" />
      </div>
    </Stage>
  );
}
