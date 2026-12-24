// シーン free（すべて解放する）の見た目の部品。
//
// 左にコード free（7 行）。右に図（はじめから head → 9 → 7 → NULL とヒープの枠。中の置き場所は空で、9 から 7 へは
// 長い水平の矢印）、右の下に callout。この図の head は、関数の引数の head。
//
// 状態:
//   1: H1「次を覚えてから、1 つずつ解放する」と図
//   2: ＋ コード（f2 の「これは」。f1 は画面を変えない）
//   3: 20 行目を残し、next = head->next にマーカー。7 の下に next と矢印（f3 の「20 行目」。箱と矢印は
//      「変数の next」）
//   4: 21 行目を残し、free(head) にマーカー。9 が破線の灰になり、9 から 7 への矢印が消える（f4 の「21 行目」）
//   5: 22 行目を残し、head = next にマーカー。head の矢印の先が 7 へ移る（f4 の「22 行目」）
//   6: 7 も破線の灰になり、next を消す。続けて head の箱が NULL になり、矢印が消える。19 行目を残し、
//      head != NULL にマーカー（f5 の「7 も」。head とマーカーは「NULL」）
//   7: 20・21 行目を残し、next = head->next と free(head) にマーカー。callout（ng）（f6 の「次を覚えずに」）
//   8: 淡い行とマーカーを戻し、callout を消す。先頭だけを解放した図: 7 は実線（7 と NULL）、9 は破線の灰、
//      9 から 7 への矢印は無い。head の箱は点に戻り、破線の 9 へ矢印。next は出さない（f7 の「先頭だけ」）
//   9: 7 のノードに赤の輪郭。callout（warn）（f7 の「たどり着けなくなり」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: head の矢印の先は「移る」、解放は破線の灰への切り替え、矢印は描く・消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  DOT,
  Figure,
  Head,
  Heap,
  LEFT_W,
  NextArrow,
  Node,
  NODE_X,
  NODE_Y,
  NUL,
  NUM,
  Outline,
  RIGHT_W,
  swapIn,
  swapOut,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(18, 24);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [20];
  if (state === 4) return [21];
  if (state === 5) return [22];
  if (state === 6) return [19];
  if (state === 7) return [20, 21];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mKeep", line: 20, text: "next = head->next", from: 3 },
  { key: "mFree", line: 21, text: "free(head)", from: 4 },
  { key: "mStep", line: 22, text: "head = next", from: 5 },
  { key: "mCond", line: 19, text: "head != NULL", from: 6 },
  { key: "mKeep2", line: 20, text: "next = head->next", from: 7 },
  { key: "mFree2", line: 21, text: "free(head)", from: 7 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、next・nextLine・nextHead（下の next）、freed9、
// longOut（9 から 7 への矢印が消える）、headAt（head の指す置き場所。0 → 2 → 0）、freed7、nextOut、
// nul（head の NULL。0 → 1 → 0）、callout・calloutOut、outline、warn。
export default function FreeView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const freed9 = at("freed9", 4);
  const freed7 = pv(p, "freed7", state === 6 || state === 7 ? 1 : 0);
  const nul = pv(p, "nul", state === 6 || state === 7 ? 1 : 0);
  const headAt = pv(p, "headAt", state >= 5 && state <= 7 ? 2 : 0);
  return (
    <Stage>
      <Headings
        texts={["次を覚えてから、1 つずつ解放する"]}
        from={[]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="free"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          label={
            state >= 8
              ? "head が指す先頭の 9 だけが解放され、7 はどこからも指されずにヒープに残っている"
              : state >= 6
                ? "9 と 7 のノードはどちらも解放され、head は NULL"
                : state >= 5
                  ? "9 は解放され、head と next は残っている 7 を指している"
                  : state >= 4
                    ? "head の指す 9 は解放され、次の 7 は next が覚えている"
                    : state >= 3
                      ? "head は 9 を指し、変数の next が次の 7 のアドレスを覚えている"
                      : "head は先頭の 9 を指し、9 の next は 7 を指して、7 の next は NULL"
          }
        >
          <Heap />
          <Node place={0} left={[NUM("9")]} right={[DOT()]} freed={freed9} />
          <NextArrow from={0} to={2} t={1 - at("longOut", 4)} />
          <Node place={2} left={[NUM("7")]} right={[NUL()]} freed={freed7} />
          <Outline
            x={NODE_X[2]}
            cy={NODE_Y}
            width={LEFT_W + RIGHT_W}
            tone="ng"
            t={at("outline", 9)}
          />
          <Head
            values={[DOT(swapOut(nul)), NUL(swapIn(nul))]}
            at={headAt}
            arrow={swapOut(nul)}
          />
          <Var
            name="next"
            at={2}
            t={at("next", 3) * (1 - at("nextOut", 6))}
            line={at("nextLine", 3)}
            head={at("nextHead", 3)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-443"
        style={inOut(at("callout", 7), at("calloutOut", 8))}
      >
        <div className="callout ng">
          解放した領域から、
          <br />
          次のアドレスを
          <br />
          読んではいけません。
        </div>
      </div>
      <div className="pos-right top-443" style={reveal(at("warn", 9))}>
        <div className="callout warn">
          残りのノードは、
          <br />
          もう解放できません。
        </div>
      </div>
    </Stage>
  );
}
