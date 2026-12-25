// シーン past（これまでの未定義動作）の見た目の部品。
//
// 見出し、表（x 72・y 149・幅 1063。列は 480・383・200）、その下に callout（y 438）。行が出る前も、行の高さは
// 空けておく。C3-1 は、このレッスンの番号なので useLesson() から得る。
//
// 状態:
//   1: H1「未定義動作には、もう出会っている」と、表の見出しの行、「整数を 0 で割る」の行（p1 の「0 での除算」）
//   2: ＋「符号付き整数があふれる」の行（p2 の「符号付き整数」）
//   3: ＋「NULL のポインタを使って読む」の行（p2 の「NULL」）
//   4: ＋「戻った関数のローカル変数を読む」の行（p3 の「戻った関数」）
//   5: H2「何が起きても、規格に反しない」に替え、2 列目の 4 つの結果を太字にする（p4 の「どの結果も」）
//   6: ＋ callout（warn）（p5 の「動いたから」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   行と callout は現れる（16 フレーム）。見出しは入れ替える。
import { useLesson, type CameraView } from "../../../../../src/video";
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

export const states = 6;

export const camera: CameraView = bodyCamera;

// p（省ける）: 動きの進み具合。キーは r1〜r4（行）、bold（太字）、callout、headOut2・headIn2（見出し）。
export default function PastView({ state, p }: { state: number; p?: Prog }) {
  const { lessonNumber } = useLesson();
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const rows: readonly (readonly [string, string, string])[] = [
    ["整数を 0 で割る", "0 が出力された", lessonNumber],
    ["符号付き整数があふれる", "負の値が出力された", "C1-4"],
    ["NULL のポインタを使って読む", "異常終了した", "C2-1"],
    ["戻った関数のローカル変数を読む", "別の値が出力された", "C2-4"],
  ];
  const bold = state >= 5 && at("bold", 5) >= 0.5;
  return (
    <Stage>
      <Headings
        texts={[
          "未定義動作には、もう出会っている",
          "何が起きても、規格に反しない",
        ]}
        from={[5]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={1063}>
        <table>
          <colgroup>
            <col style={{ width: 480 }} />
            <col style={{ width: 383 }} />
            <col style={{ width: 200 }} />
          </colgroup>
          <thead>
            <tr>
              <th>未定義動作</th>
              <th>出会った結果</th>
              <th>レッスン</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([what, result, lesson], i) => (
              <tr key={what} style={fade(at(`r${i + 1}`, i + 1))}>
                <td>{what}</td>
                <td>{bold ? <strong>{result}</strong> : result}</td>
                <td>{lesson}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Place>
      <Place x={72} y={438} width={1063} style={reveal(at("callout", 6))}>
        <div className="callout warn">
          正しく動いたように見えても、
          <br />
          正しいコードとは限りません。
        </div>
      </Place>
    </Stage>
  );
}
