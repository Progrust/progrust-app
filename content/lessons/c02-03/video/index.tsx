// c02-03 ポインタと配列の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の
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
import AddView, {
  camera as addCamera,
  CODE_LINES as ADD_CODE,
  codeKeep as addKeep,
} from "./parts/AddView";
import DiffView, {
  camera as diffCamera,
  CODE_LINES as DIFF_CODE,
  codeKeep as diffKeep,
} from "./parts/DiffView";
import NameView, {
  camera as nameCamera,
  CODE_LINES as NAME_CODE,
  codeKeep as nameKeep,
} from "./parts/NameView";
import ParamView, {
  camera as paramCamera,
  CODE_LINES as PARAM_CODE,
  codeKeep as paramKeep,
} from "./parts/ParamView";
import StringView, {
  camera as stringCamera,
  CODE_LINES as STRING_CODE,
  codeKeep as stringKeep,
} from "./parts/StringView";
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

// 図の中の矢印の先などが移る（30 フレーム）。
function moveP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.move, easeInOut);
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t2"); // ポインタで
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

// ---- 2. 配列の名前
function NameScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n1"), // 状態 2: これは（コード）
    at("n2"), // 状態 3: 5 行目
    at("n3", 2.69), // 状態 4: 先頭の要素のアドレス
    at("n4", 0.93), // 状態 5: p の箱
    at("n5"), // 状態 6: 6 行目
    at("n6", 1.2), // 状態 7: scanf の %s
    at("n7", 0.59), // 状態 8: 例外
  ];
  const [code, line5, address, box, line6, tip, warn] = c;
  const array = at("n1", 2.42); // 配列 fish
  const fishMark = at("n2", 1.86); // 配列の名前
  const arrow = at("n4", 7.14); // p が指す
  return (
    <Shot camera={nameCamera}>
      <NameView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, NAME_CODE, [
          [line5, nameKeep(3)],
          [line6, nameKeep(6)],
          [warn, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          array: partP(frame, array),
          mP: markP(frame, line5, line6),
          mFish: markP(frame, fishMark, line6),
          address: partP(frame, address),
          primary: partP(frame, address),
          box: partP(frame, box),
          line: lineP(frame, arrow),
          head: arrowHeadP(frame, arrow),
          mDeref: markP(frame, line6, warn),
          tip: enterP(frame, tip),
          tipOut: exitP(frame, warn),
          warn: swapInP(frame, warn),
        }}
      />
    </Shot>
  );
}

// ---- 3. ポインタの足し算と添字
function AddScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1", 2.63), // 状態 2: 7 行目
    at("a2", 1.15), // 状態 3: 次の要素
    at("a3", 3.12), // 状態 4: 0x1004 です
    at("a4"), // 状態 5: 8 行目
    at("a5"), // 状態 6: これまで（添字）
    at("a6"), // 状態 7: 実行すると
    at("a7"), // 状態 8: p++ と書けば
  ];
  const [line7, hop1, address, line8, end8, output, next] = c;
  const bytes = at("a2", 7.42); // 4 バイト
  const second = at("a3", 6.71); // 2 番目の要素
  const info = at("a4", 3.35); // 同じ意味
  const hop2 = at("a4", 6.08); // 2 つ進んだ
  const third = at("a4", 7.14); // 31
  const index = at("a5", 4.13); // 添字は
  const move = at("a7", 1.99); // 次の要素へ
  const warn = at("a7", 5.26); // fish は配列
  return (
    <Shot camera={addCamera}>
      <AddView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ADD_CODE, [
          [line7, addKeep(2)],
          [line8, addKeep(5)],
          [end8, undefined],
        ])}
        p={{
          mPlus: markP(frame, line7, line8),
          hop1: lineP(frame, hop1),
          hop1Head: arrowHeadP(frame, hop1),
          bytes: partP(frame, bytes),
          address: partP(frame, address),
          primary1: 1 - exitP(frame, second),
          primary2: partBetween(frame, second, line8),
          mIndex: markP(frame, line8, end8),
          bytesOut: exitP(frame, line8),
          info: enterP(frame, info),
          hop2: lineP(frame, hop2),
          hop2Head: arrowHeadP(frame, hop2),
          primary3: partBetween(frame, third, next),
          hopsOut: exitP(frame, index),
          index: partP(frame, index),
          headOut: exitP(frame, index),
          headIn: headInP(frame, index),
          infoOut: exitP(frame, output),
          output: swapInP(frame, output),
          outputOut: exitP(frame, next),
          move: moveP(frame, move),
          oldValue: exitP(frame, move),
          newValue: partP(frame, swapped(move)),
          warn: enterP(frame, warn),
        }}
      />
    </Shot>
  );
}

