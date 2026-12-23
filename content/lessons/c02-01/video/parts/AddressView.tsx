// シーン address（& と %p）の見た目の部品。
//
// 見出しの下、左にコード（address。幅 600）、右の列（x 704・幅 431）に、上に address-output、下（y 300）に callout。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「& で、変数のアドレスが得られる」だけ（シーンの先頭）
//   2: ＋ コード（a1 の「これは」）
//   3: 6 行目を残して淡くし、&living にマーカー（a2 の「6 行目」。a3 では変えない）
//   4: マーカーを %p に変える（a4 の「%p」）
//   5: マーカーを (void *) に変える（a5 の「(void *)」）
//   6: マーカーを消し、6・7 行目を残す。address-output を出す（a6 の「実行すると」。a7 では変えない）
//   7: 淡くしたのを戻し、callout を出す（a8 の「アドレスは」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −35）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで
//   描き、次のマーカーを引くときに 8 フレームで消す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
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

export const states = 7;

export const camera: CameraView = bodyCamera(-35);

export const CODE_LINES = lineRange(1, 9);

export function codeKeep(state: number): number[] | undefined {
  if (state >= 3 && state <= 5) return [6];
  if (state === 6) return [6, 7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 6, text: "&living", from: 3, to: 3 },
  { key: "mFormat", line: 6, text: "%p", from: 4, to: 4 },
  { key: "mCast", line: 6, text: "(void *)", from: 5, to: 5 },
];

// p（省ける）: 動きの進み具合。キーは code・output・callout（現れる）と MARKS の key（マーカー）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function AddressView({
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
      <h1>&amp; で、変数のアドレスが得られる</h1>
      <div className="pos-code code-600" style={reveal(at("code", 2))}>
        <CodeBlock
          block="address"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right right-431" style={reveal(at("output", 6))}>
        <CodeBlock block="address-output" />
      </div>
      <div className="pos-right right-431 top-300" style={reveal(at("callout", 7))}>
        <div className="callout info">
          アドレスは、実行のたびに
          <br />
          変わることがあります。
        </div>
      </div>
    </Stage>
  );
}
