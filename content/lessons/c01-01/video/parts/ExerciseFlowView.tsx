// シーン exercise（C の演習の進め方）の見た目の部品。
//
// 左右 2 列（左「実行」ボタン、右「提出」ボタン）と、2 列の下に callout（warn）を置く。
// 列は 500・間 40 に詰める（../lesson.css の exercise-stage）。まだ出していないものも場所を取ったまま隠しておき、
// 後から出るものがあっても、ほかが動かないようにする。
// 「メモリの検査はしない」「メモリの検査もする」は、対比の要なので strong（色は付けない）。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 左の小見出しと 1 項目め
//   3: ＋ 左の 2 項目め
//   4: ＋ 右の小見出しと 1 項目め
//   5: ＋ 右の 2 項目め
//   6: ＋ callout
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜975（右の列の項目の右端。callout もここまで）、y 64〜401。列を 500・間を 40 に詰め（README「寄せるために
//   配置を詰める」）、倍率 1.3（幅で決まる上限 1280 ÷ (903 + 80)）にし、
//   左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている（e1 のあいだはこのまま）。
//   状態 2: e2 の「「実行」ボタン」で、左の小見出しが現れる（16 フレーム、下から 16px）。
//           1 項目めは、別に、e2 の「C のそのままの動き」で現れる（同じ動き。p の l1）。
//   状態 3: e3 の「メモリの検査はしない」で、左の 2 項目めが現れる（16 フレーム、下から 16px）。
//   状態 4: e4 の「「提出」ボタン」で、右の小見出しが現れる（16 フレーム、下から 16px）。
//           1 項目めは、別に、e4 の「テストケース」で現れる（同じ動き。p の r1）。
//   状態 5: e4 の「メモリの検査」で、右の 2 項目めが現れる（16 フレーム、下から 16px）。
//   状態 6: e5 の 1 つ目の「提出で」（「提出で誤りが見つかる」の「提出で」）で、callout が現れる（16 フレーム、下から 16px）。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 31, y: -44, scale: 1.3 };

// p（省ける）: 動きの進み具合。キーは lh（左の小見出し）・l1・l2（左の項目）・rh（右の小見出し）・r1・r2（右の項目）・callout。
export default function ExerciseFlowView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) =>
    reveal(pv(p, key, state >= from ? 1 : 0));
  return (
    <Stage layout="two-column" className="exercise-stage">
      <h1>C の演習は、提出でメモリを検査する</h1>
      <div className="col">
        <h2 style={at("lh", 2)}>「実行」ボタン</h2>
        <ul>
          <li style={at("l1", 2)}>C のそのままの動きで動かす</li>
          <li style={at("l2", 3)}>
            <strong>メモリの検査はしない</strong>
          </li>
        </ul>
      </div>
      <div className="col">
        <h2 style={at("rh", 4)}>「提出」ボタン</h2>
        <ul>
          <li style={at("r1", 4)}>テストケースで出力を確かめる</li>
          <li style={at("r2", 5)}>
            <strong>メモリの検査もする</strong>
          </li>
        </ul>
      </div>
      <div className="exercise-below" style={at("callout", 6)}>
        <div className="callout warn">提出で初めて見つかる誤りがあります。</div>
      </div>
    </Stage>
  );
}
