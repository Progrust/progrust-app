// c01-05 標準入力を読むの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import type { Dim } from "./components/Stage";
import AddressView, { camera as addressCamera } from "./parts/AddressView";
import CountView, {
  camera as countCamera,
  OUT_LINES as COUNT_OUT,
  outKeep as countKeep,
} from "./parts/CountView";
import EndView, { camera as endCamera } from "./parts/EndView";
import ForgetView, {
  camera as forgetCamera,
  CODE_LINES as FORGET_CODE,
  codeKeep as forgetCodeKeep,
  OUT_LINES as FORGET_OUT,
  outKeep as forgetOutKeep,
} from "./parts/ForgetView";
import ReadView, {
  camera as readCamera,
  CODE_LINES as READ_CODE,
  codeKeep as readCodeKeep,
} from "./parts/ReadView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import TwoView, { camera as twoCamera } from "./parts/TwoView";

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

// ---- 2. scanf で整数を読む
function ReadScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r2"), // 状態 2: これは（コード）
    at("r3", 0.65), // 状態 3: スキャンエフが
    at("r4"), // 状態 4: パーセントディー
    at("r5", 2.19), // 状態 5: 変数
    at("r6", 1.69), // 状態 6: スキャンエフのところ
    at("r7"), // 状態 7: 六千二百と打って
    at("r7", 4.65), // 状態 8: 残りの
    at("r8", 2.8), // 状態 9: スキャンエフは
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={readCamera}>
      <ReadView
        state={state}
        codeDim={dimAt(
          frame,
          READ_CODE,
          [6, 8, 9].map((s) => [c[s - 2], readCodeKeep(s)] as const),
        )}
        p={{
          code: enterP(frame, c[0]),
          // いまの状態のマーカーを描く。
          mark: state >= 3 && state <= 5 ? drawP(frame, c[state - 2]) : 0,
          input: enterP(frame, c[5]),
          output: enterP(frame, c[6]),
          outputOut: exitP(frame, c[7]),
          callout: enterP(frame, c[7] + FRAMES.exit),
        }}
      />
    </Shot>
  );
}

// ---- 3. & を付ける理由
function AddressScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1", 0.64), // 状態 2: アンドステップス
    at("a1", 3.54), // 状態 3: メモリ
    at("a2", 2.36), // 状態 4: スキャンエフ
    at("a3", 2.61), // 状態 5: どこに
    at("a4", 2.1), // 状態 6: ステップスの場所
    at("a4", 4.09), // 状態 7: そこに
    at("a5"), // 状態 8: callout
  ];
  const value = at("a4", 5.13); // 六千二百
  return (
    <Shot camera={addressCamera}>
      <AddressView
        state={stateAt(frame, c)}
        p={{
          mark: drawP(frame, c[0]),
          variable: partP(frame, c[1]),
          upper: partP(frame, c[2]),
          cross: partP(frame, c[3]),
          lower: partP(frame, c[4]),
          line: progress(frame, c[5], FRAMES.lineDraw, easeInOut),
          head: progress(frame, c[5] + 14, 6, linear),
          zeroOut: exitP(frame, value),
          value: partP(frame, value + FRAMES.exit),
          callout: enterP(frame, c[6]),
        }}
      />
    </Shot>
  );
}

