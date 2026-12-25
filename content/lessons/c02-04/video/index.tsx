// c02-04 スタックとスタックフレームの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import CallerView, {
  camera as callerCamera,
  CODE_LINES as CALLER_CODE,
  codeKeep as callerKeep,
} from "./parts/CallerView";
import DanglingView, {
  camera as danglingCamera,
  CODE_LINES as DANGLING_CODE,
  codeKeep as danglingKeep,
} from "./parts/DanglingView";
import FrameView, {
  camera as frameCamera,
  CODE_LINES as FRAME_CODE,
  codeKeep as frameKeep,
} from "./parts/FrameView";
import OverflowView, {
  camera as overflowCamera,
  CODE_LINES as OVERFLOW_CODE,
  codeKeep as overflowKeep,
  PILE,
} from "./parts/OverflowView";
import RecursionView, {
  camera as recursionCamera,
  CODE_LINES as RECURSION_CODE,
  codeKeep as recursionKeep,
  OUTPUT_LINES,
} from "./parts/RecursionView";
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

// スタックフレームの箱が消える・破線になる（14 フレーム）。
function goneP(frame: number, start: number): number {
  return progress(frame, start, 14, easeOut);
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

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t1", 2.83); // 変数がメモリの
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

// ---- 2. スタックフレーム
function FrameScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは（コード）
    at("f2", 6.56), // 状態 3: これを、スタックフレーム
    at("f3", 1.22), // 状態 4: スタックという領域
    at("f4"), // 状態 5: 9 行目
    at("f4b"), // 状態 6: 引数の side
    at("f5"), // 状態 7: return で戻ると
    at("f6"), // 状態 8: 10 行目
    at("f7", 1.04), // 状態 9: 消えます
  ];
  const [code, main, region, line9, params, back, line10, gone] = c;
  const vars = at("f3", 5.72); // flower と lawn
  const push = at("f4", 3.05); // その上に
  const local = at("f4b", 1.3); // ローカル変数の area
  const pop = at("f5", 2.69); // 消えます
  const copy = at("f5", 5.38); // コピーされて
  const push2 = at("f6", 2.81); // 新しいスタックフレーム
  const values2 = at("f6", 6.11); // この side と area
  const output = at("f7", 2.51); // 実行すると
  return (
    <Shot camera={frameCamera}>
      <FrameView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, FRAME_CODE, [
          [line9, frameKeep(5)],
          [params, frameKeep(6)],
          [back, frameKeep(7)],
          [line10, frameKeep(8)],
          [output, frameKeep(9)],
        ])}
        p={{
          code: enterP(frame, code),
          main: partP(frame, main),
          region: partP(frame, region),
          vars: partP(frame, vars),
          mCall3: markP(frame, line9, params),
          sq1: partP(frame, push),
          sq1Primary: partP(frame, push),
          mSide: markP(frame, params, back),
          side1: partP(frame, params),
          mArea: markP(frame, local, back),
          area1: partP(frame, local),
          headOut: exitP(frame, back),
          headIn: headInP(frame, back),
          mReturn: markP(frame, back, line10),
          sq1Out: goneP(frame, pop),
          flower9: partP(frame, copy),
          mCall5: markP(frame, line10, gone),
          sq2: partP(frame, push2),
          sq2Primary: partP(frame, push2),
          vars2: partP(frame, values2),
          sq2Out: goneP(frame, gone),
          lawn25: partP(frame, gone + 12),
          output: enterP(frame, output),
        }}
      />
    </Shot>
  );
}

// 積む箱を、ずらすフレーム数。
const PUSH_EVERY = 7;

