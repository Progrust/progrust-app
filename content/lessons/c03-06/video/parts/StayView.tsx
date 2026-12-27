// シーン stay（領域が移らなかったとき）の見た目の部品。
//
// 配置は move と同じ（コード x 72・y 149・幅 640、図 x 744・y 149・幅 391・高さ 320）。図は下の段だけを使い、
// 上の段は空けておく。下段（x 72・y 500・幅 1063）は、stay-run、stay-submit、callout（tip）のどれか 1 つ。
//
// 状態:
//   1: 見出し「移らないと、正しく見えてしまう」だけ（シーンの先頭）
//   2: ＋ コード ＋ 図（下の段の 310・342 と「2 個分」、bag と heavy の箱と矢印）（k1 の「同じコード」）
//   3: 12 行目の 4 * sizeof(int) にマーカー（k1 の「4 個分」）
//   4: 下の段の右に空の箱が 2 つ増え、「4 個分」に替わる（k2 の「元の場所のまま」）
//   5: 2 つ目の箱（342）を主役の太い輪郭で囲む（k2 の「342」）
//   6: 下段に stay-run（k3 の「342 が」）
//   7: 下段を stay-submit に替える（k5 の「下のように」）
//   8: マーカーを 18 行目の *heavy に替える（k6 の「18 行目」）
//   9: 見出しを「移らなくても、前のポインタは無効になる」に替える。輪郭を消し、heavy の矢印が赤くなり、
//      「× 無効」（k7 の「無効」）
//   10: 下段を callout（tip）に替える（k8 の「realloc が返した」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: move と同じ。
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

export const states = 10;

export const camera: CameraView = bodyCamera;

const MARKS: readonly StateMark[] = [
  { key: "m12", line: 12, text: "4 * sizeof(int)", from: 3, to: 7 },
  { key: "m18", line: 18, text: "*heavy", from: 8 },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key・extra・outline・outlineOut・run・runOut・submit・
// submitOut・bad・tip、headIn2・headOut2。
export default function StayView({ state, p }: { state: number; p?: Prog }) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const bad = at("bad", 9);
  return (
    <Stage>
      <Headings
        texts={[
          "移らないと、正しく見えてしまう",
          "移らなくても、前のポインタは無効になる",
        ]}
        from={[1, 9]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={640} style={reveal(at("code", 2))}>
        <CodeBlock block="stay" marks={stateMarks(MARKS, state, p)} />
      </Place>
      <Place x={744} y={149} width={391} style={reveal(at("code", 2))}>
        <PointerFigure
          label="領域は元の場所のまま広がり、bag と heavy は同じ場所を指している"
          lower={1}
          count={1}
          extra={at("extra", 4)}
          outline={at("outline", 5) * (1 - at("outlineOut", 9))}
          bag={{ t: 1, line: 1, head: 1, move: 0 }}
          heavy={{ t: 1, line: 1, head: 1, bad }}
          error={{ text: "無効", t: bad }}
        />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("run", 6), at("runOut", 7))}
      >
        <CodeBlock block="stay-run" />
      </Place>
      <Place
        x={72}
        y={500}
        width={1063}
        style={inOut(at("submit", 7), at("submitOut", 10))}
      >
        <CodeBlock block="stay-submit" />
      </Place>
      <Place x={72} y={500} width={1063} style={reveal(at("tip", 10))}>
        <div className="callout tip">
          広げたら、前の領域を指すポインタを、すべて入れ直します。
        </div>
      </Place>
    </Stage>
  );
}
