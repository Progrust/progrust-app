// シーン nocopy（コピーを避ける）の見た目の部品。
//
// 左にコード（nocopy。幅 616）、右の列に図（渡すときにコピーされる大きさを、帯の長さで比べる。1 バイトは 15px）。
// 図の下（y 433）に、callout を置く。
//
// 状態:
//   1: 見出し 1「読むだけでも、アドレスを渡す」だけ
//   2: ＋ コード（n1 の「これは」）
//   3: 14 行目を残し、&hat にマーカー（n2 の「14 行目では」）
//   4: 図の上の組「値を渡す」（n3 の「hat の値を」。「20 バイト」の文字は、その言葉で）
//   5: 図の下の組「アドレスを渡す」（n4 の「アドレスを渡すなら」。「8 バイト」の文字は、その言葉で）
//   6: callout A（warn）。全部の行を通常の濃さに戻す（n5 の「書き換えることも」）
//   7: 見出し 2。8 行目を残し、const にマーカー（n6 の「そこで」）
//   8: callout A を callout B（tip）に入れ替える（n6 の「p を通して」）
//
// 寄せ（Camera）: 1.12 倍（x 32・y 0）。
//
// 動きの指示:
//   コード・callout は現れる。見出し・callout は入れ替える。図の部品は 12 フレームで現れる。
import { CodeBlock, type CameraView } from "../../../../../src/video";
import { Figure } from "../components/Figure";
import {
  bodyCamera,
  dimLines,
  fade,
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

export const states = 8;

export const camera: CameraView = bodyCamera;

export const CODE_LINES = lineRange(8, 15);

export function codeKeep(state: number): number[] | undefined {
  if (state <= 2 || state === 6) return undefined;
  if (state <= 5) return [14];
  return [8];
}

export const MARKS: readonly StateMark[] = [
  { key: "mAmp", line: 14, text: "&hat", from: 3 },
  { key: "mConst", line: 8, text: "const", from: 7 },
];

const H = 200;
const BYTE = 15;
const BAR_H = 36;
const GROUPS = [
  { key: "value", label: "値を渡す", bytes: 20, y: 16, from: 4 },
  { key: "address", label: "アドレスを渡す", bytes: 8, y: 116, from: 5 },
] as const;

// p（省ける）: 動きの進み具合。キーは code・calloutA・calloutAOut・calloutB、MARKS の key、value・address（帯の組）、
// valueSize・addressSize（大きさの文字）、headOut2・headIn2（見出し）。codeDim（省ける）: 行を淡くする度合い。
export default function NocopyView({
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
      <Headings
        texts={["読むだけでも、アドレスを渡す", "const で、書き換えを防ぐ"]}
        from={[7]}
        state={state}
        p={p}
      />
      <div className="pos-code" style={reveal(at("code", 2))}>
        <CodeBlock
          block="nocopy"
          marks={stateMarks(MARKS, state, p)}
          lines={dimLines(CODE_LINES, codeKeep(state), codeDim)}
        />
      </div>
      <div className="pos-right">
        <Figure
          height={H}
          label="渡すときにコピーされる大きさ。値を渡すと 20 バイト、アドレスを渡すと 8 バイト"
        >
          {GROUPS.map(({ key, label, bytes, y, from }) => (
            <g key={key} style={fade(at(key, from))}>
              <text x={2} y={y} dominantBaseline="central">
                {label}
              </text>
              <rect
                className={
                  key === "value" ? "fill-accent stroke-accent" : "fill-primary"
                }
                stroke={key === "value" ? undefined : "none"}
                x={2}
                y={y + 24}
                width={bytes * BYTE}
                height={BAR_H}
                rx={8}
              />
              <text
                x={bytes * BYTE + 14}
                y={y + 24 + BAR_H / 2}
                dominantBaseline="central"
                style={fade(at(`${key}Size`, from))}
              >
                {`${bytes} バイト`}
              </text>
            </g>
          ))}
        </Figure>
      </div>
      <div
        className="pos-right top-433"
        style={inOut(at("calloutA", 6), at("calloutAOut", 8))}
      >
        <div className="callout warn">
          アドレスを渡すと、
          <br />
          呼び出し元を書き換える
          <br />
          こともできます。
        </div>
      </div>
      <div className="pos-right top-433" style={reveal(at("calloutB", 8))}>
        <div className="callout tip">
          <code>const</code> を付けた p からは、メンバーに代入できません。
        </div>
      </div>
    </Stage>
  );
}
