// シーン program（最小のプログラムを読む）の見た目の部品。
//
// 見出しの下、左にコード（hello）、右に各行の役割の表、コードの下に出力（hello-output）を置く。
// まだ出していないものは、場所を取ったまま隠しておく（後から出るものがあっても、ほかが動かないように）。
// マーカーは、いま読んでいる部分にだけ引く（次の部分へ進むと、前のマーカーは消す）。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ コード（p1）
//   3: 1 行目の #include <stdio.h> にマーカー。表の見出しと 1 行目（p2）
//   4: 3 行目の main にマーカー。表の 2 行目（p4）
//   5: 3 行目の int と void にマーカー（p5）
//   6: 3 行目の { と 6 行目の } にマーカー（p7）
//   7: 4 行目の printf にマーカー。表の 3 行目（p8）
//   8: 4 行目の \n にマーカー（p9）
//   9: 5 行目の return 0; にマーカー。表の 4 行目（p10）
//  10: マーカーを消し、出力を出す（p12）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1054（コード 480 + 間 32 + 表 470）、y 64〜500。1.2 倍（幅で決まる）。左右の余白をそろえ、
//   下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。
//   状態 3〜9: マーカーを 12 フレームで描く。表の行は 16 フレームで現れる。
//   状態 10: 出力が現れる（16 フレーム）。
import {
  CodeBlock,
  type CameraView,
  type MarkSpec,
} from "../../../../../src/video";
import { pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 10;

export const camera: CameraView = { x: 30, y: -18, scale: 1.2 };

// 状態ごとのマーカー。
const MARKS: Record<number, MarkSpec[]> = {
  3: [{ line: 1, text: "#include <stdio.h>" }],
  4: [{ line: 3, text: "main" }],
  5: [
    { line: 3, text: "int" },
    { line: 3, text: "void" },
  ],
  6: [
    { line: 3, text: "{" },
    { line: 6, text: "}" },
  ],
  7: [{ line: 4, text: "printf" }],
  8: [{ line: 4, text: "\\n" }],
  9: [{ line: 5, text: "return 0;" }],
};

// 表の行（i: 行の番号、from: 出す状態）。
const ROWS = [
  { i: 1, from: 3, code: "#include <stdio.h>", role: "stdio.h を取り込む" },
  { i: 2, from: 4, code: "int main(void)", role: "実行が始まるところ" },
  { i: 3, from: 7, code: 'printf("…");', role: "文字列を出力する" },
  { i: 4, from: 9, code: "return 0;", role: "終了コード 0 で終わる" },
];

// p（省ける）: 動きの進み具合。キーは code・out（コードと出力）、mark・mark2（いまのマーカーの描き具合）、
// row1〜row4（表の行。row1 は見出しも一緒に出す）。
export default function ProgramView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  // 2 つ目のマーカー（状態 5 の void、状態 6 の }）は、mark2 で、1 つ目より後に描く。
  const marks = (MARKS[state] ?? []).map((m, i) => ({
    ...m,
    progress: pv(p, i === 0 ? "mark" : "mark2", 1),
  }));
  // 表の行の進み具合。0 の行は描かない（表の罫線が、行より先に見えないように。表の下にはほかのものを置かない）。
  const rowP = (i: number, from: number) => pv(p, `row${i}`, state >= from ? 1 : 0);
  const rows = ROWS.filter((r) => rowP(r.i, r.from) > 0);
  return (
    <Stage>
      <h1>C のプログラムは、main から始まる</h1>
      <div className="pos-code" style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}>
        <CodeBlock block="hello" marks={marks} />
      </div>
      <div className="pos-right">
        {rows.length > 0 && (
          <table className="parts-table">
            <thead style={reveal(rowP(1, 3))}>
              <tr>
                <th className="col-what">書いたもの</th>
                <th className="col-role">役割</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.i} style={reveal(rowP(r.i, r.from))}>
                  <td>
                    <code>{r.code}</code>
                  </td>
                  <td>{r.role}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      <div
        className="pos-below6 w-code"
        style={reveal(pv(p, "out", state >= 10 ? 1 : 0))}
      >
        <CodeBlock block="hello-output" />
      </div>
    </Stage>
  );
}
