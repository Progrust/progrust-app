// シーン overflow（符号付き整数のあふれ）の見た目の部品。
//
// 見出しの下、左にコード（overflow）、その下にメモリの検査の報告（overflow-report）、右の列に、上から実行結果
// （overflow-output）と callout（同じ位置で入れ替える）を置く。報告の 1 行は長く、ブロックに入りきらないので、
// 右端をぼかして消す（fade-right）。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「計算の結果が範囲を超えると、あふれる」（シーンの先頭）
//   2: ＋ コード（o1）
//   3: 4 行目の 2147483647 にマーカー（o2）
//   4: マーカーを 5 行目の views + 1 に移す（o3）
//   5: マーカーを消し、実行結果を出す（o4。o5 では変えない）
//   6: ＋ callout（warn）（o6）
//   7: callout を消し、メモリの検査の報告を出す。5 行目の views + 1 に波線（o7）
//   8: 報告をしまい、波線を消し、callout（tip）を出す（o8）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。状態 3・4: マーカーを 12 フレームで描く。
//   状態 5・6: 実行結果と callout が現れる（16 フレーム）。
//   状態 7: callout が 8 フレームで消え、報告が現れる。波線は「足した結果」で 12 フレームで描く。
//   状態 8: 報告が 8 フレームで消え、callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import { SwapCallout } from "../components/SwapCallout";
import { CAMERA, fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 8;

export const camera: CameraView = CAMERA;

const MARKS: Record<number, MarkSpec> = {
  3: { line: 4, text: "2147483647" },
  4: { line: 5, text: "views + 1" },
};

// p（省ける）: 動きの進み具合。キーは code・run・report・c1・c2（現れる）、c1Out・reportOut（消える）、
// mark（マーカー）、err（波線）。
export default function OverflowView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const mark = MARKS[state];
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const reportOut = at("reportOut", 8);
  return (
    <Stage>
      <h1>計算の結果が範囲を超えると、あふれる</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="overflow"
          marks={mark ? [{ ...mark, progress: pv(p, "mark", 1) }] : []}
          errors={
            state === 7
              ? [{ line: 5, text: "views + 1", progress: pv(p, "err", 1) }]
              : []
          }
        />
      </div>
      <div className="pos-right stack">
        <div style={reveal(at("run", 5))}>
          <CodeBlock block="overflow-output" />
        </div>
        <SwapCallout
          items={[
            {
              kind: "warn",
              text: (
                <>
                  符号付き整数のあふれは、未定義動作です。
                  <br />
                  結果は決まっていません。
                </>
              ),
              t: at("c1", 6),
              out: at("c1Out", 7),
            },
            {
              kind: "tip",
              text: (
                <>
                  結果が大きくなる計算は、
                  <br />
                  先に値を long にします。
                </>
              ),
              t: at("c2", 8),
            },
          ]}
        />
      </div>
      <div
        className="pos-below8 fade-right"
        style={fade(reportOut > 0 ? 1 - reportOut : at("report", 7))}
      >
        <CodeBlock block="overflow-report" />
      </div>
    </Stage>
  );
}
