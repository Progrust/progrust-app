// シーン rust-error（Rust のコンパイラのエラー）の見た目の部品。
//
// 見出しの下に、コード（rust-excerpt。5〜7 行目）と、その下に出力（rust-output）を置く。
// 出力は、出す前から場所を取っておく（出力が出てもコードが動かないように）。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ コード
//   3: ＋ 出力（7 行とも通常の濃さ）
//   4: コードは 5 行目だけ、出力は 1 行目だけを残して、ほかを淡くする
//   5: コードの 5 行目の &name に波線。コードは 5 行目だけ、出力は 2・3 行目だけを残す
//   6: コードの 6 行目の } にマーカー。コードは 6 行目だけ、出力は 4・5 行目だけを残す（波線は残す）
//   7: コードの 7 行目の {label} にマーカー。コードは 7 行目だけ、出力は 6・7 行目だけを残す
//   8: 淡くしたのを戻す（波線とマーカーは残す）
// 淡くする行の番号は、コードは code_blocks の行番号（5〜7）、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜872（コードと出力の幅 800）、y 64〜572。倍率 1.16（高さで決まる。下の余白 49）、
//   左右の余白をそろえた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: x1 の「上は」で、コードが現れる（16 フレーム、下から 16px）。
//   状態 3: x1 の「下は」で、出力を上から 2 フレームに 1 行ずつ出す。
//   状態 4: x2 の「最初の行」で、淡くする（8 フレーム）。
//   状態 5: x3 の「5 行目で」で、波線を描く（12 フレーム）。同時に、淡くする行を入れ替える（8 フレーム）。
//   状態 6: x3 の「6 行目で」で、マーカーを描く（12 フレーム）。同時に、淡くする行を入れ替える（8 フレーム）。
//   状態 7: x4 の「7 行目で」で、マーカーを描く（12 フレーム）。同時に、淡くする行を入れ替える（8 フレーム）。
//   状態 8: x5 の「実行されず」で、淡くしたのを戻す（8 フレーム）。
import {
  CodeBlock,
  type CameraView,
  type LinesSpec,
  type MarkSpec,
} from "../../../../../src/video";
import { fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 8;

export const camera: CameraView = { x: -80, y: 0, scale: 1.16 };

// 状態ごとに、通常の濃さで残す行。null は、淡くしない。
const KEEP: Record<number, { code: number[]; output: number[] } | null> = {
  4: { code: [5], output: [1] },
  5: { code: [5], output: [2, 3] },
  6: { code: [6], output: [4, 5] },
  7: { code: [7], output: [6, 7] },
};

// 淡くする度合い（行番号 → 0〜1）。dim（省ける）に無い行は、状態の KEEP から決める（残す行以外は 1）。
export type Dim = Readonly<Record<number, number>>;

// 残す行のほかを淡くする指定。dim があれば、その度合いを使う。
// shown（省ける）は、出力で、上から何行目まで出したか（language が text の行は 1 から数える）。
function lines(
  all: number[],
  keep: number[] | undefined,
  dim: Dim | undefined,
  shown?: number,
): LinesSpec {
  return Object.fromEntries(
    all
      .map((n): [number, { dim?: number; typed?: number }] => {
        const d =
          dim?.[n] ?? (keep !== undefined && !keep.includes(n) ? 1 : 0);
        const typed = shown !== undefined && n > shown ? 0 : undefined;
        return [
          n,
          {
            ...(d > 0 ? { dim: d } : {}),
            ...(typed === undefined ? {} : { typed }),
          },
        ];
      })
      .filter(([, m]) => Object.keys(m).length > 0),
  );
}

// p（省ける）: 動きの進み具合。キーは code・out（コードと出力の現れ方）、e5（5 行目の波線）・m6・m7（マーカー）。
// codeDim・outDim（省ける）: 淡くする度合い。outShown（省ける）: 出力を上から何行目まで出したか。
export default function RustErrorView({
  state,
  p,
  codeDim,
  outDim,
  outShown,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  outDim?: Dim;
  outShown?: number;
}) {
  const keep = KEEP[state] ?? null;
  const marks: MarkSpec[] = [
    ...(state >= 6 ? [{ line: 6, text: "}", progress: pv(p, "m6", 1) }] : []),
    ...(state >= 7
      ? [{ line: 7, text: "{label}", progress: pv(p, "m7", 1) }]
      : []),
  ];
  const errors: MarkSpec[] =
    state >= 5 ? [{ line: 5, text: "&name", progress: pv(p, "e5", 1) }] : [];
  return (
    <Stage>
      <h1>Rust は、コンパイルの時点で止める</h1>
      <div
        className="rust-error-block"
        style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}
      >
        <CodeBlock
          block="rust-excerpt"
          marks={marks}
          errors={errors}
          lines={lines([5, 6, 7], keep?.code, codeDim)}
        />
      </div>
      <div
        className="rust-error-block"
        style={fade(pv(p, "out", state >= 3 ? 1 : 0))}
      >
        <CodeBlock
          block="rust-output"
          lines={lines([1, 2, 3, 4, 5, 6, 7], keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
