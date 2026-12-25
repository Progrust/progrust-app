// c01-03 変数と整数型の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
// 状態の間の動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
//
// 合図の秒は、音声を作るツールの言葉の位置（timing.json と --where）で調べた、言葉の始まりの秒より 0.1 秒ほど早く置く。
// 文の先頭にある言葉は、at(文の ID) の 0 秒にする。
import type { ReactNode } from "react";
import { AbsoluteFill, useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  easeOut,
  FRAMES,
  lerp,
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
import ConstView, {
  camera as constCamera,
  CODE_LINES as CONST_CODE,
  KEEP as CONST_KEEP,
  OUT_LINES as CONST_OUT,
} from "./parts/ConstView";
import DeclareView, { camera as declareCamera } from "./parts/DeclareView";
import OverflowView, {
  camera as overflowCamera,
  CODE_LINES as OVERFLOW_CODE,
  KEEP as OVERFLOW_KEEP,
  OUT_LINES as OVERFLOW_OUT,
} from "./parts/OverflowView";
import RangeView, { camera as rangeCamera } from "./parts/RangeView";
import SizeView, { camera as sizeCamera } from "./parts/SizeView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import UninitView, {
  camera as uninitCamera,
  OUT_LINES as UNINIT_OUT,
} from "./parts/UninitView";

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

