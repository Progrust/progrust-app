// シーン rust（Rust の特徴）の見た目の部品。
//
// 見出しの下に表（3 列・3 行）を置く。表の行は、出す状態になってから描く（まだ出していない行の罫線を見せないため）。
// 列の幅は ../lesson.css で決めておく（行が増えても、列の幅と位置が変わらないように）。
// 3 行目の 3 列目は、状態 5 では場所を取ったまま隠しておく。
// 見出しは、状態 5 で 2 つ目に入れ替える（同じ位置）。
//
// 状態:
//   1: 見出し（1 つ目「解放のしかたは、言語によって違う」）だけ
//   2: ＋ 表の見出しの行
//   3: ＋ 1 行目（GC のある言語）
//   4: ＋ 2 行目（C）
//   5: ＋ 3 行目の 1・2 列目（Rust、コンパイラが入れた処理）。見出しを 2 つ目「Rust は、GC なしでメモリを安全に扱う」に入れ替える
//   6: ＋ 3 行目の 3 列目（コンパイルエラーになる）
// 「解放後の使用は」の列は、strong の c-ok（✓）と c-ng（×）。「Rust」のセルだけ c-primary。
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜915（2 つ目の見出しの右端まで）、y 64〜357。倍率 1.35（上限）、左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: r1 の「解放するのは誰か」で、表の見出しの行が現れる（16 フレーム、下から 16px）。
//   状態 3: r2 の「GC のある言語」で、1 行目の罫線と 1・2 列目が現れる（16 フレーム、下から 16px。p の r1）。
//           答えの 3 列目は、別に、r2 の「起きません」で現れる（同じ動き。p の r1a）。
//   状態 4: r3 の「C では」で、2 行目の罫線と 1・2 列目が現れる（同じ動き。p の r2）。
//           答えの 3 列目は、別に、r3 の「気づかずに動く」で現れる（同じ動き。p の r2a）。
//   状態 5: r4 の「Rust には」で、3 行目の 1・2 列目が現れる（16 フレーム、下から 16px）。同時に、見出しを入れ替える
//           （前の見出しが消え始めてから 6 フレーム後に次の見出しが現れ始める。消える 8 フレーム、上へ 10px。
//           現れる 16 フレーム、下から 14px）。
//   状態 6: r5 の「コンパイルエラー」で、3 行目の 3 列目が現れる（16 フレーム、その場で不透明度だけ。p の r3c）。
//   r6 では画面を変えない。
import type { CameraView } from "../../../../../src/video";
import { fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 19, y: -56, scale: 1.35 };

// p（省ける）: 動きの進み具合。キーは head（表の見出しの行）・r1・r2・r3（1〜3 行目。セルの中身がフェードする）・
// r1a・r2a（1・2 行目の 3 列目。省くと現れ終わり）・r3c（3 行目の 3 列目）。
// heading（省ける）: 見出しの入れ替えの途中。second は 2 つ目の見出しを出すか、opacity と shift（px。上向きが負）は
// 見出しの不透明度と上下の位置。省くと、状態から決めた動き終わりの見出し。
export default function CompareTableView({
  state,
  p,
  heading,
}: {
  state: number;
  p?: Prog;
  heading?: { second: boolean; opacity: number; shift: number };
}) {
  const cell = (key: string, on: boolean) => reveal(pv(p, key, on ? 1 : 0));
  const second = heading === undefined ? state >= 5 : heading.second;
  return (
    <Stage>
      <h1
        style={
          heading === undefined
            ? undefined
            : {
                opacity: heading.opacity,
                transform: `translateY(${heading.shift}px)`,
              }
        }
      >
        {second
          ? "Rust は、GC なしでメモリを安全に扱う"
          : "解放のしかたは、言語によって違う"}
      </h1>
      {state >= 2 && (
        <table className="compare-table">
          <thead>
            <tr>
              <th className="col-lang" style={cell("head", true)}>言語</th>
              <th className="col-who" style={cell("head", true)}>解放するのは</th>
              <th className="col-after" style={cell("head", true)}>解放後の使用は</th>
            </tr>
          </thead>
          <tbody>
            {state >= 3 && (
              <tr>
                <td style={cell("r1", true)}>GC のある言語</td>
                <td style={cell("r1", true)}>GC</td>
                <td style={cell("r1a", true)}>
                  <strong className="c-ok">起きない</strong>
                </td>
              </tr>
            )}
            {state >= 4 && (
              <tr>
                <td style={cell("r2", true)}>C</td>
                <td style={cell("r2", true)}>書く人</td>
                <td style={cell("r2a", true)}>
                  <strong className="c-ng">気づかずに動くことがある</strong>
                </td>
              </tr>
            )}
            {state >= 5 && (
              <tr>
                <td style={cell("r3", true)}>
                  <strong className="c-primary">Rust</strong>
                </td>
                <td style={cell("r3", true)}>コンパイラが入れた処理</td>
                <td style={cell("r3", true)}>
                  <strong
                    className="c-ok"
                    style={fade(pv(p, "r3c", state >= 6 ? 1 : 0))}
                  >
                    コンパイルエラーになる
                  </strong>
                </td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Stage>
  );
}