// ---- 4. & を忘れたとき
function ForgetScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("g1"), // 状態 2: これは（コード）
    at("g1", 2.73), // 状態 3: ステップス（波線）
    at("g2", 1.89), // 状態 4: 下のような（警告）
    at("g3", 0.5), // 状態 5: 一行目
    at("g5", 3.05), // 状態 6: 何が
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={forgetCamera}>
      <ForgetView
        state={state}
        codeDim={dimAt(
          frame,
          FORGET_CODE,
          [5, 6].map((s) => [c[s - 2], forgetCodeKeep(s)] as const),
        )}
        outDim={dimAt(
          frame,
          FORGET_OUT,
          [5, 6].map((s) => [c[s - 2], forgetOutKeep(s)] as const),
        )}
        outShown={shownLines(frame, c[2], FORGET_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          wave: drawP(frame, c[1]),
          build: progress(frame, c[2], 6, easeOut),
          callout: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 5. 整数を 2 つ読む
function TwoScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w1"), // 状態 2: これは（コード）
    at("w2", 1.74), // 状態 3: パーセントディー
    at("w3", 1.6), // 状態 4: 変数
    at("w4"), // 状態 5: 二千五百と
    at("w4", 4.04), // 状態 6: 合計
    at("w5", 2.05), // 状態 7: 二行
    at("w6"), // 状態 8: パーセントディーは
  ];
  return (
    <Shot camera={twoCamera}>
      <TwoView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, c[0]),
          mFmt: drawP(frame, c[1]),
          mMorning: drawP(frame, c[2]),
          mEvening: drawP(frame, stagger(c[2], 1)),
          space: enterP(frame, c[3]),
          output: enterP(frame, c[4]),
          spaceOut: exitP(frame, c[5]),
          lines: enterP(frame, c[5] + FRAMES.exit),
          outputOut: exitP(frame, c[6]),
          callout: enterP(frame, c[6] + FRAMES.exit),
        }}
      />
    </Shot>
  );
}

// ---- 6. 戻り値と読めた個数
function CountScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k2"), // 状態 2: これは（コード）
    at("k3", 1.76), // 状態 3: カウント
    at("k4"), // 状態 4: 六千二百と
    at("k4", 3.68), // 状態 5: もどりち
    at("k5"), // 状態 6: エービーシー
    at("k5", 3.46), // 状態 7: もどりち
    at("k6", 4.39), // 状態 8: ほすうのゼロ
    at("k7", 1.39), // 状態 9: 読めなかったとき
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={countCamera}>
      <CountView
        state={state}
        outDim={dimAt(frame, COUNT_OUT, [[c[6], countKeep(8)]])}
        p={{
          code: enterP(frame, c[0]),
          // いまの状態のマーカーを描く（状態 8 で引いたものは、そのまま残す）。
          mark: state >= 8 ? drawP(frame, c[6]) : drawP(frame, c[1]),
          inNumber: enterP(frame, c[2]),
          outNumber: enterP(frame, c[3]),
          inNumberOut: exitP(frame, c[4]),
          outNumberOut: exitP(frame, c[4]),
          inAbc: enterP(frame, c[4] + FRAMES.exit),
          outAbc: enterP(frame, c[5]),
          outAbcOut: exitP(frame, c[7]),
          callout: enterP(frame, c[7] + FRAMES.exit),
        }}
      />
    </Shot>
  );
}

// ---- 7. 入力の終わり
function EndScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("e2", 3.8), // 状態 2: もどりち（出力）
    at("e3", 3.43), // 状態 3: イーオーエフ（callout）
    at("e4", 0.34), // 状態 4: ひょう（表の見出し）
    at("e5"), // 状態 5: ふたつとも
    at("e5", 1.41), // 状態 6: ふたつ目
    at("e6"), // 状態 7: 二千五百
    at("e7", 0.61), // 状態 8: エービーシー
    at("e7", 2.01), // 状態 9: 何も無い
  ];
  return (
    <Shot camera={endCamera}>
      <EndView
        state={stateAt(frame, c)}
        p={{
          output: enterP(frame, c[0]),
          callout: enterP(frame, c[1]),
          head: enterP(frame, c[2]),
          r1: enterP(frame, c[3]),
          r2: enterP(frame, c[4]),
          r3: enterP(frame, c[5]),
          r4: enterP(frame, c[6]),
          r5: enterP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 8. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("s2"), at("s3"), at("s4"), at("s5")];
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
        }}
      />
    </Shot>
  );
}

export default {
  title: TitleScene,
  read: ReadScene,
  address: AddressScene,
  forget: ForgetScene,
  two: TwoScene,
  count: CountScene,
  end: EndScene,
  summary: SummaryScene,
};
