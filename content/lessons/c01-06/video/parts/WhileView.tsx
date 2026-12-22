// シーン while（while で繰り返す）の見た目の部品。
//
// 見出しの下、左にコード（while）、右の列に、上から while-input（3 行）、下に while-output と callout
// （同じ位置で入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「while は、条件が真のあいだ繰り返す」だけ（シーンの先頭）
//   2: ＋ コード（w1）
//   3: 6 行目の while にマーカー（w2 の「while」）
//   4: マーカーを消し、6 行目のほかを淡くする（w3）
//   5: 6・7 行目を残して、ほかを淡くする（w3 の「7 行目」）
//   6: 淡くしたのを戻し、＋ while-input（w4）
//   7: ＋ while-output（w4 の「合計の」）
//   8: 6 行目の == 1 にマーカー（w5 の「== 1」。最後まで残す）
//   9: 出力を callout に入れ替える（w6 の「0 ではない」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -3）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・8: マーカーを 12 フレームで描く。
//   状態 4〜6: 淡くする・戻す（8 フレーム）。状態 6・7: 入力と出力が現れる（16 フレーム）。
//   状態 9: 出力が 8 フレームで消えてから、同じ位置に callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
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
  if (state === 4) return [6];
  if (state === 5) return [6, 7];
  return undefined;
}

function markOf(state: number): MarkSpec | undefined {
  if (state >= 8) return { line: 6, text: "== 1" };
  if (state === 3) return { line: 6, text: "while" };
  return undefined;
}

// p（省ける）: 動きの進み具合。キーは code・input・output・callout（現れる）、outputOut（消える）、mark（マーカー）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function WhileView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const mark = markOf(state);
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>while は、条件が真のあいだ繰り返す</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="while"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("input", 6))}>
          <CodeBlock block="while-input" />
        </div>
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 9))}>
            <CodeBlock block="while-output" />
          </div>
          <div className="swap-over stack">
            <div className="callout warn" style={reveal(at("callout", 9))}>
              EOF は 0 ではないので、
              <br />
              条件にすると真になります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
