// シーン early（途中で早く戻る）の見た目の部品。
//
// 左にコード early（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 500・幅 1063）は、
// early-run、early-submit、callout（info）のどれか 1 つ。状態 13 からコードは early-fix（Diff。9 行で
// 下端が 508）になるので、状態 15 の callout（tip）は y 524 に置く。
//
// 状態:
//   1: 見出し「早く戻る経路で、解放が漏れる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（スタックフレームの枠と、rain の名前と箱。ヒープの枠）（e2 の「これは」）
//   3: 6 行目の malloc(3 * sizeof(int)) にマーカー。領域と、rain からの矢印（e2 の「確保し」）
//   4: マーカーを 13 行目の return rain へ（e3 の「13 行目」）
//   5: マーカーを 10 行目の scanf("%d", &rain[0]) へ（e4 の「10 行目」）
//   6: 11 行目の return NULL にもマーカー（e4 の「11 行目」）
//   7: スタックフレームの枠・rain・矢印が消える。領域は残る（e5 の「消えます」）
//   8: 領域の下に「× もう解放できない」（e5 の「解放できません」）
//   9: 下段に early-run（e6 の「読めませんでした」）
//   10: 下段を early-submit に替える（e7 の「下のように」）
//   11: 10 行目のマーカーを消す。下段を callout（info）に替える（e8 の「11 行目」）
//   12: 見出し「検査で見つかるのは、実行した経路だけ」（e9 の「実行した経路」）
//   13: callout を消す。見出し「早く戻る前に、解放する」。コードを early-fix に入れ替え、11 行目の free(rain) に
//       マーカー。図は「× もう解放できない」を消し、スタックフレームの枠・rain・矢印を戻す（e10 の「早く戻る前に」）
//   14: 領域が破線になり、下に「解放した」（e10 の「free を足しました」）
//   15: 下段（y 524）に callout（tip）（e11 の「毎回」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: forget と同じ。コードの入れ替えは、前のコードが消えてから、次のコードが現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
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

export const states = 15;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  {
    key: "m6",
    line: 6,
    text: "malloc(3 * sizeof(int))",
    from: 3,
    to: 3,
  },
  { key: "m13", line: 13, text: "return rain", from: 4, to: 4 },
  {
    key: "m10",
    line: 10,
    text: 'scanf("%d", &rain[0])',
    from: 5,
    to: 10,
  },
  { key: "m11", line: 11, text: "return NULL", from: 6, to: 12 },
];

const FIX_MARKS: readonly StateMark[] = [
  { key: "mFree", line: 11, text: "free(rain)", from: 13 },
];

const CELL_X = 231;
const CELL_Y = 126;
const CELL_W = 56;
const CY = CELL_Y + 24;

const ARROW: ArrowPath = {
  from: [112, CY],
  line: `M 112 ${CY} L ${CELL_X - 3} ${CY}`,
  head: `M ${CELL_X - 12} ${CY - 8} L ${CELL_X - 3} ${CY} L ${CELL_X - 12} ${CY + 8}`,
};

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS と FIX_MARKS の key・region（領域）・
// arrow・arrowHead・gone（スタックフレームが消える）・lost・lostOut・back（スタックフレームが戻る）・run・
// runOut・submit・submitOut・info・infoOut・swapOut（元のコードが消える）・swapIn（修正後のコードが現れる）・
// freed・freedLabel・tip、headIn1〜3・headOut2〜3。
export default function EarlyView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const frameShown = Math.max(
    1 - at("gone", 7),
    at("back", 13), // 状態 13 で戻る
  );
  const swapOut = at("swapOut", 13);
  return (
    <Stage>
      <Headings
        texts={[
          "早く戻る経路で、解放が漏れる",
          "検査で見つかるのは、実行した経路だけ",
          "早く戻る前に、解放する",
        ]}
        from={[1, 12, 13]}
        state={state}
        p={p}
      />
      <Place
        x={72}
        y={149}
        width={600}
        style={inOut(at("code", 2), swapOut)}
      >
        <CodeBlock block="early" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={72} y={149} width={600} style={reveal(at("swapIn", 13))}>
        <CodeBlock block="early-fix" marks={stateMarks(FIX_MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <Figure
          width={431}
          label="first_rain から戻ると rain は消え、ヒープの領域だけが残る"
        >
          <g style={fade(frameShown)}>
            <Region x={0} y={40} width={168} height={220} />
            <text
              className="code"
              x={84}
              y={66}
              textAnchor="middle"
              dominantBaseline="central"
              style={{ fontSize: 18 }}
            >
              first_rain
            </text>
          </g>
          <Region x={200} y={40} width={231} height={220} />
          <Note
            x={415}
            y={62}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <Cells
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W}
            values={[null, null, null]}
            freed={at("freed", 14)}
            t={at("region", 3)}
          />
          <CrossNote
            x={CELL_X}
            y={200}
            text="もう解放できない"
            t={at("lost", 8) - at("lostOut", 13)}
          />
          <Note x={CELL_X} y={200} text="解放した" t={at("freedLabel", 14)} />
          <Pointer
            name="rain"
            x={80}
            y={CY - 20}
            arrow={ARROW}
            t={frameShown}
            line={at("arrow", 3)}
            head={at("arrowHead", 3)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 9), at("runOut", 10))}
      >
        <CodeBlock block="early-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 10), at("submitOut", 11))}
      >
        <CodeBlock block="early-submit" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("info", 11), at("infoOut", 13))}
      >
        <div className="callout info">
          4 と入力すると、11 行目を通らないので、報告は出ません。
        </div>
      </Place>
      <Place x={72} y={524} width={1063} style={reveal(at("tip", 15))}>
        <div className="callout tip">
          途中の <code>return</code>{" "}
          の前で、確保した領域が残っていないかを確かめます。
        </div>
      </Place>
    </Stage>
  );
}
