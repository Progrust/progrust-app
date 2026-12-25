// c01-02 はじめての C の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import type { Dim, HeadingSwap } from "./components/Stage";
import CompareView, { camera as compareCamera } from "./parts/CompareView";
import FlowView, { camera as flowCamera } from "./parts/FlowView";
import IncludeView, {
  camera as includeCamera,
  CODE_LINES as INCLUDE_CODE,
  KEEP as INCLUDE_KEEP,
  OUT_LINES as INCLUDE_OUT,
} from "./parts/IncludeView";
import IntroView, { camera as introCamera } from "./parts/IntroView";
import NewlineView, { camera as newlineCamera } from "./parts/NewlineView";
import ProgramView, { camera as programCamera } from "./parts/ProgramView";
import RuntimeView, { camera as runtimeCamera } from "./parts/RuntimeView";
import SemicolonView, {
  camera as semicolonCamera,
  CODE_LINES as SEMICOLON_CODE,
  KEEP as SEMICOLON_KEEP,
  OUT_LINES as SEMICOLON_OUT,
} from "./parts/SemicolonView";
import StatementView, {
  camera as statementCamera,
  KEEP as STATEMENT_KEEP,
} from "./parts/StatementView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import WarningView, {
  camera as warningCamera,
  CODE_LINES as WARNING_CODE,
  KEEP as WARNING_KEEP,
  OUT_LINES as WARNING_OUT,
} from "./parts/WarningView";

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
// first を渡すと、入れ替えの前の見出しを、first のフレームで現れさせる（それまでは見えない）。
function headingSwap(frame: number, swap: number, first?: number): HeadingSwap {
  if (frame >= swap + 6) {
    const inn = enterP(frame, swap + 6);
    return { second: true, opacity: inn, shift: (1 - inn) * 14 };
  }
  if (frame >= swap) {
    const out = exitP(frame, swap);
    return { second: false, opacity: 1 - out, shift: -10 * out };
  }
  if (first !== undefined) {
    const inn = enterP(frame, first);
    return { second: false, opacity: inn, shift: (1 - inn) * 14 };
  }
  return { second: false, opacity: 1, shift: 0 };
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
  const c = [at("t2", 0.66)]; // 状態 2: プログラムの形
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

// ---- 2. 導入
function IntroScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("i2", 0.88)]; // 状態 2: まずは
  return (
    <Shot camera={introCamera}>
      <IntroView
        state={stateAt(frame, c)}
        p={{ body: 1, head: enterP(frame, c[0]) }}
      />
    </Shot>
  );
}

// ---- 3. コンパイルしてから実行する
function CompileScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1"), // 状態 2: まず、プログラムを（ソースファイル）
    at("c2", 0.61), // 状態 3: コンパイラのクラング
    at("c2", 3.1), // 状態 4: 実行ファイルを作ります
    at("c3", 3.48), // 状態 5: コンパイルと呼びます
    at("c4", 1.23), // 状態 6: 実行すると
    at("c5"), // 状態 7: パイソンやジャバスクリプト
    at("c6", 0.84), // 状態 8: 誤りがあると
    at("c7"), // 状態 9: アプリの実行ボタン
    at("c8", 2.95), // 状態 10: ビルド
  ];
  const state = stateAt(frame, c);
  const a1 = arrowP(frame, c[1]);
  const a2 = arrowP(frame, c[2]);
  const a3 = arrowP(frame, c[4]);
  // 「もしも」の印は 12 フレームで現れ、状態 9 で 12 フレームで消える。
  const broken =
    state === 8 ? partP(frame, c[6]) : state >= 9 ? 1 - partP(frame, c[7]) : 0;
  return (
    <Shot camera={flowCamera}>
      <FlowView
        state={state}
        p={{
          box0: partP(frame, c[0]),
          box1: partP(frame, c[1]),
          line1: a1.line,
          head1: a1.head,
          box2: partP(frame, c[2]),
          line2: a2.line,
          head2: a2.head,
          top: partP(frame, c[3]),
          box3: partP(frame, c[4]),
          line3: a3.line,
          head3: a3.head,
          runLabel: partP(frame, c[4]),
          broken,
          bottom: partP(frame, c[7] + 12),
          callout1: enterP(frame, c[5]),
          callout1Out: exitP(frame, c[8]),
          callout2: enterP(frame, c[8] + 8),
        }}
      />
    </Shot>
  );
}

