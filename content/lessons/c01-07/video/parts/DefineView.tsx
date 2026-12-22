// シーン define（関数の定義と呼び出し）の見た目の部品。
//
// 見出しの下、左にコード（define）、右の列に、上から define-output、callout を置く。まだ出していないものは、
// 場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「引数と戻り値に、型を書く」だけ（シーンの先頭）
//   2: ＋ コード（d1）
//   3: 3〜5 行目を残して、ほかを淡くする（d2 の「3 行目」）
//   4: 3 行目の先頭の int にマーカー（d3 の「int」）
//   5: int のマーカーを消し、3 行目の int adults, int kids にマーカー（d4 の「引数を」）
//   6: 前のマーカーを消し、3 行目と 8 行目を残す。8 行目の total_price(2, 3) にマーカー（d5 の「8 行目」）
//   7: 前のマーカーを消し、4 行目と 8・9 行目を残す。4 行目の return にマーカー（d6 の「4 行目」）
//   8: ＋ define-output（d6 の「合計」）
//   9: 淡くしたのを戻し、＋ callout。return のマーカーは残す（d7 の「そこで」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・6・7・9: 淡くする・戻す（8 フレーム）。
//   状態 4〜7: マーカーを 12 フレームで描き、消すときは 8 フレームで進み具合を 0 にする。
//   状態 8・9: 出力と callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
  dimLines,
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

export const camera: CameraView = BODY_CAMERA;

export const CODE_LINES = lineRange(1, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [3, 4, 5];
  if (state === 6) return [3, 8];
  if (state === 7 || state === 8) return [4, 8, 9];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "markType", line: 3, text: "int", nth: 1, from: 4, to: 4 },
  { key: "markParams", line: 3, text: "int adults, int kids", from: 5, to: 5 },
  { key: "markCall", line: 8, text: "total_price(2, 3)", from: 6, to: 6 },
  { key: "markReturn", line: 4, text: "return", from: 7 },
];

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）と、MARKS の key（マーカー）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function DefineView({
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
      <h1>引数と戻り値に、型を書く</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="define"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("output", 8))}>
          <CodeBlock block="define-output" />
        </div>
        <div className="callout info" style={reveal(at("callout", 9))}>
          <code>return</code> を実行すると、
          <br />
          関数はそこで終わります。
        </div>
      </div>
    </Stage>
  );
}
