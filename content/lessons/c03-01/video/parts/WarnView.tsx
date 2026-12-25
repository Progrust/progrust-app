// シーン warn（警告が出る初期化忘れ）の見た目の部品。
//
// 左上にコード fare-if（x 72・y 149・幅 600）、右上（x 704・幅 431）に運賃の表、下段（x 72・y 468・幅 1063）に
// clang の警告 fare-warning。警告の 1 行目は幅に収まらないので、右端をぼかして消す（fade-right）。
//
// 状態:
//   1: H1「値を入れ忘れると、未定義動作になる」だけ（シーンの先頭）
//   2: ＋ コード（w2 の「これは」）。int fare; にマーカー（w2 の「fare」）
//   3: ＋ 運賃の表の見出しの行と、12 歳以上・6 歳以上の行（w2 の「12 歳以上」「6 歳以上」）
//   4: ＋ 6 歳未満の行。「0 円」を c-primary にする（w3 の「6 歳未満」）
//   5: H2「同じ関数の中なら、警告が出る」に替え、＋ fare-warning（w4 の「下のような」）
//   6: 9 行目と 12 行目を残して淡くし、9 行目の age >= 6 にマーカー（int fare; のマーカーは消す）（w5 の「9 行目」）
//   7: 12 行目の fare に波線（w5 の「使う」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・表の行・警告は現れる。淡くするは 8 フレーム、マーカーと波線は 12 フレーム。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  dimLines,
  fade,
  Headings,
  lineRange,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(6, 12);

export function codeKeep(state: number): number[] | undefined {
  return state >= 6 ? [9, 12] : undefined;
}

const MARKS: readonly StateMark[] = [
  { key: "mFare", line: 6, text: "int fare;", from: 2, to: 5 },
  { key: "mAge", line: 9, text: "age >= 6", from: 6 },
];

const ERRORS: readonly StateMark[] = [
  { key: "wave", line: 12, text: "fare", from: 7 },
];

const ROWS: readonly (readonly [string, string])[] = [
  ["12 歳以上", "220 円"],
  ["6 歳以上", "110 円"],
  ["6 歳未満", "0 円"],
];

// p（省ける）: 動きの進み具合。キーは code・head（表の見出し）・r1〜r3（表の行）・warning、MARKS・ERRORS の key、
// headOut2・headIn2（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function WarnView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "値を入れ忘れると、未定義動作になる",
          "同じ関数の中なら、警告が出る",
        ]}
        from={[5]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock
          block="fare-if"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </Place>
      <Place x={704} y={149} width={431}>
        <table style={fade(at("head", 3))}>
          <thead>
            <tr>
              <th>年齢</th>
              <th>運賃</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([age, fare], i) => {
              const from = i === 2 ? 4 : 3;
              return (
                <tr key={age} style={fade(at(`r${i + 1}`, from))}>
                  <td>{age}</td>
                  <td>
                    {i === 2 ? <span className="c-primary">{fare}</span> : fare}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        className="fade-right"
        style={reveal(at("warning", 5))}
      >
        <CodeBlock block="fare-warning" />
      </Place>
    </Stage>
  );
}
