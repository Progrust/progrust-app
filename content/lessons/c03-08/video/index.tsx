// c03-08 誰が解放するのかの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、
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
import BrokenView, { camera as brokenCamera } from "./parts/BrokenView";
import OwnerView, { camera as ownerCamera } from "./parts/OwnerView";
import PairView, { camera as pairCamera } from "./parts/PairView";
import ReturnView, { camera as returnCamera } from "./parts/ReturnView";
import RulesView, { camera as rulesCamera } from "./parts/RulesView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TakeView, { camera as takeCamera } from "./parts/TakeView";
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

// 所有の印が移る（30 フレーム）。
function moveP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.move, easeInOut);
}

// 同じ箱の数の入れ替え（前の数が消えてから、次の数が現れる）。
function replaceP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.enter, easeOut);
}

// 行の差し込み: 8 フレームで行の間を開け、続けて 22 フレームで入力する。
function insertP(frame: number, start: number) {
  return {
    open: progress(frame, start, FRAMES.open, easeOut),
    type: progress(frame, start + FRAMES.open, 22),
  };
}

// ---- 1. 表紙
function TitleScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const subtitle = at("t1", 4.08); // 取り決め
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

// ---- 2. 所有者を 1 つに決める
function OwnerScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 2・3 の中で、右のセルを出す（o1 の「メモリリーク」「二重解放」）。
  const leak = at("o1", 1.59);
  const double = at("o1", 3.2);
  const c = [
    at("o1", 1.0), // 状態 2: いなければ
    at("o1", 2.51), // 状態 3: 2 つあれば
    at("o1", 7.36), // 状態 4: 1 つだけ
    at("o3", 7.03), // 状態 5: 領域を所有する
  ];
  const [none, two, one, tip] = c;
  return (
    <Shot camera={ownerCamera}>
      <OwnerView
        state={stateAt(frame, c)}
        p={{
          head: enterP(frame, none),
          a1: enterP(frame, leak),
          k2: enterP(frame, two),
          a2: enterP(frame, double),
          k3: enterP(frame, one),
          a3: enterP(frame, one),
          tip: enterP(frame, tip),
        }}
      />
    </Shot>
  );
}

// ---- 3. ポインタを返す関数
function ReturnScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 4 の中で、値を順に入れる（r2 の「24」「26」「25」）。
  const v0 = at("r2", 8.12);
  const v1 = at("r2", 8.94);
  const v2 = at("r2", 9.81);
  // 状態 6 の中で、印が移り、read_temps の枠が消える（r3 の「所有は」「渡ります」）。
  const move = at("r3", 5.05);
  const gone = at("r3", 8.33);
  const c = [
    at("r1", 3.04), // 状態 2: これは
    at("r2"), // 状態 3: 8 行目
    at("r2", 1.81), // 状態 4: 新しい領域
    at("r3", 2.27), // 状態 5: 所有しています
    at("r3", 4.31), // 状態 6: 戻ると
    at("r4"), // 状態 7: 12 行目
    at("r5", 2.65), // 状態 8: 途中
    at("r5", 7.27), // 状態 9: 借りているだけ
    at("r6", 2.04), // 状態 10: 14 行目
    at("r7", 1.56), // 状態 11: 26 度
  ];
  const [
    code,
    line8,
    region,
    own,
    back,
    line12,
    middle,
    borrow,
    line14,
    run,
  ] = c;
  return (
    <Shot camera={returnCamera}>
      <ReturnView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m8: markP(frame, line8, line12),
          figure: partP(frame, line8),
          cells: partP(frame, region),
          line: lineP(frame, region + 6),
          head: headP(frame, region + 6),
          v0: partP(frame, v0),
          v1: partP(frame, v1),
          v2: partP(frame, v2),
          owner: partP(frame, own),
          mainLine: lineP(frame, back),
          mainHead: headP(frame, back),
          move: moveP(frame, move),
          upperOut: exitP(frame, gone),
          headOut2: exitP(frame, line12),
          headIn2: headInP(frame, line12),
          m12: markP(frame, line12, line14),
          hiLine: lineP(frame, middle),
          hiHead: headP(frame, middle),
          borrow: partP(frame, borrow),
          m14: markP(frame, line14),
          run: enterP(frame, run),
        }}
      />
    </Shot>
  );
}

// ---- 4. ポインタを受け取る関数
function TakeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("k1", 3.3), // 状態 2: これは
    at("k2", 1.31), // 状態 3: 22 行目
    at("k3"), // 状態 4: 27 行目
    at("k4"), // 状態 5: 28 行目
    at("k4", 3.53), // 状態 6: tank に入れる
    at("k4", 6.71), // 状態 7: 所有も
    at("k5", 6.5), // 状態 8: 借りているだけ
    at("k6", 4.09), // 状態 9: 30 行目
    at("k7"), // 状態 10: 2 つの関数
  ];
  const [
    code,
    line22,
    line27,
    line28,
    store,
    own,
    borrow,
    line30,
    both,
  ] = c;
  return (
    <Shot camera={takeCamera}>
      <TakeView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m22: markP(frame, line22, line27),
          tank: partP(frame, line22),
          m27: markP(frame, line27, line28),
          main: partP(frame, line27),
          line: lineP(frame, line27 + 6),
          head: headP(frame, line27 + 6),
          owner: partP(frame, line27 + 18),
          headOut2: exitP(frame, line28),
          headIn2: headInP(frame, line28),
          m28: markP(frame, line28, line30),
          three: replaceP(frame, store),
          nullOut: exitP(frame, store),
          tankLine: lineP(frame, store + FRAMES.exit),
          tankHead: headP(frame, store + FRAMES.exit),
          move: moveP(frame, own),
          borrow: partP(frame, borrow),
          m30: markP(frame, line30, both),
          both27: markP(frame, both),
          both28: markP(frame, both),
        }}
      />
    </Shot>
  );
}

