// シーン grow（容量を広げる）の見た目の部品。
//
// 左にコード（grow、後半は grow-rest。幅 616）と、その下（y 468）に callout。右に図（add の続き。
// 上の段の箱 2 つ、下の段の箱 4 つ）。
//
// 状態:
//   1: 見出し 1「容量を 2 倍にして、広げる」とコード grow（g1）
//   2: 25 行目を残し、laps->capacity * 2 にマーカー。図（上の段に 62、65。length 2、capacity 2、times は
//      上の段を指す）（g1 の「25 行目」）
//   3: 26〜28 行目を残し、n == 0 にマーカー（g2 の「26 行目」）
//   4: 29・30 行目を残し、laps->times と n * sizeof(int) にマーカー（g3 の「29 行目」「n 個分」）
//   5: callout A（info）（g4 の「realloc に NULL」）
//   6: callout A を消し、コードを grow-rest に入れ替える（g5 の「次は」）
//   7: 31〜33 行目を残し、return false にマーカー（g5 の「32 行目」）
//   8: 見出し 2「返ってきたアドレスに入れ替える」。下の段の箱 4 つ（62、65、空き、空き）が現れ、上の段が
//      「解放された」見た目になる。times の矢印は、まだ上の段。行を全部通常の濃さに戻し、マーカーを消す
//      （g6 の「広げられたら」）
//   9: 34 行目を残し、laps->times = p にマーカー。times の矢印が下の段の先頭へ移る（g6 の「34 行目」）
//   10: 35 行目を残し、laps->capacity = n にマーカー。capacity が 2 から 4 に（g6 の「35 行目」「4 に」）
//   11: 34 行目を残し、laps->times = p にマーカー。callout B（warn）（g7 の「34 行目」）
//   12: 見出し 3「2 倍ずつなら、広げる回数が減る」。callout B とマーカーを消し、行を全部通常の濃さに戻す
//       （g8 の「2 倍にする」）
//   13: callout C（tip）（g9 の「1 つずつ」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・callout は現れる（消えるのは 8 フレーム）。コードの入れ替えは、前が消えてから次が現れる。見出しは
//   入れ替える。図の部品は 12 フレームで現れる。矢印は線を描き、下の段へは「移る」（30 フレーム）。値は、前の値が
//   消えてから、次の値が現れる。解放された見た目へは 14 フレーム。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import LapsFigure from "../components/LapsFigure";
import {
  bodyCamera,
  dimLines,
  Headings,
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

export const states = 13;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(24, 30);
export const REST_LINES = lineRange(31, 37);

export function codeKeep(state: number): number[] | undefined {
  if (state === 2) return [25];
  if (state === 3) return [26, 27, 28];
  if (state === 4 || state === 5) return [29, 30];
  return undefined;
}

export function restKeep(state: number): number[] | undefined {
  if (state === 7) return [31, 32, 33];
  if (state === 9 || state === 11) return [34];
  if (state === 10) return [35];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mDouble", line: 25, text: "laps->capacity * 2", from: 2 },
  { key: "mZero", line: 26, text: "n == 0", from: 3 },
  { key: "mTimes", line: 29, text: "laps->times", from: 4, to: 5 },
  { key: "mSize", line: 30, text: "n * sizeof(int)", from: 4, to: 5 },
];

export const REST_MARKS: readonly StateMark[] = [
  { key: "mFalse", line: 32, text: "return false", from: 7 },
  { key: "mStore", line: 34, text: "laps->times = p", from: 9 },
  { key: "mCapacity", line: 35, text: "laps->capacity = n", from: 10 },
  { key: "mForget", line: 34, text: "laps->times = p", from: 11 },
];

// p（省ける）: 動きの進み具合。キーは code・codeOut・codeRest・MARKS と REST_MARKS の key、figure・line・head、
// calloutA・calloutAOut・calloutB・calloutBOut・calloutC、lower（下の段）・freed（上の段）・moved（矢印）・
// old2・new4（capacity の値）、headOut2・headIn2・headOut3・headIn3。
// codeDim・restDim（省ける）: コードの行を淡くする度合い。
export default function GrowView({
  state,
  p,
  codeDim,
  restDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
  restDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 2);
  return (
    <Stage>
      <Headings
        texts={[
          "容量を 2 倍にして、広げる",
          "返ってきたアドレスに入れ替える",
          "2 倍ずつなら、広げる回数が減る",
        ]}
        from={[8, 12]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={inOut(at("code", 1), at("codeOut", 6))}>
        <CodeBlock
          block="grow"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-code" style={reveal(at("codeRest", 6))}>
        <CodeBlock
          block="grow-rest"
          marks={stateMarks(REST_MARKS, state, p)}
          lines={dimLines(REST_LINES, restKeep(state), restDim)}
        />
      </div>
      <div className="pos-right">
        <LapsFigure
          label="62 と 65 が入った 2 つ分の領域が 4 つ分の領域に広がり、times は返ってきた新しい領域を指し直す"
          struct={figure}
          times={figure}
          heap={figure}
          line={at("line", 2)}
          head={at("head", 2)}
          upper={[[{ text: "62" }], [{ text: "65" }]]}
          length={figure}
          lengthValues={[{ text: "2" }]}
          capacity={figure}
          capacityValues={[
            { text: "2", t: 1 - at("old2", 10) },
            { text: "4", t: at("new4", 10) },
          ]}
          lower={at("lower", 8)}
          lowerCells={[[{ text: "62" }], [{ text: "65" }], [], []]}
          freed={at("freed", 8)}
          moved={at("moved", 9)}
        />
      </div>
      <div
        className="pos-code top-468"
        style={inOut(at("calloutA", 5), at("calloutAOut", 6))}
      >
        <div className="callout info">
          NULL を渡された realloc は、
          <br />
          malloc と同じ働きをします。
        </div>
      </div>
      <div
        className="pos-code top-468"
        style={inOut(at("calloutB", 11), at("calloutBOut", 12))}
      >
        <div className="callout warn">
          34 行目を忘れると、times は、
          <br />
          解放された領域を指したままです。
        </div>
      </div>
      <div className="pos-code top-468" style={reveal(at("calloutC", 13))}>
        <div className="callout tip">
          1000 周分を加えるとき、1 つずつだと 1000 回、
          <br />2 倍ずつだと 10 回、広げます。
        </div>
      </div>
    </Stage>
  );
}
