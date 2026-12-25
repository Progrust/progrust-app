// c02-09 連結リストの動画。シーンごとに、見た目の部品（parts/）を import し、合図で状態を切り替え、状態の間の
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
  lerp,
  progress,
  sceneOpacity,
  useCues,
  type CameraView,
} from "../../../../src/video";
import type { Dim } from "./components/Stage";
import AddView, {
  camera as addCamera,
  CODE_LINES as ADD_CODE,
  codeKeep as addKeep,
} from "./parts/AddView";
import FreeView, {
  camera as freeCamera,
  CODE_LINES as FREE_CODE,
  codeKeep as freeKeep,
} from "./parts/FreeView";
import IdeaView, { camera as ideaCamera } from "./parts/IdeaView";
import NodeView, {
  camera as nodeCamera,
  CODE_LINES as NODE_CODE,
  codeKeep as nodeKeep,
} from "./parts/NodeView";
import RemoveView, {
  camera as removeCamera,
  CODE_LINES as REMOVE_CODE,
  codeKeep as removeKeep,
} from "./parts/RemoveView";
import SummaryView, { camera as summaryCamera } from "./parts/SummaryView";
import TitleView, { camera as titleCamera } from "./parts/TitleView";
import WalkView, {
  camera as walkCamera,
  CODE_LINES as WALK_CODE,
  codeKeep as walkKeep,
} from "./parts/WalkView";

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

// 箱の中身の入れ替え（前半で前の中身が消え、後半で次の中身が現れる。16 フレーム）。
function valueP(frame: number, start: number): number {
  return progress(frame, start, 16);
}

// 箱が破線になる（14 フレーム）。
function goneP(frame: number, start: number): number {
  return progress(frame, start, 14, easeOut);
}

// 図の中の印が移る（30 フレーム）。
function moveP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.move, easeInOut);
}

// マーカー。start で描き、end（省ける）で消す。
function markP(frame: number, start: number, end?: number): number {
  const drawn = progress(frame, start, FRAMES.draw, easeOut);
  return end === undefined ? drawn : drawn * (1 - exitP(frame, end));
}

// 矢印の線（18 フレーム）と、矢じり（線を描き始めて 14 フレーム後から 6 フレーム）。
function lineP(frame: number, start: number): number {
  return progress(frame, start, FRAMES.lineDraw, easeInOut);
}

function arrowHeadP(frame: number, start: number): number {
  return progress(frame, start + 14, 6, easeOut);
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
  const { at } = useCues();
  const subtitle = at("t2", 2.26); // つなぐ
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
          title: progress(frame, 10, 20, easeOut),
          drift: frame / durationInFrames,
          subtitle: enterP(frame, subtitle),
        }}
      />
    </Shot>
  );
}

// ---- 2. 配列と連結リスト
function IdeaScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("i1", 2.05), // 状態 2: 配列
    at("i2", 0.51), // 状態 3: 3 を抜く
    at("i2", 3.1), // 状態 4: 後ろの 7
    at("i3", 1.08), // 状態 5: 1 枚ずつ
    at("i3", 3.91), // 状態 6: 次のカードを指す
    at("i3", 8.03), // 状態 7: 連結リスト
    at("i4", 1.81), // 状態 8: ノード
    at("i5", 4.15), // 状態 9: 向け直します
  ];
  const [array, gone, shift, nodes, arrows, listName, mark, redirect] = c;
  const heading = at("i3"); // 見出しは i3 の文頭
  // 続けて現れる・移るものは、左から順にずらす。
  const series = (
    key: string,
    indexes: readonly number[],
    value: (order: number) => number,
  ) =>
    Object.fromEntries(
      indexes.map((i, order) => [`${key}${i}`, value(order)]),
    );
  return (
    <Shot camera={ideaCamera}>
      <IdeaView
        state={stateAt(frame, c)}
        p={{
          array: enterP(frame, array),
          gone: exitP(frame, gone),
          ...series("shift", [2, 3, 4], (i) => moveP(frame, shift + 6 * i)),
          headOut2: exitP(frame, heading),
          headIn2: headInP(frame, heading),
          ...series("nodes", [0, 1, 2, 3, 4], (i) =>
            partP(frame, nodes + 4 * i),
          ),
          ...series("line", [0, 1, 2, 3], (i) => lineP(frame, arrows + 8 * i)),
          ...series("head", [0, 1, 2, 3], (i) =>
            arrowHeadP(frame, arrows + 8 * i),
          ),
          listName: partP(frame, listName),
          mark: partP(frame, mark),
          markOut: exitP(frame, redirect),
          oldOut: exitP(frame, redirect),
          skip: lineP(frame, redirect + FRAMES.exit),
          skipHead: arrowHeadP(frame, redirect + FRAMES.exit),
          dash: goneP(frame, redirect + FRAMES.exit + FRAMES.lineDraw),
        }}
      />
    </Shot>
  );
}

