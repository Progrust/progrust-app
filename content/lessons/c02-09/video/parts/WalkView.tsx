// シーン walk（先頭からたどる）の見た目の部品。
//
// 左の上にコード walk（5 行）、左の下（上端 404）に出力 walk-output。右に図（はじめから head → 9 → 3 → 7 → NULL
// とヒープの枠）、右の下に callout。出力は、3 行分の高さで置き、行を 1 つずつ見せる。
//
// 状態:
//   1: H1「先頭から、next を順にたどる」と図
//   2: ＋ コード（w1 の「これは」）
//   3: 39 行目を残し、p = head にマーカー。9 の下に p と矢印（w2 の「39 行目」）
//   4: 41 行目を残し、p->number にマーカー。9 の左の箱に章カラーの輪郭。出力の枠と 1 行目の 9
//      （w3 の「41 行目」。出力は「9 を出力」）
//   5: 42 行目を残し、p = p->next にマーカー。輪郭を消し、p が 3 の下へ移る（w4 の「42 行目」。移るのは
//      「3 に進みます」）
//   6: 出力の 2 行目の 3、p が 7 の下へ移り、3 行目の 7。41・42 行目を残す（w5 の「7 まで進みます」）
//   7: 40 行目を残し、p != NULL にマーカー。p の箱が NULL になり、矢印が消える（w5 の「p も NULL」。マーカーは
//      「40 行目」）
//   8: 淡い行とマーカーを戻す。p を消す（w6 の文頭）
//   9: 39 行目を残し、*p にマーカー。9 の下に、また p と矢印（w7 の「39 行目」）
//   10: 淡い行とマーカーを戻し、出力を消す（w8 の文頭）
//   11: callout（info）（w8 の「連結リストでは」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: p は「移る」、矢印は「描く」、出力の行と callout は現れる。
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

export const states = 11;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(39, 43);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 9) return [39];
  if (state === 4) return [41];
  if (state === 5) return [42];
  if (state === 6) return [41, 42];
  if (state === 7) return [40];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mStart", line: 39, text: "p = head", from: 3 },
  { key: "mNumber", line: 41, text: "p->number", from: 4 },
  { key: "mStep", line: 42, text: "p = p->next", from: 5 },
  { key: "mCond", line: 40, text: "p != NULL", from: 7 },
  { key: "mDecl", line: 39, text: "*p", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、var（p の箱）・line・head、outline、output（出力の
// 枠と 1 行目）、out2・out3（出力の 2・3 行目が出ている。0 か 1）、pAt（p の指す置き場所。0 → 1 → 2）、
// nul（p の箱の NULL）、varOut、var2・line2・head2（また出す p）、outputOut、callout。
export default function WalkView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const pAt = pv(p, "pAt", state >= 6 ? 2 : state >= 5 ? 1 : 0);
  const nul = at("nul", 7);
  const out2 = at("out2", 6);
  const out3 = at("out3", 6);
  return (
    <Stage>
      <Headings
        texts={["先頭から、next を順にたどる"]}
        from={[]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="walk"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div
        className="pos-code top-404"
        style={inOut(at("output", 4), at("outputOut", 10))}
      >
        <CodeBlock
          block="walk-output"
          lines={{
            2: { typed: out2 > 0 ? 1 : 0 },
            3: { typed: out3 > 0 ? 1 : 0 },
          }}
        />
      </div>
      <div className="pos-right">
        <Figure
          label={
            state >= 9
              ? "head は先頭の 9 を指したままで、別のポインタの p も 9 を指している"
              : state >= 8
                ? "head は先頭の 9 を指し、9、3、7 の順につながって、7 の next は NULL"
                : state >= 7
                  ? "7 の next が NULL なので、p も NULL になり、何も指していない"
                  : state >= 6
                    ? "p は 7 のノードを指し、head は先頭の 9 を指したまま"
                    : state >= 5
                      ? "p は 3 のノードを指し、head は先頭の 9 を指したまま"
                      : state >= 3
                        ? "head と p が、先頭の 9 のノードを指している"
                        : "head は先頭の 9 を指し、9、3、7 の順につながって、7 の next は NULL"
          }
        >
          <Heap />
          <Node place={0} left={[NUM("9")]} right={[DOT()]} />
          <NextArrow from={0} to={1} />
          <Node place={1} left={[NUM("3")]} right={[DOT()]} />
          <NextArrow from={1} to={2} />
          <Node place={2} left={[NUM("7")]} right={[NUL()]} />
          <Outline
            x={NODE_X[0]}
            cy={NODE_Y}
            width={LEFT_W}
            tone="primary"
            t={pv(p, "outline", state === 4 ? 1 : 0)}
          />
          <Head values={[DOT()]} />
          <Var
            name="p"
            at={pAt}
            t={at("var", 3) * (1 - at("varOut", 8))}
            values={[DOT(swapOut(nul)), NUL(swapIn(nul))]}
            line={at("line", 3)}
            head={at("head", 3)}
            arrow={swapOut(nul)}
          />
          <Var
            name="p"
            at={0}
            t={at("var2", 9)}
            line={at("line2", 9)}
            head={at("head2", 9)}
          />
        </Figure>
      </div>
      <div className="pos-right top-443" style={reveal(at("callout", 11))}>
        <div className="callout info">
          連結リストには、
          <br />
          途中のノードをすぐに
          <br />
          読む方法がありません。
        </div>
      </div>
    </Stage>
  );
}
