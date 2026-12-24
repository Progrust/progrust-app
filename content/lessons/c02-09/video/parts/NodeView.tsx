// シーン node（ノードの構造体）の見た目の部品。
//
// 左の上にコード node（幅 616）、左の下（上端 372）に callout。右に図（このシーンの図には、ヒープの枠と head を
// 出さない）。9 のノードの上に、箱の名前「number」「next」を添える。
//
// 状態:
//   1: H1「ノードは、次のノードを指す」だけ
//   2: ＋ コード（n1 の「これは」）
//   3: 5 行目の number にマーカー。9 のノードの左の箱と名前「number」（n1 の「カードの数」）
//   4: 6 行目の next にもマーカー。右の箱（点）と名前「next」（n1 の「次のノードを指す」）
//   5: 6 行目を残し、struct Node *next にマーカー。中に 3 のノードが現れ、9 から矢印（n2 の「struct Node を指す」）
//   6: 4 行目を残し、Node にマーカー（n3 の「4 行目」）
//   7: 6・7 行目を残し、7 行目の Node にマーカー（n4 の「7 行目」）
//   8: 4 行目と 6 行目を残し、4 行目の Node と 6 行目の struct Node にマーカー（n4 の「4 行目」）
//   9: 6 行目だけを残し、マーカーを消す。callout（warn）（淡くするのは n5 の文頭、callout は「メンバーにする」）
//   10: callout を消す。6 行目の *next にマーカー（n6 の「ポインタなら」）
//   11: H2「最後のノードの next は NULL」。淡い行とマーカーを戻す。右に 7 のノード（右の箱は空）が現れ、3 から
//       矢印（n7。見出しは文頭、ノードは「最後のノード」）
//   12: 7 の右の箱に「NULL」（n7 の「NULL」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −50）。
//
// 動きの指示: 箱と名前は現れる、矢印は描く、見出しと callout は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Box,
  DOT,
  Figure,
  LEFT_W,
  NextArrow,
  Node,
  NODE_X,
  NODE_Y,
  NUL,
  NUM,
  RIGHT_W,
  SMALL,
} from "../components/Figure";
import {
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

export const states = 12;

export const camera: CameraView = { x: 32, y: -50, scale: 1.12 };

export const CODE_LINES = lineRange(4, 7);

export function codeKeep(state: number): number[] | undefined {
  if (state === 5 || state === 9 || state === 10) return [6];
  if (state === 6) return [4];
  if (state === 7) return [6, 7];
  if (state === 8) return [4, 6];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mNumber", line: 5, text: "number", from: 3, to: 4 },
  { key: "mNext", line: 6, text: "next", from: 4 },
  { key: "mMember", line: 6, text: "struct Node *next", from: 5 },
  { key: "mTag", line: 4, text: "Node", from: 6 },
  { key: "mName", line: 7, text: "Node", from: 7 },
  { key: "mTag2", line: 4, text: "Node", from: 8 },
  { key: "mType", line: 6, text: "struct Node", from: 8 },
  { key: "mPointer", line: 6, text: "*next", from: 10 },
];

// 同じ行の同じ字句に重なるマーカーは、後のもの（配列の後ろ）を使う。
function marks(state: number, p: Prog | undefined) {
  const list = stateMarks(MARKS, state, p);
  return list.filter(
    (m, i) =>
      !list.some((n, j) => j > i && n.line === m.line && overlaps(m, n)),
  );
}

function overlaps(a: { text: string }, b: { text: string }) {
  return a.text.includes(b.text) || b.text.includes(a.text);
}

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、left（9 の左の箱と number）・right（右の箱と next）、
// second（3 のノード）・line1・head1、last（7 のノード）・line2・head2、nul、callout・calloutOut、
// headOut2・headIn2。
export default function NodeView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const left = at("left", 3);
  const right = at("right", 4);
  const leftCx = NODE_X[0] + LEFT_W / 2;
  const rightCx = NODE_X[0] + LEFT_W + RIGHT_W / 2;
  return (
    <Stage>
      <Headings
        texts={["ノードは、次のノードを指す", "最後のノードの next は NULL"]}
        from={[11]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="node"
          marks={marks(state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          label={
            state >= 12
              ? "9 のノードの next は 3 を、3 の next は 7 を指し、最後の 7 の next は NULL"
              : state >= 11
                ? "9 のノードの next は 3 を、3 の next は 7 のノードを指している"
                : state >= 5
                  ? "9 のノードの next が、次の 3 のノードを指している"
                  : state >= 4
                    ? "ノードは 2 つの箱で、左の number に 9、右の next にポインタを持つ"
                    : state >= 3
                      ? "ノードの左の箱 number に、カードの数の 9 が入っている"
                      : "図はまだ何も描かれていない"
          }
        >
          {/* 9 のノードは、左の箱と右の箱が別々に現れる。 */}
          <g style={fade(left)}>
            <Box x={NODE_X[0]} cy={NODE_Y} width={LEFT_W} values={[NUM("9")]} />
          </g>
          <g style={fade(right)}>
            <Box
              x={NODE_X[0] + LEFT_W}
              cy={NODE_Y}
              width={RIGHT_W}
              values={[DOT()]}
            />
          </g>
          <g style={fade(left)}>
            <path d={`M ${leftCx} 112 L ${leftCx} ${NODE_Y - 24}`} />
            <text
              className="code"
              x={leftCx}
              y={98}
              textAnchor="middle"
              dominantBaseline="central"
              style={SMALL}
            >
              number
            </text>
          </g>
          <g style={fade(right)}>
            <text
              className="code"
              x={rightCx}
              y={126}
              textAnchor="middle"
              dominantBaseline="central"
              style={SMALL}
            >
              next
            </text>
          </g>
          <Node
            place={1}
            left={[NUM("3")]}
            right={[DOT()]}
            t={at("second", 5)}
          />
          <NextArrow
            from={0}
            to={1}
            line={at("line1", 5)}
            head={at("head1", 5)}
          />
          <Node
            place={2}
            left={[NUM("7")]}
            right={[NUL(at("nul", 12))]}
            t={at("last", 11)}
          />
          <NextArrow
            from={1}
            to={2}
            line={at("line2", 11)}
            head={at("head2", 11)}
          />
        </Figure>
      </div>
      <div
        className="pos-code top-372"
        style={inOut(at("callout", 9), at("calloutOut", 10))}
      >
        <div className="callout warn">
          <code>struct Node next;</code> とは書けません。
          <br />
          中に自分が入り続けて、
          <br />
          大きさが決まらないからです。
        </div>
      </div>
    </Stage>
  );
}