// ---- 3. ノードの構造体
function NodeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("n1"), // 状態 2: これは
    at("n1", 6.35), // 状態 3: カードの数
    at("n1", 7.97), // 状態 4: 次のノードを指す
    at("n2", 1.49), // 状態 5: struct Node を指す
    at("n3", 1.94), // 状態 6: 4 行目
    at("n4"), // 状態 7: 7 行目
    at("n4", 7.0), // 状態 8: 4 行目
    at("n5"), // 状態 9: n5 の文頭（淡くする）
    at("n6"), // 状態 10: ポインタなら
    at("n7"), // 状態 11: 最後のノード（見出しは文頭）
    at("n7", 4.25), // 状態 12: NULL
  ];
  const [code, num, next, member, tag, name, both] = c;
  const [self, pointer, last, nul] = c.slice(7);
  const callout = at("n5", 2.9); // メンバーにする
  return (
    <Shot camera={nodeCamera}>
      <NodeView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, NODE_CODE, [
          [member, nodeKeep(5)],
          [tag, nodeKeep(6)],
          [name, nodeKeep(7)],
          [both, nodeKeep(8)],
          [self, nodeKeep(9)],
          [last, nodeKeep(11)],
        ])}
        p={{
          code: enterP(frame, code),
          mNumber: markP(frame, num, member),
          left: partP(frame, num),
          mNext: markP(frame, next, member),
          right: partP(frame, next),
          mMember: markP(frame, member, tag),
          second: partP(frame, member),
          line1: lineP(frame, member + 6),
          head1: arrowHeadP(frame, member + 6),
          mTag: markP(frame, tag, name),
          mName: markP(frame, name, both),
          mTag2: markP(frame, both, self),
          mType: markP(frame, both, self),
          callout: enterP(frame, callout),
          calloutOut: exitP(frame, pointer),
          mPointer: markP(frame, pointer, last),
          headOut2: exitP(frame, last),
          headIn2: headInP(frame, last),
          last: partP(frame, last),
          line2: lineP(frame, last + 6),
          head2: arrowHeadP(frame, last + 6),
          nul: partP(frame, nul),
        }}
      />
    </Shot>
  );
}

