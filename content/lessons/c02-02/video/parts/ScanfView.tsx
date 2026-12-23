// シーン scanf（scanf に & を付ける理由）の見た目の部品。
//
// 左にコード（scanf。幅 580）、右の列（x 684・幅 451）に図（高さ 170）。図は、右の列が main の total、左の列が
// scanf の受け取ったアドレス（scanf の中の本当の変数ではないので、変数の名前は書かず「アドレス」と書く）と、
// total への矢印。図の下 24（y 343）に callout。
//
// 状態:
//   1: 見出し「scanf は、渡されたアドレスに書き込む」だけ（シーンの先頭。f1 の間はこのまま）
//   2: ＋ コード（f2 の「これは」）
//   3: 4・5 行目を残して淡くし、図の total（0）（f3 の「変数 total」）
//   4: 5 行目を残し、&total にマーカー。左の箱と矢印、続けて total が 0 → 150 で主役に（f4 の「5 行目」。箱と矢印は
//      「アドレスを」。値は「150 を」）
//   5: 前のマーカーと主役を消し、6 行目を残す。6 行目の total にマーカー（f5 の「6 行目」）
//   6: マーカーを消し、見出し 2「要るのは、& ではなくアドレス」に入れ替える。5 行目を残す（f6 の文頭）
//   7: 淡くしたのを戻し、callout（f7 の「もうポインタに」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −51。下の空きに合わせる）。
//
// 動きの指示:
//   コード・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで描き、
//   次の状態で 8 フレームで消す。図の箱は不透明度だけで現れる（12 フレーム）。矢印は線を 18 フレームで描く。値は、
//   古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる。主役は 12 フレームで現れ、8 フレームで消える。
//   見出しは入れ替える。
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

export const states = 7;

export const camera: CameraView = bodyCamera(-51);

export const CODE_LINES = lineRange(3, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [4, 5];
  if (state === 4 || state === 6) return [5];
  if (state === 5) return [6];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 5, text: "&total", from: 4, to: 4 },
  { key: "mValue", line: 6, text: "total", from: 5, to: 5 },
];

// 図の寸法。
const H = 170;
const MID_Y = TOP_Y + BOX_H / 2;

// p（省ける）: 動きの進み具合。キーは code・callout（現れる）、MARKS の key、main（total の箱）・scanf（左の箱）・
// line・head（矢印）、old・value（total の値）、primary（主役）、headOut・headIn（見出し）。codeDim（省ける）:
// コードの行を淡くする度合い。
export default function ScanfView({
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
        first="scanf は、渡されたアドレスに書き込む"
        second="要るのは、& ではなくアドレス"
        outT={at("headOut", 6)}
        inT={at("headIn", 6)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="scanf"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="scanf は total のアドレスを受け取り、指す先の total に 150 を書き込む"
        >
          <ColumnLabel x={RIGHT_X} name="main" t={at("main", 3)} />
          <VarBox
            x={RIGHT_X}
            y={TOP_Y}
            name="total"
            values={[
              { text: "0", t: 1 - at("old", 4) },
              { text: "150", t: at("value", 4) },
            ]}
            address="0x1000"
            t={at("main", 3)}
            primary={pv(p, "primary", state === 4 ? 1 : 0)}
          />
          <ColumnLabel x={LEFT_X} name="scanf" t={at("scanf", 4)} />
          <VarBox
            x={LEFT_X}
            y={TOP_Y}
            name="アドレス"
            plainName
            values={[{ text: "0x1000" }]}
            t={at("scanf", 4)}
          />
          <PointerArrow
            fromY={MID_Y}
            toY={MID_Y}
            line={at("line", 4)}
            head={at("head", 4)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-343">
        <div className="callout tip" style={reveal(at("callout", 7))}>
          アドレスがポインタに
          <br />
          入っているなら、<code>&amp;</code> は付けません。
        </div>
      </div>
    </Stage>
  );
}
