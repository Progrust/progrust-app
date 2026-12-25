// c02-08 文字列とヒープの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import CheckView, {
  camera as checkCamera,
  CODE_LINES as CHECK_CODE,
  codeKeep as checkKeep,
} from "./parts/CheckView";
import CompareView, {
  camera as compareCamera,
  CODE_LINES as COMPARE_CODE,
  codeKeep as compareKeep,
} from "./parts/CompareView";
import CopyView, {
  camera as copyCamera,
  CODE_LINES as COPY_CODE,
  codeKeep as copyKeep,
} from "./parts/CopyView";
import JoinView, {
  camera as joinCamera,
  CODE_LINES as JOIN_CODE,
  codeKeep as joinKeep,
} from "./parts/JoinView";
import LiteralView, {
  camera as literalCamera,
  CODE_LINES as LITERAL_CODE,
  codeKeep as literalKeep,
} from "./parts/LiteralView";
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
  const subtitle = at("t2"); // 文字列を写す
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

// ---- 2. 文字列リテラルは書き換えられない
function LiteralScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("l1"), // 状態 2: これは
    at("l2"), // 状態 3: 4 行目
    at("l2", 5.41), // 状態 4: 5 行目
    at("l3", 2.43), // 状態 5: 何も出力されずに
    at("l5", 1.52), // 状態 6: メモリの検査
    at("l7", 1.25), // 状態 7: 書き換えてはいけません
    at("l8", 2.8), // 状態 8: const
    at("l8", 5.68), // 状態 9: 5 行目
  ];
  const [code, fourth, fifth, run, runOut, ng, callout, again] = c;
  const report = at("l5", 2.73); // 下のように
  return (
    <Shot camera={literalCamera}>
      <LiteralView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, LITERAL_CODE, [
          [fourth, literalKeep(3)],
          [fifth, literalKeep(4)],
          [callout, literalKeep(8)],
          [again, literalKeep(9)],
        ])}
        p={{
          code: enterP(frame, code),
          mHama: markP(frame, fourth, fifth),
          figure: partP(frame, fourth),
          line: lineP(frame, fourth + 6),
          head: arrowHeadP(frame, fourth + 6),
          mWrite: markP(frame, fifth, callout),
          primary: partP(frame, fifth),
          run: enterP(frame, run),
          runOut: exitP(frame, runOut),
          report: enterP(frame, report),
          ng: partP(frame, ng),
          reportOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
          mAgain: markP(frame, again),
        }}
      />
    </Shot>
  );
}

// ---- 3. 文字列を複製する
function CopyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c2"), // 状態 2: これは
    at("c2", 0.6), // 状態 3: 文字列の name
    at("c3"), // 状態 4: 7 行目
    at("c4", 5.78), // 状態 5: '\0' の分を足して
    at("c5", 5.71), // 状態 6: 8 行目
    at("c6"), // 状態 7: 11 行目
    at("c6", 4.64), // 状態 8: 1 つ目
    at("c7", 3.26), // 状態 9: 複製にはなりません
    at("c8", 2.25), // 状態 10: 12 行目
    at("c8", 5.31), // 状態 11: 出力
    at("c9", 1.07), // 状態 12: 14 行目
  ];
  const [code, upper, lower, bytes, check, write, args] = c;
  const [callout, change, output, free] = c.slice(7);
  const written = at("c6", 9.64); // 順に写されます
  // 下の段の i 番目の箱の値が替わり始める位置（5 フレームずつずらす）。
  const box = (i: number) => written + 5 * i;
  return (
    <Shot camera={copyCamera}>
      <CopyView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, COPY_CODE, [
          [lower, copyKeep(4)],
          [check, copyKeep(6)],
          [write, copyKeep(7)],
          [change, copyKeep(10)],
          [output, copyKeep(11)],
          [free, copyKeep(12)],
        ])}
        p={{
          code: enterP(frame, code),
          upper: partP(frame, upper),
          line1: lineP(frame, upper + 6),
          head1: arrowHeadP(frame, upper + 6),
          headOut2: exitP(frame, lower),
          headIn2: headInP(frame, lower),
          mSize: markP(frame, lower, check),
          lower: partP(frame, lower),
          line2: lineP(frame, lower + 6),
          head2: arrowHeadP(frame, lower + 6),
          bytes: partP(frame, bytes),
          mNull: markP(frame, check, write),
          headOut3: exitP(frame, write),
          headIn3: headInP(frame, write),
          mStrcpy: markP(frame, write, args),
          mArgs: markP(frame, args, change),
          q0: exitP(frame, box(0)),
          q1: exitP(frame, box(1)),
          q2: exitP(frame, box(2)),
          q3: exitP(frame, box(3)),
          q4: exitP(frame, box(4)),
          v0: nextP(frame, box(0)),
          v1: nextP(frame, box(1)),
          v2: nextP(frame, box(2)),
          v3: nextP(frame, box(3)),
          v4: nextP(frame, box(4)),
          callout: enterP(frame, callout),
          calloutOut: exitP(frame, change),
          mWrite: markP(frame, change, free),
          hOut: exitP(frame, change),
          yIn: nextP(frame, change),
          outline: partP(frame, change + FRAMES.exit),
          output: enterP(frame, output),
          mFree: markP(frame, free),
          freed: goneP(frame, free),
          bytesOut: exitP(frame, free),
          freedText: nextP(frame, free),
        }}
      />
    </Shot>
  );
}

