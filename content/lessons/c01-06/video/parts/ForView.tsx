// シーン for（for と break・continue）の見た目の部品。
//
// 見出しの下、左にコード（for と jump を同じ位置で入れ替える）、右の列に、上から出力（for-output と
// jump-output を同じ位置で入れ替える）、下に callout を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「for は、決まった回数の繰り返しに向く」だけ（シーンの先頭）
//   2: ＋ コード for（f1）
//   3: 4 行目のほかを淡くする（f2 の「4 行目」）
//   4: 4 行目の int i = 1 にマーカー（f3 の「最初に」）
//   5: マーカーを 4 行目の i <= 3 に移す（f3 の「3 以下」）
//   6: マーカーを 4 行目の i++ に移す（f4 の「i++」）
//   7: マーカーを消し、淡くしたのを戻して（f5）、＋ for-output（f5 の「3 行」）
//   8: 見出しを「break で抜け、continue で次の回に進む」に、コードを jump に入れ替え、for-output を消す（f6）
//   9: 6 行目の continue にマーカー（f7 の「continue」）
//  10: マーカーを 9 行目の break に移す（f8 の「break」）
//  11: マーカーを消し、＋ jump-output（f9 の「出力される」）
//  12: ＋ callout（f10 の 1 つ目の「while」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・7: 淡くする・戻す（8 フレーム）。
//   状態 4〜6・9・10: マーカーを 12 フレームで描く。状態 7・11: 出力が現れる（16 フレーム）。
//   状態 8: 見出し・コードが 8 フレームで消えてから、次のものが現れる（16 フレーム）。出力は 8 フレームで消える。
//   状態 12: callout が現れる（16 フレーム、下から 16px）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  SwapHeading,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 12;

export const camera: CameraView = cameraAtY(-35);

export const CODE_LINES = lineRange(1, 8);

export function codeKeep(state: number): number[] | undefined {
  return state >= 3 && state <= 6 ? [4] : undefined;
}

function forMarkOf(state: number): MarkSpec | undefined {
  if (state === 4) return { line: 4, text: "int i = 1" };
  if (state === 5) return { line: 4, text: "i <= 3" };
  if (state === 6) return { line: 4, text: "i++" };
  return undefined;
}

function jumpMarkOf(state: number): MarkSpec | undefined {
  if (state === 9) return { line: 6, text: "continue" };
  if (state === 10) return { line: 9, text: "break" };
  return undefined;
}

// p（省ける）: 動きの進み具合。キーは code・output・jumpCode・jumpOutput・callout（現れる）、
// codeOut・outputOut（消える）、mark（マーカー）、headOut・headIn（見出し）。
// codeDim（省ける）: コード for の行を淡くする度合い。
export default function ForView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const forMark = forMarkOf(state);
  const jumpMark = jumpMarkOf(state);
  const progress = pv(p, "mark", 1);
  return (
    <Stage>
      <SwapHeading
        first="for は、決まった回数の繰り返しに向く"
        second="break で抜け、continue で次の回に進む"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code">
        <div className="swap">
          <div style={inOut(at("code", 2), at("codeOut", 8))}>
            <CodeBlock
              block="for"
              marks={forMark ? [{ ...forMark, progress }] : []}
              lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
            />
          </div>
          <div className="swap-over" style={reveal(at("jumpCode", 8))}>
            <CodeBlock
              block="jump"
              marks={jumpMark ? [{ ...jumpMark, progress }] : []}
            />
          </div>
        </div>
      </div>
      <div className="pos-right stack">
        <div className="swap">
          <div style={inOut(at("output", 7), at("outputOut", 8))}>
            <CodeBlock block="for-output" />
          </div>
          <div className="swap-over" style={reveal(at("jumpOutput", 11))}>
            <CodeBlock block="jump-output" />
          </div>
        </div>
        <div className="callout info" style={reveal(at("callout", 12))}>
          <code>break</code> と <code>continue</code> は、
          <br />
          どの繰り返しでも使えます。
        </div>
      </div>
    </Stage>
  );
}
