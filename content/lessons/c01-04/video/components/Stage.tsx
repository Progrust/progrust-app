// c01-04 の見た目の部品（video/parts/）が共通に使う、ステージと表示の切り替え。
// レッスン専用の CSS（../lesson.css）も、ここで読み込む（静止画を保存するツールは部品だけをバンドルするため）。
import type { CSSProperties, ReactNode } from "react";
import {
  RISE,
  useLesson,
  type CameraView,
  type LinesSpec,
} from "../../../../../src/video";
import "../lesson.css";

// 表紙とまとめのほかの寄せ。内容の範囲は x 72〜1135（幅 1063）、下は 603 まで。
export const CAMERA: CameraView = { x: 32, y: 0, scale: 1.12 };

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

// 動きのための、省ける props の型。キーは要素の名前（部品ごとに決める）、値は 0〜1 の進み具合。
// 省いたとき（静止画を保存するツールが部品だけを描くとき）は、状態から決まる動き終わりの画面になる。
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

// 表の、まだ出していない行の罫線（td の style）。border-collapse の表では、行を不透明度 0 にしても
// セルの罫線が残るので、行が現れ始めるまで透明にする。現れ始めた行には何も指定しない（テーマの罫線のまま）。
export function rowRule(t: number): CSSProperties {
  return t <= 0 ? { borderBottomColor: "transparent" } : {};
}

// 不透明度だけの動き。
export function fade(t: number): CSSProperties {
  return { opacity: Math.min(1, Math.max(0, t)) };
}

// 現れて（inT）、後で消える（outT）もの。消えるときは、その場で不透明度だけを下げる（README「消える」）。
export function inOut(inT: number, outT: number): CSSProperties {
  return outT > 0 ? fade(1 - outT) : reveal(inT);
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

// 見出しの入れ替え（前の見出しが 8 フレームで上へ 10px 消え、6 フレーム後に次の見出しが 16 フレームで下から 14px 現れる）。
// シーンが計算して渡す。省いたときは、状態から決めた見出しを動きなしで出す。
export type HeadingSwap = {
  // 入れ替えの後の見出しを出しているか。
  second: boolean;
  opacity: number;
  shift: number;
};

export function headingStyle(h: HeadingSwap | undefined): CSSProperties {
  if (h === undefined) {
    return {};
  }
  if (h.shift === 0) {
    return { opacity: h.opacity };
  }
  return { opacity: h.opacity, transform: `translateY(${h.shift}px)` };
}

// 淡くする度合い（行番号 → 0〜1）。
export type Dim = Readonly<Record<number, number>>;

// all の行のうち、keep に無い行を淡くする指定（CodeBlock の lines）。dim があれば、その度合いを使う。
// keep が undefined なら、淡くしない。shown（省ける）は、出力で上から何行目まで出したか。
export function dimLines(
  all: readonly number[],
  keep: readonly number[] | undefined,
  dim: Dim | undefined,
  shown?: number,
): LinesSpec {
  return Object.fromEntries(
    all
      .map((n): [number, { dim?: number; typed?: number }] => {
        const d = dim?.[n] ?? (keep !== undefined && !keep.includes(n) ? 1 : 0);
        const typed = shown !== undefined && n > shown ? 0 : undefined;
        return [
          n,
          {
            ...(d > 0 ? { dim: d } : {}),
            ...(typed === undefined ? {} : { typed }),
          },
        ];
      })
      .filter(([, m]) => Object.keys(m).length > 0),
  );
}
