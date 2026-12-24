// シーン arrow（構造体を指すポインタと ->）の見た目の部品。
//
// 左にコード（arrow。幅 616）、右の列に図（ポインタ p の箱と、構造体の変数 hat の箱）。図の下（y 433）に、
// callout か arrow-output のどちらか 1 つを置く。
//
// 状態:
//   1: 見出し 1「ポインタで、構造体を指す」だけ
//   2: ＋ コード（a1 の「これは」）
//   3: 3〜6・9 行目を残す。図に hat の箱（Hat・40）（a2 の「9 行目で」）
//   4: 10 行目を残し、&hat にマーカー。p の箱と矢印（a3 の「10 行目では」。矢印は「p に入れます」）
//   5: 11 行目を残し、(*p).rows にマーカー。hat の箱に主役の輪郭（a4 の「11 行目の」）
//   6: rows が 45 に変わる（a4 の「45 に」）
//   7: callout A（warn）（a5 の「丸括弧を」）
//   8: 見出し 2。callout A を消す。12 行目を残し、p->rows にマーカー（a7 の「12 行目の」）
//   9: rows が 50 に変わる（a7 の「50 に」）
//   10: 13 行目を残し、p->name と p->rows にマーカー。主役の輪郭を消す（a8 の「13 行目でも」）
//   11: arrow-output（a8 の「実行すると」）
//   12: arrow-output を消し、callout B（info）。全部の行を通常の濃さに戻す（a9 の「構造体の変数には」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（消えるのは 8 フレーム）。見出しは入れ替える。図の部品は 12 フレームで現れる。
//   矢印は線を描く。値は、前の値が消えてから、次の値が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
  Box,
  Dot,
  Figure,
  Name,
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

export const states = 12;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 2 || state >= 12) return undefined;
  if (state === 3) return [3, 4, 5, 6, 9];
  if (state === 4) return [10];
  if (state <= 7) return [11];
  if (state <= 9) return [12];
  return [13];
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 10, text: "&hat", from: 4 },
  { key: "mDeref", line: 11, text: "(*p).rows", from: 5 },
  { key: "mArrow", line: 12, text: "p->rows", from: 8 },
  { key: "mName", line: 13, text: "p->name", from: 10 },
  { key: "mRows", line: 13, text: "p->rows", from: 10 },
];

const H = 210;
// p の箱。
const P_X = 24;
const P_Y = 105;
const P_W = 64;
const DOT_X = P_X + P_W / 2;
// hat の箱。
const HAT_X = 185;
const HAT_Y = 40;
const HAT_W = 230;
const HAT_H = 130;
const NAME_X = HAT_X + 20;
const VALUE_X = HAT_X + 110;
const VALUE_W = 100;
const ROW_NAME = HAT_Y + 38;
const ROW_ROWS = HAT_Y + 92;

// p（省ける）: 動きの進み具合。キーは code・output・outputOut・calloutA・calloutAOut・calloutB、MARKS の key、
// hat（構造体の箱）・ptr（p の箱）・line・head（矢印）・outline（主役の輪郭）、old40・new45・old45・new50（値）、
// headOut2・headIn2（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function ArrowView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const ptr = at("ptr", 4);
  return (
    <Stage>
      <Headings
        texts={["ポインタで、構造体を指す", "短く書くなら、-> を使う"]}
        from={[8]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="arrow"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          height={H}
          label="p が構造体の変数 hat を指し、p を通して rows が 40 から 45、50 へ変わる"
        >
          <g style={fade(at("hat", 3))}>
            <Name x={HAT_X + HAT_W / 2} y={HAT_Y - 18} center>
              hat
            </Name>
            <Box
              x={HAT_X}
              y={HAT_Y}
              width={HAT_W}
              height={HAT_H}
              outline={pv(p, "outline", state >= 5 && state <= 9 ? 1 : 0)}
            />
            <Name x={NAME_X} y={ROW_NAME}>
              name
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={ROW_NAME}
              width={VALUE_W}
              values={[{ text: "Hat" }]}
            />
            <Name x={NAME_X} y={ROW_ROWS}>
              rows
            </Name>
            <ValueBox
              x={VALUE_X}
              cy={ROW_ROWS}
              width={VALUE_W}
              values={[
                { text: "40", t: 1 - at("old40", 6) },
                { text: "45", t: at("new45", 6) * (1 - at("old45", 9)) },
                { text: "50", t: at("new50", 9) },
              ]}
            />
          </g>
          <g style={fade(ptr)}>
            <Name x={DOT_X} y={P_Y - 38} center>
              p
            </Name>
            <ValueBox x={P_X} cy={P_Y} width={P_W} />
            <Dot cx={DOT_X} cy={P_Y} />
          </g>
          <Arrow
            d={`M ${DOT_X} ${P_Y} L ${HAT_X - 4} ${P_Y}`}
            x={HAT_X - 4}
            y={P_Y}
            line={at("line", 4)}
            head={at("head", 4)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
      >
        <div className="callout warn">
          丸括弧を省いた <code>*p.rows</code> は、コンパイルエラーになります。
        </div>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 11), at("outputOut", 12))}
      >
        <CodeBlock block="arrow-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("calloutB", 12))}>
        <div className="callout info">
          変数には <code>.</code> を、
          <br />
          ポインタには <code>-&gt;</code> を使います。
        </div>
      </div>
    </Stage>
  );
}
