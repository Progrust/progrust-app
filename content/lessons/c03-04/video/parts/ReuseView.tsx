// シーン reuse（別の領域を解放してしまう）の見た目の部品。
//
// 左にコード reuse（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 500・幅 1063）は、
// reuse-run、reuse-submit のどちらか 1 つ。
//
// 状態:
//   1: 見出し「2 回目の free は、見逃されることもある」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（mio の箱と矢印、実線の 3 つの箱、1 つ目に 128）（b1 の「次は」）
//   3: 11 行目の free(mio) にマーカー。破線、128 が消え、「解放した」、mio の矢印が赤（b2 の「11 行目」）
//   4: 12 行目の malloc にマーカー。実線に戻り、「sora の領域」。sora の名前・箱・矢印（b2 の「12 行目」）
//   5: 16 行目の sora[0] = 151 にマーカー。1 つ目の箱に 151（b3 の「151」）
//   6: 17 行目の free(mio) にマーカー。3 つの箱を章カラーの太い輪郭で囲む（b4 の「17 行目」）
//   7: 見出し「まだ使っている領域が、解放される」。輪郭を消し、破線、151 が消え、sora の矢印も赤。
//      「× sora の領域を解放した」（b5 の「まだ使っている」）
//   8: 18 行目の sora[0] にマーカー（b5 の「18 行目」）
//   9: 下段に reuse-run。1 つ目の箱に灰の 4（b5 の「4 が」）
//   10: 17 行目の free(mio) にマーカー（b7 の「mio の free」）
//   11: 下段を reuse-submit に替える（b8 の「下のように」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: twice と同じ。sora の矢印は、線を描いてから矢じりを出す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { CrossNote, Note } from "../components/Diagram";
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

export const states = 11;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m11", line: 11, text: "free(mio)", from: 3, to: 3 },
  {
    key: "m12",
    line: 12,
    text: "malloc(3 * sizeof(int))",
    from: 4,
    to: 4,
  },
  { key: "m16", line: 16, text: "sora[0] = 151", from: 5, to: 5 },
  { key: "m17", line: 17, text: "free(mio)", from: 6, to: 7 },
  { key: "m18", line: 18, text: "sora[0]", from: 8, to: 9 },
  { key: "m17again", line: 17, text: "free(mio)", from: 10 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・v128Out・freed（最初の解放）・
// ng・freedLabel・freedLabelOut・alive（箱が実線に戻る）・soraLabel・sora・soraLine・soraHead・v151・outline・
// outlineOut・freedAgain（2 回目の解放）・v151Out・soraNg・soraLabelOut・lost・four・run・runOut・submit、
// headIn1〜2・headOut2。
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
          "2 回目の free は、見逃されることもある",
          "まだ使っている領域が、解放される",
        ]}
        from={[1, 7]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="reuse" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <OneRegion
          label="mio と sora が同じ領域を指し、mio の 2 回目の free で、sora の領域が解放されている"
          values={[
            { id: "128", text: "128", t: 1 - at("v128Out", 3) },
            { id: "151", text: "151", t: at("v151", 5) - at("v151Out", 7) },
            { id: "4", text: "4", t: at("four", 9), muted: true },
          ]}
          freed={at("freed", 3) - at("alive", 4) + at("freedAgain", 7)}
          outline={at("outline", 6) - at("outlineOut", 7)}
          mio={{ ng: at("ng", 3) }}
          sora={{
            t: at("sora", 4),
            line: at("soraLine", 4),
            head: at("soraHead", 4),
            ng: at("soraNg", 7),
          }}
        >
          <Note
            x={CELL_X}
            y={UNDER_Y}
            text="解放した"
            t={at("freedLabel", 3) - at("freedLabelOut", 4)}
          />
          <Note
            x={CELL_X}
            y={UNDER_Y}
            text="sora の領域"
            t={at("soraLabel", 4) - at("soraLabelOut", 7)}
          />
          <CrossNote
            x={CELL_X}
            y={UNDER_Y}
            text="sora の領域を解放した"
            t={at("lost", 7)}
          />
        </OneRegion>
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 9), at("runOut", 11))}
      >
        <CodeBlock block="reuse-run" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("submit", 11))}>
        <CodeBlock block="reuse-submit" />
      </Place>
    </Stage>
  );
}
