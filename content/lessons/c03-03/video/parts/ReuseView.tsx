// シーン reuse（解放した領域の使い回し）の見た目の部品。
//
// 左にコード reuse（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 468・幅 1063）は、
// reuse-run、callout、reuse-submit のどれか 1 つ。
//
// 状態:
//   1: H1「夏の領域を、新しく確保する」＋ コード ＋ 図（破線の 3 つの箱、「解放した」、spring と赤い矢印）。
//      10 行目の free(spring) にマーカー（b1 の「次は」）
//   2: H2「解放した領域が、使い回される」に替える（b2 の「使い回される」）
//   3: 11 行目の malloc にマーカー（b2 の「11 行目」）
//   4: 箱が実線に戻り、「解放した」が「夏の 3 日分」になる。summer と矢印（b2 の「同じ場所」）
//   5: 3 つの箱の全体を、章カラーの太い輪郭で囲む（b3 の「2 つのポインタ」）
//   6: 輪郭を消す。15 行目の summer[0] = 310 にマーカー。1 つ目の箱に 310（b4 の「310 人」）
//   7: 16 行目の spring[0] にマーカー（b4 の「16 行目」）
//   8: H3「夏の人数が、春の人数として出る」に替え、下段に reuse-run（b5 の「夏の人数」）
//   9: reuse-run を callout に替える（b7 の「誤りに」）
//   10: callout を reuse-submit に替える（b8 の「下のように」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: stale と同じ。summer の矢印は、線を描いてから矢じりを出す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerDiagram } from "../components/PointerDiagram";
import {
  bodyCamera,
  Headings,
  inOut,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mFree", line: 10, text: "free(spring)", from: 1, to: 2 },
  { key: "mMalloc", line: 11, text: "malloc(3 * sizeof(int))", from: 3, to: 5 },
  { key: "mStore", line: 15, text: "summer[0] = 310", from: 6, to: 6 },
  { key: "mRead", line: 16, text: "spring[0]", from: 7 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・alive（箱が実線に戻る）・
// freedOut（「解放した」が消える）・summerLabel・summer・summerLine・summerHead・outline・outlineOut・v310・
// run・runOut・callout・calloutOut・submit、headIn1〜3・headOut2〜3。
export default function ReuseView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "夏の領域を、新しく確保する",
          "解放した領域が、使い回される",
          "夏の人数が、春の人数として出る",
        ]}
        from={[1, 2, 8]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 1))}>
        <CodeBlock block="reuse" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 1))}>
        <PointerDiagram
          label="spring と summer が、同じ領域を指している"
          cells={[[{ id: "310", text: "310", t: at("v310", 6) }], [], []]}
          freed={1 - at("alive", 4)}
          freedLabel={1 - at("freedOut", 4)}
          summerLabel={at("summerLabel", 4)}
          outline={at("outline", 5) * (1 - at("outlineOut", 6))}
          spring={{ name: "spring", ng: 1 }}
          second={{
            name: "summer",
            t: at("summer", 4),
            line: at("summerLine", 4),
            head: at("summerHead", 4),
          }}
        />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 8), at("runOut", 9))}
      >
        <CodeBlock block="reuse-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("callout", 9), at("calloutOut", 10))}
      >
        <div className="callout warn">
          出力された値だけでは、夏の人数だと分かりません。
        </div>
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("submit", 10))}>
        <CodeBlock block="reuse-submit" />
      </Place>
    </Stage>
  );
}
