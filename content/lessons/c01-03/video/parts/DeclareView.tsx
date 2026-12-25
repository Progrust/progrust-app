// シーン declare（宣言と初期化）の見た目の部品。
//
// 見出しの下、左にコード（declare）、右に実行結果（declare-output）と、その下に callout を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「C の変数は、型を付けて宣言する」（d1。シーンの先頭から出ている）
//   2: ＋ コード（d2）
//   3: 4 行目の int にマーカー（d3 の「イント」）
//   4: ＋ 4 行目の score にマーカー（d3 の「スコアが」）
//   5: マーカーを 4 行目の = 120 に移す（d4）
//   6: マーカーを 5 行目の %d に移す（d5）
//   7: マーカーを 6 行目の score = 150; に移す（d6）
//   8: マーカーを消し、実行結果を出す（d7）
//   9: ＋ callout（Python・JavaScript との違い。d8）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（コード 480 + 間 32 + 右の列 500）、y 64〜508。1.16 倍（幅で決まる）。
//   左右の余白をそろえ、下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。
//   状態 3〜7: マーカーは、その字句を言う言葉で 12 フレームで描く。前のマーカーは、次のマーカーを描くときに消す。
//   状態 8・9: 実行結果・callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 9;

export const camera: CameraView = { x: 26, y: -24, scale: 1.16 };

// 状態ごとのマーカー（キーは p の進み具合のキー）。
const MARKS: Record<number, { key: string; mark: MarkSpec }[]> = {
  3: [{ key: "mInt", mark: { line: 4, text: "int" } }],
  4: [
    { key: "mInt", mark: { line: 4, text: "int" } },
    { key: "mScore", mark: { line: 4, text: "score" } },
  ],
  5: [{ key: "mInit", mark: { line: 4, text: "= 120" } }],
  6: [{ key: "mFmt", mark: { line: 5, text: "%d" } }],
  7: [{ key: "mAssign", mark: { line: 6, text: "score = 150;" } }],
};

// p（省ける）: 動きの進み具合。キーは code・out・callout（現れる）、mInt・mScore・mInit・mFmt・mAssign（マーカー）。
export default function DeclareView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const marks = (MARKS[state] ?? []).map(({ key, mark }) => ({
    ...mark,
    progress: pv(p, key, 1),
  }));
  return (
    <Stage>
      <h1>C の変数は、型を付けて宣言する</h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock block="declare" marks={marks} />
      </div>
      <div className="pos-right stack">
        <div style={reveal(pv(p, "out", state >= 8 ? 1 : 0))}>
          <CodeBlock block="declare-output" />
        </div>
        <div
          className="callout info"
          style={reveal(pv(p, "callout", state >= 9 ? 1 : 0))}
        >
          Python や JavaScript と違い、
          <br />C では変数の型を必ず書きます。
        </div>
      </div>
    </Stage>
  );
}