// ---- 4. 関数に渡した配列
function ParamScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは（コード）
    at("f2"), // 状態 3: 10 行目
    at("f3", 0.81), // 状態 4: 3 行目
    at("f4", 4.59), // 状態 5: main の fish[0]
    at("f5"), // 状態 6: コンパイルすると
    at("f6"), // 状態 7: 4 行目の sizeof は
    at("f7"), // 状態 8: 実行すると
    at("f8", 1.78), // 状態 9: ポインタの大きさ
    at("f9"), // 状態 10: だから
  ];
  const [code, pass, param, first, warning, , run, size, last] = c;
  const array = at("f1", 2.99); // main と
  const address = at("f2", 2.25); // 先頭の要素のアドレス
  const box = at("f3", 6.76); // 引数の values
  const arrow = at("f3", 9.36); // ポインタです
  const build = at("f5", 1.89); // 下のような
  const line9 = at("f7", 1.05); // 9 行目
  const conclusion = at("f9", 4.26); // 要素数も
  return (
    <Shot camera={paramCamera}>
      <ParamView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, PARAM_CODE, [
          [pass, paramKeep(3)],
          [param, paramKeep(4)],
          [warning, paramKeep(6)],
          [line9, paramKeep(8)],
          [last, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          array: partP(frame, array),
          mPass: markP(frame, pass, param),
          address: partP(frame, address),
          mParam: markP(frame, param, warning),
          box: partP(frame, box),
          line: lineP(frame, arrow),
          head: arrowHeadP(frame, arrow),
          primary: partBetween(frame, first, warning),
          mInner: markP(frame, warning, last),
          build: enterP(frame, build),
          buildOut: exitP(frame, run),
          output: swapInP(frame, run),
          mOuter: markP(frame, line9, last),
          boxPrimary: partBetween(frame, size, last),
          outputOut: exitP(frame, last),
          headOut: exitP(frame, conclusion),
          headIn: headInP(frame, conclusion),
          callout: enterP(frame, conclusion),
        }}
      />
    </Shot>
  );
}

// ---- 5. ポインタ同士の引き算
function DiffScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d2"), // 状態 3: 5 行目
    at("d3", 1.06), // 状態 4: 8 行目
    at("d4", 1.83), // 状態 5: 31
    at("d5", 3.51), // 状態 6: 要素いくつ分
    at("d6", 1.51), // 状態 7: 8 バイト
    at("d7"), // 状態 8: 実行すると
    at("d8", 1.36), // 状態 9: 同じ配列
  ];
  const [code, line5, line8, third, hops, bytes, output, same] = c;
  const array = at("d1", 0.6); // いちばん多く釣れた日
  const box = at("d2", 2.94); // 指すポインタ
  const arrow = at("d2", 5.59); // 先頭の要素
  const move1 = at("d3", 3.17); // 見つかるたびに
  const move2 = at("d3", 5.48); // その要素に
  const line11 = at("d4", 6.06); // 11 行目
  const count = at("d6", 5.73); // 要素 2 つ分
  return (
    <Shot camera={diffCamera}>
      <DiffView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, DIFF_CODE, [
          [line5, diffKeep(3)],
          [line8, diffKeep(4)],
          [line11, diffKeep(5)],
          [output, diffKeep(8)],
          [same, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          array: partP(frame, array),
          mBest: markP(frame, line5, line8),
          box: partP(frame, box),
          address0: partP(frame, arrow),
          line: lineP(frame, arrow),
          head: arrowHeadP(frame, arrow),
          mAssign: markP(frame, line8, line11),
          move: moveP(frame, move1) + moveP(frame, move2),
          v0Out: exitP(frame, move1),
          v1: partP(frame, swapped(move1)),
          v1Out: exitP(frame, move2),
          v2: partP(frame, swapped(move2)),
          primary: partP(frame, third),
          mSub: markP(frame, line11, output),
          hop1: lineP(frame, hops),
          hop1Head: arrowHeadP(frame, hops),
          hop2: lineP(frame, hops + FRAMES.lineDraw),
          hop2Head: arrowHeadP(frame, hops + FRAMES.lineDraw),
          bytes: partP(frame, bytes),
          bytesOut: exitP(frame, count),
          count: partP(frame, swapped(count)),
          output: enterP(frame, output),
          outputOut: exitP(frame, same),
          callout: swapInP(frame, same),
        }}
      />
    </Shot>
  );
}

