// シーン null（NULL のポインタ）の見た目の部品。
//
// 見出しの下、左にコード（null。幅 580）、右の列（x 684・幅 451）に図（高さ 140）。下（x 72・y 404・幅 1063）で、
// null-run → null-report → callout を同じ位置で入れ替える。図は、room の箱（中に NULL）の右から短い破線を引き、
// その先に × と「指す先が無い」を置く。
//
// 状態:
//   1: 見出し「NULL のポインタは、どこも指していない」だけ（シーンの先頭）
//   2: ＋ コード（n1 の「これは」）
//   3: 4 行目を残して淡くし、NULL にマーカー。図の room の箱（NULL）を出す（n2 の「4 行目」。n3 では変えない）
//   4: マーカーを消し、5 行目を残す。*room に波線。図の破線・×・「指す先が無い」を出す（n4 の「5 行目」。図は
//      「指す先が無い」）
//   5: null-run を出す（n5 の「実行すると」。n7・n6・n7b では変えない）
//   6: null-run を消し、同じ位置に null-report を出す（消すのは n8 の「メモリの検査」、出すのは「下のように」。
//      n9 では変えない）
//   7: 見出し 2「使う前に、NULL でないことを確かめる」に替え、null-report を消して callout を出す。淡くしたのを戻す
//      （見出しは n10 の文頭。callout は「if で」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −51）。
//
// 動きの指示:
//   コード・出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカー・波線は 12 フレームで描く。図の部品（破線・× を含む）は不透明度だけで現れる（12 フレーム）。
//   見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  BOX_H,
  BOX_W,
  PointerFigure,
  ROOM_X,
  VarBox,
} from "../components/PointerDiagram";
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
  SwapHeading,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = bodyCamera(-51);

export const CODE_LINES = lineRange(3, 7);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [4];
  if (state >= 4 && state <= 6) return [5];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mNull", line: 4, text: "NULL", from: 3, to: 3 },
];

export const ERRORS: readonly StateMark[] = [
  { key: "error", line: 5, text: "*room", from: 4 },
];

// 図の寸法。
const H = 140;
const Y = 30;
const MID_Y = Y + BOX_H / 2;
const DASH_FROM = ROOM_X + BOX_W + 2;
const DASH_TO = DASH_FROM + 66;
const CROSS_X = DASH_TO + 12;

// p（省ける）: 動きの進み具合。キーは code・run・report・callout（現れる）、runOut・reportOut（消える）、
// MARKS・ERRORS の key（マーカー・波線）、room（箱）・nothing（破線・×・ラベル）、headOut・headIn（見出し）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function NullView({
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
      <SwapHeading
        first="NULL のポインタは、どこも指していない"
        second="使う前に、NULL でないことを確かめる"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="null"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="ポインタ room には NULL が入っていて、どの変数も指していない"
        >
          <VarBox
            x={ROOM_X}
            y={Y}
            name="room"
            values={[{ text: "NULL" }]}
            t={at("room", 3)}
          />
          <g style={fade(at("nothing", 4))}>
            <path
              className="stroke-muted"
              d={`M ${DASH_FROM} ${MID_Y} H ${DASH_TO}`}
              strokeWidth={3}
              strokeDasharray="8 6"
            />
            <path
              className="stroke-ng"
              d={`M ${CROSS_X} ${MID_Y - 7} l 14 14 M ${CROSS_X + 14} ${MID_Y - 7} l -14 14`}
              strokeWidth={3}
            />
            <text x={CROSS_X + 26} y={MID_Y} dominantBaseline="central">
              指す先が無い
            </text>
          </g>
        </PointerFigure>
      </div>
      <div className="pos-foot foot-null">
        <div className="swap">
          <div style={inOut(at("run", 5), at("runOut", 6))}>
            <CodeBlock block="null-run" />
          </div>
          <div
            className="swap-over"
            style={inOut(at("report", 6), at("reportOut", 7))}
          >
            <CodeBlock block="null-report" />
          </div>
          <div className="swap-over">
            <div className="callout warn" style={reveal(at("callout", 7))}>
              NULL かもしれないポインタは、<code>if (room != NULL)</code>{" "}
              で確かめてから <code>*</code> を付けます。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
