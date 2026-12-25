// c02-06 構造体とポインタの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import ArrowView, {
  camera as arrowCamera,
  CODE_LINES as ARROW_CODE,
  codeKeep as arrowKeep,
} from "./parts/ArrowView";
import HeapView, {
  camera as heapCamera,
  CODE_LINES as HEAP_CODE,
  codeKeep as heapKeep,
  USE_LINES as HEAP_USE,
  useKeep as heapUseKeep,
} from "./parts/HeapView";
import MemberView, {
  camera as memberCamera,
  CODE_LINES as MEMBER_CODE,
  codeKeep as memberKeep,
} from "./parts/MemberView";
import NocopyView, {
  camera as nocopyCamera,
  CODE_LINES as NOCOPY_CODE,
  codeKeep as nocopyKeep,
} from "./parts/NocopyView";
import PassView, {
  camera as passCamera,
  CODE_LINES as PASS_CODE,
  codeKeep as passKeep,
} from "./parts/PassView";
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
  const subtitle = at("t2"); // メンバーの読み書き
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

// ---- 2. 構造体を指すポインタと ->
function ArrowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは（コード）
    at("a2"), // 状態 3: 9 行目で
    at("a3"), // 状態 4: 10 行目では
    at("a4"), // 状態 5: 11 行目の
    at("a4", 7.71), // 状態 6: 45 に
    at("a5"), // 状態 7: 丸括弧を
    at("a7"), // 状態 8: 12 行目の
    at("a7", 8.82), // 状態 9: 50 に
    at("a8"), // 状態 10: 13 行目でも
    at("a8", 3.86), // 状態 11: 実行すると
    at("a9"), // 状態 12: 構造体の変数には
  ];
  const [code, hat, amp, deref, to45, paren, arrow, to50, read, run, rule] = c;
  const toPointer = at("a3", 2.72); // p に入れます
  return (
    <Shot camera={arrowCamera}>
      <ArrowView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ARROW_CODE, [
          [hat, arrowKeep(3)],
          [amp, arrowKeep(4)],
          [deref, arrowKeep(5)],
          [arrow, arrowKeep(8)],
          [read, arrowKeep(10)],
          [rule, arrowKeep(12)],
        ])}
        p={{
          code: enterP(frame, code),
          hat: partP(frame, hat),
          mAmp: markP(frame, amp, deref),
          ptr: partP(frame, amp),
          line: lineP(frame, toPointer),
          head: arrowHeadP(frame, toPointer),
          mDeref: markP(frame, deref, to45),
          outline: partP(frame, deref) * (1 - exitP(frame, read)),
          old40: exitP(frame, to45),
          new45: nextP(frame, to45),
          calloutA: enterP(frame, paren),
          calloutAOut: exitP(frame, arrow),
          headOut2: exitP(frame, arrow),
          headIn2: headInP(frame, arrow),
          mArrow: markP(frame, arrow, to50),
          old45: exitP(frame, to50),
          new50: nextP(frame, to50),
          mName: markP(frame, read, run),
          mRows: markP(frame, read, run),
          output: enterP(frame, run),
          outputOut: exitP(frame, rule),
          calloutB: swapInP(frame, rule),
        }}
      />
    </Shot>
  );
}

// ---- 3. 関数から書き換える
function PassScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("p1"), // 状態 2: これは（コード）
    at("p2", 4.26), // 状態 3: 関数の中のコピーだけが
    at("p3"), // 状態 4: 今度は
    at("p4"), // 状態 5: 受け取るのは
    at("p5"), // 状態 6: 9 行目では
    at("p5", 5.12), // 状態 7: 書き込みます
    at("p6"), // 状態 8: 実行すると
  ];
  const [code, copy, address, receive, line9, write, run] = c;
  const amp = at("p3", 2.78); // hat のアドレス
  const toHat = at("p4", 5.22); // main の hat を
  const fifteen = at("p5", 2.99); // n の 15
  return (
    <Shot camera={passCamera}>
      <PassView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, PASS_CODE, [
          [address, passKeep(4)],
          [receive, passKeep(5)],
          [line9, passKeep(6)],
          [run, passKeep(8)],
        ])}
        p={{
          code: enterP(frame, code),
          callout: enterP(frame, copy),
          calloutOut: exitP(frame, address),
          main: partP(frame, address),
          mAmp: markP(frame, amp, receive),
          mParam: markP(frame, receive, line9),
          callee: partP(frame, receive),
          line: lineP(frame, toHat),
          head: arrowHeadP(frame, toHat),
          headOut2: exitP(frame, line9),
          headIn2: headInP(frame, line9),
          mRead1: markP(frame, line9, write),
          mRead2: markP(frame, line9, write),
          n: partP(frame, fifteen),
          old40: exitP(frame, write),
          new55: nextP(frame, write),
          outline: partP(frame, write),
          output: enterP(frame, run),
        }}
      />
    </Shot>
  );
}

