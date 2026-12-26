// c03-05 メモリリークの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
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
  stagger,
  useCues,
  type CameraView,
} from "../../../../src/video";
import EarlyView, { camera as earlyCamera } from "./parts/EarlyView";
import ForgetView, { camera as forgetCamera } from "./parts/ForgetView";
import GrowView, { camera as growCamera } from "./parts/GrowView";
import OverwriteView, { camera as overwriteCamera } from "./parts/OverwriteView";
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

// 図の中の部品が消える（14 フレーム）。
function goneP(frame: number, start: number): number {
  return progress(frame, start, 14, easeOut);
}

// マーカー。start で描き、end（省ける）で消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 箱の枠が、実線から破線へ不透明度の重ね合わせで替わる（16 フレーム）。
function boxP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.enter, easeInOut);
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
  const subtitle = at("t2", 2.48); // 解放されない領域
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
          title: progress(frame, 6, 20, easeOut),
          drift: frame / durationInFrames,
          subtitle: enterP(frame, subtitle),
        }}
      />
    </Shot>
  );
}

// ---- 2. free を書き忘れる
function ForgetScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは
    at("f2", 1.55), // 状態 3: rain
    at("f2", 3.11), // 状態 4: 3 回分
    at("f2", 4.9), // 状態 5: 12 行目
    at("f3", 3.62), // 状態 6: rain は消えます
    at("f3", 6.27), // 状態 7: 解放されないまま
    at("f5", 1.56), // 状態 8: 13
    at("f6", 3.71), // 状態 9: 未定義動作
    at("f7", 2.73), // 状態 10: 下のように
    at("f8", 1.52), // 状態 11: 件数とバイト数
    at("f8", 7.18), // 状態 12: 5 行目
    at("f9"), // 状態 13: 12 行目
    at("f9", 5.59), // 状態 14: free に渡せば
  ];
  const [
    code,
    rain,
    values,
    sum,
    gone,
    lost,
    run,
    safe,
    submit,
    count,
    alloc,
    sumAgain,
    fix,
  ] = c;
  return (
    <Shot camera={forgetCamera}>
      <ForgetView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          rain: partP(frame, rain),
          rainLine: lineP(frame, rain),
          rainHead: headP(frame, rain),
          v0: partP(frame, values),
          v1: partP(frame, stagger(values, 1)),
          v2: partP(frame, stagger(values, 2)),
          m12: markP(frame, sum, gone),
          rainOut: goneP(frame, gone),
          lost: partP(frame, lost),
          run: enterP(frame, run),
          headOut2: exitP(frame, safe),
          headIn2: headInP(frame, safe),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          headOut3: exitP(frame, count),
          headIn3: headInP(frame, count),
          m5: markP(frame, alloc, sumAgain),
          outline: partP(frame, alloc),
          m12again: markP(frame, sumAgain),
          headOut4: exitP(frame, fix),
          headIn4: headInP(frame, fix),
        }}
      />
    </Shot>
  );
}

// ---- 3. 動き続けるプログラムで積み重なる
function GrowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g2"), // 状態 2: これは
    at("g3"), // 状態 3: 7 行目
    at("g3", 7.0), // 状態 4: rain は消えて
    at("g4"), // 状態 5: 2 日目
    at("g4", 0.84), // 状態 6: 3 日目
    at("g4", 5.85), // 状態 7: 増えていきます
    at("g5", 1.58), // 状態 8: 2000
    at("g6", 2.73), // 状態 9: 下のように
    at("g7", 1.62), // 状態 10: 1000 個
    at("g8", 9.28), // 状態 11: 減り続けます
    at("g9", 0.61), // 状態 12: 動きが遅く
    at("g10", 3.12), // 状態 13: その回のうちに
    at("g10", 7.48), // 状態 14: 12 行目
  ];
  const [
    code,
    alloc,
    gone,
    second,
    third,
    dots,
    run,
    submit,
    total,
    less,
    warn,
    tip,
    add,
  ] = c;
  return (
    <Shot camera={growCamera}>
      <GrowView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m7: markP(frame, alloc, run),
          row0: partP(frame, alloc),
          rain: partP(frame, alloc),
          rainLine: lineP(frame, alloc),
          rainHead: headP(frame, alloc),
          // 矢印を描き終えてから、2 を出す。
          v0: partP(frame, alloc + FRAMES.lineDraw + 4),
          rainOut: goneP(frame, gone),
          row1: partP(frame, second),
          v1: partP(frame, second + 6),
          row2: partP(frame, third),
          v2: partP(frame, third + 6),
          dots: partP(frame, dots),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          total: partP(frame, total),
          headOut2: exitP(frame, less),
          headIn2: headInP(frame, less),
          submitOut: exitP(frame, warn),
          warn: swapInP(frame, warn),
          warnOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
          m12: markP(frame, add),
        }}
      />
    </Shot>
  );
}

