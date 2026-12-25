// c02-05 ヒープと malloc・free の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
import AllocView, {
  camera as allocCamera,
  CODE_LINES as ALLOC_CODE,
  codeKeep as allocKeep,
} from "./parts/AllocView";
import ContentsView, {
  callocKeep,
  camera as contentsCamera,
  CODE_LINES as CONTENTS_CODE,
  mallocKeep,
} from "./parts/ContentsView";
import FunctionView, {
  camera as functionCamera,
  FUNCTION_LINES,
  functionKeep,
  MAIN_LINES,
  mainKeep,
} from "./parts/FunctionView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import UseView, {
  camera as useViewCamera,
  CODE_LINES as USE_CODE,
  codeKeep as useKeep,
} from "./parts/UseView";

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

// 図の中の部品の現れ方（12 フレーム）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// スタックフレームの箱が消える・破線になる（14 フレーム）。
function goneP(frame: number, start: number): number {
  return progress(frame, start, 14, easeOut);
}

// マーカー。start で描き、end（省ける）で進み具合を 0 に戻して消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 矢印の線（18 フレーム）と、矢じり（線を描き始めて 14 フレーム後から 6 フレーム）。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function arrowHeadP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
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
  const { at } = useCues();
  const subtitle = at("t1", 1.1); // 必要な大きさが
  return (
    <Shot camera={titleCamera}>
      <TitleView
        state={stateAt(frame, [subtitle])}
        p={{
          deco: progress(frame, 0, 26, easeOut),
          soft: progress(frame, 4, 26, easeOut),
          bar0: progress(frame, 18, 12, easeOut),
          bar1: progress(frame, 22, 12, easeOut),
          bar2: progress(frame, 26, 12, easeOut),
          title: progress(frame, 10, 20, easeOut),
          drift: frame / durationInFrames,
          subtitle: enterP(frame, subtitle),
        }}
      />
    </Shot>
  );
}

// 8〜10 行目の入力にかけるフレーム数（行の間を開けてから、続けて 1 行ずつ）。
const TYPE_8 = 16;
const TYPE_9 = 12;
const TYPE_10 = 6;

// ---- 2. malloc で確保する
function AllocScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 8〜10 行目の差し込みは、「8 行目」と言うときに 8 行目が読めるように、少し早く始める。
  const insert = at("m9", 1.15);
  const c = [
    at("m2"), // 状態 2: これは（コード）
    at("m2", 1.87), // 状態 3: 日数を読み
    at("m3"), // 状態 4: 7 行目
    at("m4", 0.76), // 状態 5: 2 行目
    at("m5"), // 状態 6: 渡すのは
    at("m6", 1.69), // 状態 7: main の変数があるスタック
    at("m6", 4.14), // 状態 8: ヒープという場所
    at("m7", 5.14), // 状態 9: ポインタの plan
    at("m8"), // 状態 10: ただし
    insert, // 状態 11: 8 行目
    at("m9", 6.49), // 状態 12: 9 行目
  ];
  const [code, days, line7, line2, size, stack, heap, plan, check, , ret] = c;
  const three = at("m5", 6.08); // 日数が 3 なら
  const open = progress(frame, insert, FRAMES.open, easeOut);
  const start8 = insert + FRAMES.open;
  const start9 = start8 + TYPE_8;
  const start10 = start9 + TYPE_9;
  const markNull = start9;
  return (
    <Shot camera={allocCamera}>
      <AllocView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ALLOC_CODE, [
          [days, allocKeep(3)],
          [line7, allocKeep(4)],
          [line2, allocKeep(5)],
          [size, allocKeep(6)],
          [insert, allocKeep(11)],
        ])}
        p={{
          code: enterP(frame, code),
          mDays: markP(frame, days, line7),
          main: partP(frame, days),
          headOut2: exitP(frame, line7),
          headIn2: headInP(frame, line7),
          mMalloc: markP(frame, line7, line2),
          mStdlib: markP(frame, line2, size),
          mSize: markP(frame, size, insert),
          three: partP(frame, three),
          stack: partP(frame, stack),
          heap: partP(frame, heap),
          plan: partP(frame, plan),
          line: lineP(frame, plan + 6),
          head: arrowHeadP(frame, plan + 6),
          headOut3: exitP(frame, check),
          headIn3: headInP(frame, check),
          open,
          typed8: progress(frame, start8, TYPE_8),
          typed9: progress(frame, start9, TYPE_9),
          typed10: progress(frame, start10, TYPE_10),
          mNull: markP(frame, markNull, ret),
          mReturn: markP(frame, ret),
          callout: enterP(frame, ret),
        }}
      />
    </Shot>
  );
}

