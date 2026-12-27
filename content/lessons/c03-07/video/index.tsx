// c03-07 浅いコピーと深いコピーの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import AfterView, { camera as afterCamera } from "./parts/AfterView";
import CompareView, { camera as compareCamera } from "./parts/CompareView";
import DeepView, { camera as deepCamera } from "./parts/DeepView";
import ShareView, { camera as shareCamera } from "./parts/ShareView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import TwiceView, { camera as twiceCamera } from "./parts/TwiceView";
import UseView, { camera as useCamera } from "./parts/UseView";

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

// 箱が破線になる・矢印の色が変わるのは、重ね合わせで 16 フレーム。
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

// 同じ箱の数の入れ替え（前の数が消えてから、次の数が現れる）。
function replaceP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.enter, easeOut);
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t1", 1.12); // ポインタのメンバー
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

// ---- 2. コピーしても領域は増えない
function ShareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 7 の中で、順に入れる数（a3 の「7 時」「12 時」「18 時」）と、count（「3 便」）。
  const twelve = at("a3", 6.3);
  const eighteen = at("a3", 7.0);
  const count = at("a3", 7.95);
  // 状態 10 の中で、7 が 9 に替わる（a6 の「書き込む先」）。
  const nine = at("a6", 4.19);
  const c = [
    at("a1"), // 状態 2: これは
    at("a1", 6.44), // 状態 3: hours
    at("a2"), // 状態 4: 次は
    at("a3"), // 状態 5: weekday の hours
    at("a3", 2.36), // 状態 6: ヒープの領域
    at("a3", 5.68), // 状態 7: 7 時
    at("a4"), // 状態 8: 18 行目
    at("a5", 3.64), // 状態 9: アドレスはコピーされます
    at("a6"), // 状態 10: 19 行目
    at("a7", 1.05), // 状態 11: 平日の始発
    at("a8", 0.82), // 状態 12: メンバーだけを
  ];
  const [
    table,
    hours,
    share,
    weekday,
    heap,
    values,
    line18,
    copy,
    line19,
    run,
    tip,
  ] = c;
  return (
    <Shot camera={shareCamera}>
      <ShareView
        state={stateAt(frame, c)}
        p={{
          table: enterP(frame, table),
          m6: markP(frame, hours, share),
          tableOut: exitP(frame, share),
          share: swapInP(frame, share),
          weekday: partP(frame, weekday),
          heap: partP(frame, heap),
          line: lineP(frame, heap + 6),
          head: headP(frame, heap + 6),
          v0: partP(frame, values),
          v1: partP(frame, twelve),
          v2: partP(frame, eighteen),
          count: partP(frame, count),
          m18: markP(frame, line18, line19),
          holiday: partP(frame, line18 + 6),
          headOut2: exitP(frame, copy),
          headIn2: headInP(frame, copy),
          copyLine: lineP(frame, copy),
          copyHead: headP(frame, copy),
          m19: markP(frame, line19, run),
          nine: replaceP(frame, nine),
          m20: markP(frame, run, tip),
          run: enterP(frame, run),
          headOut3: exitP(frame, tip),
          headIn3: headInP(frame, tip),
          runOut: exitP(frame, tip),
          tip: swapInP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 3. 片方を解放してから使う
function AfterScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 4 の中で、19 行目のマーカーの後に、並びが解放された形になる（b3 の「解放した」）。
  const freed = at("b3", 0.94);
  const c = [
    at("b1", 4.7), // 状態 2: これは
    at("b2", 6.31), // 状態 3: 同じ領域
    at("b3"), // 状態 4: 19 行目
    at("b3", 5.14), // 状態 5: holiday
    at("b4"), // 状態 6: 20 行目
    at("b4", 4.01), // 状態 7: 4 時と
    at("b6", 2.73), // 状態 8: 下のように
  ];
  const [code, figure, line19, bad, line20, run, submit] = c;
  return (
    <Shot camera={afterCamera}>
      <AfterView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          figure: partP(frame, figure),
          m19: markP(frame, line19, line20),
          freed: boxP(frame, freed),
          bad: boxP(frame, bad),
          m20: markP(frame, line20),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
        }}
      />
    </Shot>
  );
}

// ---- 4. 両方を解放する
function TwiceScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 5 の中で、21 行目のマーカーの後に出す言葉（c2 の「もう一度」）。
  const note = at("c2", 7.29);
  const c = [
    at("c1", 4.15), // 状態 2: 次は
    at("c2", 1.56), // 状態 3: 領域は 1 つ
    at("c2", 3.82), // 状態 4: 20 行目
    at("c2", 6.02), // 状態 5: 21 行目
    at("c3", 1.78), // 状態 6: SIGABRT
    at("c5", 2.73), // 状態 7: 下のように
    at("c6"), // 状態 8: 21 行目
    at("c7"), // 状態 9: しかし
    at("c7", 5.69), // 状態 10: 別々の時刻表
  ];
  const [code, one, line20, line21, run, submit, wave, warn, two] = c;
  return (
    <Shot camera={twiceCamera}>
      <TwiceView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          figure: partP(frame, code),
          outline: partP(frame, one),
          outlineOut: exitP(frame, line20),
          m20: markP(frame, line20, wave),
          freed: boxP(frame, line20 + 8),
          m21: markP(frame, line21, wave),
          note: partP(frame, note),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          wave: markP(frame, wave, warn),
          submitOut: exitP(frame, warn),
          warn: swapInP(frame, warn),
          noteOut: exitP(frame, warn),
          restore: boxP(frame, warn),
          headOut2: exitP(frame, two),
          headIn2: headInP(frame, two),
        }}
      />
    </Shot>
  );
}

