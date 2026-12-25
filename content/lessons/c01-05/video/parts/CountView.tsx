// シーン count（戻り値と読めた個数）の見た目の部品。
//
// 見出しの下、左にコード（count）、右の列に、上から入力（count-input-number と count-input-abc を同じ位置で
// 入れ替える）と出力（count-output-number と count-output-abc を同じ位置で入れ替える）を置く。最後に、出力を
// callout に入れ替える（同じ位置）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「戻り値で、読めた個数が分かる」だけ（シーンの先頭。k1）
//   2: ＋ コード（k2）
//   3: 5 行目の count にマーカー（k3 の「count」）
//   4: マーカーを消し、＋ count-input-number（k4 の「6200」）
//   5: ＋ count-output-number（k4 の「戻り値」）
//   6: 入力を count-input-abc に入れ替え、古い出力を消す（k5 の「abc」）
//   7: ＋ count-output-abc（k5 の「戻り値」）
//   8: 4 行目の = 0 にマーカー。出力の 2 行目を残して 1 行目を淡くする（k6 の「歩数の 0」）
//   9: count-output-abc を callout に入れ替える。マーカーは残す（k7 の「読めなかったとき」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -35）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・8: マーカーを 12 フレームで描く。
//   状態 4・5・7: 入力と出力が現れる（16 フレーム）。状態 6・9: 前のものが 8 フレームで消えてから、
//   同じ位置に次のものが現れる（16 フレーム）。状態 8: 淡くする（8 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import {
  cameraAtY,
  dimLines,
  inOut,
  pv,
  reveal,
  Stage,
  type Dim,
  type Prog,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = cameraAtY(-35);

export const OUT_LINES = [1, 2];

export function outKeep(state: number): number[] | undefined {
  return state >= 8 ? [2] : undefined;
}

function markOf(state: number): MarkSpec | undefined {
  if (state >= 8) return { line: 4, text: "= 0" };
  if (state === 3) return { line: 5, text: "count" };
  return undefined;
}

// p（省ける）: 動きの進み具合。キーは code・inNumber・outNumber・inAbc・outAbc・callout（現れる）、
// inNumberOut・outNumberOut・outAbcOut（消える）、mark（マーカー）。
// outDim（省ける）: abc の出力を淡くする度合い。
export default function CountView({
  state,
  p,
  outDim,
}: {
  state: number;
  p?: Prog;
  outDim?: Dim;
}) {
  const mark = markOf(state);
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>戻り値で、読めた個数が分かる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="count"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
        />
      </div>
      <div className="pos-right stack">
        <div className="swap">
          <div style={inOut(at("inNumber", 4), at("inNumberOut", 6))}>
            <CodeBlock block="count-input-number" />
          </div>
          <div className="swap-over" style={reveal(at("inAbc", 6))}>
            <CodeBlock block="count-input-abc" />
          </div>
        </div>
        <div className="swap">
          <div style={inOut(at("outNumber", 5), at("outNumberOut", 6))}>
            <CodeBlock block="count-output-number" />
          </div>
          <div
            className="swap-over"
            style={inOut(at("outAbc", 7), at("outAbcOut", 9))}
          >
            <CodeBlock
              block="count-output-abc"
              lines={dimLines(OUT_LINES, outKeep(state), outDim)}
            />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("callout", 9))}>
              読めなかった変数には、
              <br />
              何も書き込まれません。
              <br />
              先に初期化しておきます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
