// シーン frame（スタックフレーム）の見た目の部品。
//
// 左にコード（frame。幅 580）、右の列に図（高さ 240。下が main で flower・lawn、上が square で side・area）。
// 図の下（y 433）に frame-output。
//
// 状態:
//   1: 見出し 1「呼び出すたびに、スタックフレームが積まれる」だけ（シーンの先頭）
//   2: ＋ コード（f1 の「これは」）
//   3: ＋ main のスタックフレームの箱（中は空）と「スタックフレーム」のラベル（f2 の「これを、スタックフレーム」）
//   4: ＋ スタックの枠（f3 の「スタックという領域」）と、main の flower・lawn（「flower と lawn」）
//   5: 9 行目を残し、square(3) にマーカー（f4 の「9 行目」）。square の箱が積まれる（「その上に」。主役）
//   6: 3・4 行目を残し、int side と area にマーカー。side（3）（f4b の「引数の side」）と area（9）
//      （「ローカル変数の area」）
//   7: 見出し 2「戻ると、スタックフレームは消える」に替え、5 行目を残して return にマーカー（f5 の文頭）。square の
//      箱が消え（「消えます」）、続けて flower に 9 が入る（「コピーされて」）
//   8: 10 行目を残し、square(5) にマーカー（f6 の「10 行目」）。新しい square の箱（「新しいスタックフレーム」。
//      主役）。side 5・area 25（「この side と area」）
//   9: マーカーを消し、square の箱が消えて lawn に 25（f7 の「消えます」）。11 行目を残し、frame-output（「実行すると」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力は現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで描き、
//   次のマーカーを引くときに 8 フレームで消す。箱は上から 10px 下りながら 12 フレームで現れ、14 フレームで消える。
//   値は 12 フレームで現れる。主役は 12 フレームで現れ、8 フレームで消える。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Diagram,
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

export const states = 9;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state === 5) return [9];
  if (state === 6) return [3, 4];
  if (state === 7) return [5];
  if (state === 8) return [10];
  if (state === 9) return [11];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mCall3", line: 9, text: "square(3)", from: 5, to: 5 },
  { key: "mSide", line: 3, text: "int side", from: 6, to: 6 },
  { key: "mArea", line: 4, text: "area", from: 6, to: 6 },
  { key: "mReturn", line: 5, text: "return", from: 7, to: 7 },
  { key: "mCall5", line: 10, text: "square(5)", from: 8, to: 8 },
];

const HEIGHT = 240;
const MAIN: BoxPos = { x: 16, y: 152, w: 419, h: 68 };
const SQUARE: BoxPos = { x: 16, y: 52, w: 419, h: 68 };
// 1 つ目と 2 つ目の変数の、値の箱の左の端。
const FIRST_X = 194;
const SECOND_X = 363;

// p（省ける）: 動きの進み具合。キーは code・output（現れる）、MARKS の key、main（main の箱とラベル）・region・
// vars（flower・lawn）・flower9・lawn25（main の値）・sq1・sq1Out・sq1Primary・side1・area1（1 回目の square）・
// sq2・sq2Out・sq2Primary・vars2（2 回目の square）、headOut・headIn（見出し）。codeDim（省ける）: コードの行を
// 淡くする度合い。
export default function FrameView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const between = (key: string, from: number, to: number) =>
    pv(p, key, state >= from && state <= to ? 1 : 0);
  const squareVarY = SQUARE.y + 14;
  const mainVarY = MAIN.y + 14;
  return (
    <Stage>
      <SwapHeading
        first="呼び出すたびに、スタックフレームが積まれる"
        second="戻ると、スタックフレームは消える"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="frame"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={HEIGHT}
          label="スタックの下の main のスタックフレームの上に、square を呼び出すたびにスタックフレームが積まれ、戻ると消える"
        >
          <StackRegion height={HEIGHT} t={at("region", 4)} />
          <FrameBox pos={MAIN} name="main" inT={at("main", 3)}>
            <Variable
              name="flower"
              x={FIRST_X}
              y={mainVarY}
              t={at("vars", 4)}
              cells={[[{ id: "9", text: "9", t: at("flower9", 7) }]]}
            />
            <Variable
              name="lawn"
              x={SECOND_X}
              y={mainVarY}
              t={at("vars", 4)}
              cells={[[{ id: "25", text: "25", t: at("lawn25", 9) }]]}
            />
          </FrameBox>
          <text
            className="fill-muted"
            x={MAIN.x + MAIN.w}
            y={MAIN.y - 16}
            textAnchor="end"
            dominantBaseline="central"
            style={{ ...SMALL, ...fade(at("main", 3)) }}
          >
            スタックフレーム
          </text>
          <FrameBox
            pos={SQUARE}
            name="square"
            inT={at("sq1", 5)}
            outT={at("sq1Out", 7)}
            primary={between("sq1Primary", 5, 6)}
          >
            <Variable
              name="side"
              x={FIRST_X}
              y={squareVarY}
              t={at("side1", 6)}
              cells={[[{ id: "3", text: "3" }]]}
            />
            <Variable
              name="area"
              x={SECOND_X}
              y={squareVarY}
              t={at("area1", 6)}
              cells={[[{ id: "9", text: "9" }]]}
            />
          </FrameBox>
          <FrameBox
            pos={SQUARE}
            name="square"
            inT={at("sq2", 8)}
            outT={at("sq2Out", 9)}
            primary={between("sq2Primary", 8, 8)}
          >
            <Variable
              name="side"
              x={FIRST_X}
              y={squareVarY}
              t={at("vars2", 8)}
              cells={[[{ id: "5", text: "5" }]]}
            />
            <Variable
              name="area"
              x={SECOND_X}
              y={squareVarY}
              t={at("vars2", 8)}
              cells={[[{ id: "25", text: "25" }]]}
            />
          </FrameBox>
        </Diagram>
      </div>
      <div className="pos-right top-433" style={reveal(at("output", 9))}>
        <CodeBlock block="frame-output" />
      </div>
    </Stage>
  );
}
