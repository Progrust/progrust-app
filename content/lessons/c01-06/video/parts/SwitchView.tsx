// シーン switch（switch と break）の見た目の部品。
//
// 見出しの下、左にコード（switch と fall を同じ位置で入れ替える）、右の列に、上から出力（switch-output と
// fall-output を同じ位置で入れ替える。2 行の高さを空けておく）、下に callout A と callout B（同じ位置で
// 入れ替える）を置く。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「switch は、整数の値で処理を分ける」だけ（シーンの先頭）
//   2: ＋ コード switch（c1）
//   3: 5 行目の switch にマーカー（c2 の「switch」）
//   4: マーカーを 6 行目の case 1 に移す（c3 の「case 1」）
//   5: ＋ switch-output（c3 の「S サイズ」）、続けてマーカーを 8 行目の break に移す（c3b の「break」）
//   6: マーカーを 12 行目の default に移す（c4 の「default」）
//   7: マーカーを消し、見出しを「break が無いと、次の case に進む」に、コードを fall に入れ替え、古い出力を
//      消す（c5）。続けて fall-output を出す（c5 の「M サイズ」）
//   8: fall の 8 行目の case 2 にマーカー（c6 の「8 行目」）
//   9: マーカーを消し、＋ callout A（c7 の「警告」）
//  10: callout A を callout B に入れ替える（c8 の「switch だけ」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -3）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3〜6・8: マーカーを 12 フレームで描く。
//   状態 5・7: 出力が現れる（16 フレーム）。状態 7: 見出し・コードが 8 フレームで消えてから、次のものが
//   現れる（16 フレーム）。状態 9: callout A が現れる（16 フレーム）。状態 10: callout A が 8 フレームで
//   消えてから、callout B が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  cameraAtY,
  inOut,
  pv,
  reveal,
  Stage,
  SwapHeading,
  type Prog,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = cameraAtY(-3);

function switchMarkOf(state: number, atBreak: boolean): MarkSpec | undefined {
  if (state === 3) return { line: 5, text: "switch" };
  if (state === 4) return { line: 6, text: "case 1" };
  if (state === 5) {
    return atBreak ? { line: 8, text: "break" } : { line: 6, text: "case 1" };
  }
  if (state === 6) return { line: 12, text: "default" };
  return undefined;
}

// p（省ける）: 動きの進み具合。キーは code・output・fallCode・fallOutput・calloutA・calloutB（現れる）、
// codeOut・outputOut・calloutAOut（消える）、mark（マーカー）、headOut・headIn（見出し）。
// atBreak（省ける）: 状態 5 で、マーカーを break に移したか。
export default function SwitchView({
  state,
  p,
  atBreak = true,
}: {
  state: number;
  p?: Prog;
  atBreak?: boolean;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const switchMark = switchMarkOf(state, atBreak);
  const progress = pv(p, "mark", 1);
  return (
    <Stage>
      <SwapHeading
        first="switch は、整数の値で処理を分ける"
        second="break が無いと、次の case に進む"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code">
        <div className="swap">
          <div style={inOut(at("code", 2), at("codeOut", 7))}>
            <CodeBlock
              block="switch"
              marks={switchMark ? [{ ...switchMark, progress }] : []}
            />
          </div>
          <div className="swap-over" style={reveal(at("fallCode", 7))}>
            <CodeBlock
              block="fall"
              marks={
                state === 8 ? [{ line: 8, text: "case 2", progress }] : []
              }
            />
          </div>
        </div>
      </div>
      <div className="pos-right stack">
        <div className="swap">
          <div style={reveal(at("fallOutput", 7))}>
            <CodeBlock block="fall-output" />
          </div>
          <div
            className="swap-over"
            style={inOut(at("output", 5), at("outputOut", 7))}
          >
            <CodeBlock block="switch-output" />
          </div>
        </div>
        <div className="swap">
          <div className="stack" style={inOut(at("calloutA", 9), at("calloutAOut", 10))}>
            <div className="callout warn">
              アプリのビルドでは、
              <br />
              <code>break</code> を書き忘れても、
              <br />
              警告は出ません。
            </div>
          </div>
          <div className="swap-over stack">
            <div className="callout info" style={reveal(at("calloutB", 10))}>
              繰り返しの中の switch では、
              <br />
              <code>break</code> は switch だけを
              <br />
              抜けます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