// ---- 4. コピーを避ける
function NocopyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n1"), // 状態 2: これは（コード）
    at("n2", 4.17), // 状態 3: 14 行目では
    at("n3", 2.62), // 状態 4: hat の値を
    at("n4"), // 状態 5: アドレスを渡すなら
    at("n5", 4.67), // 状態 6: 書き換えることも
    at("n6"), // 状態 7: そこで
    at("n6", 3.92), // 状態 8: p を通して
  ];
  const [code, line14, value, address, write, guard, through] = c;
  return (
    <Shot camera={nocopyCamera}>
      <NocopyView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, NOCOPY_CODE, [
          [line14, nocopyKeep(3)],
          [write, nocopyKeep(6)],
          [guard, nocopyKeep(7)],
        ])}
        p={{
          code: enterP(frame, code),
          mAmp: markP(frame, line14, value),
          value: partP(frame, value),
          valueSize: partP(frame, at("n3", 6.82)), // 20 バイト
          address: partP(frame, address),
          addressSize: partP(frame, at("n4", 2.28)), // 8 バイト
          calloutA: enterP(frame, write),
          headOut2: exitP(frame, guard),
          headIn2: headInP(frame, guard),
          mConst: markP(frame, guard, through),
          calloutAOut: exitP(frame, through),
          calloutB: swapInP(frame, through),
        }}
      />
    </Shot>
  );
}

// ---- 5. ポインタのメンバー
function MemberScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("m1", 3.49), // 状態 2: 毎日編んだ
    at("m2"), // 状態 3: メンバーの days
    at("m2", 2.72), // 状態 4: もう 1 つの rows
    at("m3", 5.07), // 状態 5: ポインタにしておけば
    at("m4"), // 状態 6: これは
    at("m5"), // 状態 7: 10 行目では
    at("m6"), // 状態 8: 11 行目で
    at("m6", 2.41), // 状態 9: ヒープに
    at("m6", 3.88), // 状態 10: アドレスを
    at("m7"), // 状態 11: diary の中に
    at("m8"), // 状態 12: 15 行目の
    at("m8", 8.42), // 状態 13: 16 行目で
    at("m9", 9.16), // 状態 14: 17 行目で
  ];
  const [diary, days, rows, later, swap, init, alloc, heap, point, outside] = c;
  const [write, read, free] = c.slice(10);
  const nullText = at("m5", 5.67); // NULL を
  const list = at("m7", 4.28); // 段数の並びは
  const twenty = at("m8", 7.32); // 20 を
  const release = at("m9", 11.57); // 解放します
  return (
    <Shot camera={memberCamera}>
      <MemberView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, MEMBER_CODE, [
          [init, memberKeep(7)],
          [alloc, memberKeep(8)],
          [write, memberKeep(12)],
          [read, memberKeep(13)],
          [free, memberKeep(14)],
        ])}
        p={{
          code: enterP(frame, diary),
          mDays: markP(frame, days, rows),
          mRows: markP(frame, rows, later),
          callout: enterP(frame, later),
          calloutOut: exitP(frame, swap),
          codeOut: exitP(frame, swap),
          codeMember: swapInP(frame, swap),
          mInit: markP(frame, init, alloc),
          stack: partP(frame, init),
          null: partP(frame, nullText),
          mCalloc: markP(frame, alloc, heap),
          heap: partP(frame, heap),
          nullOut: exitP(frame, point),
          dot: nextP(frame, point),
          line: lineP(frame, point + FRAMES.exit),
          head: arrowHeadP(frame, point + FRAMES.exit),
          headOut2: exitP(frame, outside),
          headIn2: headInP(frame, outside),
          outline: partP(frame, list),
          first: partP(frame, write),
          mWrite: markP(frame, write, read),
          old0: exitP(frame, twenty),
          new20: nextP(frame, twenty),
          mRead: markP(frame, read, free),
          output: enterP(frame, read),
          outputOut: exitP(frame, free),
          outlineOut: exitP(frame, free),
          headOut3: exitP(frame, free),
          headIn3: headInP(frame, free),
          mFree: markP(frame, free),
          freed: goneP(frame, release),
        }}
      />
    </Shot>
  );
}

