// シーン swap（ポインタを渡した swap）の見た目の部品。
//
// 左にコード（swap。幅 580）、右の列（x 684・幅 451）に図。図は、右の列が main の day1・day2（値とアドレス）、左の列が
// swap の a・b・tmp で、a と b は指す先への矢印を持つ。右の列の下（y 486）で、swap-output → callout を同じ位置で
// 入れ替える。
//
// 状態:
//   1: 見出し「アドレスを渡すと、変数を書き換えられる」だけ（シーンの先頭）
//   2: ＋ コード（w1 の「これは」）
//   3: 3 行目を残して淡くし、int *a と int *b にマーカー（w2 の「3 行目」）
//   4: 12 行目を残し、&day1 と &day2 にマーカー。図の main の列（w3 の「12 行目」。図は「アドレス」）
//   5: 3・12 行目を残す。a（0x1004）と b（0x1000）の箱、続けて矢印（w4 の文頭。箱は「アドレスのコピー」。矢印は
//      「a は day1」「b は day2」）
//   6: マーカーを消し、4 行目を残す。*a にマーカー。tmp の箱（12）を主役で出す（w5 の「4 行目」。箱は「変数 tmp」。
//      w6 では変えない）
//   7: 5 行目を残し、*a と *b にマーカー。tmp の主役を消し、day1 が 12 → 8 で主役に（w7 の「5 行目」。値は「8 に」）
//   8: 6 行目を残し、*b にマーカー。day1 の主役を消し、day2 が 8 → 12 で主役に（w8 の「6 行目」。値は「12 に」）
//   9: マーカーと主役を消し、13 行目を残す。swap-output（w9 の「実行すると」）
//   10: 見出し 2「* を付けて、指す先に書き込む」に入れ替える。5 行目を残し、*a にマーカー。出力を callout に
//       入れ替える（見出し・残す行・マーカーは w10 の文頭。callout は「a = b;」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の箱は不透明度だけで現れる
//   （12 フレーム）。矢印は線を 18 フレームで描く。値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで
//   現れる。主役は 12 フレームで現れ、8 フレームで消える。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BOX_H,
  ColumnLabel,
  LEFT_X,
  PointerArrow,
  PointerFigure,
  RIGHT_X,
  TOP_Y,
  VarBox,
} from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera(0);

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [3];
  if (state === 4) return [12];
  if (state === 5) return [3, 12];
  if (state === 6) return [4];
  if (state === 7) return [5];
  if (state === 8) return [6];
  if (state === 9) return [13];
  if (state === 10) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mParamA", line: 3, text: "int *a", from: 3, to: 3 },
  { key: "mParamB", line: 3, text: "int *b", from: 3, to: 3 },
  { key: "mAmp1", line: 12, text: "&day1", from: 4, to: 5 },
  { key: "mAmp2", line: 12, text: "&day2", from: 4, to: 5 },
  { key: "mTmp", line: 4, text: "*a", from: 6, to: 6 },
  { key: "mA5", line: 5, text: "*a", from: 7, to: 7 },
  { key: "mB5", line: 5, text: "*b", from: 7, to: 7 },
  { key: "mB6", line: 6, text: "*b", from: 8, to: 8 },
  { key: "mWrite", line: 5, text: "*a", from: 10 },
];

// 図の寸法。
const H = 324;
const A_Y = TOP_Y;
const B_Y = 162;
const TMP_Y = 262;
const DAY1_Y = TOP_Y;
const DAY2_Y = 184;

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）、outputOut（消える）、MARKS の key、
// main（main の列）・swap（a と b）・line・head（矢印）・tmp（tmp の箱）、old1・new1（day1 の値）、old2・new2（day2 の
// 値）、pTmp・pDay1・pDay2（主役）、headOut・headIn（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function SwapView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <SwapHeading
        first="アドレスを渡すと、変数を書き換えられる"
        second="* を付けて、指す先に書き込む"
        outT={at("headOut", 10)}
        inT={at("headIn", 10)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="swap"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="swap の a は main の day1 を、b は day2 を指し、指す先に書き込んで day1 と day2 の値を入れ替える"
        >
          <ColumnLabel x={RIGHT_X} name="main" t={at("main", 4)} />
          <VarBox
            x={RIGHT_X}
            y={DAY1_Y}
            name="day1"
            values={[
              { text: "12", t: 1 - at("old1", 7) },
              { text: "8", t: at("new1", 7) },
            ]}
            address="0x1004"
            t={at("main", 4)}
            primary={pv(p, "pDay1", state === 7 ? 1 : 0)}
          />
          <VarBox
            x={RIGHT_X}
            y={DAY2_Y}
            name="day2"
            values={[
              { text: "8", t: 1 - at("old2", 8) },
              { text: "12", t: at("new2", 8) },
            ]}
            address="0x1000"
            t={at("main", 4)}
            primary={pv(p, "pDay2", state === 8 ? 1 : 0)}
          />
          <ColumnLabel x={LEFT_X} name="swap" t={at("swap", 5)} />
          <VarBox
            x={LEFT_X}
            y={A_Y}
            name="a"
            values={[{ text: "0x1004" }]}
            t={at("swap", 5)}
          />
          <VarBox
            x={LEFT_X}
            y={B_Y}
            name="b"
            values={[{ text: "0x1000" }]}
            t={at("swap", 5)}
          />
          <PointerArrow
            fromY={A_Y + BOX_H / 2}
            toY={DAY1_Y + BOX_H / 2}
            line={at("line", 5)}
            head={at("head", 5)}
          />
          <PointerArrow
            fromY={B_Y + BOX_H / 2}
            toY={DAY2_Y + BOX_H / 2}
            line={at("line2", 5)}
            head={at("head2", 5)}
          />
          <VarBox
            x={LEFT_X}
            y={TMP_Y}
            name="tmp"
            values={[{ text: "12" }]}
            t={at("tmp", 6)}
            primary={pv(p, "pTmp", state === 6 ? 1 : 0)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-486">
        <div className="swap">
          <div style={inOut(at("output", 9), at("outputOut", 10))}>
            <CodeBlock block="swap-output" />
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("callout", 10))}>
              <code>a = b;</code> では、
              <br />
              a の指す先が変わるだけです。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
