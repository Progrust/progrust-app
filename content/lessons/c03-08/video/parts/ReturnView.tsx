// シーン return（ポインタを返す関数）の見た目の部品。
//
// 左にコード return（x 72・y 149・幅 660）、右に図（x 764・y 149・幅 371・高さ 272）。
// 下段（x 72・y 500・幅 1063）は return-run。
//
// 状態:
//   1: 見出し「所有が、呼び出し元に渡る」だけ（シーンの先頭）
//   2: ＋ コード（r1 の「これは」）
//   3: 8 行目の read_temps(3) にマーカー。図に枠「read_temps」「main」（箱は空）とヒープの枠（r2 の「8 行目」）
//   4: int の箱 3 つと、read_temps の temps からの矢印。続けて 24・26・25 を順に入れる（r2 の「新しい領域」「24」）
//   5: read_temps の temps に所有の印（r3 の「所有しています」）
//   6: main の temps から矢印、所有の印が main の temps へ移り、read_temps の枠と矢印が消える
//      （r3 の「戻ると」「所有は」「渡ります」）
//   7: 見出しを「借りたポインタは、解放しない」に替える。12 行目の find_highest(temps, 3) にマーカー（r4 の「12 行目」）
//   8: highest から 2 つ目の箱への矢印（r5 の「途中」）
//   9: highest の箱の真上に「借りている」の札（r5 の「借りているだけ」）
//   10: 14 行目の free(temps) にマーカー（r6 の「14 行目」）
//   11: ＋ 下段に return-run（r7 の「26 度」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: 枠と箱は現れる。矢印は描く。所有の印は移る。read_temps の枠と矢印は消える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Prog,
  type StateMark,
} from "../components/Stage";
import {
  FlowFigure,
  highestArrow,
  lowerArrow,
  RETURN_LAYOUT,
  upperArrow,
} from "../components/FlowFigure";

export const states = 11;

export const camera: CameraView = bodyCamera(0);

const MARKS: readonly StateMark[] = [
  { key: "m8", line: 8, text: "read_temps(3)", from: 3, to: 6 },
  { key: "m12", line: 12, text: "find_highest(temps, 3)", from: 7, to: 9 },
  { key: "m14", line: 14, text: "free(temps)", from: 10 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・figure（2 つの枠とヒープ）・cells・line・head
// （read_temps の矢印）・v0〜v2（値）・owner・mainLine・mainHead・move（印が移る）・upperOut・
// hiLine・hiHead・borrow・run、headIn2・headOut2。
export default function ReturnView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 3);
  const upperOut = at("upperOut", 6);
  const move = at("move", 6);
  const { upperTemps, lowerTemps, highest } = RETURN_LAYOUT;
  return (
    <Stage>
      <Headings
        texts={["所有が、呼び出し元に渡る", "借りたポインタは、解放しない"]}
        from={[1, 7]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={660} style={reveal(at("code", 2))}>
        <CodeBlock block="return" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={764} y={149} width={371}>
        <FlowFigure
          label="read_temps が所有していた領域が main に渡り、highest は領域の途中を借りている"
          layout={RETURN_LAYOUT}
          upper={{
            name: "read_temps",
            t: figure * (1 - upperOut),
            rows: [{ name: "temps", top: upperTemps }],
          }}
          lower={{
            name: "main",
            t: figure,
            rows: [
              { name: "temps", top: lowerTemps },
              { name: "highest", top: highest },
            ],
          }}
          heap={figure}
          cells={{
            t: at("cells", 4),
            values: ["24", "26", "25"].map((text, i) => ({
              text,
              t: at(`v${i}`, 4),
            })),
          }}
          arrows={[
            {
              path: upperArrow(upperTemps),
              line: at("line", 4),
              head: at("head", 4),
              t: 1 - upperOut,
            },
            {
              path: lowerArrow(lowerTemps),
              line: at("mainLine", 6),
              head: at("mainHead", 6),
            },
            {
              path: highestArrow(highest),
              line: at("hiLine", 8),
              head: at("hiHead", 8),
            },
          ]}
          owner={{
            top: upperTemps + (lowerTemps - upperTemps) * move,
            t: at("owner", 5),
          }}
          borrowed={[{ top: highest, t: at("borrow", 9) }]}
        />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("run", 11))}>
        <CodeBlock block="return-run" />
      </Place>
    </Stage>
  );
}