// ---- 3. 再帰
function RecursionScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1"), // 状態 2: これは（コード）
    at("r2"), // 状態 3: 8 行目
    at("r2b"), // 状態 4: 13 行目
    at("r3"), // 状態 5: 呼び出すたびに（8 行目）
    at("r3", 5.92), // 状態 6: n は
    at("r4"), // 状態 7: n が 0 の呼び出しは
    at("r5", 1.11), // 状態 8: 8 行目
    at("r6"), // 状態 9: 実行すると
  ];
  const [code, self, start, again, each, ret, resume, output] = c;
  const figure = at("r2b", 0.9); // main が
  const push = at("r3", 1.01); // 新しいスタックフレーム
  const line5 = at("r4", 1.48); // 5 行目
  const pop = at("r4", 6.0); // 消えて
  const one = at("r5", 4.05); // n が 1
  return (
    <Shot camera={recursionCamera}>
      <RecursionView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, RECURSION_CODE, [
          [self, recursionKeep(3)],
          [start, recursionKeep(4)],
          [again, recursionKeep(5)],
          [line5, recursionKeep(7)],
          [resume, recursionKeep(8)],
          [output, recursionKeep(9)],
        ])}
        p={{
          code: enterP(frame, code),
          mSelf: markP(frame, self, start),
          mStart: markP(frame, start, again),
          main: partP(frame, figure),
          mSelf2: markP(frame, again, line5),
          doll2: partP(frame, push),
          doll1: partP(frame, push + PUSH_EVERY),
          doll0: partP(frame, push + PUSH_EVERY * 2),
          nPrimary: partBetween(frame, each, ret),
          headOut: exitP(frame, ret),
          headIn: headInP(frame, ret),
          mReturn: markP(frame, line5, resume),
          out0: goneP(frame, pop),
          one: partBetween(frame, one, output),
          out1: goneP(frame, output),
          out2: goneP(frame, output + 10),
          output: enterP(frame, output),
          ...Object.fromEntries(
            Array.from({ length: OUTPUT_LINES }, (_, i) => [
              `line${i}`,
              frame >= output + 8 + i * 2 ? 1 : 0,
            ]),
          ),
        }}
      />
    </Shot>
  );
}

// 薄い箱を、下から積むときにずらすフレーム数。
const PILE_EVERY = 3;

// ---- 4. スタックの深さ
function OverflowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("o1"), // 状態 2: これは（コード）
    at("o1", 7.31), // 状態 3: n 番の重さ
    at("o2"), // 状態 4: 4 行目
    at("o3", 0.46), // 状態 5: 11 行目
    at("o4", 1.41), // 状態 6: 限り
    at("o5", 2.39), // 状態 7: スタックを使い切り
    at("o6", 1.52), // 状態 8: メモリの検査
    at("o7"), // 状態 9: 関数 weight
    at("o8", 1.34), // 状態 10: 止まる条件
  ];
  const [code, self, stop, pass, limit, full, check, where, advice] = c;
  const figure = at("o3", 2.21); // -1 を
  const more = at("o3", 5.3); // 0 から離れて
  const run = at("o5", 3.73); // シグナル SIGSEGV
  const report = at("o6", 2.73); // 下のように
  return (
    <Shot camera={overflowCamera}>
      <OverflowView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, OVERFLOW_CODE, [
          [self, overflowKeep(3)],
          [stop, overflowKeep(4)],
          [pass, overflowKeep(5)],
          [where, overflowKeep(9)],
          [advice, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mSelf: markP(frame, self, stop),
          mStop: markP(frame, stop, pass),
          mStart: markP(frame, pass, where),
          main: partP(frame, figure),
          box0: partP(frame, more),
          box1: partP(frame, more + PUSH_EVERY),
          box2: partP(frame, more + PUSH_EVERY * 2),
          dots: partP(frame, more + PUSH_EVERY * 3),
          limit: partP(frame, limit),
          ...Object.fromEntries(
            Array.from({ length: PILE }, (_, i) => [
              `pile${i}`,
              partP(frame, full + i * PILE_EVERY),
            ]),
          ),
          cross: partP(frame, full + PILE * PILE_EVERY + 6),
          run: enterP(frame, run),
          runOut: exitP(frame, check),
          report: enterP(frame, report),
          reportOut: exitP(frame, advice),
          callout: swapInP(frame, advice),
        }}
      />
    </Shot>
  );
}

