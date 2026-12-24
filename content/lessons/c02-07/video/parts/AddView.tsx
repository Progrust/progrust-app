// シーン add（末尾に加える）の見た目の部品。
//
// 左にコード（add。10 行。幅 616）、右に図（record と同じ配置で、上の段の箱は 2 つ）。
//
// 状態:
//   1: 見出し 1「空きがあれば、末尾に入れる」とコード add（d1）
//   2: 13 行目を残し、Laps *laps にマーカー（d2 の「13 行目」）
//   3: 行を全部通常の濃さに戻し、マーカーを消す。図（times の矢印、箱 2 つに 62 と空き、length 1、
//      capacity 2）（d3 の「いまは」）
//   4: 19 行目を残し、laps->times[laps->length] にマーカー（d4 の「19 行目」）
//   5: 2 つ目の箱に 65（d4 の「65」）
//   6: 2 つの箱の下に添字の 0 と 1（d4 の「添字は 0」）
//   7: 20 行目を残し、laps->length++ にマーカー。length が 1 から 2 に（d5 の「20 行目」「2 になります」）
//   8: 見出し 2「空きが無ければ、先に広げる」。添字を消し、length と capacity の値の箱を主役の輪郭にする。
//      行を全部通常の濃さに戻し、マーカーを消す（d6 の「長さと容量が同じ」）
//   9: 14 行目を残し、laps->length == laps->capacity にマーカー（d6 の「14 行目」）
//   10: 14〜18 行目を残し、15 行目の grow(laps) にマーカー（d6 の「15 行目」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コードは現れる。見出しは入れ替える。図の部品は 12 フレームで現れる。矢印は線を描く。値は、前の値が消えてから、
//   次の値が現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import LapsFigure from "../components/LapsFigure";
import {
  bodyCamera,
  dimLines,
  Headings,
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

export const CODE_LINES = lineRange(13, 22);

export function codeKeep(state: number): number[] | undefined {
  if (state === 2) return [13];
  if (state >= 4 && state <= 6) return [19];
  if (state === 7) return [20];
  if (state === 9) return [14];
  if (state === 10) return [14, 15, 16, 17, 18];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mParam", line: 13, text: "Laps *laps", from: 2 },
  { key: "mWrite", line: 19, text: "laps->times[laps->length]", from: 4, to: 6 },
  { key: "mInc", line: 20, text: "laps->length++", from: 7 },
  { key: "mFull", line: 14, text: "laps->length == laps->capacity", from: 9 },
  { key: "mGrow", line: 15, text: "grow(laps)", from: 10 },
];

// p（省ける）: 動きの進み具合。キーは code・figure・line・head・MARKS の key、v65・index・indexOut・
// old1・new2（length の値）・outline、headOut2・headIn2。codeDim（省ける）: コードの行を淡くする度合い。
export default function AddView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const figure = at("figure", 3);
  return (
    <Stage>
      <Headings
        texts={["空きがあれば、末尾に入れる", "空きが無ければ、先に広げる"]}
        from={[8]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 1))}>
        <CodeBlock
          block="add"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <LapsFigure
          label="構造体 Laps の times が指す 2 つの箱に、空きがあるうちは末尾にタイムを入れて、length を増やす"
          struct={figure}
          times={figure}
          heap={figure}
          line={at("line", 3)}
          head={at("head", 3)}
          upper={[[{ text: "62" }], [{ text: "65", t: at("v65", 5) }]]}
          length={figure}
          lengthValues={[
            { text: "1", t: 1 - at("old1", 7) },
            { text: "2", t: at("new2", 7) },
          ]}
          capacity={figure}
          capacityValues={[{ text: "2" }]}
          indexes={at("index", 6) * (1 - at("indexOut", 8))}
          outline={at("outline", 8)}
        />
      </div>
    </Stage>
  );
}