// p の矢印の先が 1 文字進むフレーム数と、次の文字へ進み始めるまでの間隔。
const STEP_FRAMES = 10;
const STEP_EVERY = 13;
const STEPS = 6;

// ---- 6. 文字列を char * で扱う
function StringScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g1"), // 状態 2: これは（コード）
    at("g2", 1.6), // 状態 3: 12 行目
    at("g3"), // 状態 4: const
    at("g4"), // 状態 5: 13 行目
    at("g5"), // 状態 6: 5 行目
    at("g6", 2.01), // 状態 7: 8 行目
    at("g6", 7.81), // 状態 8: 実行すると
    at("g7", 3.58), // 状態 9: 先頭のアドレスだけ
    at("g8"), // 状態 10: strlen や
  ];
  const [code, line12, constant, line13, loop, sub, output, only] = c;
  const array = at("g2", 7.13); // "maguro"
  const nameBox = at("g2", 5.87); // name に入る
  const address = at("g2", 7.56); // 先頭の文字のアドレス
  const sBox = at("g4", 2.07); // 3 行目の s
  const pBox = at("g4", 6.03); // 4 行目の p
  const start = at("g5", 4.22); // p を 1 文字ずつ
  const count = at("g6", 6.08); // 文字数です
  const steps = Array.from({ length: STEPS }, (_, i) => start + i * STEP_EVERY);
  const pPos = steps.reduce(
    (sum, s) => sum + progress(frame, s, STEP_FRAMES, easeInOut),
    0,
  );
  const pAt = steps.filter((s) => frame >= s + STEP_FRAMES).length;
  const arrived = steps[STEPS - 1] + STEP_FRAMES;
  return (
    <Shot camera={stringCamera}>
      <StringView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, STRING_CODE, [
          [line12, stringKeep(3)],
          [line13, [13, 3]],
          [pBox, stringKeep(5)],
          [loop, stringKeep(6)],
          [sub, stringKeep(7)],
          [output, stringKeep(8)],
          [only, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mType: markP(frame, line12, constant),
          mLiteral: markP(frame, array, constant),
          array: partP(frame, array),
          nameBox: partP(frame, nameBox),
          address: partP(frame, address),
          nameLine: lineP(frame, address),
          nameHead: arrowHeadP(frame, address),
          mConst: markP(frame, constant, line13),
          mCall: markP(frame, line13, pBox),
          mParam: markP(frame, sBox, pBox),
          sBox: partP(frame, sBox),
          sLine: lineP(frame, sBox + 6),
          sHead: arrowHeadP(frame, sBox + 6),
          mStart: markP(frame, pBox, loop),
          pBox: partP(frame, pBox),
          pLine: lineP(frame, pBox + 6),
          pHead: arrowHeadP(frame, pBox + 6),
          mCond: markP(frame, loop, sub),
          mStep: markP(frame, loop, sub),
          pPos,
          pAt,
          last: partP(frame, arrived),
          mSub: markP(frame, sub, output),
          span: partP(frame, count),
          output: enterP(frame, output),
          outputOut: exitP(frame, only),
          callout: swapInP(frame, only),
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
  name: NameScene,
  add: AddScene,
  param: ParamScene,
  diff: DiffScene,
  string: StringScene,
  summary: SummaryScene,
};