// ---- 4. 最小のプログラムを読む
function ProgramScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("p1"), // 状態 2: これは（コード）
    at("p2", 0.86), // 状態 3: シャープインクルード
    at("p4"), // 状態 4: 三行目のメイン
    at("p5"), // 状態 5: 前のイント
    at("p7", 1.81), // 状態 6: ひらきなみかっこ
    at("p8"), // 状態 7: よんぎょうめのプリントエフ
    at("p9", 2.08), // 状態 8: 最後のバックスラッシュエヌ
    at("p10"), // 状態 9: 五行目のリターンゼロ
    at("p12"), // 状態 10: 実行すると（出力）
  ];
  const state = stateAt(frame, c);
  // 2 つ目のマーカー: 状態 5 は「ボイド」、状態 6 は「とじなみかっこ」の言葉で描く。
  const second = state === 5 ? at("p5", 3.66) : at("p7", 3.87);
  return (
    <Shot camera={programCamera}>
      <ProgramView
        state={state}
        p={{
          code: enterP(frame, c[0]),
          mark: state >= 3 ? drawP(frame, c[state - 2]) : 0,
          mark2: drawP(frame, second),
          row1: enterP(frame, c[1]),
          row2: enterP(frame, c[2]),
          row3: enterP(frame, c[5]),
          row4: enterP(frame, c[7]),
          out: enterP(frame, c[8]),
        }}
      />
    </Shot>
  );
}

// ---- 5. 文とセミコロン、コメント
function StatementScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("st2"), // 状態 2: ななぎょうめのプリントエフの呼び出し（見出し・淡くする・表）
    at("st3", 1.11), // 状態 3: セミコロン
    at("st4"), // 状態 4: 三行目のように（見出しの入れ替え）
    at("st5"), // 状態 5: 五行目と六行目のように
    at("st6"), // 状態 6: コメントは（戻す）
  ];
  const state = stateAt(frame, c);
  // マーカーは、それぞれの記号を言う言葉で描く。
  const markStart: Record<number, number> = {
    3: c[1],
    4: at("st4", 1.25), // スラッシュを二つ
    5: at("st5", 1.9), // スラッシュとアスタリスク
  };
  return (
    <Shot camera={statementCamera}>
      <StatementView
        state={state}
        heading={headingSwap(frame, c[2], c[0])}
        codeDim={dimAt(frame, state, c, [1, 2, 3, 4, 5, 6, 7, 8, 9], (s) => STATEMENT_KEEP[s])}
        p={{
          code: 1,
          mark: state in markStart ? drawP(frame, markStart[state]) : 0,
          row1: enterP(frame, c[0]),
          how1: enterP(frame, c[1]),
          row2: enterP(frame, c[2]),
          how2a: enterP(frame, markStart[4]),
          how2b: enterP(frame, markStart[5]),
          mean2: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 6. printf と改行
function NewlineScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n2"), // 状態 2: 左のプログラムは
    at("n3"), // 状態 3: 実行すると（左の出力）
    at("n4"), // 状態 4: 右のプログラムは
    at("n5"), // 状態 5: 今度は（右の出力）
    at("n7", 6.63), // 状態 6: エスケープシーケンスと呼びます（見出しの入れ替え）
    at("n8", 1.37), // 状態 7: 五行目の最後の
  ];
  return (
    <Shot camera={newlineCamera}>
      <NewlineView
        state={stateAt(frame, c)}
        heading={headingSwap(frame, c[4])}
        p={{
          lcode: enterP(frame, c[0]),
          lout: enterP(frame, c[1]),
          rcode: enterP(frame, c[2]),
          m4: drawP(frame, at("n4", 3.09)), // バックスラッシュエヌ
          rout: enterP(frame, c[3]),
          m5l: drawP(frame, c[5]),
          m5r: drawP(frame, c[5] + 6),
        }}
      />
    </Shot>
  );
}

// ---- 7. コンパイルエラー（セミコロンの忘れ）
function SemicolonScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("e2"), // 状態 2: 一つ目は（見出しの入れ替え）
    at("e3"), // 状態 3: このプログラムは（コード）
    at("e3", 3.59), // 状態 4: セミコロンを書き忘れて（波線）
    at("e4", 1.87), // 状態 5: 下のような（出力）
    at("e5"), // 状態 6: 出力のいちぎょうめの先頭は
    at("e7"), // 状態 7: その下の二行は
    at("e8"), // 状態 8: 最後の行は
    at("e9"), // 状態 9: コンパイルエラーがあると（戻す・callout）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={semicolonCamera}>
      <SemicolonView
        state={state}
        heading={headingSwap(frame, c[0])}
        codeDim={dimAt(frame, state, c, SEMICOLON_CODE, (s) => SEMICOLON_KEEP[s]?.code)}
        outDim={dimAt(frame, state, c, SEMICOLON_OUT, (s) => SEMICOLON_KEEP[s]?.output)}
        outShown={shownLines(frame, c[3], SEMICOLON_OUT.length)}
        p={{
          code: enterP(frame, c[1]),
          err: drawP(frame, c[2]),
          out: progress(frame, c[3], 6, easeOut),
          callout: enterP(frame, c[7]),
        }}
      />
    </Shot>
  );
}

