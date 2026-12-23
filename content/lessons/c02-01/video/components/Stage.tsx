// c02-01 の見た目の部品（video/parts/）が共通に使う、ステージ、寄せ、見出しの入れ替え、表示の切り替え。
// レッスン専用の CSS（../lesson.css）も、ここで読み込む（静止画を保存するツールは部品だけをバンドルするため）。
import type { CSSProperties, ReactNode } from "react";
import {
  RISE,
  useLesson,
  type CameraView,
  type LinesSpec,
  type MarkSpec,
} from "../../../../../src/video";
import "../lesson.css";

// 見出しが現れる・消えるときに動く距離（README「現れる」「消える」）。
const HEADING_RISE = 14;
const HEADING_LEAVE = 10;

// 表紙とまとめのほかの寄せ。1.12 倍で x 32。内容の範囲は x 72〜1135（幅 1063）。y は、内容の下の空きに
// 合わせてシーンごとに変え、シーンの中では動かさない。
export function bodyCamera(y: number): CameraView {
  return { x: 32, y, scale: 1.12 };
}

// ステージ（いちばん外の要素）。表紙のほかは、左上に柱（レッスンの番号と名前。useLesson() から得る）を出す。
export function Stage({
  layout,
  className,
  children,
}: {
  layout?: "title" | "summary";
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

// 動きのための、省ける props の型。キーは要素の名前（部品ごとに決める）、値は 0〜1 の進み具合。省いたとき
// （静止画を保存するツールが部品だけを描くとき）は、状態から決まる動き終わりの画面になる。
export type Prog = Readonly<Record<string, number>>;

// 進み具合 p のキー key の値。無ければ fallback（状態から決めた、動き終わりの値）。
export function pv(p: Prog | undefined, key: string, fallback: number): number {
  const v = p?.[key];
  return v === undefined ? fallback : v;
}

// 現れる動き（不透明度 0 → 1 と、下から rise px 上がる）の途中の見え方。t は進み具合。
// t が 0 以下なら見えず（場所は取ったまま）、1 以上なら動き終わりの画面（変形なし）。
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

// 現れて（inT）、後で消える（outT）もの。消えるときは、その場で不透明度だけを下げる（README「消える」）。
export function inOut(inT: number, outT: number): CSSProperties {
  return outT > 0 ? fade(1 - outT) : reveal(inT);
}

// 同じ位置で入れ替える見出し。outT は前の見出しが消える進み具合、inT は次の見出しが現れる進み具合。
export function SwapHeading({
  first,
  second,
  outT,
  inT,
}: {
  first: string;
  second: string;
  outT: number;
  inT: number;
}) {
  return (
    <div className="swap">
      <h1
        style={
          outT > 0
            ? {
                opacity: Math.max(0, 1 - outT),
                transform: `translateY(${-outT * HEADING_LEAVE}px)`,
              }
            : undefined
        }
      >
        {first}
      </h1>
      <h1 className="swap-over" style={reveal(inT, HEADING_RISE)}>
        {second}
      </h1>
    </div>
  );
}

// 状態 from から to のあいだ引くマーカー・波線。key は、進み具合を渡す p のキー。
export type StateMark = Omit<MarkSpec, "progress"> & {
  key: string;
  from: number;
  to?: number;
};

// いま引くマーカー（CodeBlock の marks・errors）。描く・消す途中の進み具合は、p から得る。
export function stateMarks(
  list: readonly StateMark[],
  state: number,
  p: Prog | undefined,
): MarkSpec[] {
  return list
    .map(({ key, from, to = Infinity, ...spec }) => ({
      ...spec,
      progress: pv(p, key, state >= from && state <= to ? 1 : 0),
    }))
    .filter((m) => m.progress > 0);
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
    return { visibility: "hidden" };
  }
  return { pathLength: 1, strokeDasharray: "1 1", strokeDashoffset: 1 - t };
}

// 淡くする度合い（行番号 → 0〜1）。
export type Dim = Readonly<Record<number, number>>;

// from から to までの行番号。
export function lineRange(from: number, to: number): number[] {
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

// all の行のうち、keep に無い行を淡くする指定（CodeBlock の lines）。dim があれば、その度合いを使う。
// keep が undefined なら、淡くしない。
export function dimLines(
  all: readonly number[],
  keep: readonly number[] | undefined,
  dim: Dim | undefined,
): LinesSpec {
  return Object.fromEntries(
    all
      .map((n): [number, number] => [
        n,
        dim?.[n] ?? (keep !== undefined && !keep.includes(n) ? 1 : 0),
      ])
      .filter(([, d]) => d > 0)
      .map(([n, d]) => [n, { dim: d }]),
  );
}
