// シーン alloc（malloc で確保する）の見た目の部品。
//
// 左にコード（alloc。幅 616）、右の列に図（高さ 252）。図の下（y 433）に callout。
//
// 状態:
//   1: 見出し 1「必要な大きさは、実行中に決まることもある」だけ（シーンの先頭）
//   2: ＋ コード（2〜7 行目。m2 の「これは」）
//   3: 6 行目を残し、&days にマーカー。図の main の箱と days（中は空）（m2 の「日数を読み」）
//   4: 見出し 2「malloc で、ヒープに領域を確保する」。7 行目を残し、malloc にマーカー（m3 の「7 行目」）
//   5: 2 行目を残し、<stdlib.h> にマーカー（m4 の「2 行目」）
//   6: 7 行目を残し、days * sizeof(int) にマーカー。days に 3（m5 の「渡すのは」）
//   7: main の箱の周りに、スタックの枠（m6 の「main の変数があるスタック」）
//   8: ヒープの枠、3 つの箱、「12 バイト」（m6 の「ヒープという場所」）
//   9: main の中に plan の段。plan から先頭の箱への矢印（m7 の「ポインタの plan」）
//   10: 見出し 3「確保できたかを、使う前に確かめる」（m8 の「ただし」）
//   11: 8〜10 行目を差し込み、この 3 行を残す。plan == NULL にマーカー（m9 の「8 行目」）
//   12: return 1 にマーカー。callout（tip）（m9 の「9 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・callout は現れる（16 フレーム、下から 16px）。見出しは入れ替える。淡くするのは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の部品は 12 フレームで現れる。
//   矢印は線を 18 フレームで描く。8〜10 行目は、行の間を 8 フレームで開けてから、1 行ずつ入力する。
import { CodeBlock, type CameraView, type LinesSpec } from "../../../../../src/video";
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
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 12;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(2, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 2) return undefined;
  if (state === 3) return [6];
  if (state === 4) return [7];
  if (state === 5) return [2];
  if (state <= 10) return [7];
  return [8, 9, 10];
}

export const MARKS: readonly StateMark[] = [
  { key: "mDays", line: 6, text: "&days", from: 3, to: 3 },
  { key: "mMalloc", line: 7, text: "malloc", from: 4, to: 4 },
  { key: "mStdlib", line: 2, text: "<stdlib.h>", from: 5, to: 5 },
  { key: "mSize", line: 7, text: "days * sizeof(int)", from: 6, to: 10 },
  { key: "mNull", line: 8, text: "plan == NULL", from: 11, to: 11 },
  { key: "mReturn", line: 9, text: "return 1", from: 12 },
];

const MAIN_TOP = 98;

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS の key、main（main の箱と days）・three（days の 3）・
// stack（スタックの枠）・heap（ヒープの枠、箱、「12 バイト」）・plan（plan の段）・line・head（矢印）・open
// （8〜10 行目の間を開ける）・typed8〜typed10（入力）・callout、headOut2・headIn2・headOut3・headIn3（見出し）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function AllocView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const open = at("open", 11);
  const lines: Record<number, LinesSpec[number]> = {
    ...dimLines(CODE_LINES, codeKeep(state), codeDim),
  };
  // 8〜10 行目は、差し込むまで高さを持たない。
  for (const n of [8, 9, 10]) {
    lines[n] = { ...lines[n], open, typed: at(`typed${n}`, 11) };
  }
  return (
    <Stage>
      <Headings
        texts={[
          "必要な大きさは、実行中に決まることもある",
          "malloc で、ヒープに領域を確保する",
          "確保できたかを、使う前に確かめる",
        ]}
        from={[4, 10]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="alloc"
          marks={stateMarks(MARKS, state, p)}
          lines={lines}
        />
      </div>
      <div className="pos-right">
        <Diagram label="スタックの main の変数 plan が、ヒープに確保した int 3 つ分の領域の先頭を指している">
          <StackRegion t={at("stack", 7)} />
          <HeapRegion t={at("heap", 8)} />
          <FrameBox top={MAIN_TOP} vars={2} name="main" t={at("main", 3)}>
            <VarRow
              top={MAIN_TOP}
              name="days"
              values={[{ id: "3", text: "3", t: at("three", 6) }]}
            />
            <VarRow top={MAIN_TOP} row={1} name="plan" t={at("plan", 9)} />
          </FrameBox>
          <HeapCells cells={[[], [], []]} t={at("heap", 8)} />
          <CellsLabel count={3} text="12 バイト" t={at("heap", 8)} />
          <Arrow
            y1={varCenter(MAIN_TOP, 1)}
            line={at("line", 9)}
            head={at("head", 9)}
          />
        </Diagram>
      </div>
      <div className="pos-right top-433" style={reveal(at("callout", 12))}>
        <div className="callout tip">
          領域を使う前に、
          <br />
          <code>NULL</code> でないことを
          <br />
          確かめます。
        </div>
      </div>
    </Stage>
  );
}
