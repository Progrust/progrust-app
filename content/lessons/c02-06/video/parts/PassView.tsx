// シーン pass（関数から書き換える）の見た目の部品。
//
// 左にコード（pass。幅 616）、右の列に図（左に add_rows の枠の p と n、右に main の枠の構造体 hat）。
// 図の下（y 433）に、callout か pass-output のどちらか 1 つを置く。
//
// 状態:
//   1: 見出し 1「今度は、構造体のアドレスを渡す」だけ
//   2: ＋ コード（p1 の「これは」）
//   3: callout（info）（p2 の「関数の中のコピーだけが」）
//   4: callout を消す。14 行目を残し、&hat にマーカー。main の枠と hat（p3 の「今度は」。マーカーは「hat のアドレス」）
//   5: 8 行目を残し、Knit *p にマーカー。add_rows の枠と p、矢印（p4 の「受け取るのは」。矢印は「main の hat を」）
//   6: 見出し 2。9 行目を残し、p->rows の 2 つにマーカー。n に 15（p5 の「9 行目では」。n の値は「n の 15」）
//   7: hat の rows が 55 に変わり、主役の輪郭（p5 の「書き込みます」）
//   8: 15 行目を残し、pass-output（p6 の「実行すると」）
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

export const states = 8;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(8, 16);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 3) return undefined;
  if (state === 4) return [14];
  if (state === 5) return [8];
  if (state <= 7) return [9];
  return [15];
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 14, text: "&hat", from: 4 },
  { key: "mParam", line: 8, text: "Knit *p", from: 5 },
  { key: "mRead1", line: 9, text: "p->rows", nth: 1, from: 6 },
  { key: "mRead2", line: 9, text: "p->rows", nth: 2, from: 6 },
];

const H = 250;
// 左の add_rows の枠と、右の main の枠。
const LEFT_W = 150;
const RIGHT_X = 188;
const RIGHT_W = 227;
// p と n の値の箱。
const VAR_X = 56;
const VAR_W = 78;
const P_Y = 112;
const N_Y = 176;
const DOT_X = VAR_X + VAR_W / 2;
// hat の箱。
const HAT_X = 200;
const HAT_Y = 76;
const HAT_W = 203;
const HAT_H = 128;
const NAME_X = HAT_X + 16;
const VALUE_X = HAT_X + 101;
const VALUE_W = 86;
const ROW_NAME = HAT_Y + 36;
const ROW_ROWS = HAT_Y + 92;

// p（省ける）: 動きの進み具合。キーは code・callout・calloutOut・output、MARKS の key、main（main の枠と hat）・
// callee（add_rows の枠と p）・line・head（矢印）・n（n の段）・old40・new55（値）・outline（主役の輪郭）、
// headOut2・headIn2（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function PassView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const main = at("main", 4);
  const callee = at("callee", 5);
  return (
    <Stage>
      <Headings
        texts={[
          "今度は、構造体のアドレスを渡す",
          "関数の中から、呼び出し元を書き換える",
        ]}
        from={[6]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="pass"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          height={H}
          label="add_rows の p が main の hat を指し、p を通して hat の rows が 40 から 55 に変わる"
        >
          <g style={fade(main)}>
            <Region
              x={RIGHT_X}
              width={RIGHT_W}
              height={H}
              name="main"
              code
            />
            <Name x={HAT_X + HAT_W / 2} y={HAT_Y - 20} center>
              hat
            </Name>
            <Box
              x={HAT_X}
              y={HAT_Y}
              width={HAT_W}
              height={HAT_H}
              outline={at("outline", 7)}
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
                { text: "40", t: 1 - at("old40", 7) },
                { text: "55", t: at("new55", 7) },
              ]}
            />
          </g>
          <g style={fade(callee)}>
            <Region x={0} width={LEFT_W} height={H} name="add_rows" code />
            <Name x={20} y={P_Y}>
              p
            </Name>
            <ValueBox x={VAR_X} cy={P_Y} width={VAR_W} />
            <Dot cx={DOT_X} cy={P_Y} />
          </g>
          <g style={fade(at("n", 6))}>
            <Name x={20} y={N_Y}>
              n
            </Name>
            <ValueBox
              x={VAR_X}
              cy={N_Y}
              width={VAR_W}
              values={[{ text: "15" }]}
            />
          </g>
          <Arrow
            d={`M ${DOT_X} ${P_Y} L ${HAT_X - 4} ${P_Y}`}
            x={HAT_X - 4}
            y={P_Y}
            line={at("line", 5)}
            head={at("head", 5)}
          />
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("callout", 3), at("calloutOut", 4))}
      >
        <div className="callout info">
          構造体の値を渡すと、
          <br />
          変わるのはコピーだけです。
        </div>
      </div>
      <div className="pos-right top-433" style={reveal(at("output", 8))}>
        <CodeBlock block="pass-output" />
      </div>
    </Stage>
  );
}
