// c01-09 文字列の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の動きを
// 足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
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
import ArrayView, {
  camera as arrayCamera,
  CODE_LINES as ARRAY_CODE,
  codeKeep as arrayKeep,
} from "./parts/ArrayView";
import LengthView, {
  camera as lengthCamera,
  CODE_LINES as LENGTH_CODE,
  codeKeep as lengthKeep,
} from "./parts/LengthView";
import ReadView, {
  camera as readCamera,
  CODE_LINES as READ_CODE,
  codeKeep as readKeep,
} from "./parts/ReadView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import WalkView, {
  camera as walkCamera,
  CODE_LINES as WALK_CODE,
  codeKeep as walkKeep,
} from "./parts/WalkView";
import WidthView, {
  camera as widthCamera,
  CODE_LINES as WIDTH_CODE,
  codeKeep as widthKeep,
} from "./parts/WidthView";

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

// マーカー。start で描き、end（省ける）で進み具合を 0 に戻して消す。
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

// ---- 2. 文字列と終端の '\0'
function ArrayScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは（コード）
    at("a2", 0.68), // 状態 3: "Kuro"
    at("a3", 4.83), // 状態 4: 右の図
    at("a4", 1.9), // 状態 5: 5 つ
    at("a5"), // 状態 6: 見出し
    at("a6", 1.57), // 状態 7: 覚えていない
    at("a7"), // 状態 8: 4 行目のほかを淡くする
    at("a8"), // 状態 9: 5 行目
  ];
  const [code, literal, fig, index, head, calloutB, , format] = c;
  const chars = at("a3", 7.2); // 1 文字ずつ
  const nul = at("a4", 4.96); // '\0'
  const calloutA = at("a5", 5.86); // 値は 0
  const brackets = at("a7", 6.99); // 要素数も
  const output = at("a8", 7.89); // 順に出力します
  return (
    <Shot camera={arrayCamera}>
      <ArrayView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          ARRAY_CODE,
          [3, 6, 8, 9].map((s) => [c[s - 2], arrayKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          mLiteral: markP(frame, literal, fig),
          fig: partP(frame, fig),
          c0: partP(frame, chars),
          c1: partP(frame, chars + 5),
          c2: partP(frame, chars + 10),
          c3: partP(frame, chars + 15),
          i0: partP(frame, index),
          i1: partP(frame, index + 4),
          i2: partP(frame, index + 8),
          i3: partP(frame, index + 12),
          i4: partP(frame, index + 16),
          c4: partP(frame, nul),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          calloutA: enterP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
          mBrackets: markP(frame, brackets, format),
          mFormat: markP(frame, format),
          calloutBOut: exitP(frame, output),
          output: swapInP(frame, output),
        }}
      />
    </Shot>
  );
}

// ---- 3. 文字数と配列の大きさ
function LengthScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("l1"), // 状態 2: これは（コード）
    at("l2", 3.0), // 状態 3: 残りの要素
    at("l3"), // 状態 4: 6 行目の strlen
    at("l4", 0.78), // 状態 5: 先頭の要素から
    at("l5", 0.58), // 状態 6: 7 行目
    at("l6"), // 状態 7: 見出し
    at("l7", 6.27), // 状態 8: 終わりが分からず
    at("l8", 3.83), // 状態 9: 日本語の文字
  ];
  const [code, rest, , count, sizeofLine, head, calloutB, calloutC] = c;
  const fig = at("l1", 0.6); // 要素数が 8
  const strlenMark = at("l3", 0.6); // strlen
  const header = at("l3", 5.48); // 2 行目
  const countLabel = at("l4", 6.21); // 文字数は 4
  const size = at("l5", 4.34); // 配列全体
  const output = at("l5", 5.86); // 8 バイト
  const calloutA = at("l6", 5.08); // 1 つ多い
  return (
    <Shot camera={lengthCamera}>
      <LengthView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          LENGTH_CODE,
          [4, 5, 6, 7].map((s) => [c[s - 2], lengthKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          fig: partP(frame, fig),
          mSize: markP(frame, fig, rest),
          z4: partP(frame, rest),
          z5: partP(frame, rest + 6),
          z6: partP(frame, rest + 12),
          z7: partP(frame, rest + 18),
          mStrlen: markP(frame, strlenMark, sizeofLine),
          mHeader: markP(frame, header, count),
          countLine: progress(frame, count, FRAMES.lineDraw, easeInOut),
          countLabel: partP(frame, countLabel),
          mSizeof: markP(frame, sizeofLine, head),
          sizeLine: progress(frame, size, FRAMES.lineDraw, easeInOut),
          output: enterP(frame, output),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          outline: partP(frame, head) * (1 - exitP(frame, calloutB)),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
          calloutBOut: exitP(frame, calloutC),
          calloutC: swapInP(frame, calloutC),
        }}
      />
    </Shot>
  );
}

