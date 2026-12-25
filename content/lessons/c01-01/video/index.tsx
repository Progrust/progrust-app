// c01-01 なぜ C 言語から学ぶのか の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
// 状態の間の動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
//
// 合図の秒は、音声を作るツールの言葉の位置を聞く指定（--where）で調べた、言葉の始まりの秒より 0.1 秒ほど早く置く。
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
import CManualView, { camera as cManualCamera } from "./parts/CManualView";
import CompareTableView, { camera as compareCamera } from "./parts/CompareTableView";
import ExerciseFlowView, { camera as exerciseCamera } from "./parts/ExerciseFlowView";
import GcView, { camera as gcCamera } from "./parts/GcView";
import LookBackView, { camera as lookBackCamera } from "./parts/LookBackView";
import MemoryFlowView, { camera as memoryCamera } from "./parts/MemoryFlowView";
import RoadmapView, { camera as roadmapCamera } from "./parts/RoadmapView";
import RustCodeView, { camera as rustCodeCamera } from "./parts/RustCodeView";
import RustErrorView, { camera as rustErrorCamera } from "./parts/RustErrorView";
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

// 図の中の部品の現れ方（12 フレーム、不透明度だけ）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// 矢印を根元から描く（線 18 フレーム。矢じりは 14 フレーム後から 6 フレーム）。
function arrowP(frame: number, start: number): { line: number; head: number } {
  return {
    line: progress(frame, start, FRAMES.lineDraw, easeInOut),
    head: progress(frame, start + 14, 6, linear),
  };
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

// ---- 2. メモリの確保と解放
function MemoryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("m1", 3.2), // 状態 2: 確保して
    at("m1", 3.85), // 状態 3: 使い
    at("m1", 5.27), // 状態 4: 解放して
    at("m2"), // 状態 5: 解放を忘れると
    at("m2", 3.35), // 状態 6: メモリリーク
    at("m3", 0.78), // 状態 7: 解放した領域を
    at("m3", 5.65), // 状態 8: 解放後の使用
  ];
  const a1 = arrowP(frame, c[1]);
  const a2 = arrowP(frame, c[2]);
  return (
    <Shot camera={memoryCamera}>
      <MemoryFlowView
        state={stateAt(frame, c)}
        p={{
          box0: partP(frame, c[0]),
          box1: partP(frame, c[1]),
          line1: a1.line,
          head1: a1.head,
          box2: partP(frame, c[2]),
          line2: a2.line,
          head2: a2.head,
          b1: enterP(frame, c[3]),
          b1x: partP(frame, c[4]),
          b2: enterP(frame, c[5]),
          b2x: partP(frame, c[6]),
        }}
      />
    </Shot>
  );
}