// ---- 8. コンパイルエラー（#include の忘れ）
function IncludeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f2"), // 状態 2: コンパイルすると（出力）
    at("f3", 5.32), // 状態 3: ノートの行を見ます
    at("f5"), // 状態 4: スタンダードアイオードットエイチを取り込まないと（戻す・callout）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={includeCamera}>
      <IncludeView
        state={state}
        codeDim={dimAt(frame, state, c, INCLUDE_CODE, (s) => INCLUDE_KEEP[s]?.code)}
        outDim={dimAt(frame, state, c, INCLUDE_OUT, (s) => INCLUDE_KEEP[s]?.output)}
        outShown={shownLines(frame, c[0], INCLUDE_OUT.length)}
        p={{
          code: 1,
          out: progress(frame, c[0], 6, easeOut),
          err: drawP(frame, at("f2", 1.12)), // 二行目のプリントエフ
          callout: enterP(frame, c[2]),
        }}
      />
    </Shot>
  );
}

// ---- 9. 警告
function WarningScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w2"), // 状態 2: このプログラムは（コード）
    at("w3", 3.48), // 状態 3: クラングは警告（出力）
    at("w4"), // 状態 4: 出力のいちぎょうめは
    at("w5"), // 状態 5: 警告は、コンパイルエラーと違って（戻す）
    at("w6", 2.65), // 状態 6: 出力は（実行結果）
    at("w8"), // 状態 7: 警告は、意図と違う（見出しの入れ替え）
  ];
  const state = stateAt(frame, c);
  return (
    <Shot camera={warningCamera}>
      <WarningView
        state={state}
        heading={headingSwap(frame, c[5])}
        codeDim={dimAt(frame, state, c, WARNING_CODE, (s) => WARNING_KEEP[s]?.code)}
        outDim={dimAt(frame, state, c, WARNING_OUT, (s) => WARNING_KEEP[s]?.output)}
        outShown={shownLines(frame, c[1], WARNING_OUT.length)}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, at("w2", 3.95)), // バックスラッシュジェイ
          build: progress(frame, c[1], 6, easeOut),
          run: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 10. 実行時エラー
function RuntimeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r2"), // 状態 2: このプログラムは（コード）
    at("r3", 1.49), // 状態 3: 実行すると（実行結果）
    at("r4"), // 状態 4: ところが、メインがイチを返したので
    at("r6"), // 状態 5: Progrust の演習の判定では
    at("r9"), // 状態 6: 実行時エラーには
  ];
  return (
    <Shot camera={runtimeCamera}>
      <RuntimeView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, c[0]),
          mark: drawP(frame, at("r2", 3.16)), // リターンイチ
          out: enterP(frame, c[1]),
          c1: enterP(frame, c[2]),
          c1Out: exitP(frame, c[3]),
          c2: enterP(frame, c[3] + 8),
          c2Out: exitP(frame, c[4]),
          c3: enterP(frame, c[4] + 8),
        }}
      />
    </Shot>
  );
}

// ---- 11. 3 つの違い
function CompareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [at("m1"), at("m2"), at("m3"), at("m4"), at("m5")];
  return (
    <Shot camera={compareCamera}>
      <CompareView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, c[0]),
          r1: enterP(frame, c[1]),
          r2: enterP(frame, c[2]),
          r3: enterP(frame, c[3]),
          callout: enterP(frame, c[4]),
        }}
      />
    </Shot>
  );
}

// ---- 12. まとめ（最後のシーン。終わりで消さない）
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
  intro: IntroScene,
  compile: CompileScene,
  program: ProgramScene,
  statement: StatementScene,
  newline: NewlineScene,
  semicolon: SemicolonScene,
  include: IncludeScene,
  warning: WarningScene,
  runtime: RuntimeScene,
  compare: CompareScene,
  summary: SummaryScene,
};