// ---- 6. 構造体をヒープに置く
function HeapScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("h1", 3.39), // 状態 2: 関数から戻った
    at("h2"), // 状態 3: これは
    at("h3"), // 状態 4: 10 行目で
    at("h3", 3.32), // 状態 5: 構造体 1 つ分
    at("h3", 6.17), // 状態 6: アドレスを
    at("h4", 3.76), // 状態 7: 14 行目の
    at("h5"), // 状態 8: 15 行目では
    at("h5", 2.73), // 状態 9: 別に確保し
    at("h5", 4.09), // 状態 10: アドレスを
    at("h6"), // 状態 11: これで
    at("h7"), // 状態 12: 2 つ目の確保
    at("h8"), // 状態 13: 次は
    at("h8", 2.78), // 状態 14: 20 行目で
    at("h8", 6.02), // 状態 15: 21 行目で
    at("h9"), // 状態 16: 使い終わったら
    at("h9", 5.49), // 状態 17: 22 行目で
    at("h9", 8.55), // 状態 18: 23 行目で
    at("h10"), // 状態 19: 構造体を先に
  ];
  const [later, code, malloc, struct, pointer, days, rows, cells, point] = c;
  const [linked, fail, swap, write, read, done, freeRows, freeDiary, order] =
    c.slice(9);
  const value = at("h4", 8.02); // 値を入れます
  const toStruct = at("h6", 1.78); // 構造体を指し
  const toCells = at("h6", 4.67); // 並びを指す
  const line17 = at("h7", 4.27); // 17 行目で
  const twenty = at("h8", 5.01); // 20 を入れ
  return (
    <Shot camera={heapCamera}>
      <HeapView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, HEAP_CODE, [
          [malloc, heapKeep(4)],
          [days, heapKeep(7)],
          [rows, heapKeep(8)],
          [linked, heapKeep(11)],
          [fail, heapKeep(12)],
        ])}
        useDim={dimAt(frame, HEAP_USE, [
          [write, heapUseKeep(14)],
          [read, heapUseKeep(15)],
          [done, heapUseKeep(16)],
        ])}
        p={{
          calloutA: enterP(frame, later),
          calloutAOut: exitP(frame, code),
          code: swapInP(frame, code),
          mMalloc: markP(frame, malloc, struct),
          heap: partP(frame, struct),
          stack: partP(frame, pointer),
          line1: lineP(frame, pointer + 6),
          head1: arrowHeadP(frame, pointer + 6),
          mDays: markP(frame, days, rows),
          days: partP(frame, value),
          mRows: markP(frame, rows, cells),
          cells: partP(frame, cells),
          dot2: partP(frame, point),
          line2: lineP(frame, point + 6),
          head2: arrowHeadP(frame, point + 6),
          glow1: partP(frame, toStruct),
          glow2: partP(frame, toCells),
          glowOut: exitP(frame, fail),
          mFreeEarly: markP(frame, line17, swap),
          codeOut: exitP(frame, swap),
          codeUse: swapInP(frame, swap),
          mWrite: markP(frame, write, read),
          old0: exitP(frame, twenty),
          new20: nextP(frame, twenty),
          mRead: markP(frame, read, done),
          output: enterP(frame, read),
          outputOut: exitP(frame, done),
          headOut2: exitP(frame, done),
          headIn2: headInP(frame, done),
          mFreeRows: markP(frame, freeRows, order),
          freedRows: goneP(frame, freeRows),
          mFreeDiary: markP(frame, freeDiary, order),
          freedStruct: goneP(frame, freeDiary),
          arrowOut: exitP(frame, freeDiary),
          calloutB: enterP(frame, order),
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
  arrow: ArrowScene,
  pass: PassScene,
  nocopy: NocopyScene,
  member: MemberScene,
  heap: HeapScene,
  summary: SummaryScene,
};
