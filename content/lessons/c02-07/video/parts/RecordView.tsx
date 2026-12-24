// シーン record（ポインタ・長さ・容量）の見た目の部品。
//
// 左にコード（record。幅 616）、右に図（左に構造体 Laps の箱、右にヒープの枠と箱 4 つ）。
//
// 状態:
//   1: 見出しだけ（v1）
//   2: ＋ コード record と、構造体の箱（「Laps」だけ）（v1 の「これは」）
//   3: 6 行目を残し、int *times にマーカー。times の行、ヒープの枠と箱 4 つ（空）、矢印（v2 の「times は」）
//   4: 7 行目を残し、int length にマーカー。length の行（値は空）と「長さ」（v3 の「length は」）
//   5: 8 行目を残し、int capacity にマーカー。capacity の行（値は空）と「容量」（v3 の「capacity は」）
//   6: 行を全部通常の濃さに戻し、マーカーを消す。箱に 62、65、61。length に 3、capacity に 4
//      （v4 の「3 周分のタイム」。3 は「長さは 3」、4 は「容量は 4」）
//   7: 4 つ目の箱の下に「空き」（v4 の「空き」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コードは現れる。図の部品は 12 フレームで現れる。矢印は線を描く。箱の数は、順に現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import LapsFigure from "../components/LapsFigure";
import {
  bodyCamera,
  dimLines,
  lineRange,
  pv,
  reveal,
  Stage,
  stateMarks,
  type Dim,
  type Prog,
  type StateMark,
} from "../components/Stage";

export const states = 7;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(5, 9);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [6];
  if (state === 4) return [7];
  if (state === 5) return [8];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mTimes", line: 6, text: "int *times", from: 3 },
  { key: "mLength", line: 7, text: "int length", from: 4 },
  { key: "mCapacity", line: 8, text: "int capacity", from: 5 },
];

// p（省ける）: 動きの進み具合。キーは code・struct・times（times の行とヒープ）・line・head・length・
// capacity（行と名前の下の添え字）・MARKS の key、v62・v65・v61・vLength・vCapacity（値）・empty（空き）。
// codeDim（省ける）: コードの行を淡くする度合い。
export default function RecordView({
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
      <h1>ポインタ・長さ・容量で、配列を作る</h1>
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="record"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <LapsFigure
          label="構造体 Laps の times がヒープの 4 つの箱を指し、length はいま入っている数、capacity は入れられる数を持つ"
          struct={at("struct", 2)}
          times={at("times", 3)}
          heap={at("times", 3)}
          line={at("line", 3)}
          head={at("head", 3)}
          upper={[
            [{ text: "62", t: at("v62", 6) }],
            [{ text: "65", t: at("v65", 6) }],
            [{ text: "61", t: at("v61", 6) }],
            [],
          ]}
          length={at("length", 4)}
          lengthNote={at("length", 4)}
          lengthValues={[{ text: "3", t: at("vLength", 6) }]}
          capacity={at("capacity", 5)}
          capacityNote={at("capacity", 5)}
          capacityValues={[{ text: "4", t: at("vCapacity", 6) }]}
          emptyNote={at("empty", 7)}
        />
      </div>
    </Stage>
  );
}
