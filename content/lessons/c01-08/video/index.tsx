// c01-08 配列の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の動きを
// 足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
//
// 合図の秒は、音声を作るツールの言葉の位置（timing.json と --where）で調べた、言葉の始まりの秒より 0.1 秒ほど早く置く。
// 文の先頭にある言葉は、at(文の ID) の 0 秒にする。
import type { ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  easeInOut,
  easeOut,
  FRAMES,
  lerp,
  linear,
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
import CountView, {
  camera as countCamera,
  CODE_LINES as COUNT_CODE,
  codeKeep as countKeep,
} from "./parts/CountView";
import DeclareView, {
  camera as declareCamera,
  CODE_LINES as DECLARE_CODE,
  codeKeep as declareKeep,
} from "./parts/DeclareView";
import FuncView, {
  camera as funcCamera,
  CODE_LINES as FUNC_CODE,
  codeKeep as funcKeep,
} from "./parts/FuncView";
import InitView, {
  camera as initCamera,
  CODE_LINES as INIT_CODE,
  codeKeep as initKeep,
} from "./parts/InitView";
import RangeView, {
  camera as rangeCamera,
  CODE_LINES as RANGE_CODE,
  codeKeep as rangeKeep,
  OUTPUT_LINES as RANGE_OUTPUT,
  outputKeep as rangeOutputKeep,
} from "./parts/RangeView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";

// シーンの出入りのフェードと、寄せ（Camera）。最後のシーンは、終わりで消さない。
function Shot({
  camera,
  last = false,
  children,
}: {
  camera: CameraView;
  last?: boolean;
  children: ReactNode;
}) {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <AbsoluteFill
      style={{ opacity: sceneOpacity(frame, durationInFrames, { last }) }}
    >
      <Camera {...camera}>{children}</Camera>
    </AbsoluteFill>
  );
}

// 状態の番号。合図（フレーム）を状態 2 から順に並べ、現在のフレームが過ぎた数 + 1。
function stateAt(frame: number, cues: readonly number[]): number {
  return 1 + cues.filter((cue) => frame >= cue).length;
}

// 現れる（16 フレーム）の進み具合。
function enterP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.enter, easeOut);
}

// 消える（8 フレーム）の進み具合。
function exitP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.exit, easeOut);
}

// 入れ替えで、前のものが消えてから現れる（消える 8 フレームの後に 16 フレーム）。
function swapInP(frame: number, start: number): number {
  return enterP(frame, start + FRAMES.exit);
}

// 見出しの入れ替えで、次の見出しが現れる（前の見出しが消え始めてから 6 フレーム後）。
function headInP(frame: number, start: number): number {
  return enterP(frame, start + 6);
}

// 図の中の部品の現れ方（12 フレーム、不透明度だけ）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// マーカー・波線。start で描き、end（省ける）で進み具合を 0 に戻して消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 淡くする度合い。steps は、淡くする行が変わる位置（フレームの順）と、そこから通常の濃さで残す行（undefined は
// すべて通常の濃さ）。変わる位置から 8 フレームで、前の度合いから次の度合いへ移る。
function dimAt(
  frame: number,
  lines: readonly number[],
  steps: readonly (readonly [number, readonly number[] | undefined])[],
): Dim {
  const target = (i: number, n: number) => {
    const keep = steps[i]?.[1];
    return keep !== undefined && !keep.includes(n) ? 1 : 0;
  };
  const i = steps.filter(([start]) => frame >= start).length - 1;
  const t = i >= 0 ? progress(frame, steps[i][0], FRAMES.dim, easeOut) : 0;
  return Object.fromEntries(
    lines.map((n) => [n, lerp(target(i - 1, n), target(i, n), t)]),
  );
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  return (
    <Shot camera={titleCamera}>
      <TitleView
        state={1}
        p={{
          deco: progress(frame, 0, 26, easeOut),
          soft: progress(frame, 4, 26, easeOut),
          bar0: progress(frame, 18, 12, easeOut),
          bar1: progress(frame, 22, 12, easeOut),
          bar2: progress(frame, 26, 12, easeOut),
          title: progress(frame, 10, 20, easeOut),
          sub: progress(frame, 18, 20, easeOut),
          drift: frame / durationInFrames,
        }}
      />
    </Shot>
  );
}

