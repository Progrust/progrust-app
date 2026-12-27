// c03-06 無効になるポインタの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import AddView, { camera as addCamera } from "./parts/AddView";
import IndexView, { camera as indexCamera } from "./parts/IndexView";
import MoveView, { camera as moveCamera } from "./parts/MoveView";
import ShapeView, { camera as shapeCamera } from "./parts/ShapeView";
import StayView, { camera as stayCamera } from "./parts/StayView";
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

// マーカー。start で描き、end（省ける）で消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 箱が破線になる・矢印が赤くなるのは、重ね合わせで 16 フレーム。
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

// 矢印の先が別の領域へ移る（30 フレーム）。
function moveP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.move, easeInOut);
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t1", 3.29); // 前のポインタ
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

// ---- 2. 領域が移ったとき
function MoveScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3 の中で、下の段の箱の後に引く bag の矢印（m2 の「バッグが」）。
  const bagArrow = at("m2", 7.9);
  // 状態 8 の中で、17 行目のマーカーの後に動く bag の矢印の先（m5 の「新しいアドレス」）。
  const bagMove = at("m5", 1.72);
  const c = [
    at("m1"), // 状態 2: これは
    at("m2", 1.6), // 状態 3: 二個分
    at("m3", 0.94), // 状態 4: ヘビー
    at("m4", 0.83), // 状態 5: リアロック
    at("m4", 5.96), // 状態 6: 新しい領域
    at("m4", 8.67), // 状態 7: 解放されました
    at("m5"), // 状態 8: 17 行目
    at("m5", 7.8), // 状態 9: ダングリングポインタ
    at("m6"), // 状態 10: 18 行目
    at("m6", 4.86), // 状態 11: ゼロが
    at("m8", 2.73), // 状態 12: 下のように
    at("m10"), // 状態 13: 報告のつづき
    at("m10", 3.41), // 状態 14: 12 行目
  ];
  const [
    code,
    lower,
    heavy,
    realloc,
    upper,
    freed,
    line17,
    bad,
    print,
    run,
    submit,
    freedOut,
    again,
  ] = c;
  return (
    <Shot camera={moveCamera}>
      <MoveView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          lower: partP(frame, lower),
          count: partP(frame, lower + 6),
          bag: partP(frame, lower + 12),
          bagLine: lineP(frame, bagArrow),
          bagHead: headP(frame, bagArrow),
          m11: markP(frame, heavy, realloc),
          heavy: partP(frame, heavy),
          heavyLine: lineP(frame, heavy + 6),
          heavyHead: headP(frame, heavy + 6),
          m12: markP(frame, realloc, line17),
          upper: partP(frame, upper),
          freed: boxP(frame, freed),
          m17: markP(frame, line17, print),
          move: moveP(frame, bagMove),
          bad: boxP(frame, bad),
          m18: markP(frame, print, again),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, freedOut),
          freedOut: swapInP(frame, freedOut),
          m12again: markP(frame, again),
          headOut2: exitP(frame, again),
          headIn2: headInP(frame, again),
        }}
      />
    </Shot>
  );
}