// ---- 4. 書き込み先の大きさを確かめる
function CheckScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k2"), // 状態 2: これは
    at("k2", 2.95), // 状態 3: sign に入るときだけ
    at("k3"), // 状態 4: 8 行目
    at("k3", 3.21), // 状態 5: 書き込み先の sign
    at("k4", 2.56), // 状態 6: 8 文字なので
    at("k4", 8.93), // 状態 7: 入りません
    at("k5", 2.51), // 状態 8: 12 行目
    at("k6"), // 状態 9: sign は配列
    at("k6", 4.64), // 状態 10: malloc
    at("k7"), // 状態 11: 確保した大きさ
  ];
  const [code, sign, line8, size, need, ng, line12, array, malloc, keep] = c;
  const needMark = at("k3", 1.86); // 必要な大きさ
  const output = at("k5", 4.32); // 出力されます
  // 箱は左から 4 フレームずつずらして現れる。
  const boxes = (key: string, count: number, start: number) =>
    Object.fromEntries(
      Array.from({ length: count }, (_, i) => [
        `${key}${i}`,
        partP(frame, start + 4 * i),
      ]),
    );
  return (
    <Shot camera={checkCamera}>
      <CheckView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, CHECK_CODE, [
          [sign, checkKeep(3)],
          [line8, checkKeep(4)],
          [line12, checkKeep(8)],
          [array, checkKeep(9)],
        ])}
        p={{
          code: enterP(frame, code),
          mStrcpy: markP(frame, sign, line8),
          lower: partP(frame, sign),
          ...boxes("s", 8, sign),
          headOut2: exitP(frame, line8),
          headIn2: headInP(frame, line8),
          mNeed: markP(frame, needMark, line12),
          mSizeof: markP(frame, size, line12),
          upper: partP(frame, need),
          ...boxes("u", 9, need),
          ng: partP(frame, ng),
          mFull: markP(frame, line12, array),
          output: enterP(frame, output),
          outputOut: exitP(frame, array),
          mSign: markP(frame, array),
          mSizeof2: markP(frame, array),
          callout: swapInP(frame, malloc),
          headOut3: exitP(frame, keep),
          headIn3: headInP(frame, keep),
        }}
      />
    </Shot>
  );
}

