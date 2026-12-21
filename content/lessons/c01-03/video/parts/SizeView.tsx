// シーン size（型の大きさと sizeof）の見た目の部品。
//
// 見出しの下、左にコード（size）、右に実行結果（size-output）と、その下に、メモリの上で占める大きさの図を置く。
// 図は、char・int・long の変数が占めるバイトを、1 バイトを 1 つの箱にして、横に並べたもの（補助の箱 fill-accent）。
// 図の下の figcaption で、Apple の clang での大きさであることを示す。
// まだ出していないものは、場所を取ったまま隠しておく。
//
// 状態:
//   1: 見出し「型によって、メモリで占める大きさが違う」（z1。シーンの先頭から出ている）
//   2: ＋ コード（z2）
//   3: 4〜6 行目の char・int・long にマーカー（z2 の「キャラ、イント、ロング」）
//   4: マーカーを 4 行目の char だけにする（z4）
//   5: マーカーを 7 行目の sizeof に移す（z5）
//   6: ＋ 7 行目の %zu にマーカー（z6 の「パーセントゼットユー」）
//   7: マーカーを消し、実行結果を出す（z7）
//   8: ＋ 図の char・int・long の行（z8）
//   9: ＋ figcaption（z9）
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1120（コード 516 + 間 32 + 右の列 500。7〜9 行目の 35 字が入るように、コードの列を広げた）、
//   y 64〜572（コード 11 行）。1.12 倍（幅で決まる）。左右の余白をそろえた。下の余白は 71。
//
// 動きの指示:
//   状態 2: コードが現れる（16 フレーム、下から 16px）。
//   状態 3: 3 つのマーカーを、それぞれの型の名前を言う言葉で描く（12 フレーム）。
//   状態 4〜6: マーカーは、その字句を言う言葉で 12 フレームで描く。
//   状態 7: 実行結果が現れる（16 フレーム）。
//   状態 8: 図の行は、それぞれの型の名前を言う言葉で、12 フレームで不透明度だけで現れる。
//   状態 9: figcaption が 12 フレームで現れる。
import { CodeBlock, type CameraView, type MarkSpec } from "../../../../../src/video";
import { fade, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 9;

export const camera: CameraView = { x: 24, y: 0, scale: 1.12 };

const MARKS: Record<number, { key: string; mark: MarkSpec }[]> = {
  3: [
    { key: "mChar", mark: { line: 4, text: "char" } },
    { key: "mInt", mark: { line: 5, text: "int" } },
    { key: "mLong", mark: { line: 6, text: "long" } },
  ],
  4: [{ key: "mChar2", mark: { line: 4, text: "char" } }],
  5: [{ key: "mSizeof", mark: { line: 7, text: "sizeof" } }],
  6: [
    { key: "mSizeof", mark: { line: 7, text: "sizeof" } },
    { key: "mZu", mark: { line: 7, text: "%zu" } },
  ],
};

// 図の寸法。行ごとに、左に型の名前、中に 1 バイトずつの箱、右にバイト数を書く。
const CELL = 36;
const CELL_GAP = 4;
const CELL_X = 76;
const ROW_H = 44;
const ROW_GAP = 22;
const W = 500;
const ROWS = [
  { type: "char", bytes: 1 },
  { type: "int", bytes: 4 },
  { type: "long", bytes: 8 },
];
const H = ROWS.length * ROW_H + (ROWS.length - 1) * ROW_GAP;

// p（省ける）: 動きの進み具合。キーは code・out（現れる）、mChar・mInt・mLong・mChar2・mSizeof・mZu（マーカー）、
// row0〜row2（図の行）、cap（figcaption）。
export default function SizeView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const marks = (MARKS[state] ?? []).map(({ key, mark }) => ({
    ...mark,
    progress: pv(p, key, 1),
  }));
  return (
    <Stage>
      <h1>型によって、メモリで占める大きさが違う</h1>
      <div
        className="pos-code size-code"
        style={reveal(pv(p, "code", state >= 2 ? 1 : 0))}
      >
        <CodeBlock block="size" marks={marks} />
      </div>
      <div className="pos-right size-right stack">
        <div style={reveal(pv(p, "out", state >= 7 ? 1 : 0))}>
          <CodeBlock block="size-output" />
        </div>
        <figure className="diagram" style={{ alignItems: "flex-start" }}>
          <svg
            viewBox={`0 0 ${W} ${H}`}
            width={W}
            height={H}
            role="img"
            aria-label="メモリの上で、char の変数は 1 バイト、int の変数は 4 バイト、long の変数は 8 バイトの場所を占める"
          >
            {ROWS.map((r, i) => {
              const y = i * (ROW_H + ROW_GAP);
              return (
                <g key={r.type} style={fade(pv(p, `row${i}`, state >= 8 ? 1 : 0))}>
                  <text className="code" x={0} y={y + ROW_H / 2} dominantBaseline="central">
                    {r.type}
                  </text>
                  {Array.from({ length: r.bytes }, (_, b) => (
                    <rect
                      key={b}
                      className="fill-accent stroke-accent"
                      x={CELL_X + b * (CELL + CELL_GAP)}
                      y={y}
                      width={CELL}
                      height={ROW_H}
                      rx={8}
                    />
                  ))}
                  <text
                    x={CELL_X + r.bytes * (CELL + CELL_GAP) + 8}
                    y={y + ROW_H / 2}
                    dominantBaseline="central"
                  >
                    {r.bytes} バイト
                  </text>
                </g>
              );
            })}
          </svg>
          <figcaption style={fade(pv(p, "cap", state >= 9 ? 1 : 0))}>
            Apple の clang での大きさ
          </figcaption>
        </figure>
      </div>
    </Stage>
  );
}
