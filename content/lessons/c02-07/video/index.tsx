// c02-07 伸びる配列を作るの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import AddView, {
  camera as addCamera,
  CODE_LINES as ADD_CODE,
  codeKeep as addKeep,
} from "./parts/AddView";
import GrowView, {
  camera as growCamera,
  CODE_LINES as GROW_CODE,
  codeKeep as growKeep,
  REST_LINES as GROW_REST,
  restKeep as growRestKeep,
} from "./parts/GrowView";
import MainView, {
  camera as mainCamera,
  CODE_LINES as MAIN_CODE,
  codeKeep as mainKeep,
} from "./parts/MainView";
import MoveView, {
  AFTER_LINES as MOVE_AFTER,
  afterKeep as moveAfterKeep,
  camera as moveCamera,
  CODE_LINES as MOVE_CODE,
  codeKeep as moveKeep,
} from "./parts/MoveView";
import RecordView, {
  camera as recordCamera,
  CODE_LINES as RECORD_CODE,
  codeKeep as recordKeep,
} from "./parts/RecordView";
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

// 図の中の部品の現れ方（12 フレーム）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// 図の中の値の入れ替えで、前の値が消えてから、次の値が現れる。
function nextP(frame: number, start: number): number {
  return partP(frame, start + FRAMES.exit);
}

// 箱が破線になる（14 フレーム）。
function goneP(frame: number, start: number): number {
  return progress(frame, start, 14, easeOut);
}

// マーカー。start で描き、end（省ける）で消す。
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
  const subtitle = at("t2"); // 確保した領域を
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

// ---- 2. realloc で広げる
function MoveScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1", 5.06), // 状態 2: でも
    at("r3"), // 状態 3: これは
    at("r3", 1.08), // 状態 4: 2 周分の領域
    at("r3b", 1.7), // 状態 5: 62 秒
    at("r3b", 4.02), // 状態 6: 11 行目
    at("r4"), // 状態 7: 次は
    at("r4", 2.21), // 状態 8: 13 行目
    at("r5"), // 状態 9: 広げたい領域
    at("r6", 2.53), // 状態 10: 別の場所に
    at("r6", 7.31), // 状態 11: コピーされ
    at("r6", 8.17), // 状態 12: 元の領域は解放
    at("r7", 5.44), // 状態 13: ポインタの p
    at("r8", 1.71), // 状態 14: 決まっていません
    at("r8", 3.79), // 状態 15: 18 行目
    at("r9"), // 状態 16: 広げられないと
    at("r10"), // 状態 17: 出力の 1 行目
    at("r11", 0.7), // 状態 18: 「提出」
    at("r13", 4.07), // 状態 19: だから
  ];
  const [why, code, heap, v62, address, after, resize, args, moved] = c;
  const [copy, gone, returned, unknown, third, fail, run, submit, use] =
    c.slice(9);
  const v65 = at("r3b", 2.61); // 65 秒
  const size = at("r5", 2.2); // 広げた後の大きさ
  const new61 = at("r8", 6.84); // 61 秒
  const free = at("r9", 6.76); // 15 行目
  return (
    <Shot camera={moveCamera}>
      <MoveView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, MOVE_CODE, [
          [v62, moveKeep(5)],
          [address, moveKeep(6)],
        ])}
        afterDim={dimAt(frame, MOVE_AFTER, [
          [resize, moveAfterKeep(8)],
          [third, moveAfterKeep(15)],
          [fail, moveAfterKeep(16)],
          [run, moveAfterKeep(17)],
        ])}
        p={{
          calloutA: enterP(frame, why),
          calloutAOut: exitP(frame, code),
          code: swapInP(frame, code),
          mMalloc: markP(frame, heap, v62),
          heap: partP(frame, heap),
          m62: markP(frame, v62, address),
          v62: partP(frame, v62),
          m65: markP(frame, v65, address),
          v65: partP(frame, v65),
          mVoid: markP(frame, address, after),
          old: partP(frame, address),
          line1: lineP(frame, address + 6),
          head1: arrowHeadP(frame, address + 6),
          codeOut: exitP(frame, after),
          codeAfter: swapInP(frame, after),
          mRealloc: markP(frame, resize, args),
          mOld: markP(frame, args, moved),
          mSize: markP(frame, size, moved),
          headOut2: exitP(frame, moved),
          headIn2: headInP(frame, moved),
          lower: partP(frame, moved),
          copy: partP(frame, copy),
          freed: goneP(frame, gone),
          mP: markP(frame, returned, third),
          ptr: partP(frame, returned),
          line2: lineP(frame, returned + 6),
          head2: arrowHeadP(frame, returned + 6),
          unknown: partP(frame, unknown),
          mP2: markP(frame, third, fail),
          q3out: exitP(frame, new61),
          new61: nextP(frame, new61),
          failed: exitP(frame, fail),
          mNull: markP(frame, fail, free),
          calloutB: enterP(frame, fail),
          mFree: markP(frame, free, run),
          figureOut: exitP(frame, run),
          calloutBOut: exitP(frame, run),
          run: swapInP(frame, run),
          submit: enterP(frame, submit),
          headOut3: exitP(frame, use),
          headIn3: headInP(frame, use),
          mReturned: markP(frame, use),
        }}
      />
    </Shot>
  );
}