// ---- 4. 1 文字ずつたどる
function WalkScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w1"), // 状態 2: これは（コード）
    at("w2", 0.67), // 状態 3: 配列なので
    at("w3"), // 状態 4: 5 行目
    at("w4"), // 状態 5: 実行すると
    at("w4", 4.27), // 状態 6: i が 4
    at("w5"), // 状態 7: 終わりの印
    at("w6", 2.05), // 状態 8: 文字列どうし
  ];
  const [code, fig, cond, output, last, calloutA, calloutB] = c;
  const sixth = at("w2", 1.61); // 6 行目
  const elem = at("w2", 2.32); // name[i]
  const format = at("w2", 7.32); // %c
  const stop = at("w4", 7.84); // 繰り返しが
  // 出力の 1 行目と、輪郭と「i」が添字 1〜3 へ移り始める位置（言葉の「実行すると」と「出力されます」の間）。
  const first = at("w4", 1.05);
  const moves = [at("w4", 1.45), at("w4", 1.85), at("w4", 2.25)];
  const pos = [...moves, last].reduce(
    (sum, start) => sum + progress(frame, start, 9, easeInOut),
    0,
  );
  const rows = [first, ...moves.map((m) => m + 4)].filter(
    (start) => frame >= start,
  ).length;
  return (
    <Shot camera={walkCamera}>
      <WalkView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, WALK_CODE, [
          [sixth, walkKeep(3)],
          [cond, walkKeep(4)],
          [output, walkKeep(5)],
        ])}
        p={{
          code: enterP(frame, code),
          fig: partP(frame, fig),
          mElem: markP(frame, elem, cond),
          mFormat: markP(frame, format, cond),
          mCond: markP(frame, cond, output),
          output: enterP(frame, output),
          pos,
          rows,
          mStop: markP(frame, stop, calloutA),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 5. 単語を読む
function ReadScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1"), // 状態 2: これは（コード）
    at("r2"), // 状態 3: 4 行目
    at("r3"), // 状態 4: 5 行目
    at("r4", 1.89), // 状態 5: name には
    at("r6"), // 状態 6: Kuro
    at("r6", 6.72), // 状態 7: 空白や改行の手前
    at("r7", 1.41), // 状態 8: 残っています
  ];
  const [code, fourth, format, name, input, calloutA, calloutB] = c;
  const empty = at("r2", 3.14); // 空の文字列
  const output = at("r6", 2.56); // 出力されるのは
  return (
    <Shot camera={readCamera}>
      <ReadView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, READ_CODE, [
          [fourth, readKeep(3)],
          [format, readKeep(4)],
          [input, readKeep(6)],
        ])}
        p={{
          code: enterP(frame, code),
          mEmpty: markP(frame, empty, format),
          mFormat: markP(frame, format, name),
          mName: markP(frame, name, input),
          input: enterP(frame, input),
          output: enterP(frame, output),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 6. 読む文字数の上限
function WidthScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("x1", 0.91), // 状態 2: 5 行目
    at("x2"), // 状態 3: a から z まで
    at("x3"), // 状態 4: 要素数は 16
    at("x4", 2.26), // 状態 5: 配列に収まらず
    at("x5", 4.58), // 状態 6: いつも
  ];
  const [fifth, input, fig, calloutA, calloutB] = c;
  const limit = at("x1", 3.6); // 15
  const output = at("x2", 3.56); // 15 文字目
  const nul = at("x3", 3.91); // '\0'
  const smaller = at("x5", 6.0); // 1 小さい
  return (
    <Shot camera={widthCamera}>
      <WidthView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, WIDTH_CODE, [
          [fifth, widthKeep(2)],
          [input, widthKeep(3)],
        ])}
        p={{
          mLimit: markP(frame, limit, calloutA),
          input: enterP(frame, input),
          output: enterP(frame, output),
          inputOut: exitP(frame, fig),
          fig: partP(frame, fig + FRAMES.exit),
          mSize: markP(frame, fig, calloutA),
          outline: partP(frame, nul) * (1 - exitP(frame, calloutA)),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
          mLimit2: markP(frame, smaller),
          mSize2: markP(frame, smaller),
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
  array: ArrayScene,
  length: LengthScene,
  walk: WalkScene,
  read: ReadScene,
  width: WidthScene,
  summary: SummaryScene,
};
