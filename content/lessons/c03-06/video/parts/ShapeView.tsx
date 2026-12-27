// シーン shape（3 つに共通の形）の見た目の部品。
//
// 上に表（x 72・y 149・幅 1063）、その下に帯の図（x 72・y 385・幅 1063・高さ 112）、下に callout（x 72・y 520）。
//
// 状態:
//   1: 見出し「ポインタが、指す先より長く生きる」だけ（シーンの先頭。見出しはシーンのあいだ変えない）
//   2: 表の見出しの行（c1 の「指す先と」）
//   3: 表の 1 行目（c2 の「ローカル変数」）
//   4: 表の 2 行目（c3 の「ヒープの領域」）
//   5: 表の 3 行目（c4 の「広げる前の領域」）
//   6: 帯の図。上の帯と「× 無くなる」、続けて下の帯（c5 の「指す先が先に」、下の帯は「ポインタだけ」）
//   7: 下の帯の、はみ出した部分が赤くなる（c5 の「長く生きている」）
//   8: callout（tip）（c6 の「確かめましょう」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。シーンのあいだ動かさない。
//
// 動きの指示: 表の行と帯は現れる。はみ出した部分の赤は、重ね合わせで 16 フレーム。
import type { CameraView } from "../../../../../src/video";
import { CrossNote } from "../components/Diagram";
import {
  bodyCamera,
  fade,
  Headings,
  Place,
  pv,
  reveal,
  Stage,
  type Prog,
} from "../components/Stage";

export const states = 8;

export const camera: CameraView = bodyCamera;

// 帯の図の寸法。帯の左に名前を書き、BAR_X から帯を描く。END は、指す先が無くなる位置。
const WIDTH = 1063;
const HEIGHT = 112;
const BAR_X = 112;
const END = 640;
const BAR_H = 36;
const UPPER_Y = 8;
const LOWER_Y = 68;

function Bar({ y, width }: { y: number; width: number }) {
  return (
    <rect
      className="fill-accent stroke-accent"
      x={BAR_X}
      y={y}
      width={width}
      height={BAR_H}
      rx={8}
    />
  );
}

function BarName({ y, text }: { y: number; text: string }) {
  return (
    <text x={0} y={y + BAR_H / 2} dominantBaseline="central">
      {text}
    </text>
  );
}

// p（省ける）: 動きの進み具合。キーは head（表の見出し）・r1〜r3・upper・lower・red・tip。
export default function ShapeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const upper = at("upper", 6);
  const lower = at("lower", 6);
  const red = at("red", 7);
  return (
    <Stage>
      <Headings
        texts={["ポインタが、指す先より長く生きる"]}
        from={[1]}
        state={state}
        p={p}
      />
      <Place x={72} y={149} width={1063}>
        <table>
          <thead>
            <tr style={fade(at("head", 2))}>
              <th>指す先</th>
              <th>無くなるとき</th>
              <th>レッスン</th>
            </tr>
          </thead>
          <tbody>
            <tr style={fade(at("r1", 3))}>
              <td>ローカル変数</td>
              <td>関数から戻ったとき</td>
              <td>C2-4</td>
            </tr>
            <tr style={fade(at("r2", 4))}>
              <td>ヒープの領域</td>
              <td>
                <code>free</code> で解放したとき
              </td>
              <td>C3-3</td>
            </tr>
            <tr style={fade(at("r3", 5))}>
              <td>広げる前の領域</td>
              <td>
                <code>realloc</code> が成功したとき
              </td>
              <td>このレッスン</td>
            </tr>
          </tbody>
        </table>
      </Place>
      <Place x={72} y={385} width={WIDTH}>
        <figure className="diagram">
          <svg
            viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
            width={WIDTH}
            height={HEIGHT}
            role="img"
            aria-label="指す先が無くなった後も、ポインタが残っている"
          >
            {upper > 0 ? (
              <g style={fade(upper)}>
                <BarName y={UPPER_Y} text="指す先" />
                <Bar y={UPPER_Y} width={END - BAR_X} />
                <CrossNote
                  x={END + 16}
                  y={UPPER_Y + BAR_H / 2}
                  text="無くなる"
                  t={1}
                />
              </g>
            ) : null}
            {lower > 0 ? (
              <g style={fade(lower)}>
                <BarName y={LOWER_Y} text="ポインタ" />
                <Bar y={LOWER_Y} width={WIDTH - BAR_X - 2} />
              </g>
            ) : null}
            {red > 0 ? (
              <g style={fade(red)}>
                <rect
                  className="fill-surface stroke-ng"
                  x={END}
                  y={LOWER_Y}
                  width={WIDTH - END - 2}
                  height={BAR_H}
                  rx={8}
                  strokeWidth={4}
                />
                <path
                  className="stroke-ng"
                  d={`M ${END} 0 L ${END} ${HEIGHT}`}
                  strokeWidth={3}
                  strokeDasharray="8 6"
                />
              </g>
            ) : null}
          </svg>
        </figure>
      </Place>
      <Place x={72} y={520} width={1063} style={reveal(at("tip", 8))}>
        <div className="callout tip">
          使う前に、指す先がまだあるかを確かめます。
        </div>
      </Place>
    </Stage>
  );
}
