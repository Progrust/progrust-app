// c01-06 条件分岐と繰り返しの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
// 状態の間の動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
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
import AssignView, {
  camera as assignCamera,
  CODE_LINES as ASSIGN_CODE,
  codeKeep as assignCodeKeep,
  OUT_LINES as ASSIGN_OUT,
  outKeep as assignOutKeep,
} from "./parts/AssignView";
import BranchView, {
  camera as branchCamera,
  CODE_LINES as BRANCH_CODE,
  codeKeep as branchKeep,
} from "./parts/BranchView";
import DoWhileView, {
  camera as doWhileCamera,
  CODE_LINES as DOWHILE_CODE,
  codeKeep as doWhileKeep,
} from "./parts/DoWhileView";
import ForView, {
  camera as forCamera,
  CODE_LINES as FOR_CODE,
  codeKeep as forKeep,
} from "./parts/ForView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import SwitchView, { camera as switchCamera } from "./parts/SwitchView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import TruthView, { camera as truthCamera } from "./parts/TruthView";
import WhileView, {
  camera as whileCamera,
  CODE_LINES as WHILE_CODE,
  codeKeep as whileKeep,
} from "./parts/WhileView";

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

// 図の中の部品の現れ方（12 フレーム、不透明度だけ）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// マーカー・波線を描く（12 フレーム）。
function drawP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.draw, easeOut);
}

// 図の矢印の線（18 フレーム）と矢じり（線を描き始めて 14 フレーム後から 6 フレーム）。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function headP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, linear);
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

// 出力を上から 2 フレームに 1 行ずつ出す（start から）。上から何行目まで出したか。
function shownLines(frame: number, start: number, count: number): number {
  return Math.max(0, Math.min(count, Math.floor((frame - start) / 2) + 1));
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

// ---- 2. if と else
function BranchScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("b1"), // 状態 2: これは（コード）
    at("b2"), // 状態 3: 5 行目
    at("b3"), // 状態 4: ==
    at("b4"), // 状態 5: 3 と入力
    at("b4", 2.78), // 状態 6: 6 行目
    at("b5"), // 状態 7: abc
    at("b5", 3.97), // 状態 8: 8 行目
    at("b6", 4.6), // 状態 9: else if
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={branchCamera}>
      <BranchView
        state={state}
        codeDim={dimAt(
          frame,
          BRANCH_CODE,
          [3, 4, 6, 7, 8, 9].map((s) => [c[s - 2], branchKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, c[2]),
          inNumber: enterP(frame, c[3]),
          outNumber: enterP(frame, c[4]),
          inNumberOut: exitP(frame, c[5]),
          outNumberOut: exitP(frame, c[5]),
          inAbc: swapInP(frame, c[5]),
          outAbc: enterP(frame, c[6]),
          outAbcOut: exitP(frame, c[7]),
          callout: swapInP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 3. 真と偽、bool
function TruthScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("z1"), // 状態 2: これは（コード）
    at("z2", 0.65), // 状態 3: &&
    at("z3", 1.0), // 状態 4: stock
    at("z4", 3.96), // 状態 5: 0 なら偽
    at("z5"), // 状態 6: 3 は真
    at("z5", 6.57), // 状態 7: 残りの個数
    at("z6", 0.7), // 状態 8: bool
    at("z7", 0.82), // 状態 9: 1 行目
    at("z8"), // 状態 10: bool は整数
  ];
  const andCallout = at("z2", 1.61); // かつ
  const negative = at("z5", 0.97); // 負の値
  const state = stateAt(frame, c);
  // いまの状態で引くマーカーの描き始め（stock は、状態 5〜7 でも引いたまま）。
  const markStart = state >= 8 ? c[state - 2] : c[Math.min(state, 4) - 2];
  return (
    <Shot camera={truthCamera}>
      <TruthView
        state={state}
        p={{
          code: enterP(frame, c[0]),
          mark: state >= 3 ? drawP(frame, markStart) : 0,
          calloutA: enterP(frame, andCallout),
          calloutAOut: exitP(frame, c[3]),
          table: swapInP(frame, c[3]),
          r1: swapInP(frame, c[3]),
          r2: enterP(frame, c[4]),
          r3: enterP(frame, negative),
          output: enterP(frame, c[5]),
          headOut: exitP(frame, c[6]),
          headIn: swapInP(frame, c[6]),
          outputOut: exitP(frame, c[8]),
          calloutB: swapInP(frame, c[8]),
        }}
      />
    </Shot>
  );
}

// ---- 4. = と == の取り違え
function AssignScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("q1"), // 状態 2: これは（コード）
    at("q2", 2.32), // 状態 3: 残り 0 個
    at("q3", 4.14), // 状態 4: 代入の =
    at("q4", 6.78), // 状態 5: else
    at("q5", 1.89), // 状態 6: 下のような
    at("q6", 0.52), // 状態 7: 1 行目
    at("q7", 1.02), // 状態 8: 実行は
  ];
  return (
    <Shot camera={assignCamera}>
      <AssignView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          ASSIGN_CODE,
          [5, 6].map((s) => [c[s - 2], assignCodeKeep(s)] as const),
        )}
        outDim={dimAt(
          frame,
          ASSIGN_OUT,
          [7, 8].map((s) => [c[s - 2], assignOutKeep(s)] as const),
        )}
        outShown={shownLines(frame, c[4], ASSIGN_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          output: enterP(frame, c[1]),
          wave: drawP(frame, c[2]),
          build: progress(frame, c[4], 6, easeOut),
          outputOut: exitP(frame, c[6]),
          callout: swapInP(frame, c[6]),
        }}
      />
    </Shot>
  );
}

