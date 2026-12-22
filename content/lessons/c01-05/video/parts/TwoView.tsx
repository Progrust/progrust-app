// シーン two（整数を 2 つ読む）の見た目の部品。
//
// 見出しの下、左にコード（two）、右の列に、上から入力（two-input-space と two-input-lines を同じ位置で入れ替える。
// 2 行分の高さを空けておく）と出力（two-output）を置く。最後に、出力を callout に入れ替える（同じ位置）。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「1 回の scanf で、整数を 2 つ読める」だけ（シーンの先頭）
//   2: ＋ コード（w1）
//   3: 6 行目の %d %d にマーカー（w2 の「%d」）
//   4: マーカーを 6 行目の &morning と &evening に移す（w3 の「変数」）
//   5: マーカーを消し、＋ two-input-space（w4 の「2500」）
//   6: ＋ two-output（w4 の「合計」）
//   7: two-input-space を two-input-lines に入れ替える（w5 の「2 行」）
//   8: two-output を callout に入れ替える（w6 の「%d」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4: マーカーを 12 フレームで描く
//   （状態 4 の 2 つは、左から 6 フレームずらす）。状態 5・6: 入力と出力が現れる（16 フレーム）。
//   状態 7・8: 前のものが 8 フレームで消えてから、同じ位置に次のものが現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  cameraAtY,
  inOut,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = cameraAtY(-35);

function marksOf(state: number, p: Prog | undefined): MarkSpec[] {
  if (state === 3) {
    return [{ line: 6, text: "%d %d", progress: pv(p, "mFmt", 1) }];
  }
  if (state === 4) {
    return [
      { line: 6, text: "&morning", progress: pv(p, "mMorning", 1) },
      { line: 6, text: "&evening", progress: pv(p, "mEvening", 1) },
    ];
  }
  return [];
}

// p（省ける）: 動きの進み具合。キーは code・space・output・lines・callout（現れる）、spaceOut・outputOut（消える）、
// mFmt・mMorning・mEvening（マーカー）。
export default function TwoView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>1 回の scanf で、整数を 2 つ読める</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock block="two" marks={marksOf(state, p)} />
      </div>
      <div className="pos-right stack">
        <div className="swap two-input">
          <div style={inOut(at("space", 5), at("spaceOut", 7))}>
            <CodeBlock block="two-input-space" />
          </div>
          <div className="swap-over" style={reveal(at("lines", 7))}>
            <CodeBlock block="two-input-lines" />
          </div>
        </div>
        <div className="swap">
          <div style={inOut(at("output", 6), at("outputOut", 8))}>
            <CodeBlock block="two-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 8))}>
              <code>%d</code> は、数の前の空白と改行を読み飛ばします。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