// 3 つの要素の値を、左から順に出すときにずらすフレーム数（関数のシーン）。
const FILL_EVERY = 8;

// ---- 3. 使って解放する
function UseScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("u1"), // 状態 2: これは（コード）
    at("u2", 2.16), // 状態 3: 12 行目
    at("u3", 0.81), // 状態 4: 1 日目が 5 回
    at("u3", 6.71), // 状態 5: 実行すると
    at("u4"), // 状態 6: 使い終わったら
    at("u4", 7.26), // 状態 7: 解放と呼びます
    at("u6", 2.17), // 状態 8: メモリリーク
  ];
  const [code, line12, first, run, done, freed, leak] = c;
  const second = at("u3", 2.16); // 2 日目が
  const third = at("u3", 3.61); // 5 回ずつ
  return (
    <Shot camera={useViewCamera}>
      <UseView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, USE_CODE, [
          [line12, useKeep(3)],
          [run, useKeep(5)],
          [done, useKeep(6)],
        ])}
        p={{
          code: enterP(frame, code),
          mIndex: markP(frame, line12, run),
          v0: partP(frame, first),
          v1: partP(frame, second),
          v2: partP(frame, third),
          mLast: markP(frame, run, done),
          output: enterP(frame, run),
          outputOut: exitP(frame, done),
          headOut2: exitP(frame, done),
          headIn2: headInP(frame, done),
          mFree: markP(frame, done),
          freed: goneP(frame, freed),
          callout: enterP(frame, leak),
        }}
      />
    </Shot>
  );
}

// ---- 4. 関数から返す
function FunctionScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1"), // 状態 2: これは（コード）
    at("k2", 1.52), // 状態 3: スタックフレーム
    at("k2", 4.41), // 状態 4: ヒープ
    at("k3"), // 状態 5: 9 行目
    at("k3", 2.37), // 状態 6: 12 行目
    at("k4"), // 状態 7: 戻ると
    at("k5"), // 状態 8: 次は
    at("k5", 3.15), // 状態 9: 16 行目で
    at("k5", 5.38), // 状態 10: goals に入れる
    at("k6"), // 状態 11: 20 行目
    at("k8"), // 状態 12: 使い終わったら
    at("k8", 5.76), // 状態 13: make_plan の中で
  ];
  const [code, frames, heap, line9, line12, back, swap, call, goals, read, done, inside] = c;
  const values = at("k3", 0.8); // for で回数を入れ
  const remain = at("k4", 5.08); // ヒープの領域は
  const output = at("k6", 4.93); // 出力されます
  return (
    <Shot camera={functionCamera}>
      <FunctionView
        state={stateAt(frame, c)}
        functionDim={dimAt(frame, FUNCTION_LINES, [
          [frames, functionKeep(3)],
          [line9, functionKeep(5)],
          [line12, functionKeep(6)],
        ])}
        mainDim={dimAt(frame, MAIN_LINES, [
          [call, mainKeep(9)],
          [read, mainKeep(11)],
          [done, mainKeep(12)],
        ])}
        p={{
          code: enterP(frame, code),
          codeOut: exitP(frame, swap),
          codeMain: swapInP(frame, swap),
          mMalloc: markP(frame, frames, line9),
          stack: partP(frame, frames),
          heap: partP(frame, heap),
          line: lineP(frame, heap + 6),
          head: arrowHeadP(frame, heap + 6),
          v0: partP(frame, values),
          v1: partP(frame, values + FILL_EVERY),
          v2: partP(frame, values + FILL_EVERY * 2),
          mReturn: markP(frame, line12),
          headOut2: exitP(frame, back),
          headIn2: headInP(frame, back),
          gone: goneP(frame, back),
          outline: partP(frame, remain),
          outlineOut: exitP(frame, swap),
          mCall: markP(frame, call, read),
          goals: partP(frame, goals),
          gLine: lineP(frame, goals + 6),
          gHead: arrowHeadP(frame, goals + 6),
          mRead: markP(frame, read, done),
          third: partP(frame, read + FRAMES.draw),
          output: enterP(frame, output),
          outputOut: exitP(frame, done),
          headOut3: exitP(frame, done),
          headIn3: headInP(frame, done),
          mFree: markP(frame, done),
          freed: goneP(frame, done + FRAMES.draw),
          callout: enterP(frame, inside),
        }}
      />
    </Shot>
  );
}

