// シーン recursion（再帰）の見た目の部品。
//
// 左にコード（recursion。幅 580）、右の列に図（高さ 246。下から main、open_doll の n = 2・1・0 の 4 段）。
// 図の下（y 417）に recursion-output。
//
// 状態:
//   1: 見出し 1「再帰では、呼び出しごとに別の n がある」だけ（シーンの先頭）
//   2: ＋ コード（r1 の「これは」）
//   3: 8 行目を残し、open_doll(n - 1) にマーカー（r2 の「8 行目」）
//   4: 13 行目を残し、open_doll(2) にマーカー（r2b の「13 行目」）。図の枠と main（「main が」）
//   5: 8 行目を残し、open_doll(n - 1) にマーカー（r3 の文頭）。n = 2・1・0 を下から積む（「新しいスタックフレーム」）
//   6: 3 つの n の箱を主役の線で示す（r3 の「n は」）
//   7: 見出し 2「戻ると、呼び出しの続きから進む」に替え、主役を消す（r4 の文頭）。4・5 行目を残して return にマーカー
//      （「5 行目」）。n = 0 の箱が消える（「消えて」）
//   8: マーカーを消し、8・9 行目を残す（r5 の「8 行目」）。n = 1 の箱が主役（「n が 1」）
//   9: 主役を消し、淡くしたのを戻し、n = 1、n = 2 の箱が上から順に消える。recursion-output を 1 行ずつ出す
//      （r6 の「実行すると」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コードは現れる（16 フレーム、下から 16px）。淡くする・戻すは 8 フレーム。マーカーは 12 フレームで描き、次の
//   マーカーを引くときに 8 フレームで消す。箱は 7 フレームずつずらして、上から 10px 下りながら 12 フレームで積む。
//   消えるときは 14 フレーム。出力は、ブロックが現れ、行は 2 フレームに 1 行出す。見出しは入れ替える。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import {
  Diagram,
  FrameBox,
  StackRegion,
  Variable,
  type BoxPos,
} from "../components/StackDiagram";
import {
  bodyCamera,
  dimLines,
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

export const CODE_LINES = lineRange(3, 13);

export function codeKeep(state: number): number[] | undefined {
  if (state === 3) return [8];
  if (state === 4) return [13];
  if (state === 5 || state === 6) return [8];
  if (state === 7) return [4, 5];
  if (state === 8) return [8, 9];
  return undefined;
}

export const MARKS: readonly StateMark[] = [
  { key: "mSelf", line: 8, text: "open_doll(n - 1)", from: 3, to: 3 },
  { key: "mStart", line: 13, text: "open_doll(2)", from: 4, to: 4 },
  { key: "mSelf2", line: 8, text: "open_doll(n - 1)", from: 5, to: 6 },
  { key: "mReturn", line: 5, text: "return", from: 7, to: 7 },
];

export const OUTPUT_LINES = 4;

const HEIGHT = 246;
const MAIN: BoxPos = { x: 16, y: 192, w: 419, h: 44 };
// n = 2、1、0 の順（下から上へ）。
const DOLLS: readonly (BoxPos & { n: number })[] = [
  { n: 2, x: 16, y: 144, w: 419, h: 44 },
  { n: 1, x: 16, y: 96, w: 419, h: 44 },
  { n: 0, x: 16, y: 48, w: 419, h: 44 },
];
const CELL_X = 340;

// p（省ける）: 動きの進み具合。キーは code・output（現れる）、line0〜line3（出力の行。0 か 1）、MARKS の key、
// main（枠と main）・doll2・doll1・doll0（積む）・out2・out1・out0（消える）・nPrimary・one（n = 1 の箱の主役）、
// headOut・headIn（見出し）。codeDim（省ける）: コードの行を淡くする度合い。
export default function RecursionView({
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
  const outFrom: Readonly<Record<number, number>> = { 0: 7, 1: 9, 2: 9 };
  return (
    <Stage>
      <SwapHeading
        first="再帰では、呼び出しごとに別の n がある"
        second="戻ると、呼び出しの続きから進む"
        outT={at("headOut", 7)}
        inT={at("headIn", 7)}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="recursion"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Diagram
          height={HEIGHT}
          label="main の上に、n が 2、1、0 の open_doll のスタックフレームが積まれ、上から順に消える。n はスタックフレームごとに別の変数"
        >
          <StackRegion height={HEIGHT} t={at("main", 4)} />
          <FrameBox pos={MAIN} name="main" inT={at("main", 4)} />
          {DOLLS.map((pos) => (
            <FrameBox
              key={pos.n}
              pos={pos}
              name="open_doll"
              inT={at(`doll${pos.n}`, 5)}
              outT={at(`out${pos.n}`, outFrom[pos.n] ?? 9)}
              primary={pos.n === 1 ? between("one", 8, 8) : 0}
            >
              <Variable
                name="n"
                x={CELL_X}
                y={pos.y + 6}
                h={32}
                cells={[[{ id: "n", text: String(pos.n) }]]}
                primary={between("nPrimary", 6, 6)}
              />
            </FrameBox>
          ))}
        </Diagram>
      </div>
      <div className="pos-right top-417" style={reveal(at("output", 9))}>
        <CodeBlock
          block="recursion-output"
          lines={Object.fromEntries(
            Array.from({ length: OUTPUT_LINES }, (_, i) => [
              i + 1,
              { typed: at(`line${i}`, 9) },
            ]),
          )}
        />
      </div>
    </Stage>
  );
}
