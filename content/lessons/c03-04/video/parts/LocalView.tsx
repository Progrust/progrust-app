// シーン local（確保していない領域を解放する）の見た目の部品。
//
// 左にコード local（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 429・幅 1063）は、
// local-run、local-submit、callout のどれか 1 つ。
// 図は、上が main のスタックフレーム（mio の箱と配列 scores）、下が低いヒープの枠。
//
// 状態:
//   1: 見出し「スタックの配列は、free に渡せない」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（scores の名前と 3 つの箱だけ）（l1 の「配列の scores」）
//   3: 6 行目の mio = scores にマーカー。mio の箱と矢印（l2 の「mio」）
//   4: main のスタックフレームの枠と文字（l2 の「スタック」）
//   5: ヒープの枠と「何も確保していない」（l2 の「ヒープ」）
//   6: 8 行目の free(mio) にマーカー。mio の矢印が赤（l3 の「8 行目」）
//   7: 下段に local-run（l4 の「SIGABRT」）
//   8: 下段を local-submit に替える（l6 の「下のように」）
//   9: 見出し「どこで確保したかを、確かめる」。下段を callout（warn）に替える（l8 の「型は同じ」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: twice と同じ。mio の矢印は、線を描いてから矢じりを出す。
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
  fade,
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
  { key: "m6", line: 6, text: "mio = scores", from: 3, to: 5 },
  { key: "m8", line: 8, text: "free(mio)", from: 6 },
];

const CELL_X = 166;
const CELL_Y = 72;
const CELL_W = 84;

const MIO: ArrowPath = {
  from: [92, 96],
  line: "M 92 96 L 164 96",
  head: "M 155 88 L 164 96 L 155 104",
};

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・mio・mioLine・mioHead・stack・
// heap・ng・run・runOut・submit・submitOut・warn、headIn1〜2・headOut2。
export default function LocalView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const stack = at("stack", 4);
  const heap = at("heap", 5);
  return (
    <Stage>
      <Headings
        texts={[
          "スタックの配列は、free に渡せない",
          "どこで確保したかを、確かめる",
        ]}
        from={[1, 9]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="local" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <Figure
          height={256}
          label="mio が指しているのは、スタックにある配列 scores で、ヒープには何も確保していない"
        >
          <Region x={0} y={0} width={431} height={168} t={stack} />
          <Note
            x={16}
            y={24}
            text="main のスタックフレーム"
            className="fill-muted"
            t={stack}
          />
          <text
            className="code"
            x={CELL_X + (CELL_W * 3) / 2}
            y={52}
            textAnchor="middle"
            dominantBaseline="central"
          >
            scores
          </text>
          <Cells
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W}
            values={[
              [{ id: "128", text: "128", t: 1 }],
              [{ id: "151", text: "151", t: 1 }],
              [{ id: "140", text: "140", t: 1 }],
            ]}
          />
          <Pointer
            name="mio"
            x={60}
            y={76}
            arrow={MIO}
            t={at("mio", 3)}
            line={at("mioLine", 3)}
            head={at("mioHead", 3)}
            ng={at("ng", 6)}
          />
          {heap > 0 ? (
            <g style={fade(heap)}>
              <Region x={0} y={184} width={431} height={72} />
              <Note
                x={415}
                y={206}
                text="ヒープ"
                anchor="end"
                className="fill-muted"
              />
              <Note
                x={216}
                y={228}
                text="何も確保していない"
                anchor="middle"
                className="fill-muted"
              />
            </g>
          ) : null}
        </Figure>
      </Place>
      <Place
        x={72}
        y={429}
        width={1063}
        style={inOut(at("run", 7), at("runOut", 8))}
      >
        <CodeBlock block="local-run" />
      </Place>
      <Place
        x={72}
        y={429}
        width={1063}
        style={inOut(at("submit", 8), at("submitOut", 9))}
      >
        <CodeBlock block="local-submit" />
      </Place>
      <Place x={72} y={429} width={1063} style={reveal(at("warn", 9))}>
        <div className="callout warn">
          ポインタの型を見ても、<code>free</code>{" "}
          してよいかどうかは分かりません。
        </div>
      </Place>
    </Stage>
  );
}
