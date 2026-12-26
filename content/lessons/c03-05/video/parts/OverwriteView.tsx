// シーン overwrite（ポインタを上書きする）の見た目の部品。
//
// 左にコード overwrite（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 500・幅 1063）は、
// overwrite-run、overwrite-submit、callout（tip）、callout（warn）のどれか 1 つ。
//
// 状態:
//   1: 見出し「ポインタを上書きすると、手がかりを失う」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（ヒープの枠、rain の名前と箱だけ）（o2 の「これは」）
//   3: 朝の領域（「朝」、箱 3 つ、1 つ目に 4）と、rain から朝の領域への矢印（o3 の「朝の領域」）
//   4: 10 行目の rain[0] にマーカー（o3 の「10 行目」）
//   5: マーカーを 11 行目の rain = malloc(5 * sizeof(int)) へ。夜の領域（「夜」、空の箱 5 つ）（o4 の「11 行目」）
//   6: 矢印の先が、朝の領域から夜の領域へ移る（o4 の「上書き」）
//   7: 朝の領域の下に「× 指すポインタが無い」（o5 の「1 つもありません」）
//   8: 夜の領域の 1 つ目の箱に 9（o6 の「9」）
//   9: マーカーを 17 行目の free(rain) へ。夜の領域が破線になり、9 が消え、「解放した」（o6 の「17 行目」）
//   10: 下段に overwrite-run（o7 の「4 と 9」）
//   11: 17 行目のマーカーを消し、下段を overwrite-submit に替える（o8 の「下のように」）
//   12: 「20 バイト」（o9 の「20 バイト」）。「12 バイト」と朝の領域の太い輪郭（o9 の「12 バイト」）
//   13: 見出し「上書きする前に、前の領域を解放する」。11 行目にマーカー。下段を callout（tip）に替える（o10 の「先に解放」）
//   14: 見出し「realloc の失敗でも、手がかりを失う」。11 行目のマーカーと callout を消す（o11 の「realloc」）
//   15: 下段に callout（warn）（o13 の「別のポインタ」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: forget と同じ。矢印の先は「移る」30 フレーム。箱が破線になるのは重ね合わせ 16 フレーム。
// 「20 バイト」と「12 バイト」は、状態 12 の中で、言葉に合わせて順に出す（p の big・small）。
import { CodeBlock, lerp, type CameraView } from "../../../../../src/video";
import {
  Cells,
  CrossNote,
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

export const states = 15;

export const camera: CameraView = bodyCamera;

const ASSIGN = "rain = malloc(5 * sizeof(int))";

const MARKS: readonly StateMark[] = [
  { key: "m10", line: 10, text: "rain[0]", from: 4, to: 4 },
  { key: "m11", line: 11, text: ASSIGN, from: 5, to: 8 },
  { key: "m17", line: 17, text: "free(rain)", from: 9, to: 10 },
  { key: "m11again", line: 11, text: ASSIGN, from: 13, to: 13 },
];

const CELL_X = 175;
const CELL_W = 44;
const DAY_Y = 68;
const NIGHT_Y = 204;

// 矢印の先の y。moved は朝の領域（0）から夜の領域（1）へ移った割合。
function arrowTo(moved: number): ArrowPath {
  const y = lerp(DAY_Y + 24, NIGHT_Y + 24, moved);
  const end = CELL_X - 2;
  return {
    from: [88, 160],
    line: `M 88 160 C 132 160 128 ${y} ${end} ${y}`,
    head: `M ${end - 9} ${y - 8} L ${end} ${y} L ${end - 9} ${y + 8}`,
  };
}

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・day・dayLine・dayHead・night・
// move（矢印が移る）・lost・nine・freed・freedLabel・run・runOut・submit・submitOut・big・small・outline・
// tip・tipOut・warn、headIn1〜3・headOut2〜3。
export default function OverwriteView({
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
          "ポインタを上書きすると、手がかりを失う",
          "上書きする前に、前の領域を解放する",
          "realloc の失敗でも、手がかりを失う",
        ]}
        from={[1, 13, 14]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="overwrite" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <Figure
          width={431}
          label="rain の矢印は夜の領域に移り、朝の領域を指すポインタが無い"
        >
          <Region x={150} y={0} width={281} height={300} />
          <Note
            x={415}
            y={20}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <Note x={CELL_X} y={DAY_Y - 16} text="朝" t={at("day", 3)} />
          <Note
            x={CELL_X + CELL_W * 3}
            y={DAY_Y - 16}
            text="12 バイト"
            anchor="end"
            t={at("small", 12)}
          />
          <Cells
            x={CELL_X}
            y={DAY_Y}
            width={CELL_W}
            values={[{ text: "4", t: 1 }, null, null]}
            outline={at("outline", 12)}
            t={at("day", 3)}
          />
          <CrossNote
            x={CELL_X}
            y={DAY_Y + 68}
            text="指すポインタが無い"
            t={at("lost", 7)}
          />
          <Note x={CELL_X} y={NIGHT_Y - 16} text="夜" t={at("night", 5)} />
          <Note
            x={CELL_X + CELL_W * 5}
            y={NIGHT_Y - 16}
            text="20 バイト"
            anchor="end"
            t={at("big", 12)}
          />
          <Cells
            x={CELL_X}
            y={NIGHT_Y}
            width={CELL_W}
            values={[
              { text: "9", t: at("nine", 8) - at("freed", 9) },
              null,
              null,
              null,
              null,
            ]}
            freed={at("freed", 9)}
            t={at("night", 5)}
          />
          <Note
            x={CELL_X}
            y={NIGHT_Y + 68}
            text="解放した"
            t={at("freedLabel", 9)}
          />
          <Pointer
            name="rain"
            x={56}
            y={140}
            arrow={arrowTo(at("move", 6))}
            line={at("dayLine", 3)}
            head={at("dayHead", 3)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 10), at("runOut", 11))}
      >
        <CodeBlock block="overwrite-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 11), at("submitOut", 13))}
      >
        <CodeBlock block="overwrite-submit" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("tip", 13), at("tipOut", 14))}
      >
        <div className="callout tip">
          上書きする前に、もう使わない領域を解放します。
        </div>
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("warn", 15))}>
        <div className="callout warn">
          realloc の戻り値は、元のポインタではなく、別のポインタで受け取ります。
        </div>
      </Place>
    </Stage>
  );
}
