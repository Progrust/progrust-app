// シーン forget（free を書き忘れる）の見た目の部品。
//
// 左にコード forget（x 72・y 149・幅 672）、右に図（x 776・y 149・幅 359）。下段（x 72・y 500・幅 1063）は、
// forget-run、forget-submit のどちらか 1 つ。
//
// 状態:
//   1: 見出し「確保した領域を、解放していない」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（ヒープの枠と空の 3 つの箱）（f1 の「これは」）
//   3: 図に rain の名前・箱・矢印（f2 の「rain」）
//   4: 3 つの箱に 4・7・2（f2 の「3 回分」）
//   5: 12 行目の rain[0] + rain[1] + rain[2] にマーカー（f2 の「12 行目」）
//   6: マーカーを消す。rain の名前・箱・矢印が消える（f3 の「rain は消えます」）
//   7: 領域の下に「× 解放されていない」（f3 の「解放されないまま」）
//   8: 下段に forget-run（f5 の「13」）
//   9: 見出し「メモリリークは、未定義動作ではない」（f6 の「未定義動作」）
//   10: 下段を forget-submit に替える（f7 の「下のように」）
//   11: 見出し「件数とバイト数から、残った領域を探す」（f8 の「件数とバイト数」）
//   12: 5 行目の malloc(3 * sizeof(int)) にマーカー。領域を章カラーの太い輪郭で囲む（f8 の「5 行目」）
//   13: マーカーを 5 行目から 12 行目の rain[0] + rain[1] + rain[2] へ（f9 の「12 行目」）
//   14: 見出し「使い終わったら、free に渡す」。下段の forget-submit は残す（f9 の「free に渡せば」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・下段は現れる。見出しと下段は入れ替える。マーカーは描く。矢印は線を描いてから矢じりを出す。
// rain の名前・箱・矢印が消えるのは 14 フレーム。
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

const SUM = "rain[0] + rain[1] + rain[2]";

const MARKS: readonly StateMark[] = [
  { key: "m12", line: 12, text: SUM, from: 5, to: 5 },
  {
    key: "m5",
    line: 5,
    text: "malloc(3 * sizeof(int))",
    from: 12,
    to: 12,
  },
  { key: "m12again", line: 12, text: SUM, from: 13 },
];

const CELL_X = 161;
const CELL_Y = 126;
const CELL_W = 56;
const CY = CELL_Y + 24;

const ARROW: ArrowPath = {
  from: [88, CY],
  line: `M 88 ${CY} L ${CELL_X - 3} ${CY}`,
  head: `M ${CELL_X - 12} ${CY - 8} L ${CELL_X - 3} ${CY} L ${CELL_X - 12} ${CY + 8}`,
};

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・rain・rainLine・rainHead・
// rainOut・v0〜v2（値）・lost（「× 解放されていない」）・run・runOut・submit・outline、
// headIn1〜4・headOut2〜4。
export default function ForgetView({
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
          "確保した領域を、解放していない",
          "メモリリークは、未定義動作ではない",
          "件数とバイト数から、残った領域を探す",
          "使い終わったら、free に渡す",
        ]}
        from={[1, 9, 11, 14]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={672} style={reveal(at("code", 2))}>
        <CodeBlock block="forget" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={776} y={149} width={359} style={reveal(at("code", 2))}>
        <Figure
          width={359}
          label="rain が消えても、3 つの箱の領域は、解放されないまま残っている"
        >
          <Region x={132} y={40} width={227} height={240} />
          <Note
            x={343}
            y={62}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <Cells
            x={CELL_X}
            y={CELL_Y}
            width={CELL_W}
            values={[
              { text: "4", t: at("v0", 4) },
              { text: "7", t: at("v1", 4) },
              { text: "2", t: at("v2", 4) },
            ]}
            outline={at("outline", 12)}
          />
          <CrossNote
            x={CELL_X}
            y={200}
            text="解放されていない"
            t={at("lost", 7)}
          />
          <Pointer
            name="rain"
            x={56}
            y={CY - 20}
            arrow={ARROW}
            t={at("rain", 3) - at("rainOut", 6)}
            line={at("rainLine", 3)}
            head={at("rainHead", 3)}
          />
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 8), at("runOut", 10))}
      >
        <CodeBlock block="forget-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("submit", 10))}>
        <CodeBlock block="forget-submit" />
      </Place>
    </Stage>
  );
}
