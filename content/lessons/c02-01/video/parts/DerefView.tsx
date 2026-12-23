// シーン deref（* で指す先を読み書きする）の見た目の部品。
//
// コードと図の位置と形は pointer と同じ。右の下（y 313）に、callout A → pointer-output → callout B を同じ位置で
// 入れ替える。
//
// 状態:
//   1: 見出し「* を付けると、指す先を読める」、コード、図（room → living、26）（シーンの先頭）
//   2: 6 行目を残して淡くし、*room にマーカー。callout A を出す（r1 の「6 行目」。callout は「指す先」）
//   3: 矢印と living の箱を主役にする（r2 の「指している」）
//   4: 主役を消す。5・6 行目を残し、マーカーを 5 行目の * と 6 行目の * に変える（r3 の「5 行目」。6 行目の分は
//      「6 行目」）
//   5: 見出し 2「* を付けて代入すると、指す先に書き込める」に替え、callout A を消す。7 行目を残し、*room に
//      マーカー。living の 26 を 28 に入れ替え、その箱を主役にする（r4 の文頭。値は「28 に」）
//   6: マーカーと主役を消し、6・8 行目を残す。pointer-output を出す（r5 の「実行すると」）
//   7: 4 行目と 7 行目を残す（r6 の「living という名前」）
//   8: 淡くしたのを戻し、出力を callout B に入れ替える（r7 の「& は」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y −51）。
//
// 動きの指示:
//   出力・callout は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーは 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。主役は 12 フレームで現れ、8 フレームで
//   消える。値は、古い値が 8 フレームで消えてから、新しい値が 12 フレームで現れる。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  PointerArrow,
  PointerFigure,
  ROOM_X,
  TARGET_X,
  VarBox,
} from "../components/PointerDiagram";
import {
  bodyCamera,
  dimLines,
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

export const states = 8;

export const camera: CameraView = bodyCamera(-51);

export const CODE_LINES = lineRange(3, 10);

export function codeKeep(state: number): number[] | undefined {
  if (state === 2 || state === 3) return [6];
  if (state === 4) return [5, 6];
  if (state === 5) return [7];
  if (state === 6) return [6, 8];
  if (state === 7) return [4, 7];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mRead", line: 6, text: "*room", from: 2, to: 3 },
  { key: "mStar5", line: 5, text: "*", from: 4, to: 4 },
  { key: "mStar6", line: 6, text: "*", from: 4, to: 4 },
  { key: "mWrite", line: 7, text: "*room", from: 5, to: 5 },
];

// 図の寸法。
const H = 140;
const Y = 30;
const MID_Y = Y + 30;

// p（省ける）: 動きの進み具合。キーは calloutA・output・calloutB（現れる）、calloutAOut・outputOut（消える）、
// MARKS の key（マーカー）、arrowPrimary・boxPrimary（主役）、old（26 が消える）・value（28）、headOut・headIn（見出し）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function DerefView({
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
        first="* を付けると、指す先を読める"
        second="* を付けて代入すると、指す先に書き込める"
        outT={at("headOut", 5)}
        inT={at("headIn", 5)}
      />
      <div className="pos-code">
        <CodeBlock
          block="pointer"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <PointerFigure
          height={H}
          label="room の指す先は living で、*room に代入すると、living の値が 26 から 28 に変わる"
        >
          <VarBox
            x={TARGET_X}
            y={Y}
            name="living"
            values={[
              { text: "26", t: 1 - at("old", 5) },
              { text: "28", t: at("value", 5) },
            ]}
            address="0x1004"
            primary={pv(p, "boxPrimary", state === 3 || state === 5 ? 1 : 0)}
          />
          <VarBox x={ROOM_X} y={Y} name="room" values={[{ text: "0x1004" }]} />
          <PointerArrow
            fromY={MID_Y}
            toY={MID_Y}
            primary={pv(p, "arrowPrimary", state === 3 ? 1 : 0)}
          />
        </PointerFigure>
      </div>
      <div className="pos-right top-313">
        <div className="swap">
          <div
            className="callout info"
            style={inOut(at("calloutA", 2), at("calloutAOut", 5))}
          >
            <code>*room</code> は、
            <br />
            room の指す先の変数を表します。
          </div>
          <div
            className="swap-over"
            style={inOut(at("output", 6), at("outputOut", 8))}
          >
            <CodeBlock block="pointer-output" />
          </div>
          <div className="swap-over">
            <div className="callout tip" style={reveal(at("calloutB", 8))}>
              <code>&amp;</code> は変数からアドレスを得て、
              <br />
              <code>*</code> はアドレスから
              <br />
              変数へたどります。
            </div>
          </div>
        </div>
      </div>
    </Stage>
  );
}