// ---- 4. 先頭に加える
function AddScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("a1"), // 状態 2: これは
    at("a2"), // 状態 3: 28 行目
    at("a3", 4.58), // 状態 4: 30 行目
    at("a4", 1.46), // 状態 5: 32 行目
    at("a5"), // 状態 6: 35 行目
    at("a5", 3.73), // 状態 7: 36 行目
    at("a6"), // 状態 8: 37 行目
    at("a7"), // 状態 9: 次の 3
    at("a7", 1.09), // 状態 10: 36 行目
    at("a7", 6.57), // 状態 11: 37 行目
    at("a8"), // 状態 12: 9 も同じ
    at("a9"), // 状態 13: 36 行目
  ];
  const [code, head, alloc, fail, num, next, set] = c;
  const [second, next2, set2, third, order] = c.slice(7);
  const nul = at("a2", 7.07); // NULL
  const nextNul = at("a5", 8.92); // ここではヌル（7 の next の箱）
  const callout = at("a9", 4.86); // 先に head
  // 9 のノードと矢印を出した後に、head の矢印の先を移す。
  const lastMove = third + 24;
  return (
    <Shot camera={addCamera}>
      <AddView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, ADD_CODE, [
          [head, addKeep(3)],
          [alloc, addKeep(4)],
          [fail, addKeep(5)],
          [num, addKeep(6)],
          [next, addKeep(7)],
          [set, addKeep(8)],
          [second, addKeep(9)],
          [next2, addKeep(10)],
          [set2, addKeep(11)],
          [third, addKeep(12)],
          [order, addKeep(13)],
        ])}
        p={{
          code: enterP(frame, code),
          mHead: markP(frame, head, alloc),
          head: partP(frame, head),
          nul: partP(frame, nul),
          mMalloc: markP(frame, alloc, fail),
          heap: partP(frame, alloc),
          node7: partP(frame, alloc + 6),
          node: partP(frame, alloc + 12),
          nodeLine: lineP(frame, alloc + 16),
          nodeHead: arrowHeadP(frame, alloc + 16),
          mFree: markP(frame, fail, num),
          mNumber: markP(frame, num, next),
          v7: valueP(frame, num),
          mNext: markP(frame, next, set),
          n7: valueP(frame, nextNul),
          mSet: markP(frame, set, second),
          headDot: valueP(frame, set),
          headLine: lineP(frame, set + 8),
          headHead: arrowHeadP(frame, set + 8),
          node3: partP(frame, second),
          nodeAt: 2 - moveP(frame, second + 10),
          mNext2: markP(frame, next2, set2),
          d3: valueP(frame, next2),
          line3: lineP(frame, next2 + 8),
          head3: arrowHeadP(frame, next2 + 8),
          mSet2: markP(frame, set2, third),
          headAt: 2 - moveP(frame, set2) - moveP(frame, lastMove),
          nodeOut: exitP(frame, third),
          node9: partP(frame, third),
          line9: lineP(frame, third + 6),
          head9: arrowHeadP(frame, third + 6),
          mNext3: markP(frame, order),
          mSet3: markP(frame, order),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 5. 先頭からたどる
function WalkScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("w1", 3.99), // 状態 2: これは
    at("w2"), // 状態 3: 39 行目
    at("w3"), // 状態 4: 41 行目
    at("w4"), // 状態 5: 42 行目
    at("w5", 0.65), // 状態 6: 7 まで進みます
    at("w5", 4.46), // 状態 7: p も NULL
    at("w6"), // 状態 8: w6 の文頭
    at("w7", 5.56), // 状態 9: 39 行目
    at("w8"), // 状態 10: w8 の文頭
    at("w8", 4.47), // 状態 11: 連結リストでは
  ];
  const [code, start, print, step, rest, end, done, again, clear, callout] = c;
  const output = at("w3", 3.35); // 9 を出力
  const move = at("w4", 7.0); // 3 に進みます
  const condition = at("w5", 5.61); // 40 行目
  const toSeven = rest + 8; // 出力の 2 行目を出してから、p を移す
  const third = toSeven + FRAMES.move; // p が移ってから、出力の 3 行目を出す
  return (
    <Shot camera={walkCamera}>
      <WalkView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, WALK_CODE, [
          [start, walkKeep(3)],
          [print, walkKeep(4)],
          [step, walkKeep(5)],
          [rest, walkKeep(6)],
          [condition, walkKeep(7)],
          [done, walkKeep(8)],
          [again, walkKeep(9)],
          [clear, walkKeep(10)],
        ])}
        p={{
          code: enterP(frame, code),
          mStart: markP(frame, start, print),
          var: partP(frame, start),
          line: lineP(frame, start + 6),
          head: arrowHeadP(frame, start + 6),
          mNumber: markP(frame, print, step),
          outline: partP(frame, print) * (1 - exitP(frame, step)),
          output: enterP(frame, output),
          mStep: markP(frame, step, rest),
          pAt: moveP(frame, move) + moveP(frame, toSeven),
          out2: frame >= rest ? 1 : 0,
          out3: frame >= third ? 1 : 0,
          nul: valueP(frame, end),
          mCond: markP(frame, condition, done),
          varOut: exitP(frame, done),
          mDecl: markP(frame, again, clear),
          var2: partP(frame, again),
          line2: lineP(frame, again + 6),
          head2: arrowHeadP(frame, again + 6),
          outputOut: exitP(frame, clear),
          callout: enterP(frame, callout),
        }}
      />
    </Shot>
  );
}