// ---- 2. 配列の宣言と添字
function DeclareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d3"), // 状態 3: 4 行目
    at("d4", 1.79), // 状態 4: 先頭の要素
    at("d5"), // 状態 5: 見出し
    at("d6"), // 状態 6: 5 行目
    at("d7"), // 状態 7: 6 行目
    at("d8", 1.04), // 状態 8: 先頭の
    at("d9", 1.41), // 状態 9: 要素数が
  ];
  const [code, , fig, head, first, third, output, callout] = c;
  const int = at("d3", 1.77); // int
  const pages = at("d3", 3.39); // pages
  const count = at("d3", 5.06); // 要素数の 5
  const index = at("d5", 8.49); // 0 から
  const box2 = at("d7", 4.73); // pages[2]
  const ten = at("d7", 7.55); // 10 に
  const box4 = at("d9", 2.72); // 最後の
  return (
    <Shot camera={declareCamera}>
      <DeclareView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          DECLARE_CODE,
          [3, 5, 6, 7, 8, 9].map((s) => [c[s - 2], declareKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          mInt: markP(frame, int, fig),
          mPages: markP(frame, pages, fig),
          mCount: markP(frame, count, fig),
          fig: partP(frame, fig),
          v0: partP(frame, fig + 4),
          v1: partP(frame, fig + 9),
          v2: partP(frame, fig + 14),
          v3: partP(frame, fig + 19),
          v4: partP(frame, fig + 24),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          i0: partP(frame, index),
          i1: partP(frame, index + 5),
          i2: partP(frame, index + 10),
          i3: partP(frame, index + 15),
          i4: partP(frame, index + 20),
          mFirst: markP(frame, first, third),
          box0: partP(frame, first) * (1 - exitP(frame, box2)),
          mThird: markP(frame, third, output),
          box2: partP(frame, box2) * (1 - exitP(frame, output)),
          oldOut: exitP(frame, ten),
          newIn: swapInP(frame, ten),
          output: enterP(frame, output),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          box4: partP(frame, box4),
        }}
      />
    </Shot>
  );
}

// ---- 3. 配列の初期化
function InitScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("i1"), // 状態 2: これは（コード）
    at("i1", 2.07), // 状態 3: 先頭の 2 つ
    at("i2"), // 状態 4: 5 行目
    at("i3"), // 状態 5: 実行すると
    at("i4", 0.77), // 状態 6: = {0}
    at("i5", 2.8), // 状態 7: 要素の値は
    at("i6"), // 状態 8: 見出し
  ];
  const [code, fig, loop, output, calloutA, calloutB, head] = c;
  const elem = at("i2", 3.28); // 6 行目
  const zero = at("i3", 2.0); // 0 でした
  const python = at("i6", 3.57); // Python
  return (
    <Shot camera={initCamera}>
      <InitView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          INIT_CODE,
          [4, 5].map((s) => [c[s - 2], initKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          mInit: markP(frame, fig, loop),
          fig: partP(frame, fig),
          mElem: markP(frame, elem, output),
          output: enterP(frame, output),
          z2: partP(frame, zero),
          z3: partP(frame, zero + 6),
          z4: partP(frame, zero + 12),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          calloutBOut: exitP(frame, python),
          calloutC: swapInP(frame, python),
        }}
      />
    </Shot>
  );
}

// ---- 4. 要素数の計算
function CountScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n1"), // 状態 2: これは（コード）
    at("n2"), // 状態 3: 4 行目
    at("n3", 1.8), // 状態 4: 値が並んでいる
    at("n4", 0.31), // 状態 5: 5 行目
    at("n5"), // 状態 6: 配列に
    at("n6", 0.61), // 状態 7: 先頭の
    at("n7", 1.06), // 状態 8: 5 つの要素
  ];
  const [code, , fig, dim5, whole, first, output] = c;
  const bracket = at("n2", 3.38); // 角括弧
  const total = at("n5", 7.4); // 20 バイト
  const one = at("n6", 2.14); // 4 バイト
  const caption = at("n6", 3.39); // 要素数の 5
  return (
    <Shot camera={countCamera}>
      <CountView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          COUNT_CODE,
          [3, 5, 8].map((s) => [c[s - 2], countKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          mBracket: markP(frame, bracket, fig),
          fig: partP(frame, fig),
          headOut: exitP(frame, dim5),
          headIn: headInP(frame, dim5),
          mWhole: markP(frame, whole, first),
          total: partP(frame, total),
          mFirst: markP(frame, first, output),
          box0: partP(frame, first) * (1 - exitP(frame, output)),
          one: partP(frame, one),
          caption: partP(frame, caption),
          mCount: markP(frame, output),
          output: enterP(frame, output),
        }}
      />
    </Shot>
  );
}

