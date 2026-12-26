// シーン grow（動き続けるプログラムで積み重なる）の見た目の部品。
//
// 左にコード grow（x 72・y 149・幅 632）、右に図（x 736・y 149・幅 399）。下段（x 72・y 500・幅 1063）は、
// grow-run、grow-submit、callout（warn）、callout（tip）のどれか 1 つ。
//
// 状態:
//   1: 見出し「解放しない領域は、積み重なる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（ヒープの枠だけ）（g2 の「これは」）
//   3: 7 行目の malloc(3 * sizeof(int)) にマーカー。1 段目の領域、rain の名前・箱・矢印、続けて 2（g3 の「7 行目」）
//   4: rain の名前・箱・矢印が消える（g3 の「rain は消えて」）
//   5: 2 段目の領域と 2（g4 の「2 日目」）
//   6: 3 段目の領域と 2（g4 の「3 日目」）
//   7: 「⋮」（g4 の「増えていきます」）
//   8: 7 行目のマーカーを消す。下段に grow-run（g5 の「2000」）
//   9: 下段を grow-submit に替える（g6 の「下のように」）
//   10: 図に「1000 個で 12000 バイト」（g7 の「1000 個」）
//   11: 見出し「動き続けると、メモリが減り続ける」（g8 の「減り続けます」）
//   12: 下段を callout（warn）に替える（g9 の「動きが遅く」）
//   13: 下段を callout（tip）に替える（g10 の「その回のうちに」）
//   14: 12 行目の total += rain[0] にマーカー（g10 の「12 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: forget と同じ。3 段目までの領域と「⋮」は、図の中の部品として不透明度で現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Cells,
  Figure,
  Note,
  Pointer,
  Region,
  type ArrowPath,
} from "../components/Diagram";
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

export const states = 14;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  {
    key: "m7",
    line: 7,
    text: "malloc(3 * sizeof(int))",
    from: 3,
    to: 7,
  },
  { key: "m12", line: 12, text: "total += rain[0]", from: 14 },
];

const CELL_X = 181;
const CELL_W = 56;
const ROWS = [40, 100, 160] as const;
const CY = ROWS[0] + 24;

const ARROW: ArrowPath = {
  from: [88, CY],
  line: `M 88 ${CY} L ${CELL_X - 3} ${CY}`,
  head: `M ${CELL_X - 12} ${CY - 8} L ${CELL_X - 3} ${CY} L ${CELL_X - 12} ${CY + 8}`,
};

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・row0〜row2（領域）・
// v0〜v2（値の 2）・rain・rainLine・rainHead・rainOut・dots・total・run・runOut・submit・submitOut・
// warn・warnOut・tip、headIn1〜2・headOut2。
export default function GrowView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const rowFrom = [3, 5, 6] as const;
  return (
    <Stage>
      <Headings
        texts={[
          "解放しない領域は、積み重なる",
          "動き続けると、メモリが減り続ける",
        ]}
        from={[1, 11]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={632} style={reveal(at("code", 2))}>
        <CodeBlock block="grow" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={736} y={149} width={399} style={reveal(at("code", 2))}>
        <Figure
          width={399}
          label="どこからも指されていない領域が、1 日に 1 つずつ増えていく"
        >
          <Region x={132} y={0} width={267} height={300} />
          <Note
            x={383}
            y={20}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          {ROWS.map((y, i) => (
            <Cells
              key={y}
              x={CELL_X}
              y={y}
              width={CELL_W}
              values={[{ text: "2", t: at(`v${i}`, rowFrom[i]) }, null, null]}
              t={at(`row${i}`, rowFrom[i])}
            />
          ))}
          <Note
            x={CELL_X + CELL_W * 1.5}
            y={232}
            text="⋮"
            anchor="middle"
            t={at("dots", 7)}
          />
          <Note
            x={CELL_X + CELL_W * 1.5}
            y={270}
            text="1000 個で 12000 バイト"
            anchor="middle"
            t={at("total", 10)}
          />
          <Pointer
            name="rain"
            x={56}
            y={CY - 20}
            arrow={ARROW}
            t={at("rain", 3) - at("rainOut", 4)}
            line={at("rainLine", 3)}
            head={at("rainHead", 3)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 8), at("runOut", 9))}
      >
        <CodeBlock block="grow-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 9), at("submitOut", 12))}
      >
        <CodeBlock block="grow-submit" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("warn", 12), at("warnOut", 13))}
      >
        <div className="callout warn">
          動きが遅くなる、確保に失敗する、OS に止められる、などが起きます。
        </div>
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("tip", 13))}>
        <div className="callout tip">
          繰り返しの中だけで使う領域は、その回のうちに解放します。
        </div>
      </Place>
    </Stage>
  );
}
