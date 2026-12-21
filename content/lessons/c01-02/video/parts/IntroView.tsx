// シーン intro（導入）の見た目の部品。要点の 1 文を大きく見せる配置（statement）。
//
// 前のレッスンの予告（本文の p）と、このレッスンで最初にすること（見出し）を置く。
// 見出しは、出す前から場所を取っておく（後から出ても、本文が動かないように）。
//
// 状態:
//   1: 本文「C の章では、メモリの扱いを自分の手で体験します」（i1 で読む。シーンの先頭から出ている）
//   2: ＋ 見出し「まず、C のプログラムを書いて動かす」（i2 の「まずは」で出す）
//
// 寄せ（Camera）: 1.16 倍（statement の最大）。内容の範囲は x 72〜1032、y 255〜435（棒・見出し・本文）。
//   左右の余白をそろえた。上は、柱が切れずに映るところ（y 12）までにとどめ、上下の空きをなるべく近づけた。
//
// 動きの指示:
//   状態 2: 見出しが現れる（16 フレーム、下から 14px）。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 2;

export const camera: CameraView = { x: 0, y: 12, scale: 1.16 };

// p（省ける）: 動きの進み具合。キーは body（本文）・head（見出し）。
export default function IntroView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage layout="statement">
      <h1 style={reveal(pv(p, "head", state >= 2 ? 1 : 0), 14)}>
        まず、C のプログラムを書いて動かす
      </h1>
      <p style={reveal(pv(p, "body", 1))}>
        C の章では、メモリの扱いを自分の手で体験します
      </p>
    </Stage>
  );
}