// ---- 5. 取り決めをコメントに書く
function RulesScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("c1", 4.42), // 状態 2: これは
    at("c2", 3.1), // 状態 3: どちらも
    at("c3", 1.05), // 状態 4: const
    at("c4", 5.62), // 状態 5: コメントに
    at("c5"), // 状態 6: read_temps
    at("c5", 2.96), // 状態 7: find_highest
    at("c6"), // 状態 8: print_temps
    at("c6", 2.49), // 状態 9: keep_temps
  ];
  const [code, types, constant, comment, read, find, print, keep] = c;
  const i9 = insertP(frame, read);
  const i12 = insertP(frame, find);
  const i15 = insertP(frame, print);
  const i18 = insertP(frame, keep);
  return (
    <Shot camera={rulesCamera}>
      <RulesView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m10: markP(frame, types, constant),
          m13: markP(frame, types, constant),
          m16: markP(frame, constant, comment),
          headOut2: exitP(frame, comment),
          headIn2: headInP(frame, comment),
          open9: i9.open,
          type9: i9.type,
          open12: i12.open,
          type12: i12.type,
          open15: i15.open,
          type15: i15.type,
          open18: i18.open,
          type18: i18.type,
        }}
      />
    </Shot>
  );
}

// ---- 6. 取り決めを破る
function BrokenScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3 の中で、後から出す「借りている」の札（b3 の「借りているだけ」）。
  const borrow = at("b3", 2.81);
  // 状態 4・5 の中で、マーカーの後に図が変わる（b3 の「解放し」「もう一度」）。
  const freed = at("b3", 6.72);
  const note = at("b3", 9.8);
  const c = [
    at("b2"), // 状態 2: これは
    at("b3"), // 状態 3: 28 行目
    at("b3", 5.72), // 状態 4: 30 行目
    at("b3", 7.49), // 状態 5: 31 行目
    at("b5", 2.56), // 状態 6: 異常終了
    at("b7", 2.73), // 状態 7: 下のように
    at("b8", 5.5), // 状態 8: 30 行目
  ];
  const [code, line28, line30, line31, run, submit, wave] = c;
  return (
    <Shot camera={brokenCamera}>
      <BrokenView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m28: markP(frame, line28, line30),
          figure: partP(frame, line28),
          borrow: partP(frame, borrow),
          m30: markP(frame, line30),
          freed: boxP(frame, freed),
          m31: markP(frame, line31, wave),
          note: partP(frame, note),
          run: enterP(frame, run),
          runOut: exitP(frame, submit),
          submit: swapInP(frame, submit),
          wave: markP(frame, wave),
        }}
      />
    </Shot>
  );
}

// ---- 7. 作る関数と壊す関数
function PairScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  // 状態 3 の中で、int の箱を出す（p3 の「水温の並び」）。
  const cells = at("p3", 2.91);
  // 状態 4 の中で、構造体の temps の印を出す（p3 の「構造体が所有」）。
  const ownTemps = at("p3", 10.02);
  // 状態 5 の中で、「× 残る」を出す（p4 の「残ってしまいます」）。
  const left = at("p4", 5.61);
  const c = [
    at("p2"), // 状態 2: これは
    at("p3"), // 状態 3: 31 行目
    at("p3", 7.81), // 状態 4: main が所有
    at("p4", 3.47), // 状態 5: 構造体だけ
    at("p5", 0.64), // 状態 6: 37 行目
    at("p6"), // 状態 7: これが
    at("p6", 3.0), // 状態 8: 26 行目
    at("p6", 5.25), // 状態 9: 27 行目
  ];
  const [code, line31, ownTank, only, line37, define, line26, line27] = c;
  return (
    <Shot camera={pairCamera}>
      <PairView
        state={stateAt(frame, c)}
        p={{
          code: enterP(frame, code),
          m31: markP(frame, line31, only),
          figure: partP(frame, line31),
          line1: lineP(frame, line31 + 6),
          head1: headP(frame, line31 + 6),
          cells: partP(frame, cells),
          line2: lineP(frame, cells + 6),
          head2: headP(frame, cells + 6),
          ownTank: partP(frame, ownTank),
          ownTemps: partP(frame, ownTemps),
          whatIf: boxP(frame, only),
          first: replaceP(frame, only),
          left: partP(frame, left),
          leftOut: exitP(frame, line37),
          restore: boxP(frame, line37),
          m37: markP(frame, line37),
          headOut2: exitP(frame, define),
          headIn2: headInP(frame, define),
          codeOut: exitP(frame, define),
          free: swapInP(frame, define),
          m26: markP(frame, line26, line27),
          freedTemps: boxP(frame, line26),
          m27: markP(frame, line27),
          freedTank: boxP(frame, line27),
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
  owner: OwnerScene,
  return: ReturnScene,
  take: TakeScene,
  rules: RulesScene,
  broken: BrokenScene,
  pair: PairScene,
  summary: SummaryScene,
};
