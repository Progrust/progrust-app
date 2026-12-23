// シーン const（const を付けたポインタ）の見た目の部品。
//
// 左にコード（const。幅 580）、右の列（x 684・幅 451）に図（高さ 170）。図は、右の列が main の day1、左の列が
// print_m の km で、day1 への矢印を持つ。下の段（x 72・y 500・幅 1063）で、const-build → callout A → callout B を
// 同じ位置で入れ替える。
//
// 状態:
//   1: 見出し「const で、書き換えない約束をする」だけ（シーンの先頭）
//   2: ＋ コード（k1 の「これは」）
//   3: 9・10 行目を残して淡くし、10 行目の &day1 にマーカー。図の day1、続けて km と矢印（k2 の「10 行目」。図は
//      「アドレスを」）
//   4: 前のマーカーを消し、3 行目を残す。const int * にマーカー（k3 の「3 行目」。マーカーは「const を」）
//   5: マーカーを消し、4 行目を残す。1 つ目の *km に波線（k4 の「4 行目」。波線は「指す先に」）
//   6: const-build を出す（k5 の「下のような」。k6 では変えない）
//   7: エラーを callout A に入れ替える（k7 の「const が無ければ」）
//   8: callout A と波線を消し、4・5 行目を残す（k8 の文頭）
//   9: 淡くしたのを戻し、callout B（k9 の「const を付けた」。k10 では変えない）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカー・波線は 12 フレームで描き、消すときは 8 フレーム。図の箱は不透明度だけで現れる（12 フレーム）。矢印は
//   線を 18 フレームで描く。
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
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = bodyCamera(0);

export const CODE_LINES = lineRange(3, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [9, 10];
  if (state === 4) return [3];
  if (state >= 5 && state <= 7) return [4];
  if (state === 8) return [4, 5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mCall", line: 10, text: "&day1", from: 3, to: 3 },
  { key: "mConst", line: 3, text: "const int *", from: 4, to: 4 },
];

export const ERRORS: readonly StateMark[] = [
  { key: "error", line: 4, text: "*km", from: 5, to: 7 },
];

// 図の寸法。
const H = 170;
const MID_Y = TOP_Y + BOX_H / 2;

// p（省ける）: 動きの進み具合。キーは code・build・calloutA・calloutB（現れる）、buildOut・calloutAOut（消える）、
// MARKS・ERRORS の key、main（day1 の箱）・km（km の箱）・line・head（矢印）。codeDim（省ける）: コードの行を淡くする
// 度合い。
export default function ConstView({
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
      <h1>const で、書き換えない約束をする</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="const"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="print_m の km は、main の day1 を指している"
        >
          <ColumnLabel x={RIGHT_X} name="main" t={at("main", 3)} />
          <VarBox
            x={RIGHT_X}
            y={TOP_Y}
            name="day1"
            values={[{ text: "12" }]}
            address="0x1000"
            t={at("main", 3)}
          />
          <ColumnLabel x={LEFT_X} name="print_m" t={at("km", 3)} />
          <VarBox
            x={LEFT_X}
            y={TOP_Y}
            name="km"
            values={[{ text: "0x1000" }]}
            t={at("km", 3)}
          />
          <PointerArrow
            fromY={MID_Y}
            toY={MID_Y}
            line={at("line", 3)}
            head={at("head", 3)}
          />
        </PointerFigure>
      </div>
      <div className="pos-foot foot-const">
        <div className="swap">
          <div style={inOut(at("build", 6), at("buildOut", 7))}>
            <CodeBlock block="const-build" />
          </div>
          <div
            className="swap-over"
            style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
          >
            <div className="callout warn">
              <code>const</code> が無いと、エラーにならず、day1 が 12000
              に変わります。
            </div>
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("calloutB", 9))}>
              <code>const</code>{" "}
              を付けたポインタは、大きなデータをコピーせずに読ませたいときに役立ちます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
