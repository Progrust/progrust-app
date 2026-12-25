// c03-01 未定義動作の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
// 動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
//
// 合図の秒は、音声を作るツールの言葉の位置（timing.json と --where）で調べた、言葉の始まりの秒より 0.1 秒ほど早く置く。
// 文の先頭にある言葉は、at(文の ID) の 0 秒にする。
import type { ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  easeOut,
  FRAMES,
  lerp,
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
import CheckView, { camera as checkCamera } from "./parts/CheckView";
import DivideView, {
  camera as divideCamera,
  CODE_LINES as DIVIDE_CODE,
  codeKeep as divideKeep,
} from "./parts/DivideView";
import HeapView, {
  camera as heapCamera,
  CODE_LINES as HEAP_CODE,
  codeKeep as heapKeep,
} from "./parts/HeapView";
import PastView, { camera as pastCamera } from "./parts/PastView";
import SilentView, {
  camera as silentCamera,
  MAIN_LINES as SILENT_MAIN,
  mainKeep as silentKeep,
} from "./parts/SilentView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import WarnView, {
  camera as warnCamera,
  CODE_LINES as WARN_CODE,
  codeKeep as warnKeep,
} from "./parts/WarnView";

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

// 図や表の中の部品の現れ方（12 フレーム）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// マーカーと波線。start で描き、end（省ける）で消す。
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
  const { at } = useCues();
  const subtitle = at("t2"); // 正しく動いた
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

// ---- 2. 0 で割る
function DivideScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは
    at("d2", 2.37), // 状態 3: 7 行目
    at("d3", 2.19), // 状態 4: 0 と出力
    at("d6", 0.64), // 状態 5: C の規格
    at("d7", 3.17), // 状態 6: 未定義動作
    at("d8", 2.39), // 状態 7: 実行のたび
    at("d9", 2.73), // 状態 8: 下のように
    at("d10"), // 状態 9: 7 行目
  ];
  const [code, line, run, rule, name, vary, report, wave] = c;
  return (
    <Shot camera={divideCamera}>
      <DivideView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, DIVIDE_CODE, [
          [line, divideKeep(3)],
          [rule, divideKeep(5)],
          [wave, divideKeep(9)],
        ])}
        p={{
          code: enterP(frame, code),
          mDivide: markP(frame, line),
          run: enterP(frame, run),
          headOut2: exitP(frame, rule),
          headIn2: headInP(frame, rule),
          a: enterP(frame, name),
          aOut: exitP(frame, vary),
          b: swapInP(frame, vary),
          headOut3: exitP(frame, report),
          headIn3: headInP(frame, report),
          runOut: exitP(frame, report),
          bOut: exitP(frame, report),
          submit: swapInP(frame, report),
          wave: markP(frame, wave),
        }}
      />
    </Shot>
  );
}

// ---- 3. これまでの未定義動作
function PastScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const first = at("p1"); // 0 での除算
  const c = [
    at("p2", 1.19), // 状態 2: 符号付き整数
    at("p2", 7.17), // 状態 3: NULL
    at("p3", 1.09), // 状態 4: 戻った関数
    at("p4", 1.49), // 状態 5: どの結果も
    at("p5", 3.89), // 状態 6: 動いたから
  ];
  const [overflow, nul, local, any, callout] = c;
  return (
    <Shot camera={pastCamera}>
      <PastView
        state={stateAt(frame, c)}
        p={{
          r1: enterP(frame, first),
          r2: enterP(frame, overflow),
          r3: enterP(frame, nul),
          r4: enterP(frame, local),
          headOut2: exitP(frame, any),
          headIn2: headInP(frame, any),
          bold: progress(frame, any, FRAMES.exit, easeOut),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 4. 警告が出る初期化忘れ
function WarnScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w2"), // 状態 2: これは
    at("w2", 5.96), // 状態 3: 12 歳以上
    at("w3"), // 状態 4: 6 歳未満
    at("w4", 1.89), // 状態 5: 下のような
    at("w5"), // 状態 6: 9 行目
    at("w5", 3.57), // 状態 7: 使う
  ];
  const [code, adult, under, warning, line, wave] = c;
  const fareMark = at("w2", 2.79); // fare
  const child = at("w2", 8.08); // 6 歳以上
  return (
    <Shot camera={warnCamera}>
      <WarnView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, WARN_CODE, [[line, warnKeep(6)]])}
        p={{
          code: enterP(frame, code),
          mFare: markP(frame, fareMark, line),
          head: enterP(frame, adult),
          r1: enterP(frame, adult),
          r2: enterP(frame, child),
          r3: enterP(frame, under),
          headOut2: exitP(frame, warning),
          headIn2: headInP(frame, warning),
          warning: enterP(frame, warning),
          mAge: markP(frame, line),
          wave: markP(frame, wave),
        }}
      />
    </Shot>
  );
}

