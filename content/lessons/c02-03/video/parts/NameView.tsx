// シーン name（配列の名前）の見た目の部品。
//
// 左にコード（walk。幅 580）と、その下（y 436）の callout（tip → warn）。右の列（x 684・幅 451）に図。図は、上の段が
// 配列 fish、下の段がポインタ p の箱で、p は指す先の要素へ矢印を引く。
//
// 状態:
//   1: 見出し「配列の名前は、先頭のアドレスになる」だけ（シーンの先頭）
//   2: ＋ コード（n1 の「これは」）と、図の配列 fish（「配列 fish」）
//   3: 5 行目を残して淡くし、p と fish にマーカー（n2 の「5 行目」。fish のマーカーは「配列の名前」）
//   4: 先頭の要素の上に 0x1000、先頭の要素が主役（n3 の「先頭の要素のアドレス」）
//   5: p の箱（0x1000）、続けて矢印（n4 の「p の箱」、矢印は「p が指す」）
//   6: マーカーを消し、6 行目を残して *p にマーカー（n5 の「6 行目」）
//   7: callout（tip）scanf で & を付けない理由（n6 の「scanf の %s」）
//   8: 淡くしたのを戻し、マーカーを消す。callout（warn）sizeof は例外、に入れ替える（n7 の「例外」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。図の部品は不透明度だけで現れる
//   （12 フレーム）。矢印は線を 18 フレームで描く。主役は 12 フレームで現れる。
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
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [5];
  if (state === 6 || state === 7) return [6];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mP", line: 5, text: "p", from: 3, to: 5 },
  { key: "mFish", line: 5, text: "fish", from: 3, to: 5 },
  { key: "mDeref", line: 6, text: "*p", from: 6, to: 7 },
];

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS の key、array（配列）・address（0x1000）・primary
// （主役）・box（p の箱）・line・head（矢印）、tip・tipOut・warn（callout）。codeDim（省ける）: コードの行を
// 淡くする度合い。
export default function NameView({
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
      <h1>配列の名前は、先頭のアドレスになる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="walk"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram label="ポインタ p に、配列 fish の先頭の要素のアドレスが入り、p が先頭の要素を指す">
          <ArrayRow
            t={at("array", 2)}
            primary={[at("primary", 4)]}
            addresses={[{ index: 0, text: "0x1000", t: at("address", 4) }]}
          />
          <PointerBox
            name="p"
            values={[{ text: "0x1000" }]}
            t={at("box", 5)}
          />
          <PointerArrow
            fromX={LEFT_FROM}
            toX={leftTip(0)}
            line={at("line", 5)}
            head={at("head", 5)}
          />
        </Diagram>
      </div>
      <div className="pos-under-code">
        <div className="swap">
          <div style={inOut(at("tip", 7), at("tipOut", 8))}>
            <div className="callout tip">
              <code>{'scanf("%15s", name)'}</code> で
              <br />
              <code>&amp;</code> を付けないのも、同じ理由です。
            </div>
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("warn", 8))}>
              <code>sizeof(fish)</code> は例外です。
              <br />
              配列全体の大きさになります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