// 淡くする度合い。状態ごとの、通常の濃さで残す行（keepOf）から、前の状態の目標といまの状態の目標の間を、
// 状態が変わった合図から 8 フレームで移る。
function dimAt(
  frame: number,
  state: number,
  cues: readonly number[],
  lines: readonly number[],
  keepOf: (s: number) => readonly number[] | undefined,
): Dim {
  const target = (s: number, n: number) => {
    const keep = keepOf(s);
    return keep !== undefined && !keep.includes(n) ? 1 : 0;
  };
  const t = state >= 2 ? progress(frame, cues[state - 2], FRAMES.dim, easeOut) : 1;
  return Object.fromEntries(
    lines.map((n) => [n, lerp(target(state - 1, n), target(state, n), t)]),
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
  const { at } = useCues();
  const c = [at("t2")]; // 状態 2: 型の大きさと範囲（サブタイトル）
  return (
    <Shot camera={titleCamera}>
      <TitleView
        state={stateAt(frame, c)}
        p={{
          deco: progress(frame, 0, 26, easeOut),
          soft: progress(frame, 4, 26, easeOut),
          bar0: progress(frame, 18, 12, easeOut),
          bar1: progress(frame, 22, 12, easeOut),
          bar2: progress(frame, 26, 12, easeOut),
          title: progress(frame, 10, 20, easeOut),
          sub: progress(frame, c[0], 20, easeOut),
          drift: frame / durationInFrames,
        }}
      />
    </Shot>
  );
}

// ---- 2. 宣言と初期化
function DeclareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("d2"), // 状態 2: これは（コード）
    at("d3", 0.66), // 状態 3: イント
    at("d3", 3.94), // 状態 4: スコアが
    at("d4"), // 状態 5: イコール百二十
    at("d5", 1.62), // 状態 6: パーセントディー
    at("d6"), // 状態 7: 六行目のように
    at("d7"), // 状態 8: 実行すると（出力）
    at("d8"), // 状態 9: パイソンやジャバスクリプト（callout）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={declareCamera}>
      <DeclareView
        state={state}
        p={{
          code: enterP(frame, c[0]),
          mInt: state === 3 ? drawP(frame, c[1]) : 1,
          mScore: drawP(frame, c[2]),
          mInit: drawP(frame, c[3]),
          mFmt: drawP(frame, c[4]),
          mAssign: drawP(frame, c[5]),
          out: enterP(frame, c[6]),
          callout: enterP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 3. 型の大きさと sizeof
function SizeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("z2"), // 状態 2: これは（コード）
    at("z2", 2.47), // 状態 3: キャラ、イント、ロング
    at("z4"), // 状態 4: キャラは
    at("z5", 0.94), // 状態 5: サイズオブ
    at("z6", 2.42), // 状態 6: パーセントゼットユー
    at("z7"), // 状態 7: 実行すると（出力）
    at("z8", 1.16), // 状態 8: キャラ、イント、ロング（図）
    at("z9", 1.03), // 状態 9: アップルのクラング（figcaption）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={sizeCamera}>
      <SizeView
        state={state}
        p={{
          code: enterP(frame, c[0]),
          mChar: drawP(frame, c[1]),
          mInt: drawP(frame, at("z2", 2.93)), // イント
          mLong: drawP(frame, at("z2", 3.5)), // ロング
          mChar2: drawP(frame, c[2]),
          mSizeof: drawP(frame, c[3]),
          mZu: drawP(frame, c[4]),
          out: enterP(frame, c[5]),
          row0: partP(frame, c[6]),
          row1: partP(frame, at("z8", 1.63)), // イント
          row2: partP(frame, at("z8", 2.22)), // ロング
          cap: partP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 4. 表せる値の範囲
function RangeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r2"), // 状態 2: 一バイトで（表の見出しの行。char の行は「この環境のキャラ」で出す）
    at("r3"), // 状態 3: 四バイトのイント
    at("r3", 4.67), // 状態 4: 八バイトのロング
    at("r4", 2.56), // 状態 5: 符号付き整数
    at("r6"), // 状態 6: アンサインドイントは
  ];
  const sign = at("r4", 2.56);
  return (
    <Shot camera={rangeCamera}>
      <RangeView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, c[0]),
          r1: enterP(frame, at("r2", 3.48)), // この環境のキャラ
          r2: enterP(frame, c[1]),
          r3: enterP(frame, c[2]),
          sign0: enterP(frame, sign),
          sign1: enterP(frame, at("r4", 5.27)), // この環境のキャラも
          sign2: enterP(frame, sign + 4),
          sign3: enterP(frame, sign + 8),
          r4: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 5. 範囲に収まらない値
function OverflowScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("o2"), // 状態 2: このプログラムは（コード）
    at("o2", 3.74), // 状態 3: 三十億を（マーカー）
    at("o3", 1.89), // 状態 4: 下のような警告（出力）
    at("o4"), // 状態 5: 警告の一行目の後半は（淡くする・callout）
    at("o5", 2.36), // 状態 6: 五行目の出力は（callout を消して実行結果。淡くする行を入れ替える）
    at("o6"), // 状態 7: 警告の一行目の前半は（淡くする行を入れ替える）
    at("o7"), // 状態 8: 三十億のような（戻す・clang の出力をしまう・callout）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={overflowCamera}>
      <OverflowView
        state={state}
        codeDim={dimAt(frame, state, c, OVERFLOW_CODE, (s) => OVERFLOW_KEEP[s]?.code)}
        outDim={dimAt(frame, state, c, OVERFLOW_OUT, (s) => OVERFLOW_KEEP[s]?.output)}
        outShown={shownLines(frame, c[2], OVERFLOW_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, c[1]),
          build: progress(frame, c[2], 6, easeOut),
          c1: enterP(frame, c[3]),
          c1Out: exitP(frame, c[4]),
          run: enterP(frame, c[4] + 8),
          buildOut: exitP(frame, c[6]),
          c2: enterP(frame, c[6]),
        }}
      />
    </Shot>
  );
}

// ---- 6. 初期化していない変数
function UninitScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("u2"), // 状態 2: このプログラムは（コード）
    at("u2", 2.0), // 状態 3: 変数ボーナスを宣言だけして（マーカー）
    at("u2", 5.36), // 状態 4: 五行目で出力（波線）
    at("u3", 4.18), // 状態 5: という警告（出力）
    at("u4"), // 状態 6: 実行すると（実行結果）
    at("u5"), // 状態 7: これは、ある環境での（clang の出力をしまう・callout）
    at("u7"), // 状態 8: 変数は、宣言するときに（callout の入れ替え）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={uninitCamera}>
      <UninitView
        state={state}
        outShown={shownLines(frame, c[3], UNINIT_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, c[1]),
          err: drawP(frame, c[2]),
          build: progress(frame, c[3], 6, easeOut),
          run: enterP(frame, c[4]),
          buildOut: exitP(frame, c[5]),
          c1: enterP(frame, c[5]),
          c1Out: exitP(frame, c[6]),
          c2: enterP(frame, c[6] + 8),
        }}
      />
    </Shot>
  );
}

// ---- 7. const
function ConstScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k2"), // 状態 2: これは（コード）
    at("k3", 1.79), // 状態 3: コンスト（マーカー）
    at("k4"), // 状態 4: コンパイルすると（出力）
    at("k5"), // 状態 5: エラーの行は（淡くする）
    at("k6"), // 状態 6: コンストを付けておけば（戻す・callout）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={constCamera}>
      <ConstView
        state={state}
        codeDim={dimAt(frame, state, c, CONST_CODE, (s) => CONST_KEEP[s]?.code)}
        outDim={dimAt(frame, state, c, CONST_OUT, (s) => CONST_KEEP[s]?.output)}
        outShown={shownLines(frame, c[2], CONST_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, c[1]),
          build: progress(frame, c[2], 6, easeOut),
          err: drawP(frame, at("k4", 1.12)), // 五行目の代入が
          callout: enterP(frame, c[4]),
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
  declare: DeclareScene,
  size: SizeScene,
  range: RangeScene,
  overflow: OverflowScene,
  uninit: UninitScene,
  const: ConstScene,
  summary: SummaryScene,
};
