// シーン owner（所有者を 1 つに決める）の見た目の部品。
//
// 見出しの下に、幅 880 の表（x 72・y 149。列の幅は 320・560）、その下に callout（info。y 410）。
// 表の行の高さは、はじめから取っておき、文字だけを出す。
//
// 状態:
//   1: 見出し「解放する側は、1 つだけに決める」だけ（シーンの先頭）
//   2: ＋ 表の見出しの行と 1 行目（o1 の「いなければ」で見出しの行と「いない」、「メモリリーク」で右のセル）
//   3: ＋ 2 行目（o1 の「2 つあれば」、右のセルは「二重解放」）
//   4: ＋ 3 行目（o1 の「1 つだけ」）
//   5: ＋ callout（o3 の「所有する」）
//
// 寄せ（Camera）: 1.3 倍（x 20・y 0）。表の幅が 880 なので、左右の余白は 52 ずつ。
//
// 動きの指示: 表のセルと callout は現れる。
import type { CameraView } from "../../../../../src/video";
import {
  fade,
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 5;

export const camera: CameraView = { x: 20, y: 0, scale: 1.3 };

// p（省ける）: 動きの進み具合。キーは head（見出しの行と「いない」）・a1（1 行目の右）・
// k2・a2（2 行目の左右）・k3・a3（3 行目の左右）・tip。
export default function OwnerView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const head = fade(at("head", 2));
  return (
    <Stage>
      <Headings
        texts={["解放する側は、1 つだけに決める"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={880}>
        <table>
          <colgroup>
            <col style={{ width: 320 }} />
            <col style={{ width: 560 }} />
          </colgroup>
          <thead>
            <tr style={head}>
              <th>解放する側</th>
              <th>起きること</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={head}>いない</td>
              <td style={fade(at("a1", 2))}>
                <strong className="c-ng">メモリリーク</strong>
              </td>
            </tr>
            <tr>
              <td style={fade(at("k2", 3))}>2 つある</td>
              <td style={fade(at("a2", 3))}>
                <strong className="c-ng">二重解放</strong>
              </td>
            </tr>
            <tr>
              <td style={fade(at("k3", 4))}>1 つだけ</td>
              <td style={fade(at("a3", 4))}>
                <strong className="c-ok">正しく解放できる</strong>
              </td>
            </tr>
          </tbody>
        </table>
      </Place>
      <Place x={72} y={410} width={880} style={reveal(at("tip", 5))}>
        <div className="callout info">
          領域を解放する責任を持つことを、その領域を「所有する」といいます。
        </div>
      </Place>
    </Stage>
  );
}