// ---- 6. 途中のノードを抜く
function RemoveScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("r1", 2.99), // 状態 2: これは
    at("r2", 2.15), // 状態 3: prev
    at("r2", 4.56), // 状態 4: 10 行目
    at("r3", 2.85), // 状態 5: 12 行目
    at("r4"), // 状態 6: 14 行目
    at("r5", 5.38), // 状態 7: 15 行目
    at("r6"), // 状態 8: 先に 3 を
    at("r7", 1.04), // 状態 9: 1 つ前のノードの next
    at("r8", 3.46), // 状態 10: 先頭を抜く
  ];
  const [code, prev, target, ret, link, free, warn, prevNext, head] = c;
  const skip = at("r4", 6.6); // 飛ばして
  const freed = at("r5", 7.48); // 解放します
  const info = at("r7", 7.75); // 別のポインタ
  return (
    <Shot camera={removeCamera}>
      <RemoveView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, REMOVE_CODE, [
          [prev, removeKeep(3)],
          [target, removeKeep(4)],
          [ret, removeKeep(5)],
          [link, removeKeep(6)],
          [free, removeKeep(7)],
          [warn, removeKeep(8)],
          [prevNext, removeKeep(9)],
          [head, removeKeep(10)],
        ])}
        p={{
          code: enterP(frame, code),
          mPrev: markP(frame, prev, target),
          prev: partP(frame, prev),
          prevLine: lineP(frame, prev + 6),
          prevHead: arrowHeadP(frame, prev + 6),
          mTarget: markP(frame, target, ret),
          target: partP(frame, target),
          targetLine: lineP(frame, target + 6),
          targetHead: arrowHeadP(frame, target + 6),
          mReturn: markP(frame, ret, link),
          mLink: markP(frame, link, free),
          oldOut: exitP(frame, skip),
          skip: lineP(frame, skip + FRAMES.exit),
          skipHead: arrowHeadP(frame, skip + FRAMES.exit),
          mFree: markP(frame, free, warn),
          freed: goneP(frame, freed),
          nextOut: exitP(frame, freed),
          warn: enterP(frame, warn),
          mPrevNext: markP(frame, prevNext, head),
          warnOut: exitP(frame, info),
          info: swapInP(frame, info),
          infoOut: exitP(frame, head),
          varsOut: exitP(frame, head),
          headOut2: exitP(frame, head),
          headIn2: headInP(frame, head),
          outline: partP(frame, head),
        }}
      />
    </Shot>
  );
}

// ---- 7. すべて解放する
function FreeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const c = [
    at("f2"), // 状態 2: これは
    at("f3"), // 状態 3: 20 行目
    at("f4"), // 状態 4: 21 行目
    at("f4", 3.99), // 状態 5: 22 行目
    at("f5"), // 状態 6: 7 も
    at("f6"), // 状態 7: 次を覚えずに
    at("f7"), // 状態 8: 先頭だけ
    at("f7", 4.3), // 状態 9: たどり着けなくなり
  ];
  const [code, keep, free, step, rest, ng, only, lost] = c;
  const next = at("f3", 4.41); // 変数の next
  const nul = at("f5", 2.56); // NULL
  return (
    <Shot camera={freeCamera}>
      <FreeView
        state={stateAt(frame, c)}
        codeDim={dimAt(frame, FREE_CODE, [
          [keep, freeKeep(3)],
          [free, freeKeep(4)],
          [step, freeKeep(5)],
          [nul, freeKeep(6)],
          [ng, freeKeep(7)],
          [only, freeKeep(8)],
        ])}
        p={{
          code: enterP(frame, code),
          mKeep: markP(frame, keep, free),
          next: partP(frame, next),
          nextLine: lineP(frame, next + 6),
          nextHead: arrowHeadP(frame, next + 6),
          mFree: markP(frame, free, step),
          freed9: goneP(frame, free),
          longOut: exitP(frame, free),
          mStep: markP(frame, step, rest),
          // 状態 8 では、head の箱が点に戻る前に、矢印の先を 9 に戻しておく（矢印は見えていない）。
          headAt: frame >= only ? 0 : 2 * moveP(frame, step),
          freed7: goneP(frame, rest) * (1 - exitP(frame, only)),
          nextOut: exitP(frame, rest),
          mCond: markP(frame, nul, ng),
          nul: valueP(frame, nul) * (1 - valueP(frame, only)),
          mKeep2: markP(frame, ng, only),
          mFree2: markP(frame, ng, only),
          callout: enterP(frame, ng),
          calloutOut: exitP(frame, only),
          outline: partP(frame, lost),
          warn: swapInP(frame, lost),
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
  idea: IdeaScene,
  node: NodeScene,
  add: AddScene,
  walk: WalkScene,
  remove: RemoveScene,
  free: FreeScene,
  summary: SummaryScene,
};