// ---- 4. ポインタを上書きする
function OverwriteScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 12 の中で、「20 バイト」の後に出す「12 バイト」と輪郭（o9 の「12 バイト」）。
  const small = at("o9", 4.48);
  const c = [
    at("o2"), // 状態 2: これは
    at("o3", 1.41), // 状態 3: 朝の領域
    at("o3", 4.73), // 状態 4: 10 行目
    at("o4"), // 状態 5: 11 行目
    at("o4", 7.1), // 状態 6: 上書き
    at("o5", 2.58), // 状態 7: 1 つもありません
    at("o6", 0.96), // 状態 8: 9
    at("o6", 2.55), // 状態 9: 17 行目
    at("o7", 1.05), // 状態 10: 4 と 9
    at("o8", 2.73), // 状態 11: 下のように
    at("o9", 1.91), // 状態 12: 20 バイト
    at("o10", 6.85), // 状態 13: 先に解放
    at("o11"), // 状態 14: realloc
    at("o13", 1.3), // 状態 15: 別のポインタ
  ];
  const [
    code,
    day,
    print,
    night,
    move,
    lost,
    nine,
    free,
    run,
    submit,
    big,
    first,
    realloc,
    other,
  ] = c;
  return (
    <Shot camera={overwriteCamera}>
      <OverwriteView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          day: partP(frame, day),
          dayLine: lineP(frame, day),
          dayHead: headP(frame, day),
          m10: markP(frame, print, night),
          m11: markP(frame, night, free),
          night: partP(frame, night),
          move: progress(frame, move, FRAMES.move, easeInOut),
          lost: partP(frame, lost),
          nine: partP(frame, nine),
          m17: markP(frame, free, submit),
          freed: boxP(frame, free),
          freedLabel: partP(frame, free + FRAMES.exit),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          big: partP(frame, big),
          small: partP(frame, small),
          outline: partP(frame, small),
          headOut2: exitP(frame, first),
          headIn2: headInP(frame, first),
          m11again: markP(frame, first, realloc),
          submitOut: exitP(frame, first),
          tip: swapInP(frame, first),
          headOut3: exitP(frame, realloc),
          headIn3: headInP(frame, realloc),
          tipOut: exitP(frame, realloc),
          warn: enterP(frame, other),
        }}
      />
    </Shot>
  );
}

// ---- 5. 途中で早く戻る
function EarlyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("e2"), // 状態 2: これは
    at("e2", 1.93), // 状態 3: 確保し
    at("e3", 1.36), // 状態 4: 13 行目
    at("e4", 2.19), // 状態 5: 10 行目
    at("e4", 4.89), // 状態 6: 11 行目
    at("e5", 2.58), // 状態 7: 消えます
    at("e5", 8.48), // 状態 8: 解放できません
    at("e6", 3.12), // 状態 9: 読めませんでした
    at("e7", 2.73), // 状態 10: 下のように
    at("e8", 2.05), // 状態 11: 11 行目
    at("e9", 1.86), // 状態 12: 実行した経路
    at("e10", 0.81), // 状態 13: 早く戻る前に
    at("e10", 6.89), // 状態 14: free を足しました
    at("e11", 5.3), // 状態 15: 毎回
  ];
  const [
    code,
    alloc,
    ret,
    read,
    early,
    gone,
    lost,
    run,
    submit,
    info,
    path,
    fix,
    freed,
    tip,
  ] = c;
  return (
    <Shot camera={earlyCamera}>
      <EarlyView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m6: markP(frame, alloc, ret),
          region: partP(frame, alloc),
          arrow: lineP(frame, alloc),
          arrowHead: headP(frame, alloc),
          m13: markP(frame, ret, read),
          m10: markP(frame, read, info),
          m11: markP(frame, early),
          gone: goneP(frame, gone),
          lost: partP(frame, lost),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, info),
          info: swapInP(frame, info),
          headOut2: exitP(frame, path),
          headIn2: headInP(frame, path),
          headOut3: exitP(frame, fix),
          headIn3: headInP(frame, fix),
          infoOut: exitP(frame, fix),
          swapOut: exitP(frame, fix),
          swapIn: swapInP(frame, fix),
          mFree: markP(frame, fix + FRAMES.exit + FRAMES.enter),
          lostOut: exitP(frame, fix),
          back: partP(frame, fix),
          freed: boxP(frame, freed),
          freedLabel: partP(frame, freed + FRAMES.exit),
          tip: enterP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 6. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("s2"), // 項目 1
    at("s3"), // 項目 2
    at("s4"), // 項目 3
    at("s5"), // 項目 4
    at("s6"), // 項目 5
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
  forget: ForgetScene,
  grow: GrowScene,
  overwrite: OverwriteScene,
  early: EarlyScene,
  summary: SummaryScene,
};