// ---- 3. 領域が移らなかったとき
function StayScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1", 0.63), // 状態 2: 同じコード
    at("k1", 4.52), // 状態 3: 4 個分
    at("k2", 2.4), // 状態 4: 元の場所のまま
    at("k2", 6.74), // 状態 5: 342
    at("k3", 1.05), // 状態 6: 342 が
    at("k5", 2.73), // 状態 7: 下のように
    at("k6", 0.65), // 状態 8: 18 行目
    at("k7", 4.92), // 状態 9: 無効
    at("k8", 3.64), // 状態 10: realloc が返した
  ];
  const [code, four, grow, outline, run, submit, print, bad, tip] = c;
  return (
    <Shot camera={stayCamera}>
      <StayView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m12: markP(frame, four, print),
          extra: partP(frame, grow),
          outline: partP(frame, outline),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          m18: markP(frame, print),
          headOut2: exitP(frame, bad),
          headIn2: headInP(frame, bad),
          outlineOut: exitP(frame, bad),
          bad: boxP(frame, bad),
          submitOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 4. 伸びる配列に要素を加える
function AddScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 5 の中で、38 行目のマーカーの後に出す heavy の箱と矢印（a3 の「二個目」）。
  const heavyArrow = at("a3", 1.38);
  const c = [
    at("a1"), // 状態 2: 次は
    at("a2"), // 状態 3: 構造体の bag
    at("a2", 6.22), // 状態 4: 長さも容量も 4
    at("a3"), // 状態 5: 38 行目
    at("a3", 4.73), // 状態 6: 39 行目
    at("a4", 7.96), // 状態 7: 領域が移りました
    at("a5", 2.02), // 状態 8: bag の中身
    at("a5", 4.86), // 状態 9: heavy
    at("a6"), // 状態 10: 43 行目
    at("a6", 5.01), // 状態 11: ゼロが
    at("a8", 2.73), // 状態 12: 下のように
    at("a9", 7.05), // 状態 13: 39 行目
    at("a10", 0.6), // 状態 14: 空きがあるとき
    at("a10", 5.46), // 状態 15: 空きが無いとき
  ];
  const [
    code,
    base,
    fours,
    line38,
    add,
    upper,
    move,
    bad,
    print,
    run,
    submit,
    cause,
    room,
    warn,
  ] = c;
  return (
    <Shot camera={addCamera}>
      <AddView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          base: partP(frame, base),
          fours: partP(frame, fours),
          m38: markP(frame, line38, add),
          heavy: partP(frame, heavyArrow),
          heavyLine: lineP(frame, heavyArrow + 6),
          heavyHead: headP(frame, heavyArrow + 6),
          m39: markP(frame, add, print),
          upper: partP(frame, upper),
          // 新しい領域が現れてから、下の段が解放された形になる。
          freed: boxP(frame, upper + 12),
          // weights の矢印、capacity、327、length の順に、6 フレームずつずらす。
          move: moveP(frame, move),
          capacity8: partP(frame, move + 6),
          added: partP(frame, move + 12),
          length5: partP(frame, move + 18),
          bad: boxP(frame, bad),
          m43: markP(frame, print),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          m39again: markP(frame, cause),
          headOut2: exitP(frame, room),
          headIn2: headInP(frame, room),
          submitOut: exitP(frame, room),
          warn: enterP(frame, warn),
        }}
      />
    </Shot>
  );
}

// ---- 5. 添字で覚える
function IndexScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 6 の中で、マーカーの後に囲む 342 の箱（x3 の「342」）。
  const value = at("x3", 5.13);
  const c = [
    at("x1", 4.4), // 状態 2: これは
    at("x1", 6.7), // 状態 3: 添字の 1
    at("x2"), // 状態 4: 39 行目
    at("x2", 5.59), // 状態 5: 2 個目の添字
    at("x3"), // 状態 6: 43 行目
    at("x4", 1.05), // 状態 7: 342 が
    at("x5", 2.11), // 状態 8: 加え終わった後
  ];
  const [code, heavy, add, label, read, run, tip] = c;
  return (
    <Shot camera={indexCamera}>
      <IndexView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m38: markP(frame, heavy, add),
          heavy: partP(frame, heavy),
          m39: markP(frame, add, read),
          upper: partP(frame, add),
          freed: boxP(frame, add + 8),
          move: moveP(frame, add + 16),
          values: partP(frame, add + 22),
          indexLabel: partP(frame, label),
          m43: markP(frame, read),
          outline: partP(frame, value),
          run: enterP(frame, run),
          runOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 6. 3 つに共通の形
function ShapeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 6 の中で、上の帯の後に出す下の帯（c5 の「ポインタだけ」）。
  const lower = at("c5", 2.37);
  const c = [
    at("c1", 4.07), // 状態 2: 指す先と
    at("c2", 1.18), // 状態 3: ローカル変数
    at("c3", 1.27), // 状態 4: ヒープの領域
    at("c4", 1.12), // 状態 5: 広げる前の領域
    at("c5", 0.61), // 状態 6: 指す先が先に
    at("c5", 6.52), // 状態 7: 長く生きている
    at("c6", 5.41), // 状態 8: 確かめましょう
  ];
  const [head, row1, row2, row3, upper, red, tip] = c;
  return (
    <Shot camera={shapeCamera}>
      <ShapeView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, head),
          r1: enterP(frame, row1),
          r2: enterP(frame, row2),
          r3: enterP(frame, row3),
          upper: enterP(frame, upper),
          lower: enterP(frame, lower),
          red: boxP(frame, red),
          tip: enterP(frame, tip),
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
  move: MoveScene,
  stay: StayScene,
  add: AddScene,
  index: IndexScene,
  shape: ShapeScene,
  summary: SummaryScene,
};
