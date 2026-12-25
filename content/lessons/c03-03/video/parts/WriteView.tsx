// シーン write（解放した領域に書き込む）の見た目の部品。
//
// 左にコード write（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 500・幅 1063。コードが
// 8 行なので、ほかのシーンより下）は、write-run、callout、write-submit のどれか 1 つ。
//
// 状態:
//   1: H1「解放した領域に、書き込む」＋ コード ＋ 図（reuse の終わりと同じ。1 つ目の箱に 310）（c1 の「今度は」）
//   2: 16 行目の spring[0] = 0 にマーカー（c1 の「0 を書き込んで」）
//   3: 1 つ目の箱の 310 を 0 に替え、赤い太い輪郭（c2 の「変わるのは」）
//   4: 17 行目の summer[0] にマーカー（c3 の「17 行目」）
//   5: H2「夏の人数が、0 に変わる」に替え、下段に write-run（c3 の「310 のはず」）
//   6: write-run を callout に替える。マーカーを 16 行目の spring[0] = 0 に戻す（c5 の「原因は」）
//   7: callout を write-submit に替える（c6 の「下のように」）
//   8: 報告の 1 行目を残して 2 行目を淡くする（c7 の「WRITE」）
//   9: 報告の 2 行目を残して 1 行目を淡くする（c7 の「原因の」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: stale と同じ。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerDiagram } from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "mWrite", line: 16, text: "spring[0] = 0", from: 2, to: 3 },
  { key: "mRead", line: 17, text: "summer[0]", from: 4, to: 5 },
  { key: "mCause", line: 16, text: "spring[0] = 0", from: 6 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・oldOut（310 が消える）・
// zero（0 が現れる）・bad（赤い輪郭）・run・runOut・callout・calloutOut・submit・dim1・dim2（報告の行を
// 淡くする度合い）、headIn1〜2・headOut2。
export default function WriteView({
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
        texts={["解放した領域に、書き込む", "夏の人数が、0 に変わる"]}
        from={[1, 5]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 1))}>
        <CodeBlock block="write" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 1))}>
        <PointerDiagram
          label="spring を使った書き込みで、summer が指す領域の 310 が 0 に変わる"
          cells={[
            [
              { id: "310", text: "310", t: 1 - at("oldOut", 3) },
              { id: "0", text: "0", t: at("zero", 3) },
            ],
            [],
            [],
          ]}
          summerLabel={1}
          badCell={at("bad", 3)}
          spring={{ name: "spring", ng: 1 }}
          second={{ name: "summer" }}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 5), at("runOut", 6))}
      >
        <CodeBlock block="write-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("callout", 6), at("calloutOut", 7))}
      >
        <div className="callout warn">
          おかしな値が出る行と、原因の行は、離れていることがあります。
        </div>
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("submit", 7))}>
        <CodeBlock
          block="write-submit"
          lines={dimLines({
            1: pv(p, "dim1", state === 9 ? 1 : 0),
            2: pv(p, "dim2", state === 8 ? 1 : 0),
          })}
        />
      </Place>
    </Stage>
  );
}
