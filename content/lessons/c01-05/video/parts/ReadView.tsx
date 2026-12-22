// シーン read（scanf で整数を読む）の見た目の部品。
//
// 見出しの下、左にコード（read）、右の列に、上から入力（read-input）と出力（read-output）を置く。
// 最後に、出力を callout に入れ替える（同じ位置）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「scanf で、標準入力から整数を読む」だけ（シーンの先頭。r1）
//   2: ＋ コード（r2）
//   3: 5 行目の scanf にマーカー（r3）
//   4: マーカーを 5 行目の %d に移す（r4）
//   5: マーカーを 5 行目の &steps に移す（r5 の「変数」）
//   6: マーカーを消し、5 行目のほかの行を淡くする（r6）
//   7: ＋ read-input（r7 の「6200」）
//   8: 淡くする行を 6 行目のほかに入れ替え、＋ read-output（r7 の「残りの」）
//   9: 淡くしたのを戻し、read-output を callout に入れ替える（r8）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -51）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3〜5: マーカーを 12 フレームで描き、前のものは消す。
//   状態 6・8・9: 淡くする・入れ替える・戻す（8 フレーム）。状態 7・8: 入力と出力が現れる（16 フレーム）。
//   状態 9: 出力が 8 フレームで消えてから、callout が現れる（16 フレーム）。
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

export const camera: CameraView = cameraAtY(-51);

export const CODE_LINES = [1, 2, 3, 4, 5, 6, 7, 8];

// コードで、通常の濃さで残す行。
export function codeKeep(state: number): number[] | undefined {
  if (state >= 9) return undefined;
  if (state >= 8) return [6];
  if (state >= 6) return [5];
  return undefined;
}

const MARKS: Record<number, MarkSpec> = {
  3: { line: 5, text: "scanf" },
  4: { line: 5, text: "%d" },
  5: { line: 5, text: "&steps" },
};

// p（省ける）: 動きの進み具合。キーは code・input・output・callout（現れる）、outputOut（消える）、mark（マーカー）。
// codeDim（省ける）: コードを淡くする度合い。
export default function ReadView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const mark = MARKS[state];
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>scanf で、標準入力から整数を読む</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="read"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("input", 7))}>
          <CodeBlock block="read-input" />
        </div>
        <div className="swap">
          <div style={inOut(at("output", 8), at("outputOut", 9))}>
            <CodeBlock block="read-output" />
          </div>
          <div className="swap-over">
            <div className="callout info" style={reveal(at("callout", 9))}>
              scanf は、打った文字を、
              <br />
              書式に合う型の値に変えます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
