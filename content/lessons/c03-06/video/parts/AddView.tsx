// シーン add（伸びる配列に要素を加える）の見た目の部品。
//
// 左にコード add（x 72・y 149・幅 572）、右に図（x 676・y 149・幅 459・高さ 320）。下段（x 72・y 500・幅 1063）は、
// add-run、add-submit、callout（warn）のどれか 1 つ。
//
// 状態:
//   1: 見出し「要素を加えると、無効になることがある」だけ（シーンの先頭）
//   2: ＋ コード（a1 の「次は」）
//   3: 図の構造体の枠 bag、ヒープの枠、下の段の箱 4 つと値、weights の矢印（a2 の「構造体の bag」）
//   4: length に 4、capacity に 4（a2 の「長さも容量も 4」）
//   5: 38 行目の heavy = &bag.weights[1] にマーカー（a3 の「38 行目」、文の始まり）。続けて heavy の箱と矢印（「2 個目」）
//   6: マーカーを 39 行目の add_apple(&bag, 327) に替える（a3 の「39 行目」）
//   7: 上の段に新しい領域。続けて下の段が破線になり、値が消え、「解放された」（a4 の「領域が移りました」）
//   8: weights の矢印の先が上の段へ移り、capacity が 8、5 つ目の箱に 327、length が 5（a5 の「bag の中身」）
//   9: heavy の矢印が赤くなり、「× ダングリングポインタ」（a5 の「heavy」）
//   10: マーカーを 43 行目の *heavy に替える（a6 の「43 行目」）
//   11: 下段に add-run（a6 の「0 が」）
//   12: 下段を add-submit に替える（a8 の「下のように」）
//   13: 39 行目の add_apple(&bag, 327) にもマーカー（a9 の「39 行目」）
//   14: 見出しを「空きがあるときは、正しく動いてしまう」に替える。下段の add-submit を消す（a10 の「空きがあるとき」）
//   15: 下段に callout（warn）（a10 の「空きが無いとき」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: move と同じ。weights の矢印、capacity、327、length は、この順に 6 フレームずつずらす。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { BagFigure } from "../components/BagFigure";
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

const ADD = "add_apple(&bag, 327)";

const MARKS: readonly StateMark[] = [
  { key: "m38", line: 38, text: "heavy = &bag.weights[1]", from: 5, to: 5 },
  { key: "m39", line: 39, text: ADD, from: 6, to: 9 },
  { key: "m43", line: 43, text: "*heavy", from: 10 },
  { key: "m39again", line: 39, text: ADD, from: 13 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・base・fours・heavy・heavyLine・heavyHead・upper・
// freed・move・capacity8・added・length5・bad・run・runOut・submit・submitOut・warn、headIn2・headOut2。
export default function AddView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const bad = at("bad", 9);
  return (
    <Stage>
      <Headings
        texts={[
          "要素を加えると、無効になることがある",
          "空きがあるときは、正しく動いてしまう",
        ]}
        from={[1, 14]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={572} style={reveal(at("code", 2))}>
        <CodeBlock block="add" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={676} y={149} width={459}>
        <BagFigure
          label="配列が広がって weights は新しい領域を指すが、heavy は解放された元の領域を指したまま"
          base={at("base", 3)}
          fours={at("fours", 4)}
          length5={at("length5", 8)}
          capacity8={at("capacity8", 8)}
          upper={at("upper", 7)}
          added={at("added", 8)}
          freed={at("freed", 7)}
          move={at("move", 8)}
          heavy={{
            t: at("heavy", 5),
            line: at("heavyLine", 5),
            head: at("heavyHead", 5),
            bad,
          }}
          error={bad}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 11), at("runOut", 12))}
      >
        <CodeBlock block="add-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 12), at("submitOut", 14))}
      >
        <CodeBlock block="add-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("warn", 15))}>
        <div className="callout warn">
          この誤りは、容量が足りなくなったときにだけ現れます。
        </div>
      </Place>
    </Stage>
  );
}
