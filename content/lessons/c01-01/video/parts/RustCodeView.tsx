// シーン rust-code（解放後の使用を含む Rust のコード）の見た目の部品。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ コード（rust-main）
//   3: ＋ マーカー 4 行目の name
//   4: ＋ マーカー 5 行目の &name
//   5: ＋ 範囲の枠 name（4〜6 行目）
//   6: ＋ マーカー 6 行目の }
//   7: ＋ マーカー 7 行目の {label}
// マーカーと枠は、引いたものを残していく。読み上げている行以外を淡くしない。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1003（見出しの右端まで）、y 64〜477。倍率 1.26（見出しの幅で決まる上限 1280 ÷ (931 + 80)）、
//   左右の余白をそろえた（下の空きは 100 未満なので、上端をステージの上端に合わせる）。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: k1 の「これは」で、コードが現れる（16 フレーム、下から 16px）。
//   状態 3: k2 の「変数 name」で、4 行目の name にマーカーを描く（12 フレーム）。
//   状態 4: k3 の「参照できる」で、5 行目の &name にマーカーを描く（12 フレーム）。
//   状態 5: k4 の「name が使えるのは」で、範囲の枠 name が現れる（16 フレーム。--scope-p）。
//   状態 6: k4 の「閉じ波括弧」で、6 行目の } にマーカーを描く（12 フレーム）。
//   状態 7: k5 の「label を通して」で、7 行目の {label} にマーカーを描く（12 フレーム）。
//   範囲の枠は、状態 2 から進み具合 0 で渡してある（枠を付けると本文の左端が右へ動くため、コードが出たときから
//   枠の分の場所を取っておく）。シーンでも、状態 5 より前は progress を 0 にして渡し、枠を省かない。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 7;

export const camera: CameraView = { x: 29, y: 0, scale: 1.26 };

// p（省ける）: 動きの進み具合。キーは code（コードの現れ方）・m4・m5・m6・m7（マーカー。キーは行番号）・scope（範囲の枠）。
export default function RustCodeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const marks: MarkSpec[] = [
    ...(state >= 3 ? [{ line: 4, text: "name", progress: pv(p, "m4", 1) }] : []),
    ...(state >= 4
      ? [{ line: 5, text: "&name", progress: pv(p, "m5", 1) }]
      : []),
    ...(state >= 6 ? [{ line: 6, text: "}", progress: pv(p, "m6", 1) }] : []),
    ...(state >= 7
      ? [{ line: 7, text: "{label}", progress: pv(p, "m7", 1) }]
      : []),
  ];
  return (
    <Stage layout="code">
      <h1>このコードは、解放した文字列を使おうとする</h1>
      <div className="rust-code-block" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock
          block="rust-main"
          scopes={[
            { label: "name", from: 4, to: 6, progress: pv(p, "scope", state >= 5 ? 1 : 0) },
          ]}
          marks={marks}
        />
      </div>
    </Stage>
  );
}