// ---- 5. ダングリングポインタ
function DanglingScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d2"), // 状態 3: 5 行目
    at("d2", 8.03), // 状態 4: 消えます
    at("d3"), // 状態 5: flower に残る
    at("d4", 1.89), // 状態 6: 下のような
    at("d5"), // 状態 7
    at("d6"), // 状態 8: 実行すると
    at("d7"), // 状態 9
    at("d8", 5.07), // 状態 10: 10 行目
    at("d9", 1.52), // 状態 11: メモリの検査
    at("d10"), // 状態 12: 11 行目
    at("d11"), // 状態 13: この誤りを
  ];
  const [code, line5, dead, stays, build, , result, , line10, check, line11, last] = c;
  const type = at("d1", 5.61); // アドレスを返す
  const figure = at("d2", 0.8); // ローカル変数 area
  const name = at("d3", 5.41); // ダングリングポインタ
  const output = at("d6", 2.85); // 25 と 25
  const overwrite = at("d8", 8.55); // 上書き
  const lawn = swapped(overwrite) + 12; // 値が変わった後
  const report = at("d9", 2.73); // 下のように
  return (
    <Shot camera={danglingCamera}>
      <DanglingView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, DANGLING_CODE, [
          [line5, danglingKeep(3)],
          [stays, danglingKeep(5)],
          [build, danglingKeep(6)],
          [output, danglingKeep(8)],
          [line10, danglingKeep(10)],
          [line11, danglingKeep(12)],
          [last, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mType: markP(frame, type, line5),
          wave: markP(frame, line5),
          main: partP(frame, figure),
          square: partP(frame, figure + PUSH_EVERY),
          dead: goneP(frame, dead),
          flowerLine: lineP(frame, stays),
          flowerHead: arrowHeadP(frame, stays),
          name: partP(frame, name),
          build: enterP(frame, build),
          headOut: exitP(frame, result),
          headIn: headInP(frame, result),
          buildOut: exitP(frame, result),
          output: enterP(frame, output),
          mCall: markP(frame, line10, check),
          nine: exitP(frame, overwrite),
          five: partP(frame, swapped(overwrite)),
          lawnLine: lineP(frame, lawn),
          lawnHead: arrowHeadP(frame, lawn),
          outputOut: exitP(frame, check),
          report: enterP(frame, report),
        }}
      />
    </Shot>
  );
}

// main の areas の値を、左から順に変えるときにずらすフレーム数。
const WRITE_EVERY = 7;

// ---- 6. 呼び出し元が場所を用意する
function CallerScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c3"), // 状態 2: これは（コード）
    at("c4"), // 状態 3: 10 行目
    at("c4", 4.07), // 状態 4: 11 行目
    at("c5", 0.59), // 状態 5: 5 行目
    at("c6", 1.07), // 状態 6: 消える
    at("c7"), // 状態 7: 実行すると
    at("c8"), // 状態 8: scanf に
  ];
  const [code, line10, line11, line5, gone, output, same] = c;
  const pass = at("c4", 7.62); // fill に渡します
  const write = at("c5", 4.56); // 書き込みます
  const remain = at("c6", 4.65); // main の areas
  const callout = at("c8", 6.08); // 残す場所を
  return (
    <Shot camera={callerCamera}>
      <CallerView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, CALLER_CODE, [
          [line10, callerKeep(3)],
          [line11, callerKeep(4)],
          [line5, callerKeep(5)],
          [output, callerKeep(7)],
          [same, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mArray: markP(frame, line10, line11),
          main: partP(frame, line10),
          mPass: markP(frame, line11, line5),
          fill: partP(frame, pass),
          line: lineP(frame, pass + 6),
          head: arrowHeadP(frame, pass + 6),
          mWrite: markP(frame, line5, gone),
          ...Object.fromEntries(
            [0, 1, 2].flatMap((i) => [
              [`old${i}`, exitP(frame, write + i * WRITE_EVERY)],
              [`new${i}`, partP(frame, swapped(write + i * WRITE_EVERY))],
            ]),
          ),
          fillOut: goneP(frame, gone),
          primary: partBetween(frame, remain, output),
          output: enterP(frame, output),
          outputOut: exitP(frame, same),
          callout: enterP(frame, callout),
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
  frame: FrameScene,
  recursion: RecursionScene,
  overflow: OverflowScene,
  dangling: DanglingScene,
  caller: CallerScene,
  summary: SummaryScene,
};
