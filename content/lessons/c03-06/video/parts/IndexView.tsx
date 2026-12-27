// シーン index（添字で覚える）の見た目の部品。
//
// 配置と図の寸法は add と同じ。heavy は、矢印の無い、値の入った箱として描く。
// 下段（x 72・y 500・幅 1063）は、index-run と callout（tip）のどちらか 1 つ。
//
// 状態:
//   1: 見出し「アドレスではなく、添字で覚える」だけ（シーンの先頭。見出しはシーンのあいだ変えない）
//   2: ＋ コード ＋ 図（構造体の枠 bag に 4・4、ヒープの枠、下の段の箱 4 つと値、weights の矢印）（x1 の「これは」）
//   3: 38 行目の int heavy = 1 にマーカー。heavy の箱と中の値 1（x1 の「添字の 1」）
//   4: マーカーを 39 行目の add_apple(&bag, 327) に替える。上の段に新しい領域、下の段が破線で「解放された」、
//      weights の矢印が上の段へ移り、length が 5、capacity が 8（x2 の「39 行目」）
//   5: 上の段の 2 つ目の箱の上に「添字 1」（x2 の「2 個目の添字」）
//   6: マーカーを 43 行目の bag.weights[heavy] に替える。上の段の 2 つ目の箱を主役の太い輪郭で囲む
//      （x3 の「43 行目」、輪郭は「342」）
//   7: 下段に index-run（x4 の「342 が」）
//   8: 下段を callout（tip）に替える（x5 の「加え終わった後」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: add と同じ。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { BagFigure } from "../components/BagFigure";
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

export const states = 8;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m38", line: 38, text: "int heavy = 1", from: 3, to: 3 },
  { key: "m39", line: 39, text: "add_apple(&bag, 327)", from: 4, to: 5 },
  { key: "m43", line: 43, text: "bag.weights[heavy]", from: 6 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・heavy・upper・freed・move・values・indexLabel・
// outline・run・runOut・tip。
export default function IndexView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={["アドレスではなく、添字で覚える"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={572} style={reveal(at("code", 2))}>
        <CodeBlock block="index" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={676} y={149} width={459} style={reveal(at("code", 2))}>
        <BagFigure
          label="配列が広がって領域が移っても、添字の 1 は同じ 2 個目のりんごを表す"
          base={1}
          fours={1}
          length5={at("values", 4)}
          capacity8={at("values", 4)}
          upper={at("upper", 4)}
          added={1}
          freed={at("freed", 4)}
          move={at("move", 4)}
          heavy={{ t: at("heavy", 3), value: "1" }}
          indexLabel={at("indexLabel", 5)}
          outline={at("outline", 6)}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 7), at("runOut", 8))}
      >
        <CodeBlock block="index-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("tip", 8))}>
        <div className="callout tip">
          要素のアドレスは、加え終わった後で得ます。
        </div>
      </Place>
    </Stage>
  );
}
