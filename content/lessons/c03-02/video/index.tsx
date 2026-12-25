// c03-02 範囲外アクセスの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import CrashView, { camera as crashCamera } from "./parts/CrashView";
import GuardView, { camera as guardCamera } from "./parts/GuardView";
import NeighborView, { camera as neighborCamera } from "./parts/NeighborView";
import NulView, { camera as nulCamera } from "./parts/NulView";
import OverflowView, { camera as overflowCamera } from "./parts/OverflowView";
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

// 図や表の中の部品の現れ方（12 フレーム）。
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

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t2"); // 隣の変数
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

// ---- 2. 隣の変数が書き換わる
function NeighborScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n2"), // 状態 2: 9 行目
    at("n2", 7.2), // 状態 3: 0 になりました
    at("n4", 1.92), // 状態 4: <=
    at("n4", 6.17), // 状態 5: 7 行目
    at("n5", 1.15), // 状態 6: 右の図
    at("n5", 7.27), // 状態 7: red[4] に当たる
    at("n6", 2.35), // 状態 8: 止めてくれません
    at("n7", 2.73), // 状態 9: 下のように
    at("n9", 2.76), // 状態 10: 最後の添字
  ];
  const [white, run, le, red, diagram, four, callout, submit, last] = c;
  return (
    <Shot camera={neighborCamera}>
      <NeighborView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("n1")), // これは
          mWhite: markP(frame, white, le),
          headOut2: exitP(frame, run),
          headIn2: headInP(frame, run),
          run: enterP(frame, run),
          mLe: markP(frame, le),
          mRed: markP(frame, red, last),
          diagram: enterP(frame, diagram),
          four: partP(frame, four),
          oldOut: exitP(frame, four),
          newIn: partP(frame, four + FRAMES.exit),
          headOut3: exitP(frame, callout),
          headIn3: headInP(frame, callout),
          runOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          calloutOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          headOut4: exitP(frame, last),
          headIn4: headInP(frame, last),
          last: partP(frame, last),
        }}
      />
    </Shot>
  );
}

// ---- 3. 離れたところで異常終了する
function CrashScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1", 8.31), // 状態 2: sizeof(red)
    at("c2", 7.26), // 状態 3: 8 行目
    at("c3", 0.85), // 状態 4: 白組の配列
    at("c3", 2.66), // 状態 5: さらに先
    at("c4", 3.29), // 状態 6: SIGABRT
    at("c6", 3.86), // 状態 7: 印が置かれて
    at("c7", 2.91), // 状態 8: 8 行目
    at("c7", 5.36), // 状態 9: 異常終了したとき
    at("c8", 2.73), // 状態 10: 下のように
    at("c9", 6.77), // 状態 11: 6 行目
  ];
  const [size, loop, top, far, run, stamp, turn, callout, submit, again] = c;
  return (
    <Shot camera={crashCamera}>
      <CrashView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("c1")), // 次も
          headOut2: exitP(frame, size),
          headIn2: headInP(frame, size),
          mSize: markP(frame, size, turn),
          mCount: markP(frame, loop, turn),
          mRed: markP(frame, loop),
          top: partP(frame, top),
          far: partP(frame, far),
          run: enterP(frame, run),
          stamp: partP(frame, stamp),
          headOut3: exitP(frame, turn),
          headIn3: headInP(frame, turn),
          runOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          calloutOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          mSizeAgain: markP(frame, again),
        }}
      />
    </Shot>
  );
}

