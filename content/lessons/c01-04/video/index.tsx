// c01-04 演算と printf の書式の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
  linear,
  progress,
  sceneOpacity,
  stagger,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim, HeadingSwap } from "./components/Stage";
import AverageView, {
  camera as averageCamera,
  OUT_LINES as AVERAGE_OUT,
  outKeep as averageKeep,
} from "./parts/AverageView";
import ConvertView, {
  camera as convertCamera,
  OUT_LINES as CONVERT_OUT,
  outKeep as convertKeep,
} from "./parts/ConvertView";
import DivideView, { camera as divideCamera } from "./parts/DivideView";
import FormatView, { camera as formatCamera } from "./parts/FormatView";
import MismatchView, {
  camera as mismatchCamera,
  CODE_LINES as MISMATCH_CODE,
  KEEP as MISMATCH_KEEP,
  OUT_LINES as MISMATCH_OUT,
} from "./parts/MismatchView";
import OverflowView, { camera as overflowCamera } from "./parts/OverflowView";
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

// 図の中の部品の現れ方（12 フレーム、不透明度だけ）。
function partP(frame: number, start: number): number {
  return progress(frame, start, 12, easeOut);
}

// マーカー・波線を描く（12 フレーム）。
function drawP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.draw, easeOut);
}

// 矢印を根元から描く（線 18 フレーム。矢じりは 14 フレーム後から 6 フレーム）。
function arrowP(frame: number, start: number): { line: number; head: number } {
  return {
    line: progress(frame, start, FRAMES.lineDraw, easeInOut),
    head: progress(frame, start + 14, 6, linear),
  };
}

// 見出しの入れ替え: 前の見出しが 8 フレームで上へ 10px 消え、6 フレーム後に次の見出しが 16 フレームで下から 14px 現れる。
function headingSwap(frame: number, swap: number): HeadingSwap {
  if (frame >= swap + 6) {
    const inn = enterP(frame, swap + 6);
    return { second: true, opacity: inn, shift: (1 - inn) * 14 };
  }
  if (frame >= swap) {
    const out = exitP(frame, swap);
    return { second: false, opacity: 1 - out, shift: -10 * out };
  }
  return { second: false, opacity: 1, shift: 0 };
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

// 出力を上から 2 フレームに 1 行ずつ出す（start から）。上から何行目まで出したか。
function shownLines(frame: number, start: number, count: number): number {
  return Math.max(0, Math.min(count, Math.floor((frame - start) / 2) + 1));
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

// ---- 2. 整数の除算と剰余
function DivideScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("v2"), // 状態 2: これは（コード）
    at("v3", 1.18), // 状態 3: 除算です
    at("v4", 5.75), // 状態 4: 二になります（図）
    at("v5", 1.58), // 状態 5: 割った余り
    at("v5", 8.61), // 状態 6: 残りは十五
    at("v6", 1.79), // 状態 7: パーセントディーが二つ
    at("v7", 1.04), // 状態 8: 二分十五秒（実行結果）
  ];
  const order = at("v6", 4.88); // 左から順に
  return (
    <Shot camera={divideCamera}>
      <DivideView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, c[0]),
          mDiv: drawP(frame, c[1]),
          seg0: partP(frame, c[2]),
          seg1: partP(frame, stagger(c[2], 1)),
          seg2: partP(frame, stagger(c[2], 2)),
          lmin: partP(frame, stagger(c[2], 2)),
          mMod: drawP(frame, c[3]),
          lsec: partP(frame, c[4]),
          mD1: drawP(frame, c[5]),
          mD2: drawP(frame, c[5] + 6),
          mMin: drawP(frame, order),
          mSec: drawP(frame, order + 8),
          out: enterP(frame, c[6]),
        }}
      />
    </Shot>
  );
}

