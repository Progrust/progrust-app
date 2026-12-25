// シーン limit（NULL を入れる習慣の限界）の見た目の部品。
//
// 左にコード limit（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 468・幅 1063）は、
// limit-run、limit-submit、callout のどれか 1 つ。
//
// 状態:
//   1: H1「別のポインタも、同じ領域を指す」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（実線の 3 つの箱と値、spring と矢印。best はまだ出さない）（l1 の「これは」）
//   3: 12 行目の best = &spring[2] にマーカー。best と、3 つ目の箱への矢印（l2 の「best に」）
//   4: 13 行目の free(spring) にマーカー。箱が破線になり、値が消える。「解放した」。2 本の矢印が赤
//      （l3 の「13 行目」）
//   5: 14 行目の spring = NULL にマーカー。spring の矢印が消え、箱に NULL（l3 の「14 行目」）
//   6: H2「NULL になるのは、1 つだけ」に替える。best のそばに「ダングリングポインタ」（l3 の「しかし」）
//   7: 15 行目の *best にマーカー（l4 の「15 行目」）
//   8: 下段に limit-run。3 つ目の箱に灰の 4（l4 の「140」）
//   9: limit-run を limit-submit に替える（l6 の「下のように」）
//   10: spring の箱を章カラーの太い輪郭で囲む。14 行目の spring = NULL にマーカー（l7 の「代入した」）
//   11: limit-submit を 1 つ目の callout に替える。輪郭とマーカーを消す（l8 の「関数の中で」）
//   12: H3「ほかのポインタも、確かめる」に替え、callout を 2 つ目に替える（l9 の「関数の引数」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: stale と同じ。best の矢印は、線を描いてから矢じりを出す。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerDiagram } from "../components/PointerDiagram";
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
  { key: "mBest", line: 12, text: "best = &spring[2]", from: 3, to: 3 },
  { key: "mFree", line: 13, text: "free(spring)", from: 4, to: 4 },
  { key: "mNull", line: 14, text: "spring = NULL", from: 5, to: 6 },
  { key: "mRead", line: 15, text: "*best", from: 7, to: 9 },
  { key: "mOnly", line: 14, text: "spring = NULL", from: 10, to: 10 },
];

// p（省ける）: 動きの進み具合。キーは code（コードと図が現れる）・MARKS の key・best・bestLine・bestHead・
// freed・valuesOut・freedLabel・ng・gone（spring の矢印が消える）・nul・dangling・four・run・runOut・submit・
// submitOut・outline・outlineOut・callout1・callout1Out・callout2、headIn1〜3・headOut2〜3。
export default function LimitView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const kept = 1 - at("valuesOut", 4);
  const ng = at("ng", 4);
  return (
    <Stage>
      <Headings
        texts={[
          "別のポインタも、同じ領域を指す",
          "NULL になるのは、1 つだけ",
          "ほかのポインタも、確かめる",
        ]}
        from={[1, 6, 12]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 2))}>
        <CodeBlock block="limit" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("code", 2))}>
        <PointerDiagram
          label="spring は NULL になったが、best は、解放した領域の 3 日目を指したままになっている"
          cells={[
            [{ id: "120", text: "120", t: kept }],
            [{ id: "95", text: "95", t: kept }],
            [
              { id: "140", text: "140", t: kept },
              { id: "4", text: "4", t: at("four", 8), muted: true },
            ],
          ]}
          freed={at("freed", 4)}
          freedLabel={at("freedLabel", 4)}
          spring={{
            name: "spring",
            ng,
            gone: at("gone", 5),
            nul: at("nul", 5),
            outline: at("outline", 10) * (1 - at("outlineOut", 11)),
          }}
          second={{
            name: "best",
            t: at("best", 3),
            line: at("bestLine", 3),
            head: at("bestHead", 3),
            ng,
          }}
          bestDangling={at("dangling", 6)}
        />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 8), at("runOut", 9))}
      >
        <CodeBlock block="limit-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("submit", 9), at("submitOut", 11))}
      >
        <CodeBlock block="limit-submit" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("callout1", 11), at("callout1Out", 12))}
      >
        <div className="callout warn">
          関数の引数に入れた <code>NULL</code> は、呼び出し元には届きません。
        </div>
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("callout2", 12))}>
        <div className="callout tip">
          関数の引数や、構造体のメンバーに入れたポインタも見直します。
        </div>
      </Place>
    </Stage>
  );
}
