// シーン runtime（実行時エラー）の見た目の部品。
//
// 見出しの下、左にコード（ret1）、右に実行結果（ret1-output）と、その下に callout を置く。
// callout は、同じ位置で入れ替える。終了コードの値は、出力のブロックに入れず、callout の文で示す。
//
// 状態:
//   1: 見出し「0 以外の終了コードは、演習では実行時エラー」（r1。シーンの先頭から出ている）
//   2: ＋ コード。5 行目の return 1; にマーカー（r2）
//   3: ＋ 実行結果（r3）
//   4: ＋ callout（info）「main が 1 を返したので、終了コードは 1 です。」（r4）
//   5: callout を（ng）「終了コードが 0 以外なので、Progrust の演習の判定の決まりで、実行時エラーとして扱います。」に入れ替える（r6）
//   6: callout を（info）「途中で止まる実行時エラーは、C の第 2 章と第 3 章で体験します。」に入れ替える（r9）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（コード 480 + 間 32 + 右の列 500）、y 64〜412。1.16 倍（幅で決まる）。
//   左右の余白をそろえ、下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。マーカーは 12 フレームで描く（「リターンイチ」の言葉で）。
//   状態 3: 実行結果が現れる（16 フレーム）。
//   状態 4: callout が現れる（16 フレーム）。状態 5・6: 前の callout が 8 フレームで消えてから、次が 16 フレームで現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { SwapCallout } from "../components/SwapCallout";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 26, y: -60, scale: 1.16 };

// p（省ける）: 動きの進み具合。キーは code・out（コードと実行結果）、mark（マーカー）、c1〜c3（callout が現れる）、
// c1Out・c2Out（callout が消える）。
export default function RuntimeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage>
      <h1>0 以外の終了コードは、演習では実行時エラー</h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock
          block="ret1"
          marks={
            state >= 2
              ? [{ line: 5, text: "return 1;", progress: pv(p, "mark", 1) }]
              : []
          }
        />
      </div>
      <div className="pos-right stack">
        <div className="w-right" style={reveal(pv(p, "out", state >= 3 ? 1 : 0))}>
          <CodeBlock block="ret1-output" />
        </div>
        <SwapCallout
          items={[
            {
              kind: "info",
              text: (
                <>
                  main が 1 を返したので、終了コードは 1 です。
                </>
              ),
              t: pv(p, "c1", state === 4 ? 1 : 0),
              out: pv(p, "c1Out", 0),
            },
            {
              kind: "ng",
              text: (
                <>
                  終了コードが 0 以外なので、
                  <br />
                  Progrust の演習の判定の決まりで、
                  <br />
                  実行時エラーとして扱います。
                </>
              ),
              t: pv(p, "c2", state === 5 ? 1 : 0),
              out: pv(p, "c2Out", 0),
            },
            {
              kind: "info",
              text: (
                <>
                  途中で止まる実行時エラーは、
                  <br />
                  C の第 2 章と第 3 章で体験します。
                </>
              ),
              t: pv(p, "c3", state >= 6 ? 1 : 0),
            },
          ]}
        />
      </div>
    </Stage>
  );
}
