// シーン look-back（Rust の章での振り返り）の見た目の部品。
//
// 見出しの下に表（2 列・3 行）を置く。表の行は、出す状態になってから描く（まだ出していない行の罫線を見せないため）。
// 列の幅は ../lesson.css で決めておく（行が増えても、列の幅と位置が変わらないように）。
// 「コンパイルのときに止める」「実行中に止める」は strong の c-ok（✓）。「起きにくいが、防げない場合もある」は色を付けない。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ 表の見出しの行
//   3: ＋ 1 行目（解放後の使用）
//   4: ＋ 2 行目（範囲外アクセス）
//   5: ＋ 3 行目（メモリリーク）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜915（見出しの右端まで）、y 64〜357。倍率 1.35（上限）、左右の余白をそろえ、下の空きを上下に分けた。
//
// 動きの指示:
//   状態 1: シーンの先頭から出ている。
//   状態 2: l1 の「C で体験する誤り」で、表の見出しの行が現れる（16 フレーム、下から 16px）。
//   状態 3〜5: 行ごとに、行の罫線と左のセルは行の合図で、右のセル（答え）は答えに触れる言葉で、別に出す。
//           どちらも 16 フレーム、下から 16px。
//   状態 3: l2 の「解放後の使用」で、1 行目の罫線と左のセルが現れる（p の r1）。
//           右のセルは、l2 の「コンパイルのときに」で現れる（p の r1a）。
//   状態 4: l3 の「範囲外アクセス」で、2 行目の罫線と左のセルが現れる（p の r2）。
//           右のセルは、l3 の「実行中に」で現れる（p の r2a）。
//   状態 5: l4 の「メモリリーク」で、3 行目の罫線と左のセルが現れる（p の r3）。
//           右のセルは、l4 の「起きにくい」で現れる（p の r3a）。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 5;

export const camera: CameraView = { x: 19, y: -56, scale: 1.35 };

// p（省ける）: 動きの進み具合。キーは head（表の見出しの行）・r1〜r3（1〜3 行目）・r1a〜r3a（右のセル。省くと現れ終わり）。
export default function LookBackView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const cell = (key: string, on: boolean) => reveal(pv(p, key, on ? 1 : 0));
  return (
    <Stage>
      <h1>Rust が誤りを止める時期は、誤りで違う</h1>
      {state >= 2 && (
        <table className="look-back-table">
          <thead>
            <tr>
              <th className="col-error" style={cell("head", true)}>C で体験する誤り</th>
              <th className="col-rust" style={cell("head", true)}>Rust では</th>
            </tr>
          </thead>
          <tbody>
            {state >= 3 && (
              <tr>
                <td style={cell("r1", true)}>解放後の使用</td>
                <td style={cell("r1a", true)}>
                  <strong className="c-ok">コンパイルのときに止める</strong>
                </td>
              </tr>
            )}
            {state >= 4 && (
              <tr>
                <td style={cell("r2", true)}>範囲外アクセス</td>
                <td style={cell("r2a", true)}>
                  <strong className="c-ok">実行中に止める</strong>
                </td>
              </tr>
            )}
            {state >= 5 && (
              <tr>
                <td style={cell("r3", true)}>メモリリーク</td>
                <td style={cell("r3a", true)}>起きにくいが、防げない場合もある</td>
              </tr>
            )}
          </tbody>
        </table>
      )}
    </Stage>
  );
}
