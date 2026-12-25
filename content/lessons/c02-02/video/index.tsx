// c02-02 ポインタと関数の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の
// 間の動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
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
import ConstView, {
  camera as constCamera,
  CODE_LINES as CONST_CODE,
  codeKeep as constKeep,
} from "./parts/ConstView";
import CopyView, {
  camera as copyCamera,
  CODE_LINES as COPY_CODE,
  codeKeep as copyKeep,
} from "./parts/CopyView";
import ScanfView, {
  camera as scanfCamera,
  CODE_LINES as SCANF_CODE,
  codeKeep as scanfKeep,
} from "./parts/ScanfView";
import SplitView, {
  camera as splitCamera,
  CODE_LINES as SPLIT_CODE,
  codeKeep as splitKeep,
} from "./parts/SplitView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import SwapView, {
  camera as swapCamera,
  CODE_LINES as SWAP_CODE,
  codeKeep as swapKeep,
} from "./parts/SwapView";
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

// 図の中の部品が start で現れ、end で消える（主役の輪郭など）。
function partBetween(frame: number, start: number, end: number): number {
  return partP(frame, start) * (1 - exitP(frame, end));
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

// 矢印の線（18 フレーム）と、矢じり（線を描き始めて 14 フレーム後から 6 フレーム）。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function arrowHeadP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
}

