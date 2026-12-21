// シーン uninit（初期化していない変数）の見た目の部品。
//
// 見出しの下、左にコード（uninit）、右の列に実行結果（uninit-output）と callout、コードの下に clang の出力
// （uninit-build）を置く。callout は、同じ位置で入れ替える。見出しのほかのブロックは、同時に 3 つまでにするので、
// callout を出すときに clang の出力をしまう。callout は要点の 1 文だけにし、理由と C3-1 の予告はナレーションで言う。
//
// 状態:
//   1: 見出し「初期化していない変数の値は、決まっていない」（シーンの先頭）
//   2: ＋ コード（u2）
//   3: 4 行目の int bonus; にマーカー（u2 の「宣言だけして」）
//   4: ＋ 5 行目の bonus に波線（u2 の「五行目で出力」）
//   5: ＋ clang の出力（u3）
//   6: ＋ 実行結果（u4）
//   7: clang の出力をしまい、callout（warn）「ある環境での 1 回の結果」を出す（u5。u6 も同じ画面）
//   8: callout を（tip）「宣言するときに初期化する」に入れ替える（u7）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1135（幅 1063）、y 64〜592。1.12 倍。左右の余白をそろえた。下の余白は 51。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4: マーカー・波線を 12 フレームで描く。
//   状態 5: 出力を上から 2 フレームに 1 行ずつ出す。
//   状態 6・7: 実行結果・callout が現れる（16 フレーム）。状態 7 の clang の出力は 8 フレームで消える。
//   状態 8: 前の callout が 8 フレームで消えてから、次が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { SwapCallout } from "../components/SwapCallout";
import { dimLines, fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 8;

export const camera: CameraView = { x: 32, y: 0, scale: 1.12 };

export const OUT_LINES = [1, 2, 3];

// p（省ける）: 動きの進み具合。キーは code・build・run（現れる）、mark（マーカー）、err（波線）、c1・c2（callout が
// 現れる）、c1Out・buildOut（消える）。
// outShown（省ける）: 出力を上から何行目まで出したか。
export default function UninitView({
  state,
  p,
  outShown,
}: {
  state: number;
  p?: Prog;
  outShown?: number;
}) {
  const buildOut = pv(p, "buildOut", state >= 7 ? 1 : 0);
  return (
    <Stage>
      <h1>初期化していない変数の値は、決まっていない</h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock
          block="uninit"
          marks={
            state >= 3
              ? [{ line: 4, text: "int bonus;", progress: pv(p, "mark", 1) }]
              : []
          }
          errors={
            state >= 4 ? [{ line: 5, text: "bonus", progress: pv(p, "err", 1) }] : []
          }
        />
      </div>
      <div className="pos-right wide stack">
        <div style={reveal(pv(p, "run", state >= 6 ? 1 : 0))}>
          <CodeBlock block="uninit-output" />
        </div>
        <SwapCallout
          items={[
            {
              kind: "warn",
              text: <>この出力は、ある環境での 1 回の結果です。</>,
              t: pv(p, "c1", state >= 7 && state < 8 ? 1 : 0),
              out: pv(p, "c1Out", 0),
            },
            {
              kind: "tip",
              text: <>変数は、宣言するときに初期化します。</>,
              t: pv(p, "c2", state >= 8 ? 1 : 0),
            },
          ]}
        />
      </div>
      <div
        className="pos-below7 w-wide"
        style={fade(buildOut > 0 ? 1 - buildOut : pv(p, "build", state >= 5 ? 1 : 0))}
      >
        <CodeBlock
          block="uninit-build"
          lines={dimLines(OUT_LINES, undefined, undefined, outShown)}
        />
      </div>
    </Stage>
  );
}