// ---- 5. while で繰り返す
function WhileScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w1"), // 状態 2: これは（コード）
    at("w2", 0.7), // 状態 3: while
    at("w3"), // 状態 4: 条件を
    at("w3", 6.8), // 状態 5: 7 行目
    at("w4"), // 状態 6: 2、1、3
    at("w4", 4.94), // 状態 7: 合計の
    at("w5", 0.68), // 状態 8: == 1
    at("w6", 4.21), // 状態 9: 0 ではない
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={whileCamera}>
      <WhileView
        state={state}
        codeDim={dimAt(
          frame,
          WHILE_CODE,
          [4, 5, 6].map((s) => [c[s - 2], whileKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, c[0]),
          // いまの状態のマーカーを描く（状態 8 で引いたものは、そのまま残す）。
          mark: state >= 8 ? drawP(frame, c[6]) : drawP(frame, c[1]),
          input: enterP(frame, c[4]),
          output: enterP(frame, c[5]),
          outputOut: exitP(frame, c[7]),
          callout: swapInP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 6. do while と while の違い
function DoWhileScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d2", 1.0), // 状態 3: 右の図
    at("d3"), // 状態 4: 7 行目
    at("d4", 0.69), // 状態 5: !=
    at("d4", 6.68), // 状態 6: もう一度
    at("d5", 4.48), // 状態 7: 1 桁
    at("d6", 0.3), // 状態 8: 下の段
  ];
  const [, upper, , mark, back, output, lower] = c;
  return (
    <Shot camera={doWhileCamera}>
      <DoWhileView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          DOWHILE_CODE,
          [4, 5].map((s) => [c[s - 2], doWhileKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, c[0]),
          upper: partP(frame, upper),
          upperLine: lineP(frame, upper + 6),
          upperHead: headP(frame, upper + 6),
          mark: drawP(frame, mark),
          backLine: lineP(frame, back),
          backHead: headP(frame, back),
          backLabel: partP(frame, back + 6),
          output: enterP(frame, output),
          // 下の段は、名前、箱、行きの矢印と「真なら」、戻りの矢印の順に、6 フレームずつずらして出す。
          lowerName: partP(frame, lower),
          lowerBoxes: partP(frame, lower + 6),
          lowerLine: lineP(frame, lower + 12),
          lowerHead: headP(frame, lower + 12),
          lowerLabel: partP(frame, lower + 18),
          lowerBackLine: lineP(frame, lower + 24),
          lowerBackHead: headP(frame, lower + 24),
        }}
      />
    </Shot>
  );
}

