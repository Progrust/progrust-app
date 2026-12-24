// シーン dangling（ダングリングポインタ）の見た目の部品。
//
// 左にコード（dangling。幅 580）、右の列に図（高さ 236。下が main で flower・lawn、上が square の area）。図の下
// （y 405）に dangling-output。下の段（x 72・y 528・幅 1063）に、dangling-build（右の端をぼかす）→ dangling-report。
// 出力と下の段は、同時に映さない。
//
// 状態:
//   1: 見出し 1「戻った関数の変数は、もう使えない」だけ（シーンの先頭）
//   2: ＋ コード（d1 の「これは」）。3 行目の int * にマーカー（「アドレスを返す」）
//   3: 5 行目を残し、&area に波線（d2 の「5 行目」）。図の枠、main（flower・lawn）、square（area は 9）
//      （「ローカル変数 area」）
//   4: square の箱が破線になり、「戻って消えた」のラベル。area の 9 は灰（d2 の「消えます」）
//   5: 9 行目を残し、flower から area への赤い矢印（d3 の「flower に残る」）。「ダングリングポインタ」
//   6: 5 行目を残し、dangling-build（d4 の「下のような」）
//   7: （変えない。d5）
//   8: 見出し 2「間違った値でも、動いてしまう」に替え、dangling-build を消す（d6 の文頭）。11 行目を残して
//      dangling-output（「25 と 25」）
//   9: （変えない。d7）
//   10: 10 行目を残し、square(5) にマーカー（d8 の「10 行目」）。area の 9 が 25 に変わり（「上書き」）、lawn から同じ
//       area への矢印
//   11: マーカーを消し、出力を消して dangling-report（d9 の「メモリの検査」で消し、「下のように」で出す）
//   12: 11 行目を残す（d10 の「11 行目」）
//   13: 淡くしたのを戻す（d11 の文頭）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・出力は現れる（16 フレーム、下から 16px）。消えるときは 8 フレーム。淡くする・戻すは 8 フレーム。
//   マーカーと波線は 12 フレームで描き、次のマーカーを引くときに 8 フレームで消す。箱は上から 10px 下りながら
//   12 フレームで積み、破線の箱へは 14 フレームで変わる。矢印は線を 18 フレームで描く。値は、古い値が 8 フレームで
//   消えてから、新しい値が 12 フレームで現れる。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Arrow,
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

export const states = 13;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(3, 11);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3 || state === 4) return [5];
  if (state === 5) return [9];
  if (state === 6 || state === 7) return [5];
  if (state === 8 || state === 9) return [11];
  if (state === 10 || state === 11) return [10];
  if (state === 12) return [11];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mType", line: 3, text: "int *", from: 2, to: 2 },
  { key: "mCall", line: 10, text: "square(5)", from: 10, to: 10 },
];

export const ERRORS: readonly StateMark[] = [
  { key: "wave", line: 5, text: "&area", from: 3 },
];

const HEIGHT = 236;
const SQUARE: BoxPos = { x: 12, y: 40, w: 427, h: 60 };
const MAIN: BoxPos = { x: 12, y: 166, w: 427, h: 60 };
const AREA_X = 244;
const FLOWER_X = 188;
const LAWN_X = 328;
const CELL_W = 56;

// p（省ける）: 動きの進み具合。キーは code（現れる）、MARKS・ERRORS の key、main（枠と main）・square（積む）・
// dead（破線の箱と「戻って消えた」、灰の 9）・flowerLine・flowerHead・name（ダングリングポインタ）・build・
// buildOut・output・outputOut・nine（9 が消える）・five（25 が現れる）・lawnLine・lawnHead・report、
// headOut・headIn（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function DanglingView({
  state,
  p,
  codeDim,
}: {
  state: number;
  p?: Prog;
  codeDim?: Dim;
}) {
  const at = (key: string, from: number) => pv(p, key, state >= from ? 1 : 0);
  const dead = at("dead", 4);
  const nine = 1 - at("nine", 10);
  // 矢印の根元は、main の値の箱の中央。先は、area の値の箱の下の辺。
  const rootY = MAIN.y + MAIN.h / 2;
  const tipY = SQUARE.y + 10 + 40 + 3;
  return (
    <Stage>
      <SwapHeading
        first="戻った関数の変数は、もう使えない"
        second="間違った値でも、動いてしまう"
        outT={at("headOut", 8)}
        inT={at("headIn", 8)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="dangling"
          marks={stateMarks(MARKS, state, p)}
          errors={stateMarks(ERRORS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={HEIGHT}
          label="戻って消えた square のスタックフレームの area を、main の flower と lawn が指したままになっている"
        >
          <StackRegion height={HEIGHT} t={at("main", 3)} />
          <FrameBox pos={MAIN} name="main" inT={at("main", 3)}>
            <Variable name="flower" x={FLOWER_X} y={MAIN.y + 10} />
            <Variable name="lawn" x={LAWN_X} y={MAIN.y + 10} />
          </FrameBox>
          <FrameBox pos={SQUARE} name="square" inT={at("square", 3)} dead={dead}>
            <Variable
              name="area"
              x={AREA_X}
              y={SQUARE.y + 10}
              cells={[
                [
                  { id: "9", text: "9", t: nine * (1 - dead) },
                  { id: "9m", text: "9", t: nine * dead, muted: true },
                  { id: "25", text: "25", t: at("five", 10), muted: true },
                ],
              ]}
            />
            <text
              className="fill-muted"
              x={SQUARE.x + SQUARE.w - 10}
              y={SQUARE.y + SQUARE.h / 2}
              textAnchor="end"
              dominantBaseline="central"
              style={{ ...SMALL, ...fade(dead) }}
            >
              戻って消えた
            </text>
          </FrameBox>
          <Arrow
            x1={FLOWER_X + CELL_W / 2}
            y1={rootY}
            x2={AREA_X + 16}
            y2={tipY}
            line={at("flowerLine", 5)}
            head={at("flowerHead", 5)}
            ng
          />
          <Arrow
            x1={LAWN_X + CELL_W / 2}
            y1={rootY}
            x2={AREA_X + CELL_W - 12}
            y2={tipY}
            line={at("lawnLine", 10)}
            head={at("lawnHead", 10)}
            ng
          />
          <text
            className="fill-ng"
            x={16}
            y={133}
            dominantBaseline="central"
            style={{ fontSize: 18, ...fade(at("name", 5)) }}
          >
            ダングリングポインタ
          </text>
        </Diagram>
      </div>
      <div
        className="pos-right top-405"
        style={inOut(at("output", 8), at("outputOut", 11))}
      >
        <CodeBlock block="dangling-output" />
      </div>
      <div
        className="pos-foot fade-right"
        style={inOut(at("build", 6), at("buildOut", 8))}
      >
        <CodeBlock block="dangling-build" />
      </div>
      <div className="pos-foot" style={reveal(at("report", 11))}>
        <CodeBlock block="dangling-report" />
      </div>
    </Stage>
  );
}
