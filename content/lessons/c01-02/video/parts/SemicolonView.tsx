// シーン semicolon（コンパイルエラー: セミコロンの忘れ）の見た目の部品。
//
// 見出しの下、左にコード（semicolon）、右に callout、コードの下に clang の出力（semicolon-output）を置く。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「誤りは、見つかる時点で 3 つに分かれる」（e1。シーンの先頭から出ている）
//   2: 見出しを「セミコロンを忘れると、コンパイルエラーになる」に入れ替える（e2）
//   3: ＋ コード（e3）
//   4: 4 行目の ) に波線（e3 の「書き忘れて」）
//   5: ＋ 出力（e4）
//   6: コードは 4 行目、出力は 1 行目だけを残して、ほかを淡くする（e5。e6 も同じ）
//   7: 出力は 2・3 行目だけを残す（e7）
//   8: 出力は 4 行目だけを残す（e8）
//   9: 淡くしたのを戻し、callout を出す（e9）
// 淡くする行の番号は、コードは code_blocks の行番号、出力は 1 から数えた行の位置。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（幅 1012）、y 64〜584。1.16 倍。左右の余白をそろえ、上下の余白を 50 ずつにした
//   （y を 0 にすると、下の余白が 40 に届かないため）。
//
// 動きの指示:
//   状態 2: 見出しの入れ替え（前の見出しが 8 フレームで消え、6 フレーム後に次の見出しが 16 フレームで現れる）。
//   状態 3: コードが現れる（16 フレーム、下から 16px）。状態 4: 波線を 12 フレームで描く。
//   状態 5: 出力を上から 2 フレームに 1 行ずつ出す。
//   状態 6〜8: 淡くする行を入れ替える（8 フレーム）。状態 9: 戻す（8 フレーム）。callout が現れる（16 フレーム）。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  dimLines,
  fade,
  headingStyle,
  pv,
  reveal,
  Stage,
  type Dim,
  type HeadingSwap,
  type Prog,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = { x: 26, y: 14, scale: 1.16 };

// 状態ごとに、通常の濃さで残す行。無い状態は、淡くしない。
export const KEEP: Record<number, { code: number[]; output: number[] }> = {
  6: { code: [4], output: [1] },
  7: { code: [4], output: [2, 3] },
  8: { code: [4], output: [4] },
};

export const CODE_LINES = [1, 2, 3, 4, 5, 6];
export const OUT_LINES = [1, 2, 3, 4];

// p（省ける）: 動きの進み具合。キーは code・out（コードと出力の現れ方）、err（波線）、callout。
// heading・codeDim・outDim・outShown（省ける）: 見出しの入れ替え、淡くする度合い、出力を上から何行目まで出したか。
export default function SemicolonView({
  state,
  p,
  heading,
  codeDim,
  outDim,
  outShown,
}: {
  state: number;
  p?: Prog;
  heading?: HeadingSwap;
  codeDim?: Dim;
  outDim?: Dim;
  outShown?: number;
}) {
  const second = heading?.second ?? state >= 2;
  const keep = KEEP[state];
  return (
    <Stage>
      <h1 style={headingStyle(heading)}>
        {second
          ? "セミコロンを忘れると、コンパイルエラーになる"
          : "誤りは、見つかる時点で 3 つに分かれる"}
      </h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 3 ? 1 : 0))}>
        <CodeBlock
          block="semicolon"
          errors={
            state >= 4 ? [{ line: 4, text: ")", progress: pv(p, "err", 1) }] : []
          }
          lines={dimLines(CODE_LINES, keep?.code, codeDim)}
        />
      </div>
      <div className="pos-right">
        <div
          className="callout ng"
          style={reveal(pv(p, "callout", state >= 9 ? 1 : 0))}
        >
          コンパイルエラーがあると、
          <br />
          実行ファイルができず、
          <br />
          実行されません。
        </div>
      </div>
      <div
        className="pos-below6 w-full"
        style={fade(pv(p, "out", state >= 5 ? 1 : 0))}
      >
        <CodeBlock
          block="semicolon-output"
          lines={dimLines(OUT_LINES, keep?.output, outDim, outShown)}
        />
      </div>
    </Stage>
  );
}
