// シーン compare（浅いコピーと深いコピーの違い）の見た目の部品。
//
// 見出しの下に、幅 880 の表（x 72・y 149）、その下に callout（tip）。表の行の高さは、はじめから取っておき、
// セルの文字だけを出す。
//
// 状態:
//   1: 見出し「浅いコピーは共有、深いコピーは複製」だけ（シーンの先頭）
//   2: 表の見出しの行と、4 つの行の 1 列目（p1 の「表に」）
//   3: 「浅いコピー」の列の 1〜3 行目を順に（p2 の「1 つのまま」「もう片方」「1 回だけ」）
//   4: 「深いコピー」の列の 1〜3 行目を順に（p3 の「2 つになります」「もう片方」「1 回ずつ」）
//   5: 4 行目の「浅いコピー」の列（p4 の「C の =」）
//   6: 4 行目の「深いコピー」の列（p5 の「自分で関数」）
//   7: callout（p6 の「C3-8」）
//
// 寄せ（Camera）: 1.3 倍（x 20・y 0）。表の幅が 880 なので、左右の余白は 52 ずつ。
//
// 動きの指示: 見出しの行と 1 列目、セル、callout は現れる。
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

export const states = 7;

export const camera: CameraView = { x: 20, y: 0, scale: 1.3 };

// p（省ける）: 動きの進み具合。キーは head（見出しの行と 1 列目）・s1〜s3・d1〜d3・s4・d4・tip。
export default function CompareView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const head = fade(at("head", 2));
  const s = (i: number) => fade(at(`s${i}`, i === 4 ? 5 : 3));
  const d = (i: number) => fade(at(`d${i}`, i === 4 ? 6 : 4));
  return (
    <Stage>
      <Headings
        texts={["浅いコピーは共有、深いコピーは複製"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={880}>
        <table>
          <colgroup>
            <col style={{ width: 240 }} />
            <col style={{ width: 320 }} />
            <col style={{ width: 320 }} />
          </colgroup>
          <thead>
            <tr style={head}>
              <th />
              <th>浅いコピー</th>
              <th>深いコピー</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td style={head}>指す先の領域</td>
              <td style={s(1)}>1 つを共有する</td>
              <td style={d(1)}>複製して 2 つになる</td>
            </tr>
            <tr>
              <td style={head}>片方を変えると</td>
              <td style={s(2)}>もう片方も変わる</td>
              <td style={d(2)}>もう片方は変わらない</td>
            </tr>
            <tr>
              <td style={head}>解放</td>
              <td style={s(3)}>全部で 1 回</td>
              <td style={d(3)}>それぞれに 1 回</td>
            </tr>
            <tr>
              <td style={head}>C での書き方</td>
              <td style={s(4)}>
                <code>=</code>、値で渡す
              </td>
              <td style={d(4)}>自分で書く関数</td>
            </tr>
          </tbody>
        </table>
      </Place>
      <Place x={72} y={440} width={880} style={reveal(at("tip", 7))}>
        <div className="callout tip">
          わざと共有するときの決まりは、C3-8 で学びます。
        </div>
      </Place>
    </Stage>
  );
}
