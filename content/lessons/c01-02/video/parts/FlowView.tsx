// シーン compile（コンパイルしてから実行する）の見た目の部品。
//
// 見出しの下に、ソースファイル → コンパイラ → 実行ファイル → 出力 の流れの図と、その下に callout を置く。
// 図の上には、ソースファイルから実行ファイルまでを囲む括弧（ラベル「コンパイル」）、
// 図の下には、全体を囲む括弧（ラベル「「実行」ボタン」）を出す。
// まだ出していないものは、場所を取ったまま隠しておく（後から出るものがあっても、ほかが動かないように）。
//
// 箱: ソースファイルと出力は補助の箱（fill-accent）、コンパイラは地の箱（fill-surface、既定の線）、
// 実行ファイルは主役の箱（fill-primary。中の文字は fill-on）。矢印は既定の線の色で、線 3。
//
// 状態:
//   1: 見出しだけ
//   2: ＋ ソースファイル（main.c）の箱
//   3: ＋ 矢印とコンパイラ（clang）の箱
//   4: ＋ 矢印と実行ファイルの箱（名前は出さない）
//   5: ＋ 上の括弧「コンパイル」
//   6: ＋ 矢印（ラベル「実行」）と出力の箱（中身は出さない）
//   7: ＋ callout（Python や JavaScript との違い）
//   8: 「もしも」: ソースファイルに誤りがあるとき。ソースファイルの下に「× 誤りがある」、実行ファイルの箱を
//      赤の破線にして下に「× できない」、実行の矢印と出力を淡くする
//   9: 「もしも」を戻し、下の括弧「「実行」ボタン」を出す
//  10: callout を、「ビルド」と表示することに入れ替える
//
// 寄せ（Camera）: camera の値。シーンのあいだ動かさない。
//   内容の範囲は x 72〜1124（図の幅 1052。図は左寄せ）、y 64〜477。1.12 倍（幅で決まる）。左右の余白をそろえ、
//   下の空きを上にも分けた（上下とも 115 ほど）。
//
// 動きの指示:
//   状態 2〜6: 箱と矢印の線は 12 フレームで不透明度だけで現れる。矢印は根元から 18 フレームで描き、矢じりは
//     14 フレーム後から 6 フレーム。矢印と、その先の箱は、同時に出し始める。括弧は 12 フレームで現れる。
//   状態 7・10: callout が現れる（16 フレーム、下から 16px）。10 は、前の callout が 8 フレームで消えてから。
//   状態 8: 「もしも」の印は 12 フレームで現れ、9 で 12 フレームで消える。実行ファイルの箱の線の色と破線は、
//     切り替える（現れる印と同時）。
import {
  type CameraView,
} from "../../../../../src/video";
import { drawn, fade, inOut, pv, reveal, Stage, type Prog } from "../components/Stage";

export const states = 10;

export const camera: CameraView = { x: 26, y: -51, scale: 1.12 };

const BOX_W = 196;
const BOX_H = 96;
const GAP = 88;
const PAD = 2;
const W = PAD * 2 + BOX_W * 4 + GAP * 3;
const BOX_Y = 60;
const H = 236;
const MID_Y = BOX_Y + BOX_H / 2;

const boxX = (i: number) => PAD + i * (BOX_W + GAP);

// name は、ナレーションで名前を言う箱（main.c・clang）だけに付ける。実行ファイルと出力は、名前を出さない
// （実行ファイルの名前 main が、次のシーンの関数の main と同じものに見えないように）。
type Box = { name?: string; kind: string; cls: "accent" | "surface" | "primary" };
const BOXES: Box[] = [
  { name: "main.c", kind: "ソースファイル", cls: "accent" },
  { name: "clang", kind: "コンパイラ", cls: "surface" },
  { kind: "実行ファイル", cls: "primary" },
  { kind: "出力", cls: "accent" },
];

// × 印（14 角・線 3）。
function Cross({ x, y }: { x: number; y: number }) {
  return (
    <path
      className="stroke-ng"
      d={`M${x} ${y} l14 14 M${x + 14} ${y} l-14 14`}
      strokeWidth={3}
      fill="none"
    />
  );
}

