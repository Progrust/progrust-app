// シーン branch（if と else）の見た目の部品。
//
// 見出しの下、左にコード（branch）、右の列に、上から入力（branch-input-number と branch-input-abc を同じ位置で
// 入れ替える）と出力（branch-output-number と branch-output-abc を同じ位置で入れ替える）を置く。最後に、出力を
// callout に入れ替える（同じ位置）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「if と else で、処理を分ける」だけ（シーンの先頭）
//   2: ＋ コード（b1）
//   3: 5〜7 行目を残して、ほかの行を淡くする（b2 の「5 行目」）
//   4: 淡くしたのを戻し、5 行目の == にマーカー（b3 の「==」）
//   5: マーカーを消し、＋ branch-input-number（b4 の「3 と入力」）
//   6: 6 行目のほかを淡くし、＋ branch-output-number（b4 の「6 行目」）
//   7: 淡くしたのを戻し、入力を branch-input-abc に入れ替え、古い出力を消す（b5 の「abc」）
//   8: 8 行目のほかを淡くし、＋ branch-output-abc（b5 の「8 行目」）
//   9: 淡くしたのを戻し、出力を callout に入れ替える（b6 の「else if」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -3）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4・6・7・8・9: 淡くする・戻す（8 フレーム）。
//   状態 4: マーカーを 12 フレームで描く。状態 5・6・8: 入力と出力が現れる（16 フレーム）。
//   状態 7・9: 前のものが 8 フレームで消えてから、同じ位置に次のものが現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = cameraAtY(-3);

export const CODE_LINES = lineRange(1, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [5, 6, 7];
  if (state === 6) return [6];
  if (state === 8) return [8];
  return undefined;
}

// p（省ける）: 動きの進み具合。キーは code・inNumber・outNumber・inAbc・outAbc・callout（現れる）、
// inNumberOut・outNumberOut・outAbcOut（消える）、mark（マーカー）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function BranchView({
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
      <h1>if と else で、処理を分ける</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="branch"
          marks={
            state === 4
              ? [{ line: 5, text: "==", progress: pv(p, "mark", 1) }]
              : []
          }
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div className="swap">
          <div style={inOut(at("inNumber", 5), at("inNumberOut", 7))}>
            <CodeBlock block="branch-input-number" />
          </div>
          <div className="swap-over" style={reveal(at("inAbc", 7))}>
            <CodeBlock block="branch-input-abc" />
          </div>
        </div>
        <div className="swap">
          <div style={inOut(at("outNumber", 6), at("outNumberOut", 7))}>
            <CodeBlock block="branch-output-number" />
          </div>
          <div
            className="swap-over"
            style={inOut(at("outAbc", 8), at("outAbcOut", 9))}
          >
            <CodeBlock block="branch-output-abc" />
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("callout", 9))}>
              3 つ以上に分けるときは、
              <br />
              <code>else if</code> でつなぎます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