// ---- 5. 警告が出ない初期化忘れ
function SilentScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1", 5.0), // 状態 2: 6 歳未満
    at("f2"), // 状態 3: 呼び出し元
    at("f3", 0.66), // 状態 4: 警告は
    at("f4", 3.26), // 状態 5: 1
    at("f4", 5.3), // 状態 6: 0 が出力
    at("f6", 0.92), // 状態 7: たまたま
    at("f7", 3.31), // 状態 8: 報告しない
    at("f8", 0.65), // 状態 9: 14 行目
  ];
  const [ages, main, silent, run, submit, stays, ng, decl] = c;
  const code = at("f1"); // 今度は
  const address = at("f2", 2.9); // アドレス
  // fare-main が戻ってから、ほかの行を淡くして、マーカーを引く。
  const returned = decl + FRAMES.exit + 8;
  return (
    <Shot camera={silentCamera}>
      <SilentView
        state={stateAt(frame, c)}
        mainDim={dimAt(frame, SILENT_MAIN, [[returned, silentKeep(9)]])}
        p={{
          code: enterP(frame, code),
          mAge12: markP(frame, ages, main),
          mAge6: markP(frame, ages + 6, main),
          main: enterP(frame, main),
          mAddress: markP(frame, address, decl),
          a: enterP(frame, silent),
          aOut: exitP(frame, run),
          mainOut: exitP(frame, run),
          run: swapInP(frame, run),
          submit: enterP(frame, submit),
          headOut2: exitP(frame, stays),
          headIn2: headInP(frame, stays),
          runOut: exitP(frame, ng),
          b: swapInP(frame, ng),
          headOut3: exitP(frame, decl),
          headIn3: headInP(frame, decl),
          submitOut: exitP(frame, decl),
          bOut: exitP(frame, decl),
          back: swapInP(frame, decl),
          mDecl: markP(frame, returned),
        }}
      />
    </Shot>
  );
}

// ---- 6. ヒープの値の入れ忘れ
function HeapScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("h1", 2.79), // 状態 2: これは
    at("h2", 3.75), // 状態 3: 9 行目
    at("h3", 1.47), // 状態 4: 何も入れない
    at("h4", 4.46), // 状態 5: 39
    at("h5", 3.18), // 状態 6: 空席が 0
    at("h7", 1.17), // 状態 7: 確保した領域
    at("h7", 2.52), // 状態 8: 0 ではない値
    at("h8", 1.29), // 状態 9: 報告は
    at("h9"), // 状態 10: malloc
  ];
  const [code, one, wrong, run, submit, back, filled, report, fix] = c;
  const alloc = at("h1", 6.07); // 確保し
  const line12 = at("h3", 2.8); // 12 行目
  return (
    <Shot camera={heapCamera}>
      <HeapView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, HEAP_CODE, [
          [one, heapKeep(3)],
          [line12, heapKeep(4)],
          [run, heapKeep(5)],
          [fix, heapKeep(10)],
        ])}
        p={{
          code: enterP(frame, code),
          mAlloc: markP(frame, alloc, one),
          diagram: enterP(frame, alloc),
          mOne: markP(frame, one, line12),
          oneOut: exitP(frame, one),
          one: partP(frame, one + FRAMES.exit),
          wrong: partP(frame, wrong),
          mZero: markP(frame, line12, run),
          headOut2: exitP(frame, run),
          headIn2: headInP(frame, run),
          diagramOut: exitP(frame, run),
          run: swapInP(frame, run),
          headOut3: exitP(frame, submit),
          headIn3: headInP(frame, submit),
          submit: enterP(frame, submit),
          runOut: exitP(frame, back),
          submitOut: exitP(frame, back),
          back: swapInP(frame, back),
          filledOut: exitP(frame, filled),
          filled: partP(frame, filled + FRAMES.exit),
          headOut4: exitP(frame, report),
          headIn4: headInP(frame, report),
          callout: enterP(frame, fix),
          mAgain: markP(frame, fix),
        }}
      />
    </Shot>
  );
}

// ---- 7. 警告と検査が見つけるもの
function CheckScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c2", 3.69), // 状態 2: 単純な場合
    at("c3", 2.65), // 状態 3: 報告します（1 つ目）
    at("c3", 6.25), // 状態 4: 範囲外アクセス
    at("c4", 4.11), // 状態 5: 報告しません
    at("c5", 1.95), // 状態 6: 実際に実行した
    at("c6", 1.29), // 状態 7: いろいろな入力
  ];
  const [simple, found, bounds, missed, only, callout] = c;
  return (
    <Shot camera={checkCamera}>
      <CheckView
        state={stateAt(frame, c)}
        p={{
          a1: partP(frame, at("c1")), // 変数の初期化忘れ
          a2: partP(frame, at("c1", 1.55)), // ヒープ
          a3: partP(frame, at("c1", 3.22)), // 0 での除算
          b1: partP(frame, simple),
          b2: partP(frame, simple + 6),
          b3: partP(frame, simple + 12),
          c3: partP(frame, found),
          a4: partP(frame, bounds),
          b4: partP(frame, bounds + 4),
          c4: partP(frame, bounds + 8),
          c1: partP(frame, missed),
          c2: partP(frame, missed + 6),
          headOut2: exitP(frame, only),
          headIn2: headInP(frame, only),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 8. まとめ（最後のシーン。終わりで消さない）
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
  divide: DivideScene,
  past: PastScene,
  warn: WarnScene,
  silent: SilentScene,
  heap: HeapScene,
  check: CheckScene,
  summary: SummaryScene,
};
