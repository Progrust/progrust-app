// c03-03 解放後の使用の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
// 動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import LimitView, { camera as limitCamera } from "./parts/LimitView";
import NullView, { camera as nullCamera } from "./parts/NullView";
import ReuseView, { camera as reuseCamera } from "./parts/ReuseView";
import StaleView, { camera as staleCamera } from "./parts/StaleView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import WriteView, { camera as writeCamera } from "./parts/WriteView";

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

// マーカー。start で描き、end（省ける）で消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 淡くする度合い。start で淡くし、end（省ける）で戻す。
function dimP(frame: number, start: number, end?: number): number {
  const dimmed = progress(frame, start, FRAMES.dim, easeOut);
  return end === undefined
    ? dimmed
    : dimmed * (1 - progress(frame, end, FRAMES.dim, easeOut));
}

// 箱の枠が、実線から破線へ（破線から実線へ）ゆっくり替わる。
function boxP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.resize, easeInOut);
}

// 矢印の線を引く。矢じりは、線を描き始めて 14 フレーム後から 6 フレームで現れる。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function headP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t2"); // 解放した領域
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

// ---- 2. 解放した領域を読む
function StaleScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a2", 1.97), // 状態 2: 領域を確保
    at("a2", 4.53), // 状態 3: 120 人
    at("a3", 0.73), // 状態 4: 解放すると
    at("a4"), // 状態 5: しかし
    at("a4", 7.56), // 状態 6: 残ります
    at("a5", 3.4), // 状態 7: ダングリングポインタ
    at("a6"), // 状態 8: 11 行目
    at("a6", 5.47), // 状態 9: 実行すると
    at("a8", 1.94), // 状態 10: 未定義動作
    at("a8", 3.97), // 状態 11: 元の値
    at("a9", 2.73), // 状態 12: 下のように
    at("a10"), // 状態 13: heap-use-after-free
    at("a10", 6.54), // 状態 14: 読んだ
    at("a11", 2.58), // 状態 15: 10 行目
    at("a11", 4.06), // 状態 16: 5 行目
    at("a11", 6.0), // 状態 17: 使った場所
  ];
  const [
    malloc,
    store,
    free,
    keep,
    red,
    name,
    used,
    run,
    undefinedHead,
    callout,
    submit,
    dim,
    undim,
    freed,
    allocated,
    where,
  ] = c;
  return (
    <Shot camera={staleCamera}>
      <StaleView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("a1")), // これは
          diagram: enterP(frame, malloc),
          mMalloc: markP(frame, malloc, store),
          mStore: markP(frame, store, free),
          v120: partP(frame, store),
          mFree: markP(frame, free, used),
          v120Out: exitP(frame, free),
          freed: boxP(frame, free),
          freedLabel: partP(frame, free + FRAMES.exit),
          headOut2: exitP(frame, keep),
          headIn2: headInP(frame, keep),
          ng: partP(frame, red),
          dangling: partP(frame, name),
          mRead: markP(frame, used, freed),
          run: enterP(frame, run),
          four: partP(frame, run),
          headOut3: exitP(frame, undefinedHead),
          headIn3: headInP(frame, undefinedHead),
          runOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          calloutOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          dim1: dimP(frame, dim, undim),
          submitOut: exitP(frame, freed),
          freedAt: swapInP(frame, freed),
          mFreed: markP(frame, freed, allocated),
          freedAtOut: exitP(frame, allocated),
          allocated: swapInP(frame, allocated),
          mAlloc: markP(frame, allocated, where),
          headOut4: exitP(frame, where),
          headIn4: headInP(frame, where),
          mWhere: markP(frame, where + FRAMES.exit),
          mUsed: markP(frame, where + FRAMES.exit),
          allocatedOut: exitP(frame, where),
          freedAgain: swapInP(frame, where),
        }}
      />
    </Shot>
  );
}

// ---- 3. 解放した領域の使い回し
function ReuseScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("b2", 2.51), // 状態 2: 使い回される
    at("b2", 6.41), // 状態 3: 11 行目
    at("b2", 8.91), // 状態 4: 同じ場所
    at("b3", 4.37), // 状態 5: 2 つのポインタ
    at("b4", 1.81), // 状態 6: 310 人
    at("b4", 3.66), // 状態 7: 16 行目
    at("b5", 1.04), // 状態 8: 夏の人数
    at("b7", 2.8), // 状態 9: 誤りに
    at("b8", 2.73), // 状態 10: 下のように
  ];
  const [reused, malloc, same, both, store, read, run, callout, submit] = c;
  return (
    <Shot camera={reuseCamera}>
      <ReuseView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("b1")), // 次は
          mFree: markP(frame, at("b1", 0.6), malloc),
          headOut2: exitP(frame, reused),
          headIn2: headInP(frame, reused),
          mMalloc: markP(frame, malloc, store),
          alive: boxP(frame, same),
          freedOut: exitP(frame, same),
          summerLabel: partP(frame, same + FRAMES.exit),
          summer: partP(frame, same),
          summerLine: lineP(frame, same),
          summerHead: headP(frame, same),
          outline: partP(frame, both),
          outlineOut: exitP(frame, store),
          mStore: markP(frame, store, read),
          v310: partP(frame, store),
          mRead: markP(frame, read),
          headOut3: exitP(frame, run),
          headIn3: headInP(frame, run),
          run: enterP(frame, run),
          runOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          calloutOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
        }}
      />
    </Shot>
  );
}

