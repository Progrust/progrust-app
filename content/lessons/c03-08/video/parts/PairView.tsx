// シーン pair（作る関数と壊す関数）の見た目の部品。
//
// 左にコード（x 72・y 149・幅 660。はじめ pair、状態 7 から free-tank）、右に図（x 764・y 149・幅 371・高さ 266）。
//
// 状態:
//   1: 見出し「作る関数と、壊す関数を対にする」だけ（シーンの先頭）
//   2: ＋ コード pair（p2 の「これは」）
//   3: 31 行目の new_tank(3) にマーカー。図に main の枠、ヒープ、構造体の枠と 1 本目の矢印、
//      続けて int の箱（0・0・0）と 2 本目の矢印（p3 の「31 行目」、箱は「水温の並び」）
//   4: main の tank に所有の印、続けて構造体の temps に所有の印（p3 の「main が所有」「構造体が所有」）
//   5: 「もしも」の絵（構造体だけを解放した形。水温は 24・0・0）と「× 残る」（p4 の「構造体だけ」「残ってしまいます」）
//   6: 状態 4 の見た目に戻す（水温は 24・0・0 のまま）。37 行目の free_tank(tank) にマーカー（p5 の「37 行目」）
//   7: 見出しを「解放のしかたは、壊す関数にまとめる」に替え、コードを free-tank に入れ替える（p6 の「これが」）
//   8: 26 行目の free(tank->temps) にマーカー。int の箱が破線になり、値と 2 本目の矢印と temps の印が消える
//      （p6 の「26 行目」）
//   9: 27 行目の free(tank) にマーカー。構造体の枠が破線になり、中の値と 1 本目の矢印と tank の印が消える
//      （p6 の「27 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y -67）。シーンのあいだ動かさない。
//
// 動きの指示: 枠と箱は現れる。矢印は描く。コードは入れ替える。破線の絵は重ね合わせで 16 フレーム。
import { CodeBlock, type CameraView } from "../../../../../src/video";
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
import { PairFigure } from "../components/PairFigure";

export const states = 9;

export const camera: CameraView = bodyCamera(-67);

const PAIR_MARKS: readonly StateMark[] = [
  { key: "m31", line: 31, text: "new_tank(3)", from: 3, to: 4 },
  { key: "m37", line: 37, text: "free_tank(tank)", from: 6 },
];

const FREE_MARKS: readonly StateMark[] = [
  { key: "m26", line: 26, text: "free(tank->temps)", from: 8, to: 8 },
  { key: "m27", line: 27, text: "free(tank)", from: 9 },
];

// p（省ける）: 動きの進み具合。キーは code・PAIR_MARKS と FREE_MARKS の key・figure・line1・head1・
// cells・line2・head2・ownTank・ownTemps・whatIf・restore・first（水温の 24）・left・leftOut・
// codeOut・free・freedTemps・freedTank、headIn2・headOut2。
export default function PairView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 3);
  const whatIf = at("whatIf", 5) * (1 - at("restore", 6));
  const freedTemps = at("freedTemps", 8);
  const freedTank = at("freedTank", 9);
  // 水温の 0 が 24 に替わるのは、前の数が消えてから。
  const first = at("first", 5);
  return (
    <Stage>
      <Headings
        texts={[
          "作る関数と、壊す関数を対にする",
          "解放のしかたは、壊す関数にまとめる",
        ]}
        from={[1, 7]}
        state={state}
        p={p}
      />
      <Place
        x={72}
        y={149}
        width={660}
        style={inOut(at("code", 2), at("codeOut", 7))}
      >
        <CodeBlock block="pair" marks={stateMarks(PAIR_MARKS, state, p)} />
      </Place>
      <Place x={72} y={149} width={660} style={reveal(at("free", 7))}>
        <CodeBlock block="free-tank" marks={stateMarks(FREE_MARKS, state, p)} />
      </Place>
      <Place x={764} y={149} width={371}>
        <PairFigure
          label="main が構造体 Tank を所有し、構造体の temps が水温の並びを所有している"
          main={figure}
          heap={figure}
          struct={figure}
          cells={{
            t: at("cells", 3),
            values: [
              [
                { text: "0", t: Math.max(0, 1 - first * 2) },
                { text: "24", t: Math.max(0, first * 2 - 1) },
              ],
              [{ text: "0", t: 1 }],
              [{ text: "0", t: 1 }],
            ],
          }}
          tankArrow={{ line: at("line1", 3), head: at("head1", 3) }}
          tempsArrow={{ line: at("line2", 3), head: at("head2", 3) }}
          tankOwner={at("ownTank", 4) * (1 - Math.max(whatIf, freedTank))}
          tempsOwner={at("ownTemps", 4) * (1 - Math.max(whatIf, freedTemps))}
          whatIf={whatIf}
          left={at("left", 5) * (1 - at("leftOut", 6))}
          freedTemps={freedTemps}
          freedTank={freedTank}
        />
      </Place>
    </Stage>
  );
}
