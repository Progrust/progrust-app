// シーン null（NULL を free に渡す）の見た目の部品。
//
// 左にコード null（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 429・幅 1063）は、
// null-run と 2 つの callout のどれか 1 つ。
//
// 状態:
//   1: 見出し「解放したら、NULL を入れる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（1 つ目の箱に 128。mio の矢印は既定の色）（n2 の「これは」）
//   3: 12 行目の mio = NULL にマーカー。破線、128 が消え、「解放した」。mio の矢印が消え、箱に NULL
//      （n2 の「12 行目」）
//   4: 見出し「NULL を渡された free は、何もしない」（n3 の「free に NULL を渡すと」）
//   5: 13 行目の free(mio) にマーカー（n3 の「13 行目」）
//   6: 下段に null-run（n4 の「128」）
//   7: 下段を callout（ok）に替える（n4 の「提出しても」）
//   8: 下段を callout（tip）に替える（n5 の「確かめなくても」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: twice と同じ。mio の矢印は消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { Note } from "../components/Diagram";
import { CELL_X, OneRegion, UNDER_Y } from "../components/OneRegion";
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
  { key: "m12", line: 12, text: "mio = NULL", from: 3, to: 4 },
  { key: "m13", line: 13, text: "free(mio)", from: 5 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・v128Out・freed・freedLabel・
// gone（mio の矢印が消える）・nul・run・runOut・ok・okOut・tip、headIn1〜2・headOut2。
export default function NullView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <Headings
        texts={[
          "解放したら、NULL を入れる",
          "NULL を渡された free は、何もしない",
        ]}
        from={[1, 4]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="null" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <OneRegion
          label="mio は NULL になり、解放した領域を指していない"
          values={[{ id: "128", text: "128", t: 1 - at("v128Out", 3) }]}
          freed={at("freed", 3)}
          mio={{ gone: at("gone", 3), nul: at("nul", 3) }}
        >
          <Note
            x={CELL_X}
            y={UNDER_Y}
            text="解放した"
            t={at("freedLabel", 3)}
          />
        </OneRegion>
      </Place>
      <Place
        x={72}
        y={429}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 7))}
      >
        <CodeBlock block="null-run" />
      </Place>
      <Place
        x={72}
        y={429}
        width={1063}
        style={inOut(at("ok", 7), at("okOut", 8))}
      >
        <div className="callout ok">
          メモリの検査でも、誤りは報告されません。
        </div>
      </Place>
      <Place x={72} y={429} width={1063} style={reveal(at("tip", 8))}>
        <div className="callout tip">
          <code>free(mio)</code> の前に、NULL かどうかを確かめる <code>if</code>{" "}
          は要りません。
        </div>
      </Place>
    </Stage>
  );
}
