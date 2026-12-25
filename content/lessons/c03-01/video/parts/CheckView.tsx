// シーン check（警告と検査が見つけるもの）の見た目の部品。
//
// 見出し、表（x 72・y 149・幅 1063。列は 463・300・300）、その下に callout（y 438）。まだ出していないセルも、
// 場所は空けておく。
//
// 状態:
//   1: H1「見つけるものは、警告と検査で違う」と、表の見出しの行、1 列目の上の 3 行（c1 の「変数の初期化忘れ」
//      「ヒープ」「0 での除算」。読み上げに合わせて 1 行ずつ）
//   2: ＋ 2 列目の上の 3 行（c2 の「単純な場合」）
//   3: ＋ 3 列目の「0 での除算、あふれ」の行（c3 の「報告します」の 1 つ目）
//   4: ＋「範囲外アクセスなど」の行（3 列とも）（c3 の「範囲外アクセス」）
//   5: ＋ 3 列目の「変数の初期化忘れ」「ヒープの値の入れ忘れ」の行（c4 の「報告しません」）
//   6: H2「検査は、実行した処理しか調べない」に替える（c5 の「実際に実行した」）
//   7: ＋ callout（tip）（c6 の「いろいろな入力」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   セルと callout は現れる。同じ文で続けて出すものは、上から 4〜8 フレームずつずらす。見出しは入れ替える。
import type { CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  fade,
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = bodyCamera;

// 1 行: 誤り、警告、検査の結果（true は報告する）。
const ROWS: readonly (readonly [string, string, boolean])[] = [
  ["変数の初期化忘れ", "単純な場合だけ", false],
  ["ヒープの値の入れ忘れ", "出ない", false],
  ["0 での除算、あふれ", "単純な場合だけ", true],
  ["範囲外アクセスなど", "単純な場合だけ", true],
];

// p（省ける）: 動きの進み具合。キーは a1〜a4（1 列目）、b1〜b4（2 列目）、c1〜c4（3 列目）、callout、
// headOut2・headIn2（見出し）。
export default function CheckView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // 状態 2 と状態 5 は、行ごとに出る状態が違う。
  const firstFrom = [1, 1, 1, 4];
  const secondFrom = [2, 2, 2, 4];
  const thirdFrom = [5, 5, 3, 4];
  return (
    <Stage>
      <Headings
        texts={[
          "見つけるものは、警告と検査で違う",
          "検査は、実行した処理しか調べない",
        ]}
        from={[6]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={1063}>
        <table>
          <colgroup>
            <col style={{ width: 463 }} />
            <col style={{ width: 300 }} />
            <col style={{ width: 300 }} />
          </colgroup>
          <thead>
            <tr>
              <th>誤り</th>
              <th>コンパイラの警告</th>
              <th>メモリの検査</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([what, warning, reports], i) => (
              <tr key={what}>
                <td>
                  <div style={fade(at(`a${i + 1}`, firstFrom[i]))}>{what}</div>
                </td>
                <td>
                  <div style={fade(at(`b${i + 1}`, secondFrom[i]))}>
                    {warning}
                  </div>
                </td>
                <td>
                  <div style={fade(at(`c${i + 1}`, thirdFrom[i]))}>
                    <strong className={reports ? "c-ok" : "c-ng"}>
                      {reports ? "報告する" : "報告しない"}
                    </strong>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Place>
      <Place x={72} y={438} width={1063} style={reveal(at("callout", 7))}>
        <div className="callout tip">
          いろいろな入力で動かし、
          <br />
          値を入れてから使っているかを確かめます。
        </div>
      </Place>
    </Stage>
  );
}
