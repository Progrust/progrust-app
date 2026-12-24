// シーン move（realloc で広げる）の見た目の部品。
//
// 左にコード（move、後半は move-after。幅 616）、右の列に図。図の右はヒープの枠（上の段が元の領域の箱 2 つ、
// 下の段が広げた後の箱 4 つ）、左はポインタの変数 old（上の段と同じ高さ）と p（下の段と同じ高さ）。
// 最後は、図を消して、右の列に出力を 2 つ（move-run、その下に move-submit）置く。
//
// 状態:
//   1: 見出し 1 だけ（r1）
//   2: ＋ callout A（info。コードの位置）（r1 の「でも」。r2 は画面を変えない）
//   3: callout A を消し、コード move を出す（r3 の「これは」）
//   4: ヒープの枠、上の段の箱 2 つ（空）、「2 周分」。5 行目の malloc にマーカー（r3 の「2 周分の領域」）
//   5: 9・10 行目を残し、62 と 65 にマーカー。上の段に 62、65（r3b の「62 秒」「65 秒」）
//   6: 11 行目を残し、(void *)old にマーカー。old の変数と、上の段への矢印（r3b の「11 行目」）
//   7: コードを move-after に入れ替える（r4 の「次は」）
//   8: 13 行目を残し、realloc にマーカー（r4 の「13 行目」）
//   9: 13 行目の old と 4 * sizeof(int) にマーカー（r5 の「広げたい領域」「広げた後の大きさ」）
//   10: 見出し 2。下の段の箱 4 つ（空）と「4 周分」。マーカーを消す（r6 の「別の場所に」）
//   11: 下の段の先頭 2 つに 62、65（r6 の「コピーされ」）
//   12: 上の段を「解放された」見た目にし、old の矢印も灰の破線にする（r6 の「元の領域は解放」）
//   13: 13 行目の int *p にマーカー。p の変数と、下の段への矢印（r7 の「ポインタの p」）
//   14: 下の段の残り 2 つに「?」（r8 の「決まっていません」）
//   15: 18 行目を残し、p[2] にマーカー。3 つ目の「?」が 61 に（r8 の「18 行目」「61 秒」）
//   16: 14〜17 行目を残し、p == NULL、続けて free(old) にマーカー。callout B（warn。右の列の下の段）。
//       図は広げられなかったときの様子にする（下の段の箱と「4 周分」、p の変数と矢印を消し、上の段と old の
//       矢印を元の見た目に戻す。状態 9 の図と同じ）（r9 の「広げられないと」「15 行目」）
//   17: 図と callout B を消し、行を全部通常の濃さに戻す。右の列の上端に move-run（r10 の「出力の 1 行目」）
//   18: move-run の下に move-submit（r11 の「「提出」」。r12 は画面を変えない）
//   19: 見出し 3。13 行目の int *p にマーカー（r13 の「だから」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（消えるのは 8 フレーム）。コードの入れ替えは、前が消えてから次が現れる。
//   見出しは入れ替える。図の部品は 12 フレームで現れる。矢印は線を描く。値は、前の値が消えてから、次の値が
//   現れる。解放された見た目へは 14 フレーム。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Cells,
  Dot,
  Figure,
  Name,
  Note,
  Region,
  ValueBox,
} from "../components/Figure";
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

export const states = 19;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(5, 11);
export const AFTER_LINES = lineRange(13, 19);

export function codeKeep(state: number): number[] | undefined {
  if (state === 5) return [9, 10];
  if (state === 6) return [11];
  return undefined;
}

export function afterKeep(state: number): number[] | undefined {
  if (state <= 7 || state >= 17) return undefined;
  if (state <= 14) return [13];
  if (state === 15) return [18];
  return [14, 15, 16, 17];
}

export const MARKS: readonly StateMark[] = [
  { key: "mMalloc", line: 5, text: "malloc", from: 4 },
  { key: "m62", line: 9, text: "62", from: 5 },
  { key: "m65", line: 10, text: "65", from: 5 },
  { key: "mVoid", line: 11, text: "(void *)old", from: 6 },
];

export const AFTER_MARKS: readonly StateMark[] = [
  { key: "mRealloc", line: 13, text: "realloc", from: 8 },
  { key: "mOld", line: 13, text: "old", from: 9 },
  { key: "mSize", line: 13, text: "4 * sizeof(int)", from: 9 },
  { key: "mP", line: 13, text: "int *p", from: 13, to: 14 },
  { key: "mP2", line: 18, text: "p[2]", from: 15 },
  { key: "mNull", line: 14, text: "p == NULL", from: 16 },
  { key: "mFree", line: 15, text: "free(old)", from: 16 },
  { key: "mReturned", line: 13, text: "int *p", from: 19 },
];

// 右のヒープの枠と、要素の箱。
const HEAP_X = 182;
const HEAP_W = 233;
const CELL_W = 48;
const CELL_X = 203;
const UPPER_Y = 90;
const LOWER_Y = 204;
// 左のポインタの変数。
const NAME_X = 12;
const PTR_X = 60;
const PTR_W = 48;
const DOT_X = PTR_X + PTR_W / 2;