// ---- 3. 計算の型とキャスト
function AverageScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a2"), // 状態 2: これは（コード）
    at("a3", 0.69), // 状態 3: パーセントエフ
    at("a4", 4.12), // 状態 4: 三点ゼロ（実行結果）
    at("a5", 1.19), // 状態 5: トータルとカウント（図の上の段）
    at("a6", 2.93), // 状態 6: 三点ゼロに
    at("a7"), // 状態 7: 状態 6 と同じ画面
    at("a8", 2.29), // 状態 8: かっこダブル
    at("a9", 2.14), // 状態 9: カウントも
    at("a9", 4.79), // 状態 10: 三点五に
    at("a10", 3.11), // 状態 11: 暗黙の型変換
  ];
  const state = stateAt(frame, c);
  const three = arrowP(frame, at("a5", 4.89)); // 三になります
  const toDouble = arrowP(frame, c[4]);
  const toCast = arrowP(frame, c[8]);
  return (
    <Shot camera={averageCamera}>
      <AverageView
        state={state}
        heading={headingSwap(frame, c[6])}
        outDim={dimAt(frame, AVERAGE_OUT, [
          // 実行結果は 2 行とも現れてから、2 行目を淡くする。
          [c[2] + FRAMES.enter, averageKeep(4)],
          [c[8], averageKeep(10)],
        ])}
        p={{
          code: enterP(frame, c[0]),
          mFmt: drawP(frame, c[1]),
          mInt: drawP(frame, c[2]),
          out: enterP(frame, c[2]),
          u7: partP(frame, c[3]),
          uDiv: partP(frame, c[3] + 6),
          u2: partP(frame, c[3] + 12),
          u3Line: three.line,
          u3Head: three.head,
          u3: partP(frame, at("a5", 4.89) + 12),
          u30Line: toDouble.line,
          u30Head: toDouble.head,
          u30: partP(frame, c[4] + 12),
          mCast: drawP(frame, c[6]),
          l7: partP(frame, c[6] + 8),
          l2: partP(frame, c[7]),
          l35Line: toCast.line,
          l35Head: toCast.head,
          l35: partP(frame, c[8] + 12),
          note: partP(frame, c[9]),
        }}
      />
    </Shot>
  );
}

// ---- 4. 代入での型変換
function ConvertScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c2"), // 状態 2: これは（コード）
    at("c3", 0.93), // 状態 3: 三点七五
    at("c4", 1.0), // 状態 4: 三十億
    at("c5", 0.95), // 状態 5: 三十億から（表）
    at("c6", 1.72), // 状態 6: キャラに入れた
    at("c7"), // 状態 7: 状態 6 と同じ画面
    at("c8", 3.72), // 状態 8: あたいが変わっても
  ];
  const state = stateAt(frame, c);
  const three = at("c3", 4.94); // 三になります（実行結果）
  const negative = at("c4", 6.56); // 負のあたい
  return (
    <Shot camera={convertCamera}>
      <ConvertView
        state={state}
        outDim={dimAt(frame, CONVERT_OUT, [
          [three + FRAMES.enter, convertKeep(3)],
          [negative, convertKeep(4)],
          [c[6], convertKeep(8)],
        ])}
        p={{
          code: enterP(frame, c[0]),
          mLength: drawP(frame, c[1]),
          out: enterP(frame, three),
          mViews: drawP(frame, c[2]),
          table: enterP(frame, c[3]),
          r0: enterP(frame, c[3]),
          r1: enterP(frame, at("c5", 2.61)), // 表せるあたいの数
          r2: enterP(frame, at("c5", 5.31)), // 引いたもの
          ch: enterP(frame, c[4]),
          ch0: enterP(frame, c[4]),
          ch1: enterP(frame, at("c6b", 1.66)), // 二百五十六
          ch2: enterP(frame, at("c6b", 5.72)), // 四十四
          tableOut: exitP(frame, c[6]),
          callout: enterP(frame, c[6] + FRAMES.exit),
        }}
      />
    </Shot>
  );
}