// 図の中の値の入れ替え。古い値が 8 フレームで消えてから、新しい値が現れる（新しい値の始まりのフレーム）。
function swapped(start: number): number {
  return start + FRAMES.exit;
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

// ---- 2. 値を渡した swap
function CopyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c2"), // 状態 3: 12 行目
    at("c3", 2.9), // 状態 4: 値のコピー
    at("c4"), // 状態 5: 4 行目
    at("c4", 3.89), // 状態 6: main の
    at("c5"), // 状態 7: 実行しても
    at("c6"), // 状態 8: return で
  ];
  const [code, call, arrows, inner, outer, output, callout] = c;
  const main = at("c2", 1.89); // 1 日目
  const swapBoxes = at("c3", 6.04); // a と b
  const values = at("c4", 2.71); // 入れ替わり
  return (
    <Shot camera={copyCamera}>
      <CopyView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, COPY_CODE, [
          [call, copyKeep(3)],
          [arrows, copyKeep(4)],
          [inner, copyKeep(5)],
          [output, copyKeep(7)],
          [callout, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mCall: markP(frame, call, inner),
          main: partP(frame, main),
          line: lineP(frame, arrows),
          head: arrowHeadP(frame, arrows),
          copy: partP(frame, arrows + 8),
          swap: partP(frame, swapBoxes),
          oldAB: exitP(frame, values),
          newAB: partP(frame, swapped(values)),
          ab: partBetween(frame, swapped(values), outer),
          days: partBetween(frame, outer, output),
          output: enterP(frame, output),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 3. ポインタを渡した swap
function SwapScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w1"), // 状態 2: これは（コード）
    at("w2"), // 状態 3: 3 行目
    at("w3"), // 状態 4: 12 行目
    at("w4"), // 状態 5: 引数に渡るのは
    at("w5"), // 状態 6: 4 行目
    at("w7"), // 状態 7: 5 行目
    at("w8"), // 状態 8: 6 行目
    at("w9"), // 状態 9: 実行すると
    at("w10"), // 状態 10: 見出し 2
  ];
  const [code, params, call, pointers, tmpLine, line5, line6, output, head] = c;
  const main = at("w3", 3.27); // アドレス
  const boxes = at("w4", 4.05); // アドレスのコピー
  const arrowA = at("w4", 5.53); // a は day1
  const arrowB = at("w4", 6.96); // b は day2
  const tmp = at("w5", 4.21); // 変数 tmp
  const day1 = at("w7", 6.74); // 8 に
  const day2 = at("w8", 6.08); // 12 に
  const callout = at("w10", 4.52); // a = b;
  return (
    <Shot camera={swapCamera}>
      <SwapView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, SWAP_CODE, [
          [params, swapKeep(3)],
          [call, swapKeep(4)],
          [pointers, swapKeep(5)],
          [tmpLine, swapKeep(6)],
          [line5, swapKeep(7)],
          [line6, swapKeep(8)],
          [output, swapKeep(9)],
          [head, swapKeep(10)],
        ])}
        p={{
          code: enterP(frame, code),
          mParamA: markP(frame, params, call),
          mParamB: markP(frame, params, call),
          mAmp1: markP(frame, call, tmpLine),
          mAmp2: markP(frame, call, tmpLine),
          main: partP(frame, main),
          swap: partP(frame, boxes),
          line: lineP(frame, arrowA),
          head: arrowHeadP(frame, arrowA),
          line2: lineP(frame, arrowB),
          head2: arrowHeadP(frame, arrowB),
          mTmp: markP(frame, tmpLine, line5),
          tmp: partP(frame, tmp),
          pTmp: partBetween(frame, tmp, line5),
          mA5: markP(frame, line5, line6),
          mB5: markP(frame, line5, line6),
          old1: exitP(frame, day1),
          new1: partP(frame, swapped(day1)),
          pDay1: partBetween(frame, swapped(day1), line6),
          mB6: markP(frame, line6, output),
          old2: exitP(frame, day2),
          new2: partP(frame, swapped(day2)),
          pDay2: partBetween(frame, swapped(day2), output),
          output: enterP(frame, output),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          mWrite: markP(frame, head),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 4. scanf に & を付ける理由
function ScanfScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f2"), // 状態 2: これは（コード）
    at("f3", 2.54), // 状態 3: 変数 total
    at("f4"), // 状態 4: 5 行目
    at("f5"), // 状態 5: 6 行目
    at("f6"), // 状態 6: 見出し 2
    at("f7", 1.85), // 状態 7: もうポインタに
  ];
  const [code, total, pass, print, head, callout] = c;
  const address = at("f4", 2.31); // アドレスを
  const value = at("f4", 8.31); // 150 を
  return (
    <Shot camera={scanfCamera}>
      <ScanfView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, SCANF_CODE, [
          [total, scanfKeep(3)],
          [pass, scanfKeep(4)],
          [print, scanfKeep(5)],
          [head, scanfKeep(6)],
          [callout, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          main: partP(frame, total),
          mAmp: markP(frame, pass, print),
          scanf: partP(frame, address),
          line: lineP(frame, address + 6),
          head: arrowHeadP(frame, address + 6),
          old: exitP(frame, value),
          value: partP(frame, swapped(value)),
          primary: partBetween(frame, swapped(value), print),
          mValue: markP(frame, print, head),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 5. 複数の結果を返す
function SplitScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("m1"), // 状態 2: これは（コード）
    at("m3", 0.65), // 状態 3: 9 行目
    at("m3", 4.47), // 状態 4: 11 行目
    at("m4", 0.88), // 状態 5: 4 行目
    at("m5"), // 状態 6: 5 行目
    at("m6"), // 状態 7: 実行すると
    at("m7"), // 状態 8: 3 行目
    at("m8"), // 状態 9: scanf は
  ];
  const [code, vars, call, lineH, lineM, output, total, callout] = c;
  const address = at("m3", 5.81); // アドレスを
  const hours = at("m4", 6.75); // 2 に
  const minutes = at("m5", 5.9); // 30 に
  return (
    <Shot camera={splitCamera}>
      <SplitView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, SPLIT_CODE, [
          [vars, splitKeep(3)],
          [call, splitKeep(4)],
          [lineH, splitKeep(5)],
          [lineM, splitKeep(6)],
          [output, splitKeep(7)],
          [total, splitKeep(8)],
          [callout, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          main: partP(frame, vars),
          mHours: markP(frame, call, lineH),
          mMinutes: markP(frame, call, lineH),
          split: partP(frame, address),
          line: lineP(frame, address + 6),
          head: arrowHeadP(frame, address + 6),
          mH: markP(frame, lineH, lineM),
          oldH: exitP(frame, hours),
          newH: partP(frame, swapped(hours)),
          pHours: partBetween(frame, swapped(hours), lineM),
          mM: markP(frame, lineM, output),
          oldM: exitP(frame, minutes),
          newM: partP(frame, swapped(minutes)),
          pMinutes: partBetween(frame, swapped(minutes), output),
          output: enterP(frame, output),
          mTotal: markP(frame, total, callout),
          m150: markP(frame, total, callout),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 6. const を付けたポインタ
function ConstScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1"), // 状態 2: これは（コード）
    at("k2"), // 状態 3: 10 行目
    at("k3"), // 状態 4: 3 行目
    at("k4"), // 状態 5: 4 行目
    at("k5", 1.87), // 状態 6: 下のような
    at("k7"), // 状態 7: const が無ければ
    at("k8"), // 状態 8: 約束を守るには
    at("k9", 4.21), // 状態 9: const を付けた
  ];
  const [code, call, promise, broken, build, without, keep, tip] = c;
  const address = at("k2", 1.52); // アドレスを
  const constMark = at("k3", 2.53); // const を
  const wave = at("k4", 3.26); // 指す先に
  return (
    <Shot camera={constCamera}>
      <ConstView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, CONST_CODE, [
          [call, constKeep(3)],
          [promise, constKeep(4)],
          [broken, constKeep(5)],
          [keep, constKeep(8)],
          [tip, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mCall: markP(frame, call, promise),
          main: partP(frame, address),
          km: partP(frame, address + 6),
          line: lineP(frame, address + 10),
          head: arrowHeadP(frame, address + 10),
          mConst: markP(frame, constMark, broken),
          error: markP(frame, wave, keep),
          build: enterP(frame, build),
          buildOut: exitP(frame, without),
          calloutA: swapInP(frame, without),
          calloutAOut: exitP(frame, keep),
          calloutB: enterP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 7. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("s2"), at("s3"), at("s4"), at("s5")];
  return (
    <Shot camera={summaryCamera} last>
      <SummaryView
        state={stateAt(frame, c)}
        p={{
          i1: enterP(frame, c[0]),
          i2: enterP(frame, c[1]),
          i3: enterP(frame, c[2]),
          i4: enterP(frame, c[3]),
        }}
      />
    </Shot>
  );
}

export default {
  title: TitleScene,
  copy: CopyScene,
  swap: SwapScene,
  scanf: ScanfScene,
  split: SplitScene,
  const: ConstScene,
  summary: SummaryScene,
};