// ---- 4. 解放した領域に書き込む
function WriteScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1", 3.89), // 状態 2: 0 を書き込んで
    at("c2", 2.84), // 状態 3: 変わるのは
    at("c3"), // 状態 4: 17 行目
    at("c3", 2.84), // 状態 5: 310 のはず
    at("c5", 5.37), // 状態 6: 原因は
    at("c6", 2.73), // 状態 7: 下のように
    at("c7"), // 状態 8: WRITE
    at("c7", 5.46), // 状態 9: 原因の
  ];
  const [write, change, read, zero, cause, submit, writeLine, causeLine] = c;
  return (
    <Shot camera={writeCamera}>
      <WriteView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("c1")), // 今度は
          mWrite: markP(frame, write, read),
          oldOut: exitP(frame, change),
          zero: partP(frame, change + FRAMES.exit),
          bad: partP(frame, change),
          mRead: markP(frame, read, cause),
          headOut2: exitP(frame, zero),
          headIn2: headInP(frame, zero),
          run: enterP(frame, zero),
          mCause: markP(frame, cause),
          runOut: exitP(frame, cause),
          callout: swapInP(frame, cause),
          calloutOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          dim2: dimP(frame, writeLine, causeLine),
          dim1: dimP(frame, causeLine),
        }}
      />
    </Shot>
  );
}

// ---- 5. NULL を入れる習慣
function NullScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n2"), // 状態 2: これは
    at("n2", 4.36), // 状態 3: NULL を入れる
    at("n3", 3.41), // 状態 4: 12 行目
    at("n3", 5.21), // 状態 5: シグナル
    at("n5", 3.21), // 状態 6: 止まるほうが
    at("n6", 2.73), // 状態 7: 下のように
    at("n8", 3.84), // 状態 8: 次は
    at("n8", 4.5), // 状態 9: 12 行目
    at("n9", 2.64), // 状態 10: 15 行目
    at("n9", 3.66), // 状態 11: 春の記録
  ];
  const [code, assign, read, run, stop, submit, check, ifLine, elseLine, out] =
    c;
  return (
    <Shot camera={nullCamera}>
      <NullView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          mNull: markP(frame, assign, read),
          gone: exitP(frame, assign),
          nul: partP(frame, assign + FRAMES.exit),
          mRead: markP(frame, read, check),
          run: enterP(frame, run),
          headOut2: exitP(frame, stop),
          headIn2: headInP(frame, stop),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          headOut3: exitP(frame, check),
          headIn3: headInP(frame, check),
          codeOut: exitP(frame, check),
          check: swapInP(frame, check),
          submitOut: exitP(frame, check),
          mIf: markP(frame, ifLine, elseLine),
          mElse: markP(frame, elseLine),
          checkRun: enterP(frame, out),
        }}
      />
    </Shot>
  );
}

// ---- 6. NULL を入れる習慣の限界
function LimitScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("l1", 3.52), // 状態 2: これは
    at("l2", 1.03), // 状態 3: best に
    at("l3"), // 状態 4: 13 行目
    at("l3", 1.75), // 状態 5: 14 行目
    at("l3", 5.21), // 状態 6: しかし
    at("l4"), // 状態 7: 15 行目
    at("l4", 2.97), // 状態 8: 140
    at("l6", 2.73), // 状態 9: 下のように
    at("l7", 5.66), // 状態 10: 代入した
    at("l8", 3.39), // 状態 11: 関数の中で
    at("l9", 1.26), // 状態 12: 関数の引数
  ];
  const [
    code,
    best,
    free,
    assign,
    only,
    read,
    run,
    submit,
    assigned,
    param,
    others,
  ] = c;
  return (
    <Shot camera={limitCamera}>
      <LimitView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          mBest: markP(frame, best, free),
          best: partP(frame, best),
          bestLine: lineP(frame, best),
          bestHead: headP(frame, best),
          mFree: markP(frame, free, assign),
          valuesOut: exitP(frame, free),
          freed: boxP(frame, free),
          freedLabel: partP(frame, free + FRAMES.exit),
          ng: partP(frame, free),
          mNull: markP(frame, assign, read),
          gone: exitP(frame, assign),
          nul: partP(frame, assign + FRAMES.exit),
          headOut2: exitP(frame, only),
          headIn2: headInP(frame, only),
          dangling: partP(frame, only),
          mRead: markP(frame, read, assigned),
          run: enterP(frame, run),
          four: partP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          outline: partP(frame, assigned),
          mOnly: markP(frame, assigned, param),
          outlineOut: exitP(frame, param),
          submitOut: exitP(frame, param),
          callout1: swapInP(frame, param),
          headOut3: exitP(frame, others),
          headIn3: headInP(frame, others),
          callout1Out: exitP(frame, others),
          callout2: swapInP(frame, others),
        }}
      />
    </Shot>
  );
}

// ---- 7. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("s2"), // 項目 1: free
    at("s3"), // 項目 2: 解放した領域
    at("s4"), // 項目 3: 解放後
    at("s5", 0.7), // 項目 4: NULL
    at("s6"), // 項目 5: 同じ領域
  ];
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
  stale: StaleScene,
  reuse: ReuseScene,
  write: WriteScene,
  null: NullScene,
  limit: LimitScene,
  summary: SummaryScene,
};