// ---- 5. 文字列をつなぐ
function JoinScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("j1", 3.6), // 状態 2: これは
    at("j2"), // 状態 3: 8 行目
    at("j2", 7.8), // 状態 4: 4 と 4 と 1
    at("j3"), // 状態 5: 13 行目
    at("j4"), // 状態 6: 14 行目
    at("j5", 1.46), // 状態 7: h に変わり
    at("j5", 6.49), // 状態 8: 出力
    at("j6", 1.86), // 状態 9: いきなり
    at("j6b", 0.59), // 状態 10: はじめの 1 つ
    at("j7", 4.59), // 状態 11: つないだ後の大きさ
  ];
  const [code, sizes, bytes, first, search, change] = c;
  const [output, never, start, total] = c.slice(6);
  const kita = at("j3", 2.88); // kita を写します
  const zero = at("j3", 4.94); // '\0' は
  const found = at("j4", 2.17); // '\0' を先頭から探し
  const last = at("j5", 3.3); // 新しい
  // 箱の値が替わり始める位置。1〜4 つ目と 6〜8 つ目は、5 フレームずつずらす。
  const head = (i: number) => kita + 5 * i;
  const tail = (i: number) => change + 5 * i;
  return (
    <Shot camera={joinCamera}>
      <JoinView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, JOIN_CODE, [
          [sizes, joinKeep(3)],
          [first, joinKeep(5)],
          [search, joinKeep(6)],
          [output, joinKeep(8)],
          [never, joinKeep(9)],
          [start, joinKeep(10)],
          [total, joinKeep(11)],
        ])}
        p={{
          code: enterP(frame, code),
          mFirst: markP(frame, code + FRAMES.enter, sizes),
          mHead: markP(frame, sizes, first),
          mTail: markP(frame, sizes, first),
          figure: partP(frame, sizes),
          line: lineP(frame, sizes + 6),
          head: arrowHeadP(frame, sizes + 6),
          bytes: partP(frame, bytes),
          mStrcpy: markP(frame, first, search),
          q0: exitP(frame, head(0)),
          q1: exitP(frame, head(1)),
          q2: exitP(frame, head(2)),
          q3: exitP(frame, head(3)),
          v0: nextP(frame, head(0)),
          v1: nextP(frame, head(1)),
          v2: nextP(frame, head(2)),
          v3: nextP(frame, head(3)),
          q4: exitP(frame, zero),
          v4: nextP(frame, zero),
          mStrcat: markP(frame, search, start),
          outline: partP(frame, found),
          zeroOut: exitP(frame, tail(0)),
          w0: nextP(frame, tail(0)),
          q5: exitP(frame, tail(1)),
          q6: exitP(frame, tail(2)),
          q7: exitP(frame, tail(3)),
          w1: nextP(frame, tail(1)),
          w2: nextP(frame, tail(2)),
          w3: nextP(frame, tail(3)),
          q8: exitP(frame, last),
          w4: nextP(frame, last),
          move: progress(frame, last, FRAMES.move, easeInOut),
          output: enterP(frame, output),
          outputOut: exitP(frame, never),
          callout: swapInP(frame, never),
          outlineOut: exitP(frame, never),
          headOut2: exitP(frame, start),
          headIn2: headInP(frame, start),
          mStrcpy2: markP(frame, start, total),
          mHead2: markP(frame, total),
          mTail2: markP(frame, total),
        }}
      />
    </Shot>
  );
}

// ---- 6. 文字列を比べる
function CompareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("p1", 3.78), // 状態 2: これは
    at("p2", 2.59), // 状態 3: 8 行目
    at("p2", 5.67), // 状態 4: 先頭の文字から順に
    at("p3", 2.93), // 状態 5: 出力されます
    at("p4", 1.35), // 状態 6: == 0
    at("p5"), // 状態 7: strcmp を使わずに
    at("p6"), // 状態 8: 中身が違うとき
    at("p7", 0.71), // 状態 9: hama と yama
    at("p7", 1.91), // 状態 10: 逆に渡すと
    at("p7", 6.56), // 状態 11: 負か 0 か正か
  ];
  const [code, call, order, output, zero, address, table, r1, r2, r3] = c;
  const inside = at("p5", 4.17); // 中身ではなく
  const addresses = at("p5", 5.26); // アドレスを比べます
  return (
    <Shot camera={compareCamera}>
      <CompareView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, COMPARE_CODE, [
          [call, compareKeep(3)],
          [output, compareKeep(5)],
          [zero, compareKeep(6)],
        ])}
        p={{
          code: enterP(frame, code),
          mStrcmp: markP(frame, call, zero),
          figure: partP(frame, call),
          line: lineP(frame, call + 6),
          head: arrowHeadP(frame, call + 6),
          // 上下の同じ位置の箱の輪郭を、6 フレームずつずらして出す。
          o0: partP(frame, order),
          o1: partP(frame, order + 6),
          o2: partP(frame, order + 12),
          o3: partP(frame, order + 18),
          o4: partP(frame, order + 24),
          output: enterP(frame, output),
          mZero: markP(frame, zero, address),
          mStrcmp2: markP(frame, table),
          headOut2: exitP(frame, address),
          headIn2: headInP(frame, address),
          outlineOut: exitP(frame, address),
          outputOut: exitP(frame, inside),
          callout: swapInP(frame, inside),
          address: partP(frame, addresses),
          headOut3: exitP(frame, table),
          headIn3: headInP(frame, table),
          figureOut: exitP(frame, table),
          calloutOut: exitP(frame, table),
          table: swapInP(frame, table),
          r1: enterP(frame, r1),
          r2: enterP(frame, r2),
          r3: enterP(frame, r3),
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
  literal: LiteralScene,
  copy: CopyScene,
  check: CheckScene,
  join: JoinScene,
  compare: CompareScene,
  summary: SummaryScene,
};