// ---- 5. printf の書式
function FormatScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f1", 0.83), // 状態 2: イントを出す（表）
    at("f2"), // 状態 3: これは（コード）
    at("f3", 0.66), // 状態 4: パーセントエルディー
    at("f3", 3.58), // 状態 5: パーセントゼットユー
    at("f4", 3.85), // 状態 6: エー
    at("f5", 0.7), // 状態 7: パーセントシー
    at("f6", 2.06), // 状態 8: パーセントディー
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={formatCamera}>
      <FormatView
        state={state}
        p={{
          table: enterP(frame, c[0]),
          rd: enterP(frame, c[0]),
          rf: enterP(frame, at("f1", 2.64)), // ダブルを出す
          code: enterP(frame, c[1]),
          // いまの状態のマーカーを描く。
          mark: state >= 4 ? drawP(frame, c[state - 2]) : 0,
          rld: enterP(frame, c[2]),
          rzu: enterP(frame, c[3]),
          rc: enterP(frame, c[5]),
          callout: enterP(frame, at("f6", 3.6)), // 六十五
        }}
      />
    </Shot>
  );
}

// ---- 6. 書式と型が合わないとき
function MismatchScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("m1"), // 状態 2: これは（コード）
    at("m1", 4.04), // 状態 3: パーセントディー（波線）
    at("m2", 2.54), // 状態 4: 警告
    at("m3", 0.53), // 状態 5: 一行目
    at("m4"), // 状態 6: 最後の行
    at("m5", 1.17), // 状態 7: 実行すると
    at("m7", 5.45), // 状態 8: 何が
  ];
  const state = stateAt(frame, c);
  const steps = (kind: "code" | "output") =>
    [5, 6, 7].map(
      (s) => [c[s - 2], MISMATCH_KEEP[s]?.[kind]] as const,
    );
  return (
    <Shot camera={mismatchCamera}>
      <MismatchView
        state={state}
        codeDim={dimAt(frame, MISMATCH_CODE, steps("code"))}
        outDim={dimAt(frame, MISMATCH_OUT, steps("output"))}
        outShown={shownLines(frame, c[2], MISMATCH_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          errSpec: drawP(frame, c[1]),
          errArg: drawP(frame, c[1] + 4),
          build: progress(frame, c[2], 6, easeOut),
          run: enterP(frame, c[5]),
          buildOut: exitP(frame, c[6]),
          callout: enterP(frame, c[6] + FRAMES.exit),
        }}
      />
    </Shot>
  );
}

// ---- 7. 符号付き整数のあふれ
function OverflowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("o1"), // 状態 2: これは（コード）
    at("o2", 0.71), // 状態 3: 二十一億
    at("o3", 0.65), // 状態 4: 一を足すと
    at("o4", 3.31), // 状態 5: 負のあたい（実行結果）
    at("o6", 1.81), // 状態 6: 結果が決まっていない（callout）
    at("o7", 1.55), // 状態 7: メモリの検査（報告）
    at("o8", 4.4), // 状態 8: ロング
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={overflowCamera}>
      <OverflowView
        state={state}
        p={{
          code: enterP(frame, c[0]),
          mark: state === 3 || state === 4 ? drawP(frame, c[state - 2]) : 0,
          run: enterP(frame, c[3]),
          c1: enterP(frame, c[4]),
          c1Out: exitP(frame, c[5]),
          report: enterP(frame, c[5] + FRAMES.exit),
          err: drawP(frame, at("o7", 3.54)), // 足した結果
          reportOut: exitP(frame, c[6]),
          c2: enterP(frame, c[6] + FRAMES.exit),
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
  divide: DivideScene,
  average: AverageScene,
  convert: ConvertScene,
  format: FormatScene,
  mismatch: MismatchScene,
  overflow: OverflowScene,
  summary: SummaryScene,
};
