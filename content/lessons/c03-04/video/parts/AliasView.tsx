// シーン alias（2 つのポインタが同じ領域を指す）の見た目の部品。
//
// 左にコード alias（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431・高さ 320）。下段（x 72・y 500・幅 1063）は、
// alias-run、alias-submit、callout のどれか 1 つ。
// 図は、左に上から mio・winner・sora の箱、右のヒープの枠の中に、上が mio の領域、下が sora の領域。
//
// 状態:
//   1: 見出し「2 つのポインタが、同じ領域を指す」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（mio と sora の箱・矢印、2 つの領域。値はまだ入れない）（c2 の「これは」）
//   3: 上の領域の 1 つ目に 151、下に 128（c3 の「151 点」「128 点」）
//   4: 16 行目の winner = mio にマーカー。winner の名前・箱・矢印（c3 の「16 行目」）
//   5: 見出し「ポインタは 3 つ、領域は 2 つ」。2 つの領域を章カラーの太い輪郭で囲む（c4 の「領域は 2 つ」）
//   6: 輪郭を消す。19〜21 行目の free にマーカー（c4 の「19 行目」）
//   7: 下段に alias-run（c5 の「SIGABRT」）
//   8: 下段を alias-submit に替える（c7 の「下のように」）
//   9: マーカーは 19 行目だけ、21 行目の free(winner) に波線。2 つの領域が破線、値が消える。3 本の矢印が赤。
//      「× 2 回解放した」（c8 の「21 行目」）
//   10: mio の矢印が消え、箱に NULL（c9 の「NULL」）
//   11: 見出し「free は、領域 1 つにつき 1 回」。下段を callout（tip）に。図を c4 のときに戻し、2 つの領域を
//       太い輪郭で囲む。19 行目のマーカーを消す。波線は残す（c10 の「領域です」）
//   12: 19 行目と 20 行目の free にマーカー。21 行目は波線のまま（c11 の「21 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: twice と同じ。19〜21 行目のマーカーは、4〜8 フレームずつずらして描く。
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

export const states = 12;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m16", line: 16, text: "winner = mio", from: 4, to: 5 },
  { key: "m19", line: 19, text: "free(mio)", from: 6, to: 10 },
  { key: "m20", line: 20, text: "free(sora)", from: 6, to: 8 },
  { key: "m21", line: 21, text: "free(winner)", from: 6, to: 8 },
  { key: "m19again", line: 19, text: "free(mio)", from: 12 },
  { key: "m20again", line: 20, text: "free(sora)", from: 12 },
];

const ERRORS: readonly StateMark[] = [
  { key: "e21", line: 21, text: "free(winner)", from: 9 },
];

const CELL_X = 196;
const CELL_W = 72;
const UPPER_Y = 48;
const LOWER_Y = 248;
const BOX_X = 84;

const MIO: ArrowPath = {
  from: [116, 72],
  line: "M 116 72 L 194 72",
  head: "M 185 64 L 194 72 L 185 80",
};
const WINNER: ArrowPath = {
  from: [116, 172],
  line: "M 116 172 C 190 172 232 162 232 100",
  head: "M 224 108 L 232 99 L 240 108",
};
const SORA: ArrowPath = {
  from: [116, 272],
  line: "M 116 272 L 194 272",
  head: "M 185 264 L 194 272 L 185 280",
};

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS と ERRORS の key・v151・v128・winner・
// winnerLine・winnerHead・outline・outlineOut・freed（解放した表示。値が消え、矢印が赤）・freedOut・gone
// （mio の矢印が消える）・nul・restore（図を c4 のときに戻す）・outlineAgain・run・runOut・submit・submitOut・
// tip、headIn1〜3・headOut2〜3。
export default function AliasView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  // 解放した表示の度合い（状態 9 で出し、状態 11 で戻す）。
  const freed = at("freed", 9) - at("freedOut", 11);
  const outline =
    at("outline", 5) - at("outlineOut", 6) + at("outlineAgain", 11);
  // mio の矢印が消える度合いと、箱の中の NULL（状態 10 だけ）。矢印が消えてから NULL が現れる。
  const restore = at("restore", 11);
  const gone = at("gone", 10) - restore;
  const nul = Math.max(0, at("nul", 10) - restore);
  const value = (id: string, t: number) => [{ id, text: id, t: t * (1 - freed) }];
  return (
    <Stage>
      <Headings
        texts={[
          "2 つのポインタが、同じ領域を指す",
          "ポインタは 3 つ、領域は 2 つ",
          "free は、領域 1 つにつき 1 回",
        ]}
        from={[1, 5, 11]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock
          block="alias"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
        />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <Figure
          height={320}
          label="ポインタは mio・winner・sora の 3 つ、領域は 2 つで、mio と winner が同じ領域を指している"
        >
          <Region x={176} y={0} width={255} height={320} />
          <Note
            x={415}
            y={22}
            text="ヒープ"
            anchor="end"
            className="fill-muted"
          />
          <Cells
            x={CELL_X}
            y={UPPER_Y}
            width={CELL_W}
            values={[value("151", at("v151", 3)), [], []]}
            freed={freed}
            outline={outline}
          />
          <Cells
            x={CELL_X}
            y={LOWER_Y}
            width={CELL_W}
            values={[value("128", at("v128", 3)), [], []]}
            freed={freed}
            outline={outline}
          />
          <CrossNote x={252} y={120} text="2 回解放した" t={freed} />
          <Pointer
            name="mio"
            x={BOX_X}
            y={52}
            arrow={MIO}
            ng={freed}
            gone={gone}
            nul={nul}
          />
          <Pointer
            name="winner"
            x={BOX_X}
            y={152}
            arrow={WINNER}
            t={at("winner", 4)}
            line={at("winnerLine", 4)}
            head={at("winnerHead", 4)}
            ng={freed}
          />
          <Pointer name="sora" x={BOX_X} y={252} arrow={SORA} ng={freed} />
        </Figure>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 7), at("runOut", 8))}
      >
        <CodeBlock block="alias-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 8), at("submitOut", 11))}
      >
        <CodeBlock block="alias-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("tip", 11))}>
        <div className="callout tip">
          数えるのは、ポインタの数ではなく、確保した領域の数です。
        </div>
      </Place>
    </Stage>
  );
}