// ---- 3. ポインタ・長さ・容量
function RecordScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("v1", 5.64), // 状態 2: これは
    at("v2", 0.54), // 状態 3: times は
    at("v3"), // 状態 4: length は
    at("v3", 4.77), // 状態 5: capacity は
    at("v4", 2.3), // 状態 6: 3 周分のタイム
    at("v4", 9.08), // 状態 7: 空き
  ];
  const [code, times, length, capacity, values, empty] = c;
  return (
    <Shot camera={recordCamera}>
      <RecordView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, RECORD_CODE, [
          [times, recordKeep(3)],
          [length, recordKeep(4)],
          [capacity, recordKeep(5)],
          [values, recordKeep(6)],
        ])}
        p={{
          code: enterP(frame, code),
          struct: partP(frame, code),
          mTimes: markP(frame, times, length),
          times: partP(frame, times),
          line: lineP(frame, times + 6),
          head: arrowHeadP(frame, times + 6),
          mLength: markP(frame, length, capacity),
          length: partP(frame, length),
          mCapacity: markP(frame, capacity, values),
          capacity: partP(frame, capacity),
          v62: partP(frame, values),
          v65: partP(frame, values + 8),
          v61: partP(frame, values + 16),
          vLength: partP(frame, at("v4", 4.62)), // 長さは 3
          vCapacity: partP(frame, at("v4", 5.61)), // 容量は 4
          empty: partP(frame, empty),
        }}
      />
    </Shot>
  );
}

// ---- 4. 末尾に加える
function AddScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d2", 0.86), // 状態 2: 13 行目
    at("d3", 2.84), // 状態 3: いまは
    at("d4"), // 状態 4: 19 行目
    at("d4", 3.73), // 状態 5: 65
    at("d4", 6.17), // 状態 6: 添字は 0
    at("d5"), // 状態 7: 20 行目
    at("d6", 1.44), // 状態 8: 長さと容量が同じ
    at("d6", 5.39), // 状態 9: 14 行目
    at("d6", 7.09), // 状態 10: 15 行目
  ];
  const [param, now, write, v65, index, inc, full, check, grow] = c;
  const two = at("d5", 2.45); // 2 になります
  return (
    <Shot camera={addCamera}>
      <AddView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ADD_CODE, [
          [param, addKeep(2)],
          [now, addKeep(3)],
          [write, addKeep(4)],
          [inc, addKeep(7)],
          [full, addKeep(8)],
          [check, addKeep(9)],
          [grow, addKeep(10)],
        ])}
        p={{
          code: enterP(frame, at("d1")),
          mParam: markP(frame, param, now),
          figure: partP(frame, now),
          line: lineP(frame, now + 6),
          head: arrowHeadP(frame, now + 6),
          mWrite: markP(frame, write, inc),
          v65: partP(frame, v65),
          index: partP(frame, index),
          mInc: markP(frame, inc, full),
          old1: exitP(frame, two),
          new2: nextP(frame, two),
          headOut2: exitP(frame, full),
          headIn2: headInP(frame, full),
          indexOut: exitP(frame, full),
          outline: partP(frame, full),
          mFull: markP(frame, check, grow),
          mGrow: markP(frame, grow),
        }}
      />
    </Shot>
  );
}

