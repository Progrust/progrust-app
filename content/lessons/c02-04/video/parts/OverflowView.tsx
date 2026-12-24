// シーン overflow（スタックの深さ）の見た目の部品。
//
// 左にコード（overflow。幅 580）、右の列に図（高さ 340）。下の段（x 72・y 528・幅 1063）で、overflow-run →
// overflow-report → callout を同じ位置で入れ替える。
//
// 状態:
//   1: 見出し「止まらない再帰は、スタックを使い切る」だけ（シーンの先頭。見出しは変えない）
//   2: ＋ コード（o1 の「これは」）
//   3: 7 行目を残し、weight(n - 1) にマーカー（o1 の「n 番の重さ」）
//   4: 4 行目を残し、n == 0 にマーカー（o2 の「4 行目」）
//   5: 11 行目を残し、-1 にマーカー（o3 の「11 行目」）。図の枠と main（「-1 を」）、続けて n = -1・-2・-3・「…」を
//      下から順に積む（「0 から離れて」）
//   6: 枠の上の端の線と「大きさの限り（ふつう 8 MB）」（o4 の「限り」）
//   7: 箱の重なりが上の線まで届き、線の近くに ×（o5 の「スタックを使い切り」）。overflow-run（「シグナル SIGSEGV」）
//   8: overflow-run を overflow-report に入れ替える（o6 の「メモリの検査」で消し、「下のように」で出す）
//   9: 3・7 行目を残し、マーカーを消す（o7 の「関数 weight」）
//   10: 淡くしたのを戻し、報告を callout（warn）に入れ替える（o8 の「止まる条件」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。箱は上から 10px 下りながら 12 フレームで
//   積む。薄い箱の重なりは、下から 3 フレームずつずらして積む。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Diagram,
  DIAGRAM_W,
  FrameBox,
  SMALL,
  StackRegion,
  Variable,
  type BoxPos,
} from "../components/StackDiagram";
import {
  bodyCamera,
  dimLines,
  fade,
  inOut,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 10;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [7];
  if (state === 4) return [4];
  if (state >= 5 && state <= 8) return [11];
  if (state === 9) return [3, 7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mSelf", line: 7, text: "weight(n - 1)", from: 3, to: 3 },
  { key: "mStop", line: 4, text: "n == 0", from: 4, to: 4 },
  { key: "mStart", line: 11, text: "-1", from: 5, to: 8 },
];

// 薄い箱の数。
export const PILE = 8;

const HEIGHT = 340;
const LIMIT_Y = 32;
const BOX_X = 104;
const BOX_W = 331;
const MAIN: BoxPos = { x: BOX_X, y: 300, w: BOX_W, h: 32 };
// n = -1、-2、-3 の順（下から上へ）。
const WEIGHTS: readonly { n: number; pos: BoxPos }[] = [-1, -2, -3].map((n, i) => ({
  n,
  pos: { x: BOX_X, y: 262 - i * 38, w: BOX_W, h: 32 },
}));
const DOTS_Y = [158, 168, 178];

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS の key、main（枠と main）・box0〜box2（n = -1〜-3）・
// dots（…）・limit（線とラベル）・pile0〜pile7（薄い箱）・cross（×）・run・runOut・report・reportOut・callout。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function OverflowView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  return (
    <Stage>
      <h1>止まらない再帰は、スタックを使い切る</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="overflow"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={HEIGHT}
          label="main の上に weight のスタックフレームが積まれ続け、大きさの限りのあるスタックを使い切る"
        >
          <StackRegion
            y={LIMIT_Y}
            height={HEIGHT - LIMIT_Y}
            t={at("main", 5)}
            labelX={16}
          />
          <FrameBox pos={MAIN} name="main" inT={at("main", 5)} />
          {WEIGHTS.map(({ n, pos }, i) => (
            <FrameBox key={n} pos={pos} name="weight" inT={at(`box${i}`, 5)}>
              <Variable
                name="n"
                x={350}
                y={pos.y + 3}
                h={26}
                cells={[[{ id: "n", text: String(n) }]]}
              />
            </FrameBox>
          ))}
          <g style={fade(at("dots", 5))}>
            {DOTS_Y.map((y) => (
              <circle
                key={y}
                cx={BOX_X + BOX_W / 2}
                cy={y}
                r={1.5}
                strokeWidth={3}
              />
            ))}
          </g>
          {Array.from({ length: PILE }, (_, i) => {
            const t = at(`pile${i}`, 7);
            return t > 0 ? (
              <rect
                key={i}
                className="fill-surface"
                x={BOX_X}
                y={136 - i * 13}
                width={BOX_W}
                height={9}
                rx={4}
                style={fade(t)}
              />
            ) : null;
          })}
          <g style={fade(at("limit", 6))}>
            <path
              className="stroke-primary"
              d={`M 0 ${LIMIT_Y} L ${DIAGRAM_W} ${LIMIT_Y}`}
              strokeWidth={5}
            />
            <text
              x={BOX_X}
              y={14}
              dominantBaseline="central"
              style={{ ...SMALL, fontWeight: 700 }}
            >
              大きさの限り（ふつう 8 MB）
            </text>
          </g>
          <path
            className="stroke-ng"
            d="M 412 7 l 14 14 M 426 7 l -14 14"
            strokeWidth={3}
            style={fade(at("cross", 7))}
          />
        </Diagram>
      </div>
      <div className="pos-foot">
        <div className="swap">
          <div style={inOut(at("run", 7), at("runOut", 8))}>
            <CodeBlock block="overflow-run" />
          </div>
          <div className="swap-over" style={inOut(at("report", 8), at("reportOut", 10))}>
            <CodeBlock block="overflow-report" />
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("callout", 10))}>
              再帰では、止まる条件に必ずたどり着くかと、深さを確かめます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
