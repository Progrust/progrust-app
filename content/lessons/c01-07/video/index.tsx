// c01-07 関数の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の動きを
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
  linear,
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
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
import ProtoView, {
  camera as protoCamera,
  NOPROTO_LINES,
  noprotoKeep,
  PROTO_LINES,
  protoKeep,
} from "./parts/ProtoView";
import ScopeView, { camera as scopeCamera } from "./parts/ScopeView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import VoidView, {
  camera as voidCamera,
  CODE_LINES as VOID_CODE,
  codeKeep as voidKeep,
} from "./parts/VoidView";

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

// ---- 2. 関数の定義と呼び出し
function DefineScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d1"), // 状態 2: これは（コード）
    at("d2"), // 状態 3: 3 行目
    at("d3", 1.21), // 状態 4: int
    at("d4", 1.96), // 状態 5: 引数を
    at("d5"), // 状態 6: 8 行目
    at("d6"), // 状態 7: 4 行目
    at("d6", 4.16), // 状態 8: 合計
    at("d7", 2.05), // 状態 9: そこで
  ];
  const [code, , type, params, call, ret, output, callout] = c;
  const state = stateAt(frame, c);
  return (
    <Shot camera={defineCamera}>
      <DefineView
        state={state}
        codeDim={dimAt(
          frame,
          DEFINE_CODE,
          [3, 6, 7, 9].map((s) => [c[s - 2], defineKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          markType: markP(frame, type, params),
          markParams: markP(frame, params, call),
          markCall: markP(frame, call, ret),
          markReturn: markP(frame, ret),
          output: enterP(frame, output),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 3. void
function VoidScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("v1"), // 状態 2: 次は（コード）
    at("v2"), // 状態 3: 3 行目
    at("v2", 7.44), // 状態 4: void
    at("v3", 1.02), // 状態 5: 8 行目
    at("v3", 7.16), // 状態 6: 12 番
    at("v4", 1.49), // 状態 7: return
    at("v5", 3.66), // 状態 8: return
    at("v6"), // 状態 9: 7 行目
    at("v7", 2.28), // 状態 10: void
  ];
  const [code, , type, call, output, back, calloutA, main, calloutB] = c;
  return (
    <Shot camera={voidCamera}>
      <VoidView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          VOID_CODE,
          [3, 5, 7, 9].map((s) => [c[s - 2], voidKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          markVoid: markP(frame, type, call),
          markCall12: markP(frame, call, back),
          markCall13: markP(frame, call, back),
          output: enterP(frame, output),
          calloutA: enterP(frame, calloutA),
          calloutAOut: exitP(frame, main),
          headOut: exitP(frame, main),
          headIn: headInP(frame, main),
          markMainVoid: markP(frame, main),
          calloutB: enterP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 4. プロトタイプ宣言
function ProtoScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("p1"), // 状態 2: これは（コード）
    at("p2", 1.87), // 状態 3: 下のような
    at("p3"), // 状態 4: 4 行目
    at("p4", 1.33), // 状態 5: 上から
    at("p5"), // 状態 6: そこで
    at("p6"), // 状態 7: 3 行目
    at("p7", 3.91), // 状態 8: 合計
    at("p8", 3.4), // 状態 9: stdio.h
  ];
  const [code, build, wave, calloutA, swap, , output, calloutB] = c;
  const insert = at("p5", 4.95); // 文を
  const semicolon = at("p6", 5.17); // セミコロン
  return (
    <Shot camera={protoCamera}>
      <ProtoView
        state={stateAt(frame, c)}
        noprotoDim={dimAt(
          frame,
          NOPROTO_LINES,
          [5, 6].map((s) => [c[s - 2], noprotoKeep(s)] as const),
        )}
        protoDim={dimAt(
          frame,
          PROTO_LINES,
          [7, 8].map((s) => [c[s - 2], protoKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          build: progress(frame, build, 6, easeOut),
          wave: markP(frame, wave, swap),
          calloutA: enterP(frame, calloutA),
          calloutAOut: exitP(frame, swap),
          buildOut: exitP(frame, swap),
          headOut: exitP(frame, swap),
          headIn: headInP(frame, swap),
          proto: frame >= insert ? 1 : 0,
          open: progress(frame, insert, FRAMES.open, easeOut),
          typed: progress(frame, insert + FRAMES.open, 22, linear),
          // セミコロンのマーカーは、状態 7 のうち、言葉の位置から描く。
          markSemi: markP(frame, semicolon, output),
          output: enterP(frame, output),
          calloutB: enterP(frame, calloutB),
        }}
      />
    </Shot>
  );
}

// ---- 5. 引数は値のコピー
function CopyScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: これは（コード）
    at("c2", 2.16), // 状態 3: 2 を
    at("c2", 2.99), // 状態 4: 10 行目
    at("c3", 2.94), // 状態 5: コピー
    at("c4", 0.75), // 状態 6: 4 行目
    at("c4", 5.9), // 状態 7: 2 のまま
    at("c5", 1.33), // 状態 8: 関数の中では
    at("c6", 4.01), // 状態 9: 戻り値で
  ];
  const [code, two, pass, copy, add, kept, result, back] = c;
  const lower = at("c3", 4.62); // add_ticket
  const value = at("c4", 3.96); // 3 に
  return (
    <Shot camera={copyCamera}>
      <CopyView
        state={stateAt(frame, c)}
        codeDim={dimAt(
          frame,
          COPY_CODE,
          [3, 6, 8, 9].map((s) => [c[s - 2], copyKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, code),
          markTwo: markP(frame, two, pass),
          upper: partP(frame, two),
          markPass: markP(frame, pass, add),
          line: progress(frame, copy, FRAMES.lineDraw, easeInOut),
          head: progress(frame, copy + 14, 6, linear),
          copyLabel: partP(frame, copy + 6),
          lower: partP(frame, lower),
          markAdd: markP(frame, add, result),
          oldOut: exitP(frame, value),
          newIn: swapInP(frame, value),
          changed: partP(frame, value + FRAMES.exit),
          kept: partP(frame, kept),
          output: enterP(frame, result),
          outputOut: exitP(frame, back),
          callout: swapInP(frame, back),
        }}
      />
    </Shot>
  );
}

// ---- 6. ローカル変数のスコープ
function ScopeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1"), // 状態 2: これは（コード）
    at("k2", 2.3), // 状態 3: ローカル変数
    at("k3", 6.69), // 状態 4: count
    at("k4"), // 状態 5: sum
    at("k5", 0.42), // 状態 6: 9 行目
    at("k5b", 1.87), // 状態 7: 下のような
    at("k6", 6.37), // 状態 8: 後でも使う変数
    at("k7", 5.98), // 状態 9: 同じ名前
  ];
  const [code, local, count, sum, wave, build, calloutA, calloutB] = c;
  return (
    <Shot camera={scopeCamera}>
      <ScopeView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          markCount: markP(frame, local, count),
          markSum: markP(frame, local, count),
          countScope: enterP(frame, count),
          sumScope: enterP(frame, sum),
          wave: markP(frame, wave),
          build: progress(frame, build, 6, easeOut),
          calloutA: enterP(frame, calloutA),
          calloutAOut: exitP(frame, calloutB),
          calloutB: swapInP(frame, calloutB),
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
  void: VoidScene,
  proto: ProtoScene,
  copy: CopyScene,
  scope: ScopeScene,
  summary: SummaryScene,
};
