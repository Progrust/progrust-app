// c03-04 二重解放の動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
// 動きを足す。絵は現在のフレーム（useCurrentFrame()）だけから決める。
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import AliasView, { camera as aliasCamera } from "./parts/AliasView";
import LocalView, { camera as localCamera } from "./parts/LocalView";
import MiddleView, { camera as middleCamera } from "./parts/MiddleView";
import NullView, { camera as nullCamera } from "./parts/NullView";
import ReuseView, { camera as reuseCamera } from "./parts/ReuseView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import TwiceView, { camera as twiceCamera } from "./parts/TwiceView";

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

// マーカーと波線。start で描き、end（省ける）で消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 箱の枠が、実線から破線へ（破線から実線へ）不透明度の重ね合わせで替わる（16 フレーム）。
function boxP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.enter, easeInOut);
}

// 矢印の線を引く。矢じりは、線を描き始めて 14 フレーム後から 6 フレームで現れる。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function headP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t2"); // free に渡してよい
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
          title: progress(frame, 6, 20, easeOut),
          drift: frame / durationInFrames,
          subtitle: enterP(frame, subtitle),
        }}
      />
    </Shot>
  );
}

// ---- 2. 同じ領域を 2 回解放する
function TwiceScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは
    at("a2", 1.56), // 状態 3: mio
    at("a2", 3.04), // 状態 4: 11 行目
    at("a2", 5.03), // 状態 5: 12 行目
    at("a3", 2.76), // 状態 6: アドレスが残ります
    at("a4", 3.76), // 状態 7: 二重解放と呼びます
    at("a5", 1.78), // 状態 8: SIGABRT
    at("a8", 2.73), // 状態 9: 下のように
    at("a9", 3.5), // 状態 10: 12 行目
    at("a10", 1.41), // 状態 11: 1 回目に
  ];
  const [code, mio, free1, free2, red, name, run, submit, second, freedAt] = c;
  return (
    <Shot camera={twiceCamera}>
      <TwiceView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          mio: partP(frame, mio),
          mioLine: lineP(frame, mio),
          mioHead: headP(frame, mio),
          m11: markP(frame, free1, second),
          v128Out: exitP(frame, free1),
          freed: boxP(frame, free1),
          freedLabel: partP(frame, free1 + FRAMES.exit),
          m12: markP(frame, free2),
          ng: partP(frame, red),
          headOut2: exitP(frame, name),
          headIn2: headInP(frame, name),
          twiceNote: partP(frame, name),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, freedAt),
          freedAt: swapInP(frame, freedAt),
          m11again: markP(frame, freedAt),
        }}
      />
    </Shot>
  );
}

// ---- 3. 別の領域を解放してしまう
function ReuseScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("b1", 4.63), // 状態 2: 次は
    at("b2"), // 状態 3: 11 行目
    at("b2", 4.0), // 状態 4: 12 行目
    at("b3", 2.24), // 状態 5: 151
    at("b4", 0.6), // 状態 6: 17 行目
    at("b5"), // 状態 7: まだ使っている
    at("b5", 4.72), // 状態 8: 18 行目
    at("b5", 9.3), // 状態 9: 4 が
    at("b7", 4.1), // 状態 10: mio の free
    at("b8", 2.73), // 状態 11: 下のように
  ];
  const [code, free1, malloc, store, free2, lost, read, run, again, submit] = c;
  return (
    <Shot camera={reuseCamera}>
      <ReuseView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m11: markP(frame, free1, malloc),
          v128Out: exitP(frame, free1),
          freed: boxP(frame, free1),
          freedLabel: partP(frame, free1 + FRAMES.exit),
          ng: partP(frame, free1),
          m12: markP(frame, malloc, store),
          alive: boxP(frame, malloc),
          freedLabelOut: exitP(frame, malloc),
          soraLabel: partP(frame, malloc + FRAMES.exit),
          sora: partP(frame, malloc),
          soraLine: lineP(frame, malloc),
          soraHead: headP(frame, malloc),
          m16: markP(frame, store, free2),
          v151: partP(frame, store),
          m17: markP(frame, free2, read),
          outline: partP(frame, free2),
          headOut2: exitP(frame, lost),
          headIn2: headInP(frame, lost),
          outlineOut: exitP(frame, lost),
          freedAgain: boxP(frame, lost),
          v151Out: exitP(frame, lost),
          soraNg: partP(frame, lost),
          soraLabelOut: exitP(frame, lost),
          lost: partP(frame, lost + FRAMES.exit),
          m18: markP(frame, read, again),
          run: enterP(frame, run),
          four: partP(frame, run),
          m17again: markP(frame, again),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
        }}
      />
    </Shot>
  );
}

