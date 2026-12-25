// 表紙のレッスン名（documents/spec/content-format/video/scenes.md「共通部品」）。
// lesson.json の title を、表紙のステージの h1 として出す。
import { useContext, useLayoutEffect, type CSSProperties } from "react";
import { LessonTitleCountContext, useLesson } from "./hooks";
import { clamp01 } from "./motion";

// 現れるときに上がる距離（基準の px。デザインシステムの LayoutTitle「動かし方」）。
const TITLE_RISE = 28;

// progress（省ける）: 現れる動きの進み具合（0〜1）。0 で見えず、1 で動き終わった画面。省くと 1。
// 進み具合が 0 でも、見えないだけで描いたままにする（検査「表紙」が数えるため）。
export function LessonTitle({ progress = 1 }: { progress?: number }) {
  const { lessonTitle } = useLesson();
  // 教材チェックツールの検査「表紙」が、表示している数を数える。
  const count = useContext(LessonTitleCountContext);
  useLayoutEffect(() => {
    if (count === null) {
      return;
    }
    count(1);
    return () => count(-1);
  }, [count]);
  const t = clamp01(progress);
  const style: CSSProperties | undefined =
    t === 1
      ? undefined
      : { opacity: t, transform: `translateY(${(1 - t) * TITLE_RISE}px)` };
  return <h1 style={style}>{lessonTitle}</h1>;
}
