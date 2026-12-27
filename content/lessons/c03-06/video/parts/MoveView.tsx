// シーン move（領域が移ったとき）の見た目の部品。
//
// 左にコード move（x 72・y 149・幅 640）、右に図（x 744・y 149・幅 391・高さ 320）。下段（x 72・y 500・幅 1063）は、
// move-run、move-submit、move-freed のどれか 1 つ。
//
// 状態:
//   1: 見出し「広げると、前のポインタが無効になる」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図の灰色の枠と「ヒープ」（m1 の「これは」）
//   3: 下の段に箱 2 つ（310・342）と「2 個分」。続けて bag の箱と、下の段の左端への矢印（m2 の「2 個分」、矢印は「bag」）
//   4: 11 行目の heavy = &bag[1] にマーカー。heavy の箱と矢印（m3 の「heavy」）
//   5: マーカーを 12 行目の realloc(...) に替える（m4 の「realloc」）
//   6: 上の段に新しい領域と「100 個分」（m4 の「新しい領域」）
//   7: 下の段が破線になり、値が消え、「解放された」に替わる（m4 の「解放されました」）
//   8: マーカーを 17 行目の bag = p に替える（m5 の「17 行目」、文の始まり）。続けて bag の矢印の先が上の段へ移る
//      （「新しいアドレス」）
//   9: heavy の矢印が赤くなり、「× ダングリングポインタ」（m5 の「ダングリングポインタ」）
//   10: マーカーを 18 行目の *heavy に替える（m6 の「18 行目」）
//   11: 下段に move-run（m6 の「0 が」）
//   12: 下段を move-submit に替える（m8 の「下のように」）
//   13: 下段を move-freed に替える（m10 の「報告の続き」）
//   14: マーカーを 12 行目の realloc(...) に替える。見出しを「realloc も、元の領域を解放する」に替える（m10 の「12 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: ブロックと図の部品は現れる、下段の交代は入れ替える、見出しは入れ替える、マーカーは描く、
// 矢印は描く、bag の矢印の先は移る（30 フレーム）、箱の破線と矢印の赤は重ね合わせで 16 フレーム。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { PointerFigure } from "../components/PointerFigure";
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

const REALLOC = "realloc(bag, 100 * sizeof(int))";

const MARKS: readonly StateMark[] = [
  { key: "m11", line: 11, text: "heavy = &bag[1]", from: 4, to: 4 },
  { key: "m12", line: 12, text: REALLOC, from: 5, to: 7 },
  { key: "m17", line: 17, text: "bag = p", from: 8, to: 9 },
  { key: "m18", line: 18, text: "*heavy", from: 10, to: 13 },
  { key: "m12again", line: 12, text: REALLOC, from: 14 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・lower・count・bag・bagLine・bagHead・heavy・
// heavyLine・heavyHead・upper・freed・move・bad・run・runOut・submit・submitOut・freedOut、headIn2・headOut2。
export default function MoveView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const bad = at("bad", 9);
  return (
    <Stage>
      <Headings
        texts={[
          "広げると、前のポインタが無効になる",
          "realloc も、元の領域を解放する",
        ]}
        from={[1, 14]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={640} style={reveal(at("code", 2))}>
        <CodeBlock block="move" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={744} y={149} width={391} style={reveal(at("code", 2))}>
        <PointerFigure
          label="bag は新しい領域を指し、heavy は解放された元の領域を指したまま"
          lower={at("lower", 3)}
          count={at("count", 3)}
          freed={at("freed", 7)}
          upper={at("upper", 6)}
          bag={{
            t: at("bag", 3),
            line: at("bagLine", 3),
            head: at("bagHead", 3),
            move: at("move", 8),
          }}
          heavy={{
            t: at("heavy", 4),
            line: at("heavyLine", 4),
            head: at("heavyHead", 4),
            bad,
          }}
          error={{ text: "ダングリングポインタ", t: bad }}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 11), at("runOut", 12))}
      >
        <CodeBlock block="move-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 12), at("submitOut", 13))}
      >
        <CodeBlock block="move-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("freedOut", 13))}>
        <CodeBlock block="move-freed" />
      </Place>
    </Stage>
  );
}