// ---- 4. NULL を free に渡す
function NullScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n2"), // 状態 2: これは
    at("n2", 3.18), // 状態 3: 12 行目
    at("n3", 1.22), // 状態 4: free に NULL を渡すと
    at("n3", 6.2), // 状態 5: 13 行目
    at("n4", 1.05), // 状態 6: 128
    at("n4", 5.2), // 状態 7: 提出しても
    at("n5", 4.1), // 状態 8: 確かめなくても
  ];
  const [code, assign, rule, free2, run, ok, tip] = c;
  return (
    <Shot camera={nullCamera}>
      <NullView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m12: markP(frame, assign, free2),
          v128Out: exitP(frame, assign),
          freed: boxP(frame, assign),
          freedLabel: partP(frame, assign + FRAMES.exit),
          gone: exitP(frame, assign),
          nul: partP(frame, assign + FRAMES.exit),
          headOut2: exitP(frame, rule),
          headIn2: headInP(frame, rule),
          m13: markP(frame, free2),
          run: enterP(frame, run),
          runOut: exitP(frame, ok),
          ok: swapInP(frame, ok),
          okOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 5. 2 つのポインタが同じ領域を指す
function AliasScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3 の 128（c3 の「128 点」）。
  const value128 = at("c3", 2.03);
  const c = [
    at("c2"), // 状態 2: これは
    at("c3", 0.33), // 状態 3: 151 点
    at("c3", 3.67), // 状態 4: 16 行目
    at("c4", 1.9), // 状態 5: 領域は 2 つ
    at("c4", 5.34), // 状態 6: 19 行目
    at("c5", 1.78), // 状態 7: SIGABRT
    at("c7", 2.73), // 状態 8: 下のように
    at("c8"), // 状態 9: 21 行目
    at("c9", 1.59), // 状態 10: NULL
    at("c10", 2.03), // 状態 11: 領域です
    at("c11", 2.19), // 状態 12: 21 行目
  ];
  const [
    code,
    value151,
    winner,
    two,
    frees,
    run,
    submit,
    twice,
    nul,
    once,
    drop,
  ] = c;
  return (
    <Shot camera={aliasCamera}>
      <AliasView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          v151: partP(frame, value151),
          v128: partP(frame, value128),
          m16: markP(frame, winner, frees),
          winner: partP(frame, winner),
          winnerLine: lineP(frame, winner),
          winnerHead: headP(frame, winner),
          headOut2: exitP(frame, two),
          headIn2: headInP(frame, two),
          outline: partP(frame, two),
          outlineOut: exitP(frame, frees),
          m19: markP(frame, frees, once),
          m20: markP(frame, frees + 6, twice),
          m21: markP(frame, frees + 12, twice),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          e21: markP(frame, twice),
          freed: boxP(frame, twice),
          gone: exitP(frame, nul),
          nul: partP(frame, nul + FRAMES.exit),
          headOut3: exitP(frame, once),
          headIn3: headInP(frame, once),
          submitOut: exitP(frame, once),
          tip: swapInP(frame, once),
          freedOut: boxP(frame, once),
          restore: partP(frame, once),
          outlineAgain: partP(frame, once),
          m19again: markP(frame, drop),
          m20again: markP(frame, drop + 6),
        }}
      />
    </Shot>
  );
}

// ---- 6. 領域の途中を解放する
function MiddleScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 4 のマーカー（m3 の「12 行目」）。矢印は、状態 4 の合図（「進みます」）で移る。
  const advanceLine = at("m3");
  const c = [
    at("m1", 4.22), // 状態 2: 渡してよい
    at("m2"), // 状態 3: これは
    at("m3", 3.83), // 状態 4: 進みます
    at("m3", 5.43), // 状態 5: 14 行目
    at("m4", 1.78), // 状態 6: SIGABRT
    at("m6", 2.73), // 状態 7: 下のように
    at("m8", 3.66), // 状態 8: 先頭を指す
  ];
  const [info, code, move, free, run, submit, keep] = c;
  return (
    <Shot camera={middleCamera}>
      <MiddleView
        state={stateAt(frame, c)}
        p={{
          info: enterP(frame, info),
          code: enterP(frame, code),
          m12: markP(frame, advanceLine, free),
          move: progress(frame, move, FRAMES.move, easeInOut),
          m14: markP(frame, free, keep),
          ng: partP(frame, free),
          middle: partP(frame, free),
          infoOut: exitP(frame, run),
          run: swapInP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, keep),
          tip: swapInP(frame, keep),
          keep: partP(frame, keep),
          headOut2: exitP(frame, keep),
          headIn2: headInP(frame, keep),
        }}
      />
    </Shot>
  );
}

// ---- 7. 確保していない領域を解放する
function LocalScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("l1", 3.8), // 状態 2: 配列の scores
    at("l2", 0.89), // 状態 3: mio
    at("l2", 4.66), // 状態 4: スタック
    at("l2", 5.72), // 状態 5: ヒープ
    at("l3", 5.64), // 状態 6: 8 行目
    at("l4", 1.78), // 状態 7: SIGABRT
    at("l6", 2.73), // 状態 8: 下のように
    at("l8", 3.4), // 状態 9: 型は同じ
  ];
  const [code, assign, stack, heap, free, run, submit, warn] = c;
  return (
    <Shot camera={localCamera}>
      <LocalView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m6: markP(frame, assign, free),
          mio: partP(frame, assign),
          mioLine: lineP(frame, assign),
          mioHead: headP(frame, assign),
          stack: partP(frame, stack),
          heap: partP(frame, heap),
          m8: markP(frame, free),
          ng: partP(frame, free),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          submitOut: exitP(frame, warn),
          warn: swapInP(frame, warn),
          headOut2: exitP(frame, warn),
          headIn2: headInP(frame, warn),
        }}
      />
    </Shot>
  );
}

// ---- 8. まとめ（最後のシーン。終わりで消さない）
function SummaryScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("s2"), // 項目 1
    at("s3"), // 項目 2
    at("s4"), // 項目 3
    at("s5"), // 項目 4
    at("s6"), // 項目 5
  ];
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
  twice: TwiceScene,
  reuse: ReuseScene,
  null: NullScene,
  alias: AliasScene,
  middle: MiddleScene,
  local: LocalScene,
  summary: SummaryScene,
};
