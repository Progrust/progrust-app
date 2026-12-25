// シーン stale（解放した領域を読む）の見た目の部品。
//
// 左にコード read（x 72・y 149・幅 600）、右に図（x 704・y 149・幅 431）。下段（x 72・y 468・幅 1063）は、
// read-run、callout、read-submit、read-freed、read-allocated のどれか 1 つ。
//
// 状態:
//   1: H1「春の来館者数を入れて、解放する」＋ コード（a1 の「これは」）
//   2: 5 行目の malloc にマーカー。図（ヒープの枠、空の 3 つの箱、spring と矢印）（a2 の「領域を確保」）
//   3: 9 行目の spring[0] = 120 にマーカー。1 つ目の箱に 120（a2 の「120 人」）
//   4: 10 行目の free(spring) にマーカー。箱が破線になり、120 が消える。「解放した」（a3 の「解放すると」）
//   5: H2「解放しても、アドレスは残る」に替える（a4 の「しかし」）
//   6: spring の矢印が赤に変わる（a4 の「残ります」）
//   7: 図に「ダングリングポインタ」（a5 の「ダングリングポインタ」）
//   8: 11 行目の spring[0] にマーカー（a6 の「11 行目」）
//   9: 下段に read-run。1 つ目の箱に灰の 4（a6 の「実行すると」）
//   10: H3「解放した領域を使うのは、未定義動作」に替える（a8 の「未定義動作」）
//   11: read-run を callout に替える（a8 の「元の値」）
//   12: callout を read-submit に替える（a9 の「下のように」）
//   13: 報告の 2 行目を残して 1 行目を淡くする（a10 の「heap-use-after-free」）
//   14: 淡くした 1 行目を戻す（a10 の「読んだ」）
//   15: read-submit を read-freed に替える。10 行目の free(spring) にマーカー（a11 の「10 行目」）
//   16: read-freed を read-allocated に替える。5 行目の malloc にマーカー（a11 の「5 行目」）
//   17: H4「使った場所と、解放した場所を見る」に替える。マーカーを 10 行目の free(spring) と
//       11 行目の spring[0] の 2 つにする。下段の read-allocated を read-freed に戻す（a11 の「使った場所」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: コード・図・出力・callout は現れる。見出しと下段は入れ替える。マーカーは描く。
//   箱は、実線から破線へゆっくり替わる。値は、古い値が消えてから新しい値が現れる。読まない行は淡くする。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerDiagram } from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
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

export const states = 17;

export const camera: CameraView = bodyCamera;

const MALLOC = "malloc(3 * sizeof(int))";

const MARKS: readonly StateMark[] = [
  { key: "mMalloc", line: 5, text: MALLOC, from: 2, to: 2 },
  { key: "mStore", line: 9, text: "spring[0] = 120", from: 3, to: 3 },
  { key: "mFree", line: 10, text: "free(spring)", from: 4, to: 7 },
  { key: "mRead", line: 11, text: "spring[0]", from: 8, to: 14 },
  { key: "mFreed", line: 10, text: "free(spring)", from: 15, to: 15 },
  { key: "mAlloc", line: 5, text: MALLOC, from: 16, to: 16 },
  { key: "mWhere", line: 10, text: "free(spring)", from: 17 },
  { key: "mUsed", line: 11, text: "spring[0]", from: 17 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・diagram・v120・v120Out（値）・freed（破線の箱）・
// freedLabel・ng（赤い矢印）・dangling・four・run・runOut・callout・calloutOut・submit・submitOut・
// dim1（報告の 1 行目を淡くする度合い）・freedAt・freedAtOut・allocated・allocatedOut・freedAgain
// （read-freed の 2 回目の表示）、headIn1〜4・headOut2〜4。
export default function StaleView({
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
          "春の来館者数を入れて、解放する",
          "解放しても、アドレスは残る",
          "解放した領域を使うのは、未定義動作",
          "使った場所と、解放した場所を見る",
        ]}
        from={[1, 5, 10, 17]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={600} style={reveal(at("code", 1))}>
        <CodeBlock block="read" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={704} y={149} width={431} style={reveal(at("diagram", 2))}>
        <PointerDiagram
          label="spring が、解放した 3 日分の領域を指したままになっている"
          cells={[
            [
              {
                id: "120",
                text: "120",
                t: at("v120", 3) * (1 - at("v120Out", 4)),
              },
              { id: "4", text: "4", t: at("four", 9), muted: true },
            ],
            [],
            [],
          ]}
          freed={at("freed", 4)}
          freedLabel={at("freedLabel", 4)}
          spring={{ name: "spring", ng: at("ng", 6) }}
          springDangling={at("dangling", 7)}
        />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("run", 9), at("runOut", 11))}
      >
        <CodeBlock block="read-run" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("callout", 11), at("calloutOut", 12))}
      >
        <div className="callout warn">
          120 が出力されても、正しいコードとは言えません。
        </div>
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("submit", 12), at("submitOut", 15))}
      >
        <CodeBlock
          block="read-submit"
          lines={dimLines({ 1: pv(p, "dim1", state === 13 ? 1 : 0) })}
        />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("freedAt", 15), at("freedAtOut", 16))}
      >
        <CodeBlock block="read-freed" />
      </Place>
      <Place
        x={72}
        y={468}
        width={1063}
        style={inOut(at("allocated", 16), at("allocatedOut", 17))}
      >
        <CodeBlock block="read-allocated" />
      </Place>
      <Place x={72} y={468} width={1063} style={reveal(at("freedAgain", 17))}>
        <CodeBlock block="read-freed" />
      </Place>
    </Stage>
  );
}