// p（省ける）: 動きの進み具合。キーは calloutA・calloutAOut・code（move が現れる）・codeOut（move が消える）・
// codeAfter（move-after が現れる）・MARKS と AFTER_MARKS の key、heap（ヒープの枠と上の段）・v62・v65、
// old（old の変数）・line1・head1（old の矢印）、lower（下の段）・copy（下の段の 62・65）・freed（上の段と
// old の矢印が解放された見た目）、ptr（p の変数）・line2・head2（p の矢印）、unknown（?）・q3out・new61、
// failed（広げられなかったときの図にする）、figureOut（図が消える）、calloutB・calloutBOut、run・submit（出力）、
// headOut2・headIn2・headOut3・headIn3。
// codeDim・afterDim（省ける）: コードの行を淡くする度合い。
export default function MoveView({
  state,
  p,
  codeDim,
  afterDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  afterDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // 広げられなかったときの図にする度合い。下の段と p が消え、上の段と old の矢印が元の見た目に戻る。
  const failed = at("failed", 16);
  const freed = at("freed", 12) * (1 - failed);
  const copy = at("copy", 11);
  const unknown = at("unknown", 14);
  return (
    <Stage>
      <Headings
        texts={[
          "確保した領域を、後から広げる",
          "別の場所に移ることがある",
          "広げた後は、返ってきたアドレスを使う",
        ]}
        from={[10, 19]}
        state={state}
        p={p}
      />
      <div
        className="pos-code"
        style={inOut(at("calloutA", 2), at("calloutAOut", 3))}
      >
        <div className="callout info">
          データの数が、最後まで読まないと
          <br />
          分からないことがあります。
        </div>
      </div>
      <div className="pos-code" style={inOut(at("code", 3), at("codeOut", 7))}>
        <CodeBlock
          block="move"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-code" style={reveal(at("codeAfter", 7))}>
        <CodeBlock
          block="move-after"
          marks={stateMarks(AFTER_MARKS, state, p)}
          lines={dimLines(AFTER_LINES, afterKeep(state), afterDim)}
        />
      </div>
      <div className="pos-right" style={fade(1 - at("figureOut", 17))}>
        <Figure
          label={
            failed >= 1
              ? "広げられなかったときは、ヒープの 2 周分の元の領域が残り、ポインタの old がそれを指したままになる"
              : "ヒープの 2 周分の領域が、4 周分の別の領域へ中身ごと移って解放され、ポインタの old は元の領域を、p は新しい領域を指す"
          }
        >
          <g style={fade(at("heap", 4))}>
            <Region x={HEAP_X} width={HEAP_W} name="ヒープ" />
            <Note x={CELL_X + CELL_W} y={56}>
              2 周分
            </Note>
            <Cells
              x={CELL_X}
              cy={UPPER_Y}
              width={CELL_W}
              freed={freed}
              cells={[
                [{ text: "62", t: at("v62", 5) }],
                [{ text: "65", t: at("v65", 5) }],
              ]}
            />
            <Note x={CELL_X + CELL_W} y={130} t={freed}>
              解放された
            </Note>
          </g>
          <g style={fade(at("lower", 10) * (1 - failed))}>
            <Note x={CELL_X + CELL_W * 2} y={166}>
              4 周分
            </Note>
            <Cells
              x={CELL_X}
              cy={LOWER_Y}
              width={CELL_W}
              cells={[
                [{ text: "62", t: copy }],
                [{ text: "65", t: copy }],
                [
                  { text: "?", t: unknown * (1 - at("q3out", 15)) },
                  { text: "61", t: at("new61", 15) },
                ],
                [{ text: "?", t: unknown }],
              ]}
            />
          </g>
          <g style={fade(at("old", 6))}>
            <Name x={NAME_X} y={UPPER_Y}>
              old
            </Name>
            <ValueBox x={PTR_X} cy={UPPER_Y} width={PTR_W} />
            <Dot cx={DOT_X} cy={UPPER_Y} muted={freed} />
          </g>
          <Arrow
            d={`M ${DOT_X} ${UPPER_Y} L ${CELL_X - 4} ${UPPER_Y}`}
            x={CELL_X - 4}
            y={UPPER_Y}
            line={at("line1", 6)}
            head={at("head1", 6)}
            freed={freed}
          />
          {/* p の矢印は、線を縮めず、p の変数と一緒に不透明度で消す。 */}
          <g style={fade(1 - failed)}>
            <g style={fade(at("ptr", 13))}>
              <Name x={NAME_X} y={LOWER_Y}>
                p
              </Name>
              <ValueBox x={PTR_X} cy={LOWER_Y} width={PTR_W} />
              <Dot cx={DOT_X} cy={LOWER_Y} />
            </g>
            <Arrow
              d={`M ${DOT_X} ${LOWER_Y} L ${CELL_X - 4} ${LOWER_Y}`}
              x={CELL_X - 4}
              y={LOWER_Y}
              line={at("line2", 13)}
              head={at("head2", 13)}
            />
          </g>
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("calloutB", 16), at("calloutBOut", 17))}
      >
        <div className="callout warn">
          広げられないと、
          <br />
          NULL が返ります。
          <br />
          元の領域は、残ったままです。
        </div>
      </div>
      <div className="pos-right" style={reveal(at("run", 17))}>
        <CodeBlock block="move-run" />
      </div>
      <div className="pos-right top-300" style={reveal(at("submit", 18))}>
        <CodeBlock block="move-submit" />
      </div>
    </Stage>
  );
}
