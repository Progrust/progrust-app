// c02-01 アドレスとポインタの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の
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
import AddressView, {
  camera as addressCamera,
  CODE_LINES as ADDRESS_CODE,
  codeKeep as addressKeep,
} from "./parts/AddressView";
import ChangeView, {
  camera as changeCamera,
  CODE_LINES as CHANGE_CODE,
  codeKeep as changeKeep,
} from "./parts/ChangeView";
import DerefView, {
  camera as derefCamera,
  CODE_LINES as DEREF_CODE,
  codeKeep as derefKeep,
} from "./parts/DerefView";
import MemoryView, { camera as memoryCamera } from "./parts/MemoryView";
import NullView, {
  camera as nullCamera,
  CODE_LINES as NULL_CODE,
  codeKeep as nullKeep,
} from "./parts/NullView";
import PointerView, {
  camera as pointerCamera,
  CODE_LINES as POINTER_CODE,
  codeKeep as pointerKeep,
} from "./parts/PointerView";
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

// ---- 2. メモリとアドレス
function MemoryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("m1", 1.74), // 状態 2: 1 バイトずつ
    at("m2", 1.29), // 状態 3: 番号
    at("m3", 6.03), // 状態 4: 16 進数
    at("m4"), // 状態 5: 見出し
    at("m5b", 3.44), // 状態 6: 場所を 4 つ
    at("m6", 2.61), // 状態 7: 先頭のアドレス
  ];
  const [boxes, numbers, callout, head, living, first] = c;
  const cells: Record<string, number> = {};
  for (let i = 0; i < 10; i++) {
    cells[`b${i}`] = partP(frame, boxes + i * 2);
    cells[`a${i}`] = partP(frame, numbers + i * 2);
  }
  return (
    <Shot camera={memoryCamera}>
      <MemoryView
        state={stateAt(frame, c)}
        p={{
          ...cells,
          callout: enterP(frame, callout),
          calloutOut: exitP(frame, head),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          living: partP(frame, living),
          first: partP(frame, first),
        }}
      />
    </Shot>
  );
}

// ---- 3. & と %p
function AddressScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは（コード）
    at("a2", 5.0), // 状態 3: 6 行目
    at("a4", 1.87), // 状態 4: %p
    at("a5", 1.13), // 状態 5: (void *)
    at("a6"), // 状態 6: 実行すると
    at("a8", 3.38), // 状態 7: アドレスは
  ];
  const [code, amp, format, cast, output, callout] = c;
  return (
    <Shot camera={addressCamera}>
      <AddressView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ADDRESS_CODE, [
          [amp, addressKeep(3)],
          [output, addressKeep(6)],
          [callout, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mAmp: markP(frame, amp, format),
          mFormat: markP(frame, format, cast),
          mCast: markP(frame, cast, output),
          output: enterP(frame, output),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 4. ポインタ型の変数
function PointerScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("p1"), // 状態 2: これは（コード）
    at("p2"), // 状態 3: 5 行目
    at("p3", 0.74), // 状態 4: int *
    at("p4"), // 状態 5: 右の図
    at("p5", 1.82), // 状態 6: 指す
  ];
  const [code, line5, type, boxes, arrow] = c;
  const callout = at("p3", 2.96); // int の変数
  const address = at("p4", 3.12); // 0x1004
  return (
    <Shot camera={pointerCamera}>
      <PointerView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, POINTER_CODE, [[line5, pointerKeep(3)]])}
        p={{
          code: enterP(frame, code),
          mAmp: markP(frame, line5, type),
          mType: markP(frame, type, boxes),
          callout: enterP(frame, callout),
          living: partP(frame, boxes),
          room: partP(frame, boxes + 6),
          address: partP(frame, address),
          line: lineP(frame, arrow),
          head: arrowHeadP(frame, arrow),
        }}
      />
    </Shot>
  );
}