// ---- 5. 指す先まで複製する関数
function DeepScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 4 の中で、下の枠の後に出す count と NULL（d3 の「count」「NULL」）。
  const count = at("d3", 3.7);
  const nullText = at("d3", 9.3);
  // 状態 5 の中で、11 行目のマーカーの後に出す下の並びと矢印（d4 の「新しく確保」「そのアドレス」）。
  const lower = at("d4", 6.68);
  const arrow = at("d4", 8.0);
  // 状態 6 の中で、数を順に入れる（d5 の「1 つずつ」）。
  const values = at("d5", 4.81);
  // 状態 7 の中で、下の枠の名前が替わる（d6 の「受け取った側」）。
  const rename = at("d6", 9.14);
  // 状態 8 の中で、下の並びと矢印が消えた後に、NULL を出す（d7 の「NULL」）。
  const nullBack = at("d7", 2.3);
  const c = [
    at("d2"), // 状態 2: これは
    at("d2", 7.28), // 状態 3: from
    at("d3"), // 状態 4: 10 行目
    at("d4", 4.14), // 状態 5: 11 行目
    at("d5", 1.03), // 状態 6: 14 行目
    at("d6"), // 状態 7: 17 行目
    at("d7"), // 状態 8: 確保に失敗
  ];
  const [code, from, to, line11, line14, line17, line12] = c;
  return (
    <Shot camera={deepCamera}>
      <DeepView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          figure: partP(frame, code),
          m9: markP(frame, from, to),
          from: partP(frame, from),
          to: partP(frame, to),
          m10count: markP(frame, count, line11),
          count: partP(frame, count),
          m10null: markP(frame, nullText, line11),
          nullText: partP(frame, nullText),
          m11: markP(frame, line11, line14),
          lower: partP(frame, lower),
          nullOut: exitP(frame, arrow),
          line: lineP(frame, arrow + FRAMES.exit),
          head: headP(frame, arrow + FRAMES.exit),
          m14: markP(frame, line14, line17),
          v0: partP(frame, values),
          v1: partP(frame, values + 7),
          v2: partP(frame, values + 14),
          m17: markP(frame, line17, line12),
          rename: replaceP(frame, rename),
          m12: markP(frame, line12),
          failed: exitP(frame, line12),
          nullBack: partP(frame, nullBack),
        }}
      />
    </Shot>
  );
}

// ---- 6. 深いコピーを使う
function UseScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3 の中で、29 行目のマーカーの後に出す holiday の枠と下の並び（u2 の「新しい領域」）。
  const region = at("u2", 2.61);
  // 状態 5 の中で、下の並びの 7 が 9 に替わる（u3 の「9 時」）。
  const nine = at("u3", 2.32);
  const c = [
    at("u1"), // 状態 2: これは
    at("u2"), // 状態 3: 29 行目
    at("u2", 7.01), // 状態 4: 領域は 2 つ
    at("u3"), // 状態 5: 34 行目
    at("u4", 1.05), // 状態 6: 平日は
    at("u5", 0.72), // 状態 7: 37 行目
    at("u5", 1.97), // 状態 8: 38 行目
  ];
  const [code, line29, two, line34, run, line37, line38] = c;
  return (
    <Shot camera={useCamera}>
      <UseView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          figure: partP(frame, code),
          m29: markP(frame, line29, line34),
          holiday: partP(frame, region),
          lower: partP(frame, region + 6),
          line: lineP(frame, region + 6),
          head: headP(frame, region + 6),
          outline: partP(frame, two),
          outlineOut: exitP(frame, line34),
          m34: markP(frame, line34, run),
          nine: replaceP(frame, nine),
          run: enterP(frame, run),
          m37: markP(frame, line37),
          freedUpper: boxP(frame, line37),
          m38: markP(frame, line38),
          freedLower: boxP(frame, line38),
        }}
      />
    </Shot>
  );
}

// ---- 7. 浅いコピーと深いコピーの違い
function CompareScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3・4 の中で、行を順に出す。
  const shallow2 = at("p2", 5.12); // もう片方
  const shallow3 = at("p2", 8.37); // 1 回だけ
  const deep2 = at("p3", 4.95); // もう片方
  const deep3 = at("p3", 7.85); // 1 回ずつ
  const c = [
    at("p1", 2.27), // 状態 2: 表に
    at("p2", 1.67), // 状態 3: 1 つのまま
    at("p3", 1.69), // 状態 4: 2 つになります
    at("p4"), // 状態 5: C の =
    at("p5", 1.06), // 状態 6: 自分で関数
    at("p6", 5.15), // 状態 7: C3-8
  ];
  const [head, shallow1, deep1, shallow4, deep4, tip] = c;
  return (
    <Shot camera={compareCamera}>
      <CompareView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, head),
          s1: enterP(frame, shallow1),
          s2: enterP(frame, shallow2),
          s3: enterP(frame, shallow3),
          d1: enterP(frame, deep1),
          d2: enterP(frame, deep2),
          d3: enterP(frame, deep3),
          s4: enterP(frame, shallow4),
          d4: enterP(frame, deep4),
          tip: enterP(frame, tip),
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
  share: ShareScene,
  after: AfterScene,
  twice: TwiceScene,
  deep: DeepScene,
  use: UseScene,
  compare: CompareScene,
  summary: SummaryScene,
};
