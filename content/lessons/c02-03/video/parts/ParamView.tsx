// シーン param（関数に渡した配列）の見た目の部品。
//
// 左にコード（param。幅 580）、右の列に図（上の段が main の fish、下の段が show の values）。図の下（y 369）で
// param-output → callout を入れ替える。下の段（x 72・y 520・幅 1063）に param-build（右の端をぼかす）。
// param-output を出す前に param-build を消し、同時には映さない。
//
// 状態:
//   1: 見出し 1「関数には、アドレスだけが渡る」だけ（シーンの先頭）
//   2: ＋ コード（f1 の「これは」）と、図の fish（main。「main と」）
//   3: 10 行目を残して淡くし、fish にマーカー。先頭の要素の上に 0x1000（f2 の「10 行目」と「先頭の要素のアドレス」）
//   4: 3 行目を残し、int values[] にマーカー。values の箱（show）、続けて矢印（f3 の「3 行目」。箱は「引数の
//      values」、矢印は「ポインタです」）
//   5: 先頭の要素が主役（f4 の「main の fish[0]」）
//   6: 主役を消し、4 行目を残して sizeof(values) にマーカー（f5 の文頭）。param-build（「下のような」）
//   7: （変えない。f6）
//   8: param-build を消し、消え終わってから param-output（f7 の文頭）。4・9 行目を残し、sizeof(fish) にもマーカー
//      （「9 行目」）
//   9: values の箱が主役（f8 の「ポインタの大きさ」）
//   10: 淡くしたのを戻し、マーカーと主役を消す。param-output を callout（tip）に入れ替える（f9 の文頭で消す）。
//       見出し 2「要素数は、別の引数で渡す」と callout は「要素数も」
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の部品は不透明度だけで現れる
//   （12 フレーム）。矢印は線を 18 フレームで描く。主役は 12 フレームで現れ、8 フレームで消える。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  ArrayRow,
  Diagram,
  LEFT_FROM,
  leftTip,
  PointerArrow,
  PointerBox,
} from "../components/ArrayDiagram";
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

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [10];
  if (state === 4 || state === 5) return [3];
  if (state === 6 || state === 7) return [4];
  if (state === 8 || state === 9) return [4, 9];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mPass", line: 10, text: "fish", from: 3, to: 3 },
  { key: "mParam", line: 3, text: "int values[]", from: 4, to: 5 },
  { key: "mInner", line: 4, text: "sizeof(values)", from: 6, to: 9 },
  { key: "mOuter", line: 9, text: "sizeof(fish)", from: 8, to: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・build（現れる）、buildOut、MARKS の key、array（fish の段）・address
// （0x1000）・box（values の箱）・line・head（矢印）・primary（先頭の要素の主役）・boxPrimary（values の箱の主役）、
// output・outputOut・callout、headOut・headIn（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function ParamView({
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
        first="関数には、アドレスだけが渡る"
        second="要素数は、別の引数で渡す"
        outT={at("headOut", 10)}
        inT={at("headIn", 10)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="param"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="show の values には、main の配列 fish の先頭の要素のアドレスだけが入り、同じ要素を指す">
          <ArrayRow
            t={at("array", 2)}
            scope="main"
            primary={[pv(p, "primary", state === 5 ? 1 : 0)]}
            addresses={[{ index: 0, text: "0x1000", t: at("address", 3) }]}
          />
          <PointerBox
            name="values"
            scope="show"
            values={[{ text: "0x1000" }]}
            t={at("box", 4)}
            primary={pv(p, "boxPrimary", state === 9 ? 1 : 0)}
          />
          <PointerArrow
            fromX={LEFT_FROM}
            toX={leftTip(0)}
            line={at("line", 4)}
            head={at("head", 4)}
          />
        </Diagram>
      </div>
      <div className="pos-right top-369">
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 10))}>
            <CodeBlock block="param-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 10))}>
              アドレスと要素数を、
              <br />
              一緒に渡します。
            </div>
          </div>
        </div>
      </div>
      <div
        className="pos-foot fade-right"
        style={inOut(at("build", 6), at("buildOut", 8))}
      >
        <CodeBlock block="param-build" />
      </div>
    </Stage>
  );
}