// ---- 7. for と break・continue
function ForScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは（コード）
    at("f2"), // 状態 3: 4 行目
    at("f3"), // 状態 4: 最初に
    at("f3", 3.44), // 状態 5: 3 以下
    at("f4", 0.49), // 状態 6: i++
    at("f5"), // 状態 7: 実行すると
    at("f6"), // 状態 8: 次は
    at("f7", 1.8), // 状態 9: continue
    at("f8", 1.74), // 状態 10: break
    at("f9", 0.76), // 状態 11: 出力される
    at("f10", 1.43), // 状態 12: while
  ];
  const lines = at("f5", 2.7); // 3 行
  const state = stateAt(frame, c);
  return (
    <Shot camera={forCamera}>
      <ForView
        state={state}
        codeDim={dimAt(
          frame,
          FOR_CODE,
          [3, 7].map((s) => [c[s - 2], forKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, c[0]),
          // いまの状態のマーカーを描く。
          mark: state >= 4 ? drawP(frame, c[state - 2]) : 0,
          output: enterP(frame, lines),
          headOut: exitP(frame, c[6]),
          headIn: swapInP(frame, c[6]),
          codeOut: exitP(frame, c[6]),
          jumpCode: swapInP(frame, c[6]),
          outputOut: exitP(frame, c[6]),
          jumpOutput: enterP(frame, c[9]),
          callout: enterP(frame, c[10]),
        }}
      />
    </Shot>
  );
}

// ---- 8. switch と break
function SwitchScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c2", 0.65), // 状態 3: switch
    at("c3", 2.05), // 状態 4: case 1
    at("c3", 3.4), // 状態 5: S サイズ
    at("c4", 2.86), // 状態 6: default
    at("c5"), // 状態 7: 次は
    at("c6", 4.41), // 状態 8: 8 行目
    at("c7", 2.42), // 状態 9: 警告
    at("c8", 4.07), // 状態 10: switch だけ
  ];
  const breakMark = at("c3b", 1.33); // break
  const fallOutput = at("c5", 6.57); // M サイズ
  const state = stateAt(frame, c);
  const atBreak = frame >= breakMark;
  // いまのマーカーの描き始め。状態 5 の case 1 は、状態 4 で描いたまま。
  let markStart = state >= 3 ? c[state - 2] : undefined;
  if (state === 5) markStart = atBreak ? breakMark : c[2];
  return (
    <Shot camera={switchCamera}>
      <SwitchView
        state={state}
        atBreak={atBreak}
        p={{
          code: enterP(frame, c[0]),
          mark: markStart === undefined ? 0 : drawP(frame, markStart),
          output: enterP(frame, c[3]),
          headOut: exitP(frame, c[5]),
          headIn: swapInP(frame, c[5]),
          codeOut: exitP(frame, c[5]),
          fallCode: swapInP(frame, c[5]),
          outputOut: exitP(frame, c[5]),
          fallOutput: enterP(frame, fallOutput),
          calloutA: enterP(frame, c[7]),
          calloutAOut: exitP(frame, c[8]),
          calloutB: swapInP(frame, c[8]),
        }}
      />
    </Shot>
  );
}

// ---- 9. まとめ（最後のシーン。終わりで消さない）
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
  branch: BranchScene,
  truth: TruthScene,
  assign: AssignScene,
  while: WhileScene,
  dowhile: DoWhileScene,
  for: ForScene,
  switch: SwitchScene,
  summary: SummaryScene,
};