// ---- 5. * で指す先を読み書きする
function DerefScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1", 2.48), // 状態 2: 6 行目
    at("r2", 0.39), // 状態 3: 指している
    at("r3"), // 状態 4: 5 行目
    at("r4"), // 状態 5: 見出し
    at("r5"), // 状態 6: 実行すると
    at("r6"), // 状態 7: living という名前
    at("r7"), // 状態 8: & は
  ];
  const [read, pointing, star, write, output, name, both] = c;
  const calloutA = at("r1", 6.05); // 指す先
  const star6 = at("r3", 2.44); // 6 行目
  const value = at("r4", 6.99); // 28 に
  return (
    <Shot camera={derefCamera}>
      <DerefView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, DEREF_CODE, [
          [read, derefKeep(2)],
          [star, derefKeep(4)],
          [write, derefKeep(5)],
          [output, derefKeep(6)],
          [name, derefKeep(7)],
          [both, undefined],
        ])}
        p={{
          mRead: markP(frame, read, star),
          calloutA: enterP(frame, calloutA),
          arrowPrimary: partBetween(frame, pointing, star),
          boxPrimary: Math.max(
            partBetween(frame, pointing, star),
            partBetween(frame, swapped(value), output),
          ),
          mStar5: markP(frame, star, write),
          mStar6: markP(frame, star6, write),
          headOut: exitP(frame, write),
          headIn: headInP(frame, write),
          calloutAOut: exitP(frame, write),
          mWrite: markP(frame, write, output),
          old: exitP(frame, value),
          value: partP(frame, swapped(value)),
          output: enterP(frame, output),
          outputOut: exitP(frame, both),
          calloutB: swapInP(frame, both),
        }}
      />
    </Shot>
  );
}

// ---- 6. 指す先を変える
function ChangeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c2"), // 状態 3: 7 行目
    at("c3"), // 状態 4: 8 行目
    at("c4", 0.83), // 状態 5: room の指す先
    at("c5"), // 状態 6: 9 行目
    at("c6"), // 状態 7: 実行すると
    at("c7"), // 状態 8: 見出し
    at("c8"), // 状態 9: 画面は変えない
  ];
  const [code, first, assign, room, second, output, head] = c;
  const living28 = at("c2", 5.0); // 28 に
  const moved = at("c3", 3.72); // bedroom のアドレス
  const bed20 = at("c5", 5.47); // 20 に
  const callout = at("c7", 1.1); // 指す先を変え
  const arrow = first + 12;
  return (
    <Shot camera={changeCamera}>
      <ChangeView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, CHANGE_CODE, [
          [first, changeKeep(3)],
          [assign, changeKeep(4)],
          [second, changeKeep(6)],
          [output, changeKeep(7)],
          [head, changeKeep(8)],
        ])}
        p={{
          code: enterP(frame, code),
          mFirst: markP(frame, first, assign),
          boxes: partP(frame, first),
          line: lineP(frame, arrow),
          head: arrowHeadP(frame, arrow),
          livingOld: exitP(frame, living28),
          livingNew: partP(frame, swapped(living28)),
          livingPrimary: partBetween(frame, swapped(living28), assign),
          mAssign: markP(frame, assign, second),
          roomOld: exitP(frame, moved),
          roomNew: partP(frame, swapped(moved)),
          move: progress(frame, moved, FRAMES.move, easeInOut),
          roomPrimary: partBetween(frame, room, second),
          mSecond: markP(frame, second, output),
          bedOld: exitP(frame, bed20),
          bedNew: partP(frame, swapped(bed20)),
          bedPrimary: partBetween(frame, swapped(bed20), output),
          output: enterP(frame, output),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          mSum7: markP(frame, head),
          mSum8: markP(frame, head),
          mSum9: markP(frame, head),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
        }}
      />
    </Shot>
  );
}

// ---- 7. NULL のポインタ
function NullScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n1"), // 状態 2: これは（コード）
    at("n2"), // 状態 3: 4 行目
    at("n4"), // 状態 4: 5 行目
    at("n5", 2.69), // 状態 5: 実行すると
    at("n8", 1.52), // 状態 6: メモリの検査
    at("n10"), // 状態 7: 見出し
  ];
  const [code, init, read, run, report, head] = c;
  const nothing = at("n4", 4.29); // 指す先が無い
  const reportIn = at("n8", 2.73); // 下のように
  const callout = at("n10", 3.41); // if で
  return (
    <Shot camera={nullCamera}>
      <NullView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, NULL_CODE, [
          [init, nullKeep(3)],
          [read, nullKeep(4)],
          [head, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mNull: markP(frame, init, read),
          room: partP(frame, init),
          error: markP(frame, read),
          nothing: partP(frame, nothing),
          run: enterP(frame, run),
          runOut: exitP(frame, report),
          report: enterP(frame, reportIn),
          reportOut: exitP(frame, head),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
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
  memory: MemoryScene,
  address: AddressScene,
  pointer: PointerScene,
  deref: DerefScene,
  change: ChangeScene,
  null: NullScene,
  summary: SummaryScene,
};
