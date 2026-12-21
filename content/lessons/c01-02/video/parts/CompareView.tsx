// シーン compare（3 つの違い）の見た目の部品。
//
// 見出しの下に、3 つの誤りを比べる表（種類・見つかるとき・実行ファイル・実行）と、その下に callout を置く。
// 表の行は、出すときに足す（行は上から順に足すので、表の下の callout の位置は、callout を出すときには決まっている）。
// 「できる・される」は c-ok（✓）、「できない・されない」は c-ng（×）で示す。
//
// 状態:
//   1: 見出しだけ（シーンの先頭）
//   2: ＋ 表の見出しの行（m1）
//   3: ＋ コンパイルエラーの行（m2）
//   4: ＋ 警告の行（m3）
//   5: ＋ 実行時エラーの行（m4）
//   6: ＋ callout（m5）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜890（見出しの幅）、y 64〜451。1.35 倍（最大）。左右の余白をそろえた。
//
// 動きの指示:
//   状態 2〜5: 行が現れる（16 フレーム、下から 16px）。状態 6: callout が現れる（16 フレーム）。
import type { CameraView } from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 7, y: 0, scale: 1.35 };

type Row = {
  i: number;
  kind: string;
  when: string;
  exe: boolean;
  run: boolean;
};

const ROWS: Row[] = [
  { i: 1, kind: "コンパイルエラー", when: "コンパイルのとき", exe: false, run: false },
  { i: 2, kind: "警告", when: "コンパイルのとき", exe: true, run: true },
  { i: 3, kind: "実行時エラー", when: "実行のとき", exe: true, run: true },
];

// p（省ける）: 動きの進み具合。キーは head（表の見出しの行）、r1〜r3（行）、callout。
export default function CompareView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const head = pv(p, "head", state >= 2 ? 1 : 0);
  const rowP = (i: number) => pv(p, `r${i}`, state >= i + 2 ? 1 : 0);
  return (
    <Stage>
      <h1>誤りは、見つかる時点で 3 つに分かれる</h1>
      {head > 0 && (
        <table className="compare-table">
          <thead style={reveal(head)}>
            <tr>
              <th className="col-kind">種類</th>
              <th className="col-when">見つかるとき</th>
              <th className="col-exe">実行ファイル</th>
              <th className="col-run">実行</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.filter((r) => rowP(r.i) > 0).map((r) => (
              <tr key={r.i} style={reveal(rowP(r.i))}>
                <td>{r.kind}</td>
                <td>{r.when}</td>
                <td>
                  <strong className={r.exe ? "c-ok" : "c-ng"}>
                    {r.exe ? "できる" : "できない"}
                  </strong>
                </td>
                <td>
                  <strong className={r.run ? "c-ok" : "c-ng"}>
                    {r.run ? "される" : "されない"}
                  </strong>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <div
        className="callout tip"
        style={reveal(pv(p, "callout", state >= 6 ? 1 : 0))}
      >
        コンパイラの出力と実行の結果から、誤りの種類を見分けます。
      </div>
    </Stage>
  );
}
