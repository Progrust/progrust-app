// シーン divide（0 で割る）の見た目の部品。
//
// 左上にコード divide（x 72・y 149・幅 536）、右上（x 640・幅 495）に「実行」の出力 divide-run、下段（x 72・y 436・
// 幅 1063）に callout A・B か、「提出」の報告 divide-submit。まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: H1「0 で割っても、エラーにならない」だけ（シーンの先頭）
//   2: ＋ コード divide（d1 の「これは」）
//   3: 7 行目を残して淡くし、people / buses にマーカー（d2 の「7 行目」）
//   4: ＋ divide-run（d3 の「0 と出力」）
//   5: H2「結果を定めていないのが、未定義動作」に替え、淡くした行を戻す（d6 の「C の規格」）
//   6: ＋ callout A（d7 の「未定義動作」）
//   7: callout A を B に入れ替え（d8 の「実行のたび」）
//   8: H3「メモリの検査は、0 での除算を見つける」に替え、divide-run と callout B を消して、divide-submit（d9 の「下のように」）
//   9: 7 行目を残して淡くし、people / buses に波線（マーカーの上）（d10 の「7 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーと波線は 12 フレームで描く。見出しと callout は入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  dimLines,
  Headings,
  inOut,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 8);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4 || state === 9) return [7];
  return undefined;
}

const MARKS: readonly StateMark[] = [
  { key: "mDivide", line: 7, text: "people / buses", from: 3 },
];

const ERRORS: readonly StateMark[] = [
  { key: "wave", line: 7, text: "people / buses", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・run・runOut・a（callout A）・aOut・b・bOut・submit、MARKS・ERRORS の key、
// headOut2・headIn2・headOut3・headIn3（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function DivideView({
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
          "0 で割っても、エラーにならない",
          "結果を定めていないのが、未定義動作",
          "メモリの検査は、0 での除算を見つける",
        ]}
        from={[5, 8]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={536} style={reveal(at("code", 2))}>
        <CodeBlock
          block="divide"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </Place>
      <Place
        x={640}
        y={149}
        width={495}
        style={inOut(at("run", 4), at("runOut", 8))}
      >
        <CodeBlock block="divide-run" />
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("a", 6), at("aOut", 7))}
      >
        <div className="callout info">
          C の規格が結果を定めていない動作を、
          <br />
          <strong>未定義動作</strong>と呼びます。
        </div>
      </Place>
      <Place
        x={72}
        y={436}
        width={1063}
        style={inOut(at("b", 7), at("bOut", 8))}
      >
        <div className="callout warn">
          実行のたびに、また環境によって、
          <br />
          結果が変わることがあります。
        </div>
      </Place>
      <Place x={72} y={436} width={1063} style={reveal(at("submit", 8))}>
        <CodeBlock block="divide-submit" />
      </Place>
    </Stage>
  );
}