// ---- 3. ガベージコレクション
function GcScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g2"), // 状態 2: プログラムが
    at("g2", 3.48), // 状態 3: 使われなくなると
    at("g2", 6.35), // 状態 4: 解放されます
    at("g3", 0.93), // 状態 5: ガベージコレクション
    at("g5"), // 状態 6: その代わり
  ];
  // 図は、プログラム → データ A・B → 矢印 2 本の順に、6 フレームずつずらして出す。
  const arrowA = arrowP(frame, c[0] + 18);
  const arrowB = arrowP(frame, c[0] + 24);
  const gcArrow = arrowP(frame, c[3] + 10);
  const bOut = progress(frame, c[2], FRAMES.exit, easeOut);
  return (
    <Shot camera={gcCamera}>
      <GcView
        state={stateAt(frame, c)}
        p={{
          prog: partP(frame, c[0]),
          A: partP(frame, c[0] + 6),
          B: partP(frame, c[0] + 12) * (1 - bOut),
          lineA: arrowA.line,
          headA: arrowA.head,
          lineB: arrowB.line,
          headB: arrowB.head,
          arrowB: 1 - progress(frame, c[1], 12, easeOut),
          Bfreed: progress(frame, c[2] + 6, FRAMES.enter, easeOut),
          gc: partP(frame, c[3]),
          gcLine: gcArrow.line,
          gcHead: gcArrow.head,
          callout: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 4. C の手動の管理
function CManualScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1", 1.93), // 状態 2: 確保して
    at("c1", 5.53), // 状態 3: コードに書きます
    at("c5"), // 状態 4: 実行しても
  ];
  // 3 つの箱を、左から順に 6 フレームずつずらして出す。矢印は、右の箱と一緒に描く。
  const a1 = arrowP(frame, c[0] + 6);
  const a2 = arrowP(frame, c[0] + 12);
  return (
    <Shot camera={cManualCamera}>
      <CManualView
        state={stateAt(frame, c)}
        p={{
          box0: partP(frame, c[0]),
          box1: partP(frame, c[0] + 6),
          line1: a1.line,
          head1: a1.head,
          box2: partP(frame, c[0] + 12),
          line2: a2.line,
          head2: a2.head,
          note0: partP(frame, c[1]),
          note2: partP(frame, c[1] + 6),
          callout: enterP(frame, c[2]),
        }}
      />
    </Shot>
  );
}

// ---- 5. Rust の特徴
function RustScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1", 1.68), // 状態 2: 解放するのは
    at("r2"), // 状態 3: GC のある言語
    at("r3"), // 状態 4: C では
    at("r4"), // 状態 5: Rust には
    at("r5", 1.95), // 状態 6: コンパイルエラー
  ];
  // 1・2 行目の答えのセルは、答えに触れる言葉で出す。
  const ans = [at("r2", 3.85), at("r3", 3.65)]; // 起きません・気づかずに動く
  // 見出しの入れ替え: 前の見出しが 8 フレームで上へ 10px 消え、6 フレーム後に次の見出しが 16 フレームで下から 14px 現れる。
  const swap = c[3];
  const out = progress(frame, swap, FRAMES.exit, easeOut);
  const inn = progress(frame, swap + 6, FRAMES.enter, easeOut);
  const second = frame >= swap + 6;
  const heading = second
    ? { second, opacity: inn, shift: (1 - inn) * 14 }
    : { second, opacity: 1 - out, shift: -10 * out };
  return (
    <Shot camera={compareCamera}>
      <CompareTableView
        state={stateAt(frame, c)}
        heading={heading}
        p={{
          head: enterP(frame, c[0]),
          r1: enterP(frame, c[1]),
          r1a: enterP(frame, ans[0]),
          r2: enterP(frame, c[2]),
          r2a: enterP(frame, ans[1]),
          r3: enterP(frame, c[3]),
          r3c: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 6. 解放後の使用を含む Rust のコード
function RustCodeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1"), // 状態 2: これは
    at("k2", 2.9), // 状態 3: 変数 name
    at("k3", 3.1), // 状態 4: 参照できる
    at("k4"), // 状態 5: name が使えるのは
    at("k4", 1.85), // 状態 6: とじなみかっこ
    at("k5", 3.04), // 状態 7: label を通して
  ];
  const draw = (start: number) => progress(frame, start, FRAMES.draw, easeOut);
  return (
    <Shot camera={rustCodeCamera}>
      <RustCodeView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, c[0]),
          m4: draw(c[1]),
          m5: draw(c[2]),
          scope: enterP(frame, c[3]),
          m6: draw(c[4]),
          m7: draw(c[5]),
        }}
      />
    </Shot>
  );
}

// ---- 7. Rust のコンパイラのエラー
// 状態ごとに通常の濃さで残す行（それ以外は 1 まで淡くする）。状態 1〜3 と 8 は、すべて通常の濃さ。
const KEEP: Record<number, { code: number[]; output: number[] }> = {
  4: { code: [5], output: [1] },
  5: { code: [5], output: [2, 3] },
  6: { code: [6], output: [4, 5] },
  7: { code: [7], output: [6, 7] },
};

// 状態 state での、行 n の淡くする度合いの目標。
function dimTarget(state: number, lines: number[], key: "code" | "output") {
  const keep = KEEP[state]?.[key];
  return Object.fromEntries(
    lines.map((n) => [n, keep !== undefined && !keep.includes(n) ? 1 : 0]),
  );
}

function RustErrorScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("x1"), // 状態 2: 上は
    at("x1", 2.99), // 状態 3: 下は
    at("x2", 0.38), // 状態 4: 最初の行
    at("x3", 1.0), // 状態 5: 5 行目で
    at("x3", 3.3), // 状態 6: 6 行目で
    at("x4", 0.58), // 状態 7: 7 行目で
    at("x5", 2.58), // 状態 8: 実行されず
  ];
  const state = stateAt(frame, c);
  // 淡くする度合いは、前の状態の目標から、いまの状態の目標へ 8 フレームで移る。
  const t = state >= 4 ? progress(frame, c[state - 2], FRAMES.dim, easeOut) : 1;
  const dim = (lines: number[], key: "code" | "output") => {
    const from = dimTarget(state - 1, lines, key);
    const to = dimTarget(state, lines, key);
    return Object.fromEntries(
      lines.map((n) => [n, lerp(from[n], to[n], t)]),
    );
  };
  return (
    <Shot camera={rustErrorCamera}>
      <RustErrorView
        state={state}
        codeDim={dim([5, 6, 7], "code")}
        outDim={dim([1, 2, 3, 4, 5, 6, 7], "output")}
        outShown={Math.min(7, Math.floor((frame - c[1]) / 2) + 1)}
        p={{
          code: enterP(frame, c[0]),
          out: progress(frame, c[1], 6, easeOut),
          e5: progress(frame, c[3], FRAMES.draw, easeOut),
          m6: progress(frame, c[4], FRAMES.draw, easeOut),
          m7: progress(frame, c[5], FRAMES.draw, easeOut),
        }}
      />
    </Shot>
  );
}

// ---- 8. C から学ぶ理由
function WhyCScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w3", 0.35), // 状態 2: C の章
    at("w3", 3.73), // 状態 3: ポインタ
    at("w4", 0.6), // 状態 4: メモリの誤り
    at("w5", 0.57), // 状態 5: Rust の章
  ];
  const a1 = arrowP(frame, c[1]);
  const a2 = arrowP(frame, c[2]);
  const firstBox = at("w3", 2.02); // 「C の基本の書き方」に触れる言葉
  // 状態 5 は、領域が現れ、続けて矢印と箱が現れる。
  const a3 = arrowP(frame, c[3] + 8);
  return (
    <Shot camera={roadmapCamera}>
      <RoadmapView
        state={stateAt(frame, c)}
        p={{
          regionC: partP(frame, c[0]),
          box0: partP(frame, firstBox),
          line1: a1.line,
          head1: a1.head,
          box1: partP(frame, c[1]),
          line2: a2.line,
          head2: a2.head,
          box2: partP(frame, c[2]),
          regionR: partP(frame, c[3]),
          line3: a3.line,
          head3: a3.head,
          box3: partP(frame, c[3] + 8),
        }}
      />
    </Shot>
  );
}

// ---- 9. Rust の章での振り返り
function LookBackScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("l1", 0.68), // 状態 2: C で体験する誤り
    at("l2"), // 状態 3: 解放後の使用
    at("l3", 1.56), // 状態 4: 範囲外アクセス
    at("l4", 0.93), // 状態 5: メモリリーク
  ];
  // 右のセル（答え）は、答えに触れる言葉で出す。
  const ans = [at("l2", 2.7), at("l3", 6.05), at("l4", 4.52)];
  return (
    <Shot camera={lookBackCamera}>
      <LookBackView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, c[0]),
          r1: enterP(frame, c[1]),
          r1a: enterP(frame, ans[0]),
          r2: enterP(frame, c[2]),
          r2a: enterP(frame, ans[1]),
          r3: enterP(frame, c[3]),
          r3a: enterP(frame, ans[2]),
        }}
      />
    </Shot>
  );
}

// ---- 10. C の演習の進め方
function ExerciseScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("e2", 0.85), // 状態 2: 実行ボタン
    at("e3"), // 状態 3: メモリの検査はしない
    at("e4"), // 状態 4: 提出ボタン
    at("e4", 4.55), // 状態 5: メモリの検査
    at("e5", 2.44), // 状態 6: 提出で誤り
  ];
  return (
    <Shot camera={exerciseCamera}>
      <ExerciseFlowView
        state={stateAt(frame, c)}
        p={{
          lh: enterP(frame, c[0]),
          l1: enterP(frame, at("e2", 3.15)), // 「C のそのままの動き」
          l2: enterP(frame, c[1]),
          rh: enterP(frame, c[2]),
          r1: enterP(frame, at("e4", 1.1)),
          r2: enterP(frame, c[3]),
          callout: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 11. まとめ（最後のシーン。終わりで消さない）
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
  gc: GcScene,
  "c-manual": CManualScene,
  rust: RustScene,
  "rust-code": RustCodeScene,
  "rust-error": RustErrorScene,
  "why-c": WhyCScene,
  "look-back": LookBackScene,
  exercise: ExerciseScene,
  summary: SummaryScene,
};
