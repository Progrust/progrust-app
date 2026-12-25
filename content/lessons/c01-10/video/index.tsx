// c01-10 構造体の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の動きを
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
import CopyView, {
  camera as copyCamera,
  CODE_LINES as COPY_CODE,
  codeKeep as copyKeep,
} from "./parts/CopyView";
import DefineView, {
  camera as defineCamera,
  CODE_LINES as DEFINE_CODE,
  codeKeep as defineKeep,
} from "./parts/DefineView";
import FuncView, {
  camera as funcCamera,
  CODE_LINES as FUNC_CODE,
  codeKeep as funcKeep,
} from "./parts/FuncView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import TypedefView, {
  afterKeep,
  beforeKeep,
  camera as typedefCamera,
  CODE_LINES as TYPEDEF_CODE,
} from "./parts/TypedefView";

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

// 矢印の線（18 フレーム）と、矢じり（線を描き始めて 14 フレーム後から 6 フレーム）。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function arrowHeadP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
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

// ---- 2. 構造体の定義とメンバー
function DefineScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d3"), // 状態 3: 3 行目
    at("d4b"), // 状態 4: Plant のメンバー
    at("d5", 1.47), // 状態 5: セミコロン
    at("d6", 3.74), // 状態 6: 9 行目
    at("d7"), // 状態 7: 波括弧の中
    at("d8"), // 状態 8: 見出し
    at("d9"), // 状態 9: 実行すると
    at("d10", 1.38), // 状態 10: 初期化しないと
  ];
  const [code, define, type, semi, line9, init, head, output, callout] = c;
  const plantName = at("d3", 5.23); // 名前の Plant
  const typeName = at("d4b", 2.27); // name
  const typeHeight = at("d4b", 3.42); // height
  const varBox = at("d6", 6.79); // 変数 mint
  const mint = at("d7", 5.14); // Mint
  const height = at("d7", 6.18); // 12
  const line10 = at("d8b"); // 10 行目
  const changed = at("d8b", 2.08); // 15 に
  return (
    <Shot camera={defineCamera}>
      <DefineView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, DEFINE_CODE, [
          [define, defineKeep(3)],
          [semi, defineKeep(5)],
          [line9, defineKeep(6)],
          [head, defineKeep(8)],
          [output, defineKeep(9)],
          [callout, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mName: markP(frame, plantName, type),
          typeBox: partP(frame, type),
          typeName: partP(frame, typeName),
          typeHeight: partP(frame, typeHeight),
          mSemi: markP(frame, semi, line9),
          mStruct: markP(frame, line9, init),
          varBox: partP(frame, varBox),
          mInit: markP(frame, init, head),
          mint: partP(frame, mint),
          height: partP(frame, height),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          mHeight: markP(frame, line10, output),
          changed: partP(frame, changed),
          primary: partP(frame, changed) * (1 - exitP(frame, output)),
          output: enterP(frame, output),
          outputOut: exitP(frame, callout),
          callout: swapInP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 3. typedef
function TypedefScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("y1"), // 状態 2: 左は
    at("y1", 3.71), // 状態 3: 9 行目
    at("y3"), // 状態 4: 右は
    at("y4", 4.26), // 状態 5: 後ろに
    at("y5", 1.17), // 状態 6: 3 行目
    at("y6", 0.88), // 状態 7: 9 行目
  ];
  const [before, oldLine, after, callout, range, useLine] = c;
  const keyword = at("y3", 0.6); // typedef
  const alias = at("y5", 7.02); // その後ろの Plant
  return (
    <Shot camera={typedefCamera}>
      <TypedefView
        state={stateAt(frame, c)}
        beforeDim={dimAt(frame, TYPEDEF_CODE, [
          [oldLine, beforeKeep(3)],
          [after, undefined],
        ])}
        afterDim={dimAt(frame, TYPEDEF_CODE, [
          [range, afterKeep(6)],
          [useLine, afterKeep(7)],
        ])}
        p={{
          before: enterP(frame, before),
          mOld: markP(frame, oldLine, after),
          after: enterP(frame, after),
          mTypedef: markP(frame, keyword, range),
          callout: enterP(frame, callout),
          mOpen: markP(frame, range, alias),
          mClose: markP(frame, range, alias),
          mAlias: markP(frame, alias, useLine),
          mUse: markP(frame, useLine),
        }}
      />
    </Shot>
  );
}

// ---- 4. 代入とコピー
function CopyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c2"), // 状態 3: 9 行目
    at("c2", 3.33), // 状態 4: 10 行目
    at("c3", 1.96), // 状態 5: まるごと
    at("c4", 4.19), // 状態 6: 構造体のメンバー
    at("c5"), // 状態 7: 見出し
    at("c6"), // 状態 8: 実行した結果
    at("c8", 1.51), // 状態 9: 値そのもの
  ];
  const [code, oldBox, line10, copy, members, head, output, calloutB] = c;
  const nowBox = at("c2", 6.1); // now を
  const line11 = at("c5b"); // 11 行目
  const changed = at("c5b", 1.68); // 15 に
  return (
    <Shot camera={copyCamera}>
      <CopyView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, COPY_CODE, [
          [oldBox, copyKeep(3)],
          [line11, copyKeep(7)],
          [output, copyKeep(8)],
          [calloutB, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          old: partP(frame, oldBox),
          mOld: markP(frame, line10, members),
          now: partP(frame, nowBox),
          line: lineP(frame, copy),
          head: arrowHeadP(frame, copy),
          mint: partP(frame, copy + 18),
          height: partP(frame, copy + 26),
          fill: partP(frame, members) * (1 - exitP(frame, head)),
          calloutA: enterP(frame, members),
          calloutAOut: exitP(frame, head),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          mHeight: markP(frame, line11, output),
          changed: partP(frame, changed),
          output: enterP(frame, output),
          outputOut: exitP(frame, calloutB),
          calloutB: enterP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 5. 関数に構造体を渡す
function FuncScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1"), // 状態 2: これは（コード）
    at("f2", 4.47), // 状態 3: 15 行目
    at("f3", 1.25), // 状態 4: コピー
    at("f4", 0.75), // 状態 5: 9 行目
    at("f5"), // 状態 6: 実行した結果
    at("f6", 6.1), // 状態 7: メンバーの配列
    at("f7"), // 状態 8: 見出し
  ];
  const [code, call, copy, add, output, calloutA, head] = c;
  const passed = at("f2", 5.52); // mint を
  const param = at("f3", 2.92); // grow の p
  const changed = at("f4", 3.24); // 15 に
  const kept = at("f4", 5.32); // 12 のまま
  const calloutB = at("f7", 7.94); // 戻り値で返して
  return (
    <Shot camera={funcCamera}>
      <FuncView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, FUNC_CODE, [
          [call, funcKeep(3)],
          [add, funcKeep(5)],
          [output, funcKeep(6)],
          [calloutA, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mint: partP(frame, call),
          mCall: markP(frame, passed, add),
          line: lineP(frame, copy),
          head: arrowHeadP(frame, copy),
          param: partP(frame, param),
          mAdd: markP(frame, add, output),
          changed: partP(frame, changed),
          grown: partP(frame, changed),
          kept: partP(frame, kept),
          output: enterP(frame, output),
          outputOut: exitP(frame, calloutA),
          calloutA: swapInP(frame, calloutA),
          fill: partP(frame, calloutA) * (1 - exitP(frame, head)),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 6. 構造体の配列
function ArrayScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは（コード）
    at("a2", 3.51), // 状態 3: 9 行目
    at("a3"), // 状態 4: 10 行目
    at("a4", 4.03), // 状態 5: 1 つの鉢植え
    at("a5"), // 状態 6: 見出し
    at("a6", 0.88), // 状態 7: plants[i].name
    at("a7"), // 状態 8: 実行すると
  ];
  const [code, decl, values, one, head, member, output] = c;
  const boxes = at("a2", 4.97); // 3 つ並べた
  const second = at("a6", 3.84); // 2 番目
  return (
    <Shot camera={arrayCamera}>
      <ArrayView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ARRAY_CODE, [
          [decl, arrayKeep(3)],
          [values, arrayKeep(4)],
          [head, arrayKeep(6)],
          [output, undefined],
        ])}
        p={{
          code: enterP(frame, code),
          mDecl: markP(frame, decl, values),
          boxes: partP(frame, boxes),
          v0: partP(frame, values),
          v1: partP(frame, values + 8),
          v2: partP(frame, values + 16),
          heads: partP(frame, one),
          first: partP(frame, one) * (1 - exitP(frame, head)),
          headOut: exitP(frame, head),
          headIn: headInP(frame, head),
          mName: markP(frame, member, output),
          second: partP(frame, second) * (1 - exitP(frame, output)),
          output: enterP(frame, output),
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
  define: DefineScene,
  typedef: TypedefScene,
  copy: CopyScene,
  func: FuncScene,
  array: ArrayScene,
  summary: SummaryScene,
};