// ---- 4. 終端の '\0' の分を忘れる
function NulScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("z2", 1.08), // 状態 2: hana
    at("z2c"), // 状態 3: しかし
    at("z3"), // 状態 4: 7 行目
    at("z4", 0.68), // 状態 5: 11 行目
    at("z4", 9.02), // 状態 6: 領域の外
    at("z5", 2.73), // 状態 7: 下のように
    at("z6", 0.53), // 状態 8: 1 行目
    at("z6", 3.51), // 状態 9: 2 行目
    at("z8", 3.7), // 状態 10: 文字数より
  ];
  const [run, wrong, size, copy, outside, submit, line1, line2, callout] = c;
  return (
    <Shot camera={nulCamera}>
      <NulView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("z1", 2.77)), // これは
          run: enterP(frame, run),
          headOut2: exitP(frame, wrong),
          headIn2: headInP(frame, wrong),
          mStrlen: markP(frame, size),
          diagram: enterP(frame, size),
          mStrcpy: markP(frame, copy),
          v0: partP(frame, copy),
          v1: partP(frame, copy + 5),
          v2: partP(frame, copy + 10),
          v3: partP(frame, copy + 15),
          outside: partP(frame, outside),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          dim2: dimP(frame, line1, line2),
          dim1: dimP(frame, line2),
          headOut3: exitP(frame, callout),
          headIn3: headInP(frame, callout),
          submitOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 5. バッファオーバーフロー
function OverflowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("o2"), // 状態 2: 5 行目
    at("o2", 3.56), // 状態 3: hana
    at("o3", 1.29), // 状態 4: %s
    at("o4", 5.75), // 状態 5: 本部に入れます
    at("o6", 0.58), // 状態 6: name
    at("o6", 3.09), // 状態 7: role
    at("o7", 2.73), // 状態 8: 下のように
    at("o9", 3.01), // 状態 9: あふれて
    at("o10", 0.81), // 状態 10: 入力する人
    at("o10", 7.13), // 状態 11: 入力を工夫
    at("o12", 1.74), // 状態 12: いまも
  ];
  const [guest, hana, scan, entered, long, role, submit, ng, turn, warn1, warn2] =
    c;
  // 前の値が消えてから、次の値を左から順に出す。
  const letters = (prefix: string, count: number, start: number, gap: number) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `${prefix}${i}`,
        partP(frame, start + FRAMES.exit + i * gap),
      ]),
    );
  return (
    <Shot camera={overflowCamera}>
      <OverflowView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, at("o1", 3.54)), // これは
          mGuest: markP(frame, guest, scan),
          diagram: enterP(frame, guest),
          zeroOut: exitP(frame, hana),
          ...letters("hana", 4, hana, 3),
          short: enterP(frame, hana),
          mScan: markP(frame, scan),
          headOut2: exitP(frame, entered),
          headIn2: headInP(frame, entered),
          shortRunOut: exitP(frame, entered),
          longRun: swapInP(frame, entered),
          shortOut: exitP(frame, long),
          ...letters("long", 8, long, 2),
          roleOut: exitP(frame, role),
          ...letters("role", 8, role, 2),
          frame: partP(frame, role + FRAMES.exit),
          mStaff: markP(frame, role),
          longRunOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, ng),
          ng: swapInP(frame, ng),
          headOut3: exitP(frame, turn),
          headIn3: headInP(frame, turn),
          ngOut: exitP(frame, warn1),
          warn1: swapInP(frame, warn1),
          warn1Out: exitP(frame, warn2),
          warn2: swapInP(frame, warn2),
        }}
      />
    </Shot>
  );
}

// ---- 6. 範囲の外に出ない書き方
function GuardScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g2"), // 状態 2: 配列の繰り返し
    at("g3"), // 状態 3: 文字列を入れる
    at("g4"), // 状態 4: scanf
    at("g5", 2.34), // 状態 5: 実行中
    at("g6", 0.67), // 状態 6: いちばん長い
  ];
  const [loop, text, scan, warn, tip] = c;
  return (
    <Shot camera={guardCamera}>
      <GuardView
        state={stateAt(frame, c)}
        p={{
          r1: partP(frame, loop),
          r2: partP(frame, text),
          r3: partP(frame, scan),
          warn: enterP(frame, warn),
          warnOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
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
  neighbor: NeighborScene,
  crash: CrashScene,
  nul: NulScene,
  overflow: OverflowScene,
  guard: GuardScene,
  summary: SummaryScene,
};