// ---- 5. 関数に配列を渡す
function FuncScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは（コード）
    at("f2", 1.78), // 状態 3: 3 行目
    at("f3", 0.72), // 状態 4: count
    at("f4"), // 状態 5: 関数の中
    at("f5", 0.86), // 状態 6: 13 行目
    at("f6", 1.03), // 状態 7: 合計
    at("f7", 0.49), // 状態 8: int
    at("f8", 0.75), // 状態 9: 関数の中
  ];
  const [code, values, count, calloutA, call, output, head, calloutB] = c;
  const pages = at("f5", 3.08); // pages
  const five = at("f5", 5.14); // 要素数の 5
  const prim = at("f7", 4.75); // values
  return (
    <Shot camera={funcCamera}>
      <FuncView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          FUNC_CODE,
          [3, 6, 7].map((s) => [c[s - 2], funcKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          mValues: markP(frame, values, count),
          mCount: markP(frame, count, call),
          calloutA: enterP(frame, calloutA),
          calloutAOut: exitP(frame, call),
          mPages: markP(frame, pages, output),
          upper: partP(frame, pages),
          values: partP(frame, pages + 6),
          line: progress(frame, pages + 12, FRAMES.lineDraw, easeInOut),
          head: progress(frame, pages + 26, 6, linear),
          mFive: markP(frame, five, output),
          count: partP(frame, five),
          output: enterP(frame, output),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          prim: partP(frame, prim),
          outputOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 6. 範囲の外の添字
function RangeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1"), // 状態 2: これは（コード）
    at("r1", 5.65), // 状態 3: <=
    at("r2"), // 状態 4: i が 5
    at("r3", 2.64), // 状態 5: 実行すると
    at("r5"), // 状態 6: C は
    at("r6", 1.54), // 状態 7: メモリの検査
    at("r8"), // 状態 8: 添字が
  ];
  const [code, cond, fig, output, head, check, callout] = c;
  const wave = at("r2", 1.96); // 6 行目
  const outBox = at("r2", 3.56); // 点線の箱
  const outLabel = at("r2", 5.0); // 配列の外
  const unknown = at("r3", 5.23); // 入れた覚えのない
  const report = at("r6", 5.99); // 下のように
  return (
    <Shot camera={rangeCamera}>
      <RangeView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, RANGE_CODE, [
          [fig, rangeKeep(4)],
          [output, rangeKeep(5)],
          [report, rangeKeep(7)],
          [callout, rangeKeep(8)],
        ])}
        outputDim={dimAt(frame, RANGE_OUTPUT, [
          [unknown, rangeOutputKeep(5)],
          [head, rangeOutputKeep(6)],
        ])}
        p={{
          code: enterP(frame, code),
          mCond: markP(frame, cond),
          fig: partP(frame, fig),
          wave: markP(frame, wave),
          outBox: partP(frame, outBox),
          outLabel: partP(frame, outLabel),
          output: enterP(frame, output),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          outputOut: exitP(frame, check),
          report: enterP(frame, report),
          figOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 7. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("s2"), at("s3"), at("s4"), at("s5"), at("s6")];
  const item = (start: number) => progress(frame, start, 18, easeOut);
  return (
    <Shot camera={summaryCamera} last>
      <SummaryView
        state={stateAt(frame, c)}
        p={{
          i1: item(c[0]),
          i2: item(c[1]),
          i3: item(c[2]),
          i4: item(c[3]),
          i5: item(c[4]),
        }}
      />
    </Shot>
  );
}

export default {
  title: TitleScene,
  declare: DeclareScene,
  init: InitScene,
  count: CountScene,
  func: FuncScene,
  range: RangeScene,
  summary: SummaryScene,
};
