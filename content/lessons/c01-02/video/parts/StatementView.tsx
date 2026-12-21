// シーン statement（文とセミコロン、コメント）の見た目の部品。
//
// 見出しの下、左にコード（comment）、右に「文」と「コメント」の表を置く。
// 表の行は、出すときに足す（表の下にはほかのものを置かない）。セルの中身は、読み上げに合わせて出す。
//
// 状態:
//   1: コードだけ（st1。見出しはまだ出さない）
//   2: 見出し「文は、セミコロンで終わる」。7・8 行目のほかを淡くする。表の見出しと 1 行目の「文」「処理の 1 つ 1 つ」（st2）
//   3: 7・8 行目の ; にマーカー。表の 1 行目の「終わりに ;」（st3）
//   4: 見出しを「コメントは、コンパイラが読み飛ばす」に入れ替える。3 行目のほかを淡くし、3 行目の // にマーカー。
//      表の 2 行目の「コメント」「//」（st4）
//   5: 5・6 行目のほかを淡くし、5 行目の /* と 6 行目の */ にマーカー。表の 2 行目に「/* */」を足す（st5）
//   6: 淡くしたのを戻し、マーカーを消す。表の 2 行目の「コンパイラが読み飛ばす」（st6）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1084（コード 480 + 間 32 + 表 500）、y 64〜508（コード 9 行）。1.16 倍（幅で決まる）。
//   左右の余白をそろえ、下の空きを上にも分けた。
//
// 動きの指示:
//   状態 2: 見出しが現れる（16 フレーム、下から 14px）。淡くする（8 フレーム）。表の行が現れる（16 フレーム）。
//   状態 3〜5: マーカーを 12 フレームで描く。淡くする行を入れ替える（8 フレーム）。セルの中身は 16 フレームで現れる。
//   状態 4: 見出しの入れ替え（前の見出しが 8 フレームで消え、6 フレーム後に次の見出しが 16 フレームで現れる）。
//   状態 6: 淡くしたのを戻す（8 フレーム）。
import {
  CodeBlock,
  type CameraView,
  type MarkSpec,
} from "../../../../../src/video";
import {
  dimLines,
  fade,
  headingStyle,
  pv,
  reveal,
  Stage,
  type Dim,
  type HeadingSwap,
  type Prog,
} from "../components/Stage";

export const states = 6;

export const camera: CameraView = { x: 26, y: -24, scale: 1.16 };

const ALL_LINES = [1, 2, 3, 4, 5, 6, 7, 8, 9];

// 状態ごとに、通常の濃さで残す行。無い状態は、淡くしない。
export const KEEP: Record<number, number[]> = {
  2: [7, 8],
  3: [7, 8],
  4: [3],
  5: [5, 6],
};

const MARKS: Record<number, MarkSpec[]> = {
  3: [
    { line: 7, text: ";" },
    { line: 8, text: ";" },
  ],
  4: [{ line: 3, text: "//" }],
  5: [
    { line: 5, text: "/*" },
    { line: 6, text: "*/" },
  ],
};

// p（省ける）: 動きの進み具合。キーは code（コード）、mark（いまのマーカー）、row1・row2（表の行）、
// how1（1 行目の書き方）、how2a・how2b（2 行目の書き方の // と /* */）、mean2（2 行目の意味）。
// heading（省ける）: 見出しの入れ替えの途中の見え方。codeDim（省ける）: 淡くする度合い。
export default function StatementView({
  state,
  p,
  heading,
  codeDim,
}: {
  state: number;
  p?: Prog;
  heading?: HeadingSwap;
  codeDim?: Dim;
}) {
  const marks = (MARKS[state] ?? []).map((m) => ({
    ...m,
    progress: pv(p, "mark", 1),
  }));
  const second = heading?.second ?? state >= 4;
  const headingShown = state >= 2 ? 1 : 0;
  const row1 = pv(p, "row1", state >= 2 ? 1 : 0);
  const row2 = pv(p, "row2", state >= 4 ? 1 : 0);
  return (
    <Stage>
      <h1
        style={
          heading === undefined
            ? reveal(pv(p, "heading", headingShown), 14)
            : headingStyle(heading)
        }
      >
        {second ? "コメントは、コンパイラが読み飛ばす" : "文は、セミコロンで終わる"}
      </h1>
      <div className="pos-code" style={reveal(pv(p, "code", 1))}>
        <CodeBlock
          block="comment"
          marks={marks}
          lines={dimLines(ALL_LINES, KEEP[state], codeDim)}
        />
      </div>
      <div className="pos-right">
        {row1 > 0 && (
          <table className="statement-table">
            <thead style={reveal(row1)}>
              <tr>
                <th className="col-kind">もの</th>
                <th className="col-how">書き方</th>
                <th className="col-meaning">意味</th>
              </tr>
            </thead>
            <tbody>
              <tr style={reveal(row1)}>
                <td>文</td>
                <td>
                  <span style={fade(pv(p, "how1", state >= 3 ? 1 : 0))}>
                    終わりに <code>;</code>
                  </span>
                </td>
                <td>処理の 1 つ 1 つ</td>
              </tr>
              {row2 > 0 && (
                <tr style={reveal(row2)}>
                  <td>コメント</td>
                  <td>
                    <span style={fade(pv(p, "how2a", state >= 4 ? 1 : 0))}>
                      <code>//</code>
                    </span>
                    <span style={fade(pv(p, "how2b", state >= 5 ? 1 : 0))}>
                      ・<code>/* */</code>
                    </span>
                  </td>
                  <td>
                    <span style={fade(pv(p, "mean2", state >= 6 ? 1 : 0))}>
                      コンパイラが読み飛ばす
                    </span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        )}
      </div>
    </Stage>
  );
}