// ---- 5. 確保した直後の中身
function ContentsScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c1", 2.69), // 状態 3: malloc で確保し
    at("c1", 5.21), // 状態 4: 出力してしまう
    at("c2", 2.68), // 状態 5: 0 と 0
    at("c3", 3.52), // 状態 6: 大きな負の値
    at("c4", 4.24), // 状態 7: 決まっていない
    at("c6"), // 状態 8: 全部を 0 から
    at("c6", 2.07), // 状態 9: 5 行目
    at("c7", 0.92), // 状態 10: 要素数
    at("c7", 6.86), // 状態 11: 全部 0
    at("c8", 0.66), // 状態 12: 実行
    at("c8", 1.35), // 状態 13: 提出
  ];
  const [code, alloc, print, run, submit, undecided, swap, calloc, args, zero, run2, submit2] = c;
  return (
    <Shot camera={contentsCamera}>
      <ContentsView
        state={stateAt(frame, c)}
        mallocDim={dimAt(frame, CONTENTS_CODE, [
          [alloc, mallocKeep(3)],
          [print, mallocKeep(4)],
          [undecided, mallocKeep(7)],
        ])}
        callocDim={dimAt(frame, CONTENTS_CODE, [
          [calloc, callocKeep(9)],
          [run2, callocKeep(12)],
        ])}
        p={{
          code: enterP(frame, code),
          codeOut: exitP(frame, swap),
          codeCalloc: swapInP(frame, swap),
          mMalloc: markP(frame, alloc, print),
          diagram: partP(frame, alloc),
          mDone0: markP(frame, print, undecided),
          mDone1: markP(frame, print, undecided),
          diagramOut: exitP(frame, run),
          run: swapInP(frame, run),
          submit: enterP(frame, submit),
          runOut: exitP(frame, undecided),
          submitOut: exitP(frame, undecided),
          back: swapInP(frame, undecided),
          question: partP(frame, undecided),
          mAgain: markP(frame, undecided),
          headOut2: exitP(frame, swap),
          headIn2: headInP(frame, swap),
          mCalloc: markP(frame, calloc, args),
          mArgs: markP(frame, args, run2),
          zeroOut: exitP(frame, zero),
          zero: partP(frame, zero + FRAMES.exit),
          diagramOut2: exitP(frame, run2),
          run2: swapInP(frame, run2),
          submit2: enterP(frame, submit2),
        }}
      />
    </Shot>
  );
}

// ---- 6. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("s2"), at("s3"), at("s4"), at("s5"), at("s6")];
  return (
    <Shot camera={summaryCamera} last>
      <SummaryView
        state={stateAt(frame, c)}
        p={{
          i1: enterP(frame, c[0]),
          i2: enterP(frame, c[1]),
          i3: enterP(frame, c[2]),
          i4: enterP(frame, c[3]),
          i5: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

export default {
  title: TitleScene,
  alloc: AllocScene,
  use: UseScene,
  function: FunctionScene,
  contents: ContentsScene,
  summary: SummaryScene,
};
