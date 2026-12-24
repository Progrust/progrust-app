// シーン main（読みながら伸ばす）の見た目の部品。
//
// 左にコード（main。11 行。幅 616）、右に表（入力・容量・長さ。幅 415）と、その下（y 433）に出力。
//
// 状態:
//   1: 見出しとコード main（e1）
//   2: 42 行目の scanf と、43 行目の add_lap(&laps, time) にマーカー（e1 の「標準入力から」「1 つずつ」）
//   3: 40 行目を残し、{NULL, 0, 0} にマーカー（e2 の「40 行目」）
//   4: 42〜47 行目を残し、マーカーを消す。表の見出しの行と 1 行目（62）
//      （e3 の「はじめの 62」。見出しの行は「62、65、61」）
//   5: 表の 2 行目（65）（e4 の「次の 65」）
//   6: 表の 3 行目（61）（e4 の「最後の 61」）
//   7: 48・49 行目を残し、laps.length と laps.capacity にマーカー。出力 main-output
//      （e5 の「48 行目」。出力は「出力されます」）
//   8: 50 行目を残し、free(laps.times) にマーカー（e6 の「50 行目」）
//   9: 行を全部通常の濃さに戻し、マーカーを消す。出力を消して、同じ位置に callout（e7 の「Rust」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・表の行・出力・callout は現れる（消えるのは 8 フレーム）。マーカーは引く。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  bodyCamera,
  dimLines,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(40, 50);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [40];
  if (state >= 4 && state <= 6) return lineRange(42, 47);
  if (state === 7) return [48, 49];
  if (state === 8) return [50];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mScanf", line: 42, text: "scanf", from: 2 },
  { key: "mAdd", line: 43, text: "add_lap(&laps, time)", from: 2 },
  { key: "mInit", line: 40, text: "{NULL, 0, 0}", from: 3 },
  { key: "mLength", line: 48, text: "laps.length", from: 7 },
  { key: "mCapacity", line: 49, text: "laps.capacity", from: 7 },
  { key: "mFree", line: 50, text: "free(laps.times)", from: 8 },
];

// 表の行。changed は、容量が変わる行。
const ROWS = [
  { input: "62", capacity: "0 → 2", length: "1", changed: true },
  { input: "65", capacity: "2", length: "2", changed: false },
  { input: "61", capacity: "2 → 4", length: "3", changed: true },
];

// p（省ける）: 動きの進み具合。キーは code・MARKS の key、head（表の見出しの行）・r0〜r2（表の行）・
// output・outputOut・callout。codeDim（省ける）: コードの行を淡くする度合い。
export default function MainView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const head = at("head", 4);
  // まだ出していない行は、下の罫線も出さない。
  const rule = (t: number) =>
    t <= 0 ? { borderBottomColor: "transparent" } : undefined;
  return (
    <Stage>
      <h1>読むたびに加え、必要なら広げる</h1>
      <div className="pos-code" style={reveal(at("code", 1))}>
        <CodeBlock
          block="main"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <table>
          <thead style={reveal(head)}>
            <tr>
              <th style={rule(head)}>入力</th>
              <th style={rule(head)}>容量</th>
              <th style={rule(head)}>長さ</th>
            </tr>
          </thead>
          <tbody>
            {ROWS.map((row, i) => {
              const t = at(`r${i}`, 4 + i);
              return (
                <tr key={row.input} style={reveal(t)}>
                  <td style={rule(t)}>{row.input}</td>
                  <td style={rule(t)}>
                    {row.changed ? (
                      <span className="c-primary">{row.capacity}</span>
                    ) : (
                      row.capacity
                    )}
                  </td>
                  <td style={rule(t)}>{row.length}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("output", 7), at("outputOut", 9))}
      >
        <CodeBlock block="main-output" />
      </div>
      <div className="pos-right top-433" style={reveal(at("callout", 9))}>
        <div className="callout info">
          Rust の文字列も、
          <br />
          ポインタ・長さ・容量を
          <br />
          持っています。
        </div>
      </div>
    </Stage>
  );
}
