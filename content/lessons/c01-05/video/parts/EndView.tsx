// シーン end（入力の終わり）の見た目の部品。
//
// 見出しの下、左の列（幅 443）に、上から出力（count-output-end）と callout、右（幅 588）に、整数を 2 つ読む
// scanf の戻り値の表を置く。まだ出していないもの（表の行を含む）は、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「入力の終わりでは、戻り値が EOF になる」だけ（シーンの先頭。e1）
//   2: ＋ count-output-end（e2 の「戻り値」）
//   3: ＋ callout（e3 の「EOF」）
//   4: ＋ 表の見出しの行（e4 の「表」）
//   5: ＋ 1 行目（2500 3700。e5 の「2 つとも」）
//   6: ＋ 2 行目（2500 abc。e5 の「2 つ目」）
//   7: ＋ 3 行目（2500 で終わり。e6 の「2500」）
//   8: ＋ 4 行目（abc。e7 の「abc」）
//   9: ＋ 5 行目（何も無い。e7 の「何も無い」。e8 では変えない）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -56）。シーンのあいだ動かさない。
//
// 動きの指示:
//   状態 2・3: 出力と callout が現れる（16 フレーム、下から 16px）。
//   状態 4〜9: 表の見出しと行は、読み上げの言葉で 16 フレームで現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  cameraAtY,
  pv,
  reveal,
  rowRule,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 9;

export const camera: CameraView = cameraAtY(-56);

// from: 行を出す状態。
const ROWS = [
  { key: "r1", from: 5, input: <code>2500 3700</code>, ret: "2", read: "2 つとも" },
  { key: "r2", from: 6, input: <code>2500 abc</code>, ret: "1", read: "1 つ目だけ" },
  {
    key: "r3",
    from: 7,
    input: (
      <>
        <code>2500</code> で終わり
      </>
    ),
    ret: "1",
    read: "1 つ目だけ",
  },
  { key: "r4", from: 8, input: <code>abc</code>, ret: "0", read: "なし" },
  { key: "r5", from: 9, input: <>何も無い</>, ret: "EOF", read: "なし" },
];

// p（省ける）: 動きの進み具合。キーは output・callout・head（現れる）、r1〜r5（表の行）。
export default function EndView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const head = at("head", 4);
  const headRule = rowRule(head);
  return (
    <Stage>
      <h1>入力の終わりでは、戻り値が EOF になる</h1>
      <div className="pos-end-left stack">
        <div style={reveal(at("output", 2))}>
          <CodeBlock block="count-output-end" />
        </div>
        <div className="callout info" style={reveal(at("callout", 3))}>
          EOF は、入力の終わりを表す
          <br />
          負の値です。
          <br />
          この環境では -1 です。
        </div>
      </div>
      <div className="pos-end-right">
        <table className="end-table">
          <thead style={reveal(head)}>
            <tr>
              <th className="col-input" style={headRule}>
                入力
              </th>
              <th className="col-return" style={headRule}>
                戻り値
              </th>
              <th className="col-read" style={headRule}>
                読めた整数
              </th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((r) => {
              const t = at(r.key, r.from);
              const rule = rowRule(t);
              return (
                <tr key={r.key} style={reveal(t)}>
                  <td style={rule}>{r.input}</td>
                  <td style={rule}>{r.ret}</td>
                  <td style={rule}>{r.read}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Stage>
  );
}
