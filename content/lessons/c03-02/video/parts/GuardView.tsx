// シーン guard（範囲の外に出ない書き方）の見た目の部品。
//
// 見出しの下に表（x 72・y 149・幅 1063）、その下に 24 空けて callout。
//
// 状態:
//   1: 見出しと、表の見出しの行（g1 の「範囲の外」）
//   2: ＋ 1 行目（g2 の「配列の繰り返し」）
//   3: ＋ 2 行目（g3 の「文字列を入れる」）
//   4: ＋ 3 行目（g4 の「scanf」）
//   5: ＋ callout（warn）（g5 の「実行中」）
//   6: callout（tip）に替える（g6 の「いちばん長い」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: 表の行と callout は現れる。callout は入れ替える。
import type { ReactNode } from "react";
import type { CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  fade,
  inOut,
  Place,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 6;

export const camera: CameraView = bodyCamera;

const ROWS: readonly (readonly [ReactNode, ReactNode])[] = [
  ["配列の繰り返し", "添字が要素数より小さい間だけ続ける"],
  [
    "文字列を入れる領域",
    <>
      文字数 + 1 の大きさにし、<code>strcpy</code> の前に確かめる
    </>,
  ],
  [
    <>
      <code>scanf</code> の <code>%s</code>
    </>,
    <>
      要素数より 1 小さい上限を付ける（要素数が 8 なら <code>%7s</code>）
    </>,
  ],
];

// p（省ける）: 動きの進み具合。キーは r1〜r3（表の行）・warn・warnOut・tip。
export default function GuardView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>書き込む前に、大きさを確かめる</h1>
      <Place x={72} y={149} width={1063}>
        <table>
          <colgroup>
            <col style={{ width: 300 }} />
            <col />
          </colgroup>
          <thead>
            <tr>
              <th>場面</th>
              <th>範囲の外に出ない書き方</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map(([scene, way], i) => (
              <tr key={i} style={fade(at(`r${i + 1}`, i + 2))}>
                <td>{scene}</td>
                <td>{way}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="swap below-table">
          <div style={inOut(at("warn", 5), at("warnOut", 6))}>
            <div className="callout warn">
              メモリの検査が見つけるのは、
              <br />
              実行中に、範囲の外に出たときだけです。
            </div>
          </div>
          <div className="swap-over" style={reveal(at("tip", 6))}>
            <div className="callout tip">
              いちばん長い名前や、いちばん多い個数でも動かします。
            </div>
          </div>
        </div>
      </Place>
    </Stage>
  );
}
