// シーン remove（途中のノードを抜く）の見た目の部品。
//
// 左にコード remove（8 行）。右に図（はじめから head → 9 → 3 → 7 → NULL とヒープの枠）、右の下に callout。
//
// 状態:
//   1: H1「1 つ前のノードから、つなぎ直す」と図
//   2: ＋ コード（r1 の「これは」）
//   3: 9 行目を残し、Node *prev にマーカー。9 の下に prev と矢印（r2 の「prev」）
//   4: 10 行目を残し、target = prev->next にマーカー。3 の下に target と矢印（r2 の「10 行目」）
//   5: 11〜13 行目を残し、12 行目の return にマーカー（r3 の「12 行目」）
//   6: 14 行目を残し、prev->next = target->next にマーカー。9 から 3 への矢印が消え、3 を飛ばす矢印が 7 を指す
//      （r4 の「14 行目」。矢印は「飛ばして」）
//   7: 15 行目を残し、free(target) にマーカー。3 のノードが破線の灰になり、3 から 7 への矢印が消える
//      （r5 の「15 行目」。ノードは「解放します」）
//   8: 14・15 行目を残し、マーカーなし。callout（warn）（r6 の「先に 3 を」）
//   9: 14 行目を残し、prev->next にマーカー。callout を info に入れ替える（r7 の「1 つ前のノードの next」。
//      callout は「別のポインタ」）
//   10: H2「先頭を抜くときは、head を進める」。callout・マーカー・淡い行・prev・target を消し、head の箱に章カラーの
//       輪郭（r8 の「先頭を抜く」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: 変数と callout は現れる、矢印は描く、見出しと callout は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  DOT,
  Figure,
  Head,
  Heap,
  NextArrow,
  Node,
  NUL,
  NUM,
  SkipArrow,
  Var,
} from "../components/Figure";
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

export const states = 10;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(9, 16);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9];
  if (state === 4) return [10];
  if (state === 5) return [11, 12, 13];
  if (state === 6 || state === 9) return [14];
  if (state === 7) return [15];
  if (state === 8) return [14, 15];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mPrev", line: 9, text: "Node *prev", from: 3 },
  { key: "mTarget", line: 10, text: "target = prev->next", from: 4 },
  { key: "mReturn", line: 12, text: "return", from: 5 },
  { key: "mLink", line: 14, text: "prev->next = target->next", from: 6 },
  { key: "mFree", line: 15, text: "free(target)", from: 7 },
  { key: "mPrevNext", line: 14, text: "prev->next", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、prev・prevLine・prevHead、target・targetLine・
// targetHead、oldOut（9 から 3 への矢印が消える）、skip・skipHead、freed（3 のノード）、nextOut（3 から 7 への
// 矢印が消える）、warn・warnOut、info・infoOut、varsOut（prev・target が消える）、outline（head の輪郭）、
// headOut2・headIn2。
export default function RemoveView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const oldOut = at("oldOut", 6);
  const vars = 1 - at("varsOut", 10);
  return (
    <Stage>
      <Headings
        texts={[
          "1 つ前のノードから、つなぎ直す",
          "先頭を抜くときは、head を進める",
        ]}
        from={[10]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="remove"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          label={
            state >= 10
              ? "head の指す先頭を抜くときは、head が次のノードを指すようにする"
              : state >= 7
                ? "9 の next は 7 を指し、外れた 3 のノードは解放された"
                : state >= 6
                  ? "9 の next は 3 を飛ばして 7 を指し、3 はつながりから外れたがヒープに残っている"
                  : state >= 4
                    ? "prev は 9 を、target は次の 3 を指している"
                    : state >= 3
                      ? "prev が先頭の 9 を指している"
                      : "head は先頭の 9 を指し、9、3、7 の順につながって、7 の next は NULL"
          }
        >
          <Heap />
          <Node place={0} left={[NUM("9")]} right={[DOT()]} />
          <NextArrow from={0} to={1} t={1 - oldOut} />
          <SkipArrow line={at("skip", 6)} head={at("skipHead", 6)} />
          <Node
            place={1}
            left={[NUM("3")]}
            right={[DOT()]}
            freed={at("freed", 7)}
          />
          <NextArrow from={1} to={2} t={1 - at("nextOut", 7)} />
          <Node place={2} left={[NUM("7")]} right={[NUL()]} />
          <Head values={[DOT()]} outline={at("outline", 10)} />
          <Var
            name="prev"
            at={0}
            t={at("prev", 3) * vars}
            line={at("prevLine", 3)}
            head={at("prevHead", 3)}
          />
          <Var
            name="target"
            at={1}
            t={at("target", 4) * vars}
            line={at("targetLine", 4)}
            head={at("targetHead", 4)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-443"
        style={inOut(at("warn", 8), at("warnOut", 9))}
      >
        <div className="callout warn">
          つなぎ直してから、
          <br />
          解放します。
        </div>
      </div>
      <div
        className="pos-right top-443"
        style={inOut(at("info", 9), at("infoOut", 10))}
      >
        <div className="callout info">
          探しながらたどるときは、
          <br />1 つ前も覚えておきます。
        </div>
      </div>
    </Stage>
  );
}