// ---- 5. 容量を広げる
function GrowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g1", 4.3), // 状態 2: 25 行目
    at("g2"), // 状態 3: 26 行目
    at("g3"), // 状態 4: 29 行目
    at("g4", 3.53), // 状態 5: realloc に NULL
    at("g5"), // 状態 6: 次は
    at("g5", 3.48), // 状態 7: 32 行目
    at("g6"), // 状態 8: 広げられたら
    at("g6", 1.02), // 状態 9: 34 行目
    at("g6", 5.65), // 状態 10: 35 行目
    at("g7"), // 状態 11: 34 行目
    at("g8", 0.51), // 状態 12: 2 倍にする
    at("g9", 2.19), // 状態 13: 1 つずつ
  ];
  const [double, zero, call, nil, rest, fail, grown, store, cap] = c;
  const [forget, reason, count] = c.slice(9);
  const size = at("g3", 3.98); // n 個分
  const four = at("g6", 8.14); // 4 に
  return (
    <Shot camera={growCamera}>
      <GrowView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, GROW_CODE, [
          [double, growKeep(2)],
          [zero, growKeep(3)],
          [call, growKeep(4)],
        ])}
        restDim={dimAt(frame, GROW_REST, [
          [fail, growRestKeep(7)],
          [grown, growRestKeep(8)],
          [store, growRestKeep(9)],
          [cap, growRestKeep(10)],
          [forget, growRestKeep(11)],
          [reason, growRestKeep(12)],
        ])}
        p={{
          code: enterP(frame, at("g1")),
          mDouble: markP(frame, double, zero),
          figure: partP(frame, double),
          line: lineP(frame, double + 6),
          head: arrowHeadP(frame, double + 6),
          mZero: markP(frame, zero, call),
          mTimes: markP(frame, call, rest),
          mSize: markP(frame, size, rest),
          calloutA: enterP(frame, nil),
          calloutAOut: exitP(frame, rest),
          codeOut: exitP(frame, rest),
          codeRest: swapInP(frame, rest),
          mFalse: markP(frame, fail, grown),
          headOut2: exitP(frame, grown),
          headIn2: headInP(frame, grown),
          lower: partP(frame, grown),
          freed: goneP(frame, grown),
          mStore: markP(frame, store, cap),
          moved: progress(frame, store, FRAMES.move, easeInOut),
          mCapacity: markP(frame, cap, forget),
          old2: exitP(frame, four),
          new4: nextP(frame, four),
          mForget: markP(frame, forget, reason),
          calloutB: enterP(frame, forget),
          calloutBOut: exitP(frame, reason),
          headOut3: exitP(frame, reason),
          headIn3: headInP(frame, reason),
          calloutC: enterP(frame, count),
        }}
      />
    </Shot>
  );
}

// ---- 6. 読みながら伸ばす
function MainScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("e1", 0.59), // 状態 2: 標準入力から
    at("e2"), // 状態 3: 40 行目
    at("e3", 4.99), // 状態 4: はじめの 62
    at("e4"), // 状態 5: 次の 65
    at("e4", 4.96), // 状態 6: 最後の 61
    at("e5", 1.22), // 状態 7: 48 行目
    at("e6", 1.07), // 状態 8: 50 行目
    at("e7", 3.26), // 状態 9: Rust
  ];
  const [read, init, first, second, third, print, free, rust] = c;
  const add = at("e1", 2.62); // 1 つずつ
  const header = at("e3"); // 62、65、61
  const output = at("e5", 4.58); // 出力されます
  return (
    <Shot camera={mainCamera}>
      <MainView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, MAIN_CODE, [
          [init, mainKeep(3)],
          [first, mainKeep(4)],
          [print, mainKeep(7)],
          [free, mainKeep(8)],
          [rust, mainKeep(9)],
        ])}
        p={{
          code: enterP(frame, at("e1")),
          mScanf: markP(frame, read, init),
          mAdd: markP(frame, add, init),
          mInit: markP(frame, init, first),
          head: enterP(frame, header),
          r0: enterP(frame, first),
          r1: enterP(frame, second),
          r2: enterP(frame, third),
          mLength: markP(frame, print, free),
          mCapacity: markP(frame, print, free),
          output: enterP(frame, output),
          mFree: markP(frame, free, rust),
          outputOut: exitP(frame, rust),
          callout: swapInP(frame, rust),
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
  move: MoveScene,
  record: RecordScene,
  add: AddScene,
  grow: GrowScene,
  main: MainScene,
  summary: SummaryScene,
};
