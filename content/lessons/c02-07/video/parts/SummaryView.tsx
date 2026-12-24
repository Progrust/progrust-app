// シーン summary（まとめ）の見た目の部品。
//
// 見出しと、✓ の付いた項目（4 つ。各 1 行）を置く。項目は、まだ出していないものも場所を取ったまま隠しておく。
// 項目の幅は内容に合わせて狭める（../lesson.css の summary-list）。
//
// 状態:
//   1: 見出しだけ（s1）
//   2: 項目 1（s2 の「realloc」）
//   3: 項目 2（s3 の「領域は」）
//   4: 項目 3（s4 の「伸びる配列」）
//   5: 項目 4（s5 の「空きが」）
//
// 寄せ（Camera）: 1.35 倍。内容の範囲（いちばん長い項目の右端まで）の左右の余白をそろえる。
//
// 動きの指示:
//   状態 2〜5: 項目が現れる（16 フレーム、下から 16px）。最後のシーンなので、終わりで消さない。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 5;

export const camera: CameraView = { x: -115, y: -35, scale: 1.35 };

const ITEMS: readonly string[] = [
  "realloc で、領域を後から広げられる",
  "領域が移ることがあるので、戻り値を使う",
  "伸びる配列は、ポインタ・長さ・容量を持つ",
  "空きが無くなったら、容量を 2 倍に広げる",
];

// p（省ける）: 動きの進み具合。キーは i1〜i4（項目）。
export default function SummaryView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  return (
    <Stage layout="summary">
      <h1>このレッスンのまとめ</h1>
      <ul className="summary-list">
        {ITEMS.map((item, i) => (
          <li key={i} style={reveal(pv(p, `i${i + 1}`, state >= i + 2 ? 1 : 0))}>
            {item}
          </li>
        ))}
      </ul>
    </Stage>
  );
}
