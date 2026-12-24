// シーン function（関数から返す）の見た目の部品。
//
// 左にコード（function。途中で同じ位置の function-main に入れ替える。幅 616）、右の列に図。図の下（y 433）に、
// function-output → callout（同時には映さない）。
//
// 状態:
//   1: 見出し 1「確保する処理を、関数に分ける」だけ（シーンの先頭）
//   2: ＋ コード function（k1 の「これは」）
//   3: 5 行目を残し、malloc にマーカー。スタックの枠、main（名前だけ）と make_plan（plan）（k2 の「スタックフレーム」）
//   4: ヒープの枠と 3 つの箱（中は空）、plan からの矢印（k2 の「ヒープ」）
//   5: 9〜11 行目を残し、箱に 5・10・15（k3 の「9 行目」）
//   6: 12 行目を残し、return plan にマーカー（k3 の「12 行目」）
//   7: 見出し 2「ヒープの領域は、戻っても消えない」。make_plan の箱と矢印が消え、ヒープの箱に主役の輪郭
//      （k4 の「戻ると」）
//   8: コードを function-main に入れ替え、全部の行を通常の濃さにする。主役の輪郭を消す（k5 の「次は」）
//   9: 16 行目を残し、goals = make_plan(3) にマーカー（k5 の「16 行目で」）
//   10: main の中に goals の段。goals から先頭の箱への矢印（k5 の「goals に入れる」）
//   11: 20 行目を残し、goals[2] にマーカー。3 つ目の箱に主役の輪郭。function-output（k6 の「20 行目」）
//   12: 見出し 3「受け取った側が、解放する」。function-output を消し、21 行目を残し、free(goals) にマーカー。
//       ヒープの箱を「解放した」の形にする（k8 の「使い終わったら」）
//   13: callout（tip）（k8 の「make_plan の中で」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる。コードの入れ替えは、前が 8 フレームで消えてから、次が 16 フレームで現れる。
//   見出しは入れ替える。make_plan の箱と矢印は 14 フレームで消える。矢印は線を 18 フレームで描く。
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

export const FUNCTION_LINES = lineRange(4, 13);
export const MAIN_LINES = lineRange(15, 22);

export function functionKeep(state: number): number[] | undefined {
  if (state <= 2) return undefined;
  if (state <= 4) return [5];
  if (state === 5) return [9, 10, 11];
  return [12];
}

export function mainKeep(state: number): number[] | undefined {
  if (state <= 8) return undefined;
  if (state <= 10) return [16];
  if (state === 11) return [20];
  return [21];
}

const FUNCTION_MARKS: readonly StateMark[] = [
  { key: "mMalloc", line: 5, text: "malloc", from: 3, to: 5 },
  { key: "mReturn", line: 12, text: "return plan", from: 6 },
];

const MAIN_MARKS: readonly StateMark[] = [
  { key: "mCall", line: 16, text: "goals = make_plan(3)", from: 9, to: 10 },
  { key: "mRead", line: 20, text: "goals[2]", from: 11, to: 11 },
  { key: "mFree", line: 21, text: "free(goals)", from: 12 },
];

const MAKE_TOP = 40;
const MAIN_TOP = 146;
const VALUES = ["5", "10", "15"];

// p（省ける）: 動きの進み具合。キーは code（function が現れる）・codeOut（消える）・codeMain（function-main が
// 現れる）、マーカーの key、stack（スタックの枠と 2 つの箱）・heap（ヒープの枠と箱）・line・head（plan の矢印）・
// v0〜v2（値）・gone（make_plan の箱と矢印が消える）・outline（3 つの箱の主役の輪郭）・outlineOut・goals（goals の段）・
// gLine・gHead（goals の矢印）・third（3 つ目の箱の輪郭）・output・outputOut・freed・callout、
// headOut2・headIn2・headOut3・headIn3（見出し）。functionDim・mainDim（省ける）: 行を淡くする度合い。
export default function FunctionView({
  state,
  p,
  functionDim,
  mainDim,
}: {
  state: number;
  p?: Prog;
  functionDim?: Dim;
  mainDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const gone = at("gone", 7);
  const freed = at("freed", 12);
  const outline = at("outline", 7) * (1 - at("outlineOut", 8));
  const third = at("third", 11) * (1 - freed);
  // 入れ替えで消える function は、入れ替える直前の状態のマーカーと淡くした行のままにする。
  const before = Math.min(state, 7);
  return (
    <Stage>
      <Headings
        texts={[
          "確保する処理を、関数に分ける",
          "ヒープの領域は、戻っても消えない",
          "受け取った側が、解放する",
        ]}
        from={[7, 12]}
        state={state}
        p={p}
      />
      <div
        className="pos-code"
        style={inOut(at("code", 2), at("codeOut", 8))}
      >
        <CodeBlock
          block="function"
          marks={stateMarks(FUNCTION_MARKS, before, p)}
          lines={dimLines(FUNCTION_LINES, functionKeep(before), functionDim)}
        />
      </div>
      <div className="pos-code" style={reveal(at("codeMain", 8))}>
        <CodeBlock
          block="function-main"
          marks={stateMarks(MAIN_MARKS, state, p)}
          lines={dimLines(MAIN_LINES, mainKeep(state), mainDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="make_plan のスタックフレームが消えても、ヒープに確保した領域は残り、main の goals がその先頭を指す">
          <StackRegion t={at("stack", 3)} />
          <HeapRegion t={at("heap", 4)} />
          <g style={fade(1 - gone)}>
            <FrameBox top={MAKE_TOP} vars={1} name="make_plan" t={at("stack", 3)}>
              <VarRow top={MAKE_TOP} name="plan" />
            </FrameBox>
          </g>
          <FrameBox top={MAIN_TOP} vars={1} name="main" t={at("stack", 3)}>
            <VarRow top={MAIN_TOP} name="goals" t={at("goals", 10)} />
          </FrameBox>
          <HeapCells
            cells={VALUES.map((text, i) => [
              { id: "v", text, t: at(`v${i}`, 5) * (1 - freed) },
              { id: "m", text, t: at(`v${i}`, 5) * freed, muted: true },
            ])}
            t={at("heap", 4)}
            freed={freed}
            outline={outline}
            outlineAt={{ index: 2, t: third }}
          />
          <CellsLabel count={3} text="解放した" t={freed} />
          <Arrow
            y1={varCenter(MAKE_TOP, 0)}
            line={at("line", 4)}
            head={at("head", 4)}
            t={1 - gone}
          />
          <Arrow
            y1={varCenter(MAIN_TOP, 0)}
            line={at("gLine", 10)}
            head={at("gHead", 10)}
          />
        </Diagram>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 11), at("outputOut", 12))}
      >
        <CodeBlock block="function-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("callout", 13))}>
        <div className="callout tip">
          ヒープの領域は、アドレスを受け取った側が解放します。
        </div>
      </div>
    </Stage>
  );
}
