// c01-01 の見た目の部品（video/parts/）が共通に使う、ステージと表示の切り替え。
// レッスン専用の CSS（../lesson.css）も、ここで読み込む（静止画を保存するツールは部品だけをバンドルするため）。
import type { CSSProperties, ReactNode } from "react";
import { RISE, useLesson } from "../../../../../src/video";
import "../lesson.css";

// ステージ（いちばん外の要素）。表紙のほかは、左上に柱（レッスンの番号と名前。useLesson() から得る）を出す。
export function Stage({
  layout,
  className,
  children,
}: {
  layout?: "title" | "content" | "two-column" | "code" | "diagram" | "summary";
  className?: string;
  children: ReactNode;
}) {
  const { lessonNumber, lessonTitle } = useLesson();
  return (
    <div
      className={className === undefined ? "video-stage" : `video-stage ${className}`}
      data-layout={layout}
      data-lesson-label={
        layout === "title" ? undefined : `${lessonNumber} ${lessonTitle}`
      }
    >
      {children}
    </div>
  );
}

// まだ出していないものは、場所を取ったまま見えなくする（後から出るものがあっても、ほかが動かないように）。
// シーンでは、この不透明度を「現れる」動きの進み具合に置き換える。
export function shown(on: boolean): CSSProperties {
  return { opacity: on ? 1 : 0 };
}


// 動きのための、省ける props の型。キーは要素の名前（部品ごとに決める）、値は 0〜1 の進み具合。
// 省いたとき（静止画を保存するツールが部品だけを描くとき）は、状態から決まる動き終わりの画面になる。
export type Prog = Readonly<Record<string, number>>;

// 進み具合 p のキー key の値。無ければ fallback（状態から決めた、動き終わりの値）。
export function pv(p: Prog | undefined, key: string, fallback: number): number {
  const v = p?.[key];
  return v === undefined ? fallback : v;
}

// 現れる動き（不透明度 0 → 1 と、下から rise px 上がる）の途中の見え方。t は進み具合。
// t が 0 以下なら見えず、1 以上なら動き終わりの画面（変形なし）。
export function reveal(t: number, rise: number = RISE): CSSProperties {
  if (t >= 1) {
    return { opacity: 1 };
  }
  if (t <= 0) {
    return { opacity: 0 };
  }
  return { opacity: t, transform: `translateY(${(1 - t) * rise}px)` };
}

// 不透明度だけの動き。
export function fade(t: number): CSSProperties {
  return { opacity: Math.min(1, Math.max(0, t)) };
}

// 線を根元から描く動き（SVG の path に渡す属性）。t が 1 以上なら、何も足さない。
export function drawn(t: number): {
  pathLength?: number;
  strokeDasharray?: string;
  strokeDashoffset?: number;
  visibility?: "hidden";
} {
  if (t >= 1) {
    return {};
  }
  if (t <= 0) {
    // 点線の端の点が残らないように、描き始める前は隠す。
    return { visibility: "hidden" };
  }
  return {
    pathLength: 1,
    strokeDasharray: "1 1",
    strokeDashoffset: 1 - Math.max(0, t),
  };
}
