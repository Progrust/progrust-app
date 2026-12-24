// シーン add（先頭に加える）の見た目の部品。
//
// 左にコード add（11 行）。右に図、右の下に callout。ヒープの枠は状態 4 で出す。
//
// 状態:
//   1: H1「先頭に、新しいノードを加える」だけ
//   2: ＋ コード（a1 の「これは」）
//   3: 28 行目を残し、head にマーカー。図に head の箱（中は NULL）（a2 の「28 行目」。NULL は「NULL」）
//   4: 29・30 行目を残し、30 行目の malloc(sizeof(Node)) にマーカー。ヒープの枠と、右に「?」「?」のノード、
//      下に node と矢印（a3 の「30 行目」）
//   5: 31〜34 行目を残し、32 行目の free_list(head) にマーカー（a4 の「32 行目」）
//   6: 35 行目を残し、node->number にマーカー。左の箱が「?」から 7（a5 の「35 行目」）
//   7: 36 行目を残し、node->next = head にマーカー。右の箱が「?」から NULL（a5 の「36 行目」。
//       箱は「NULL」）
//   8: 37 行目を残し、head = node にマーカー。head の箱が点になり、右のノードへ矢印（a6 の「37 行目」）
//   9: 30・35 行目を残し、マーカーなし。中に 3 と「?」のノード。node がその下へ移る（a7 の「次の 3」）
//   10: 36 行目を残し、node->next = head にマーカー。3 の「?」が点になり、7 へ矢印（a7 の「36 行目」）
//   11: 37 行目を残し、head = node にマーカー。head の矢印の先が 3 へ移る（a7 の「37 行目」）
//   12: 淡い行とマーカーを戻す。左に 9 のノードと 3 への矢印、head の先が 9 へ移る。node は消す
//       （a8 の「9 も同じ」）
//   13: 36・37 行目を残し、node->next = head と head = node にマーカー。callout（warn）（a9 の「36 行目」。
//       callout は「先に head」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示: node の移動と head の矢印の先は「移る」。新しい矢印は「描く（線・矢印）」。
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
  swapIn,
  swapOut,
  UNKNOWN,
  Var,
} from "../components/Figure";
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

export const states = 13;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(28, 38);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [28];
  if (state === 4) return [29, 30];
  if (state === 5) return [31, 32, 33, 34];
  if (state === 6) return [35];
  if (state === 7 || state === 10) return [36];
  if (state === 8 || state === 11) return [37];
  if (state === 9) return [30, 35];
  if (state === 13) return [36, 37];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mHead", line: 28, text: "head", from: 3 },
  { key: "mMalloc", line: 30, text: "malloc(sizeof(Node))", from: 4 },
  { key: "mFree", line: 32, text: "free_list(head)", from: 5 },
  { key: "mNumber", line: 35, text: "node->number", from: 6 },
  { key: "mNext", line: 36, text: "node->next = head", from: 7 },
  { key: "mSet", line: 37, text: "head = node", from: 8 },
  { key: "mNext2", line: 36, text: "node->next = head", from: 10 },
  { key: "mSet2", line: 37, text: "head = node", from: 11 },
  { key: "mNext3", line: 36, text: "node->next = head", from: 13 },
  { key: "mSet3", line: 37, text: "head = node", from: 13 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、head（head の箱）・nul（中の NULL）、heap、
// node7（右のノード）・node（下の node）・nodeLine・nodeHead、v7（左の箱の 7）、n7（右の箱の NULL）、
// headDot・headLine・headHead、node3（中のノード）・nodeAt（node が指す置き場所。2 → 1）、d3（3 の点）・line3・
// head3、headAt（head の指す置き場所。2 → 1 → 0）、node9・line9・head9、nodeOut、callout。
export default function AddView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const v7 = at("v7", 6);
  const n7 = at("n7", 7);
  const headDot = at("headDot", 8);
  const d3 = at("d3", 10);
  const headAt = pv(p, "headAt", state >= 12 ? 0 : state >= 11 ? 1 : 2);
  const nodeAt = pv(p, "nodeAt", state >= 9 ? 1 : 2);
  return (
    <Stage>
      <Headings
        texts={["先頭に、新しいノードを加える"]}
        from={[]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="add"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          label={
            state >= 12
              ? "head は先頭の 9 を指し、9、3、7 の順につながって、7 の next は NULL"
              : state >= 11
                ? "head は 3 を指し、3 の next は 7 を指し、node は 3 を指している"
                : state >= 10
                  ? "head は 7 を指し、node が指す 3 の next は、いまの先頭の 7 を指している"
                  : state >= 9
                    ? "head は 7 を指し、node は新しく確保した 3 のノードを指している。next は決まっていない"
                    : state >= 8
                      ? "head と node が、next が NULL の 7 のノードを指している"
                      : state >= 7
                        ? "node が指すノードは、number が 7 で、next が NULL。head は NULL"
                        : state >= 6
                          ? "node が指すノードの number が 7 になり、next は決まっていない。head は NULL"
                          : state >= 4
                            ? "node がヒープに確保した中身の決まっていないノードを指し、head は NULL"
                            : state >= 3
                              ? "ポインタの head は NULL"
                              : "図はまだ何も描かれていない"
          }
        >
          <Heap t={at("heap", 4)} />
          <Node
            place={0}
            left={[NUM("9")]}
            right={[DOT()]}
            t={at("node9", 12)}
          />
          <NextArrow
            from={0}
            to={1}
            line={at("line9", 12)}
            head={at("head9", 12)}
          />
          <Node
            place={1}
            left={[NUM("3")]}
            right={[UNKNOWN(swapOut(d3)), DOT(swapIn(d3))]}
            t={at("node3", 9)}
          />
          <NextArrow
            from={1}
            to={2}
            line={at("line3", 10)}
            head={at("head3", 10)}
          />
          <Node
            place={2}
            left={[UNKNOWN(swapOut(v7)), NUM("7", swapIn(v7))]}
            right={[UNKNOWN(swapOut(n7)), NUL(swapIn(n7))]}
            t={at("node7", 4)}
          />
          <Head
            t={at("head", 3)}
            values={[NUL(at("nul", 3) * swapOut(headDot)), DOT(swapIn(headDot))]}
            at={headAt}
            line={at("headLine", 8)}
            head={at("headHead", 8)}
          />
          <Var
            name="node"
            at={nodeAt}
            t={at("node", 4) * (1 - at("nodeOut", 12))}
            line={at("nodeLine", 4)}
            head={at("nodeHead", 4)}
          />
        </Figure>
      </div>
      <div className="pos-right top-443" style={reveal(at("callout", 13))}>
        <div className="callout warn">
          先に head を変えると、
          <br />
          それまでのノードに
          <br />
          たどり着けなくなります。
        </div>
      </div>
    </Stage>
  );
}