// p（省ける）: 動きの進み具合。キー:
//   box0〜box3（箱）、line1〜line3・head1〜head3（矢印の線と矢じり）、runLabel（矢印のラベル「実行」）、
//   top（上の括弧）、bottom（下の括弧）、broken（「もしも」の印。0〜1）、callout1・callout2（現れる）、
//   callout1Out（callout1 が消える）。
export default function FlowView({
  state,
  p,
}: {
  state: number;
  p?: Prog;
}) {
  const brokenOn = state === 8 ? 1 : 0;
  const broken = pv(p, "broken", brokenOn);
  const dashed = broken > 0;
  // 実行の矢印と出力は、「もしも」のあいだ淡くする。
  const runDim = 1 - 0.7 * broken;
  return (
    <Stage>
      <h1>C は、コンパイルしてから実行する</h1>
      <figure className="diagram flow-figure">
        <svg
          viewBox={`0 0 ${W} ${H}`}
          width={W}
          height={H}
          role="img"
          aria-label="ソースファイル main.c をコンパイラ clang が読んで実行ファイルを作り（コンパイル）、実行ファイルを実行すると出力が出る。アプリの「実行」ボタンは、コンパイルと実行をまとめて行う"
        >
          {/* 上の括弧: ソースファイルから実行ファイルまで（コンパイル） */}
          <g style={fade(pv(p, "top", state >= 5 ? 1 : 0))}>
            <path
              className="stroke-primary"
              d={`M${boxX(0) + 8} 50 L ${boxX(0) + 8} 38 L ${boxX(2) + BOX_W - 8} 38 L ${boxX(2) + BOX_W - 8} 50`}
              strokeWidth={3}
              fill="none"
            />
            <text
              className="fill-primary"
              x={(boxX(0) + boxX(2) + BOX_W) / 2}
              y={16}
              textAnchor="middle"
              dominantBaseline="central"
            >
              コンパイル
            </text>
          </g>
          {BOXES.map((b, i) => {
            const on = state >= [2, 3, 4, 6][i] ? 1 : 0;
            const x = boxX(i);
            const arrowStart = x - GAP + 12;
            const arrowEnd = x - 12;
            const isExe = i === 2;
            const isRun = i === 3;
            const rectClass =
              isExe && dashed
                ? "fill-surface stroke-ng"
                : b.cls === "accent"
                  ? "fill-accent stroke-accent"
                  : b.cls === "primary"
                    ? "fill-primary"
                    : "fill-surface";
            const textClass =
              isExe && dashed
                ? "fill-muted"
                : b.cls === "primary"
                  ? "fill-on"
                  : b.cls === "accent"
                    ? "fill-accent"
                    : undefined;
            return (
              <g key={b.kind} style={isRun ? { opacity: runDim } : undefined}>
                {i > 0 && (
                  <g>
                    <path
                      d={`M${arrowStart} ${MID_Y} L ${arrowEnd} ${MID_Y}`}
                      strokeWidth={3}
                      {...drawn(pv(p, `line${i}`, on))}
                    />
                    <path
                      d={`M${arrowEnd - 10} ${MID_Y - 8} L ${arrowEnd} ${MID_Y} L ${arrowEnd - 10} ${MID_Y + 8}`}
                      strokeWidth={3}
                      fill="none"
                      style={fade(pv(p, `head${i}`, on))}
                    />
                    {isRun && (
                      <text
                        x={(arrowStart + arrowEnd) / 2}
                        y={MID_Y - 22}
                        textAnchor="middle"
                        dominantBaseline="central"
                        fontSize={18}
                        fontWeight={500}
                        style={fade(pv(p, "runLabel", on))}
                      >
                        実行
                      </text>
                    )}
                  </g>
                )}
                <g style={fade(pv(p, `box${i}`, on))}>
                  <rect
                    className={rectClass}
                    x={x}
                    y={BOX_Y}
                    width={BOX_W}
                    height={BOX_H}
                    rx={12}
                    strokeWidth={b.cls === "primary" && !(isExe && dashed) ? 0 : 2}
                    strokeDasharray={isExe && dashed ? "8 6" : undefined}
                  />
                  {b.name !== undefined && (
                    <text
                      className={textClass === undefined ? "code" : `code ${textClass}`}
                      x={x + BOX_W / 2}
                      y={BOX_Y + 34}
                      textAnchor="middle"
                      dominantBaseline="central"
                    >
                      {b.name}
                    </text>
                  )}
                  <text
                    className={textClass}
                    x={x + BOX_W / 2}
                    y={b.name === undefined ? MID_Y : BOX_Y + 68}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={18}
                    fontWeight={500}
                  >
                    {b.kind}
                  </text>
                </g>
              </g>
            );
          })}
          {/* 「もしも」の印: ソースファイルの下に「誤りがある」、実行ファイルの下に「できない」 */}
          <g style={fade(broken)}>
            <Cross x={boxX(0) + BOX_W / 2 - 62} y={BOX_Y + BOX_H + 21} />
            <text
              className="fill-ng"
              x={boxX(0) + BOX_W / 2 - 40}
              y={BOX_Y + BOX_H + 28}
              dominantBaseline="central"
            >
              誤りがある
            </text>
            <Cross x={boxX(2) + BOX_W / 2 - 52} y={BOX_Y + BOX_H + 21} />
            <text
              className="fill-ng"
              x={boxX(2) + BOX_W / 2 - 30}
              y={BOX_Y + BOX_H + 28}
              dominantBaseline="central"
            >
              できない
            </text>
          </g>
          {/* 下の括弧: 全体（「実行」ボタン） */}
          <g style={fade(pv(p, "bottom", state >= 9 ? 1 : 0))}>
            <path
              className="stroke-primary"
              d={`M${boxX(0) + 8} ${BOX_Y + BOX_H + 10} L ${boxX(0) + 8} ${BOX_Y + BOX_H + 22} L ${boxX(3) + BOX_W - 8} ${BOX_Y + BOX_H + 22} L ${boxX(3) + BOX_W - 8} ${BOX_Y + BOX_H + 10}`}
              strokeWidth={3}
              fill="none"
            />
            <text
              className="fill-primary"
              x={W / 2}
              y={BOX_Y + BOX_H + 48}
              textAnchor="middle"
              dominantBaseline="central"
            >
              「実行」ボタン
            </text>
          </g>
        </svg>
      </figure>
      <div style={{ position: "relative" }}>
        <div
          className="callout info"
          style={inOut(
            pv(p, "callout1", state >= 7 && state < 10 ? 1 : 0),
            pv(p, "callout1Out", 0),
          )}
        >
          Python や JavaScript では、書いたコードをそのまま動かすことが多いです。
        </div>
        <div
          className="callout info"
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            ...reveal(pv(p, "callout2", state >= 10 ? 1 : 0)),
          }}
        >
          アプリの画面では、コンパイルを「ビルド」と表示します。
        </div>
      </div>
    </Stage>
  );
}
