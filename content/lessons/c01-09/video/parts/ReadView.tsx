// シーン read（単語を読む）の見た目の部品。
//
// 見出しの下、左にコード（read）、右の列は 2 段で、上の段に read-input-two、下の段に read-output-two と
// callout A・B（同じ位置で入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「%s は、単語を 1 つ読む」だけ（シーンの先頭）
//   2: ＋ コード（r1 の「これは」）
//   3: 4 行目のほかを淡くし（r2 の「4 行目」）、"" にマーカー（r2 の「空の文字列」）
//   4: 5 行目だけを残し、%15s にマーカー（r3 の「5 行目」。r3b では変えない）
//   5: マーカーを %15s から 5 行目の name に替える（r4 の「name には」。r5 では変えない）
//   6: 淡くしたのとマーカーを戻し、read-input-two（r6 の「Kuro」）、続けて read-output-two（「出力されるのは」）
//   7: read-output-two を callout A に入れ替える（r6 の「空白や改行の手前」）
//   8: callout B に入れ替える（r7 の「残っています」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -51）。内容の下の空きを上にも分ける。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・入力・出力・callout は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは
//   12 フレームで描き、消すときは 8 フレーム。入れ替えは、前のものが 8 フレームで消えてから、次のものが現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BODY_CAMERA,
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

export const camera: CameraView = { ...BODY_CAMERA, y: -51 };

export const CODE_LINES = lineRange(1, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [4];
  if (state === 4 || state === 5) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mEmpty", line: 4, text: '""', from: 3, to: 3 },
  { key: "mFormat", line: 5, text: "%15s", from: 4, to: 4 },
  { key: "mName", line: 5, text: "name", from: 5, to: 5 },
];

// p（省ける）: 動きの進み具合。キーは code・input・output・calloutA・calloutB（現れる）、outputOut・calloutAOut
// （消える）、MARKS の key（マーカー）。codeDim（省ける）: コードの行を淡くする度合い。
export default function ReadView({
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
      <h1>%s は、単語を 1 つ読む</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="read"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("input", 6))}>
          <CodeBlock block="read-input-two" />
        </div>
        <div className="swap">
          <div style={inOut(at("output", 6), at("outputOut", 7))}>
            <CodeBlock block="read-output-two" />
          </div>
          <div className="swap-over stack">
            <div
              className="callout info"
              style={inOut(at("calloutA", 7), at("calloutAOut", 8))}
            >
              <code>%s</code> は、空白や改行の手前までを
              <br />
              1 つの単語として読みます。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutB", 8))}>
              残りの Shiro は、次に <code>%s</code> で
              <br />
              読むまで、入力に残ります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
