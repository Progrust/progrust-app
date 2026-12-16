// get_lesson と list_chapters と、レッスンの動画のコードから、動画のプレーヤーに渡すもの
// （LessonVideo の props）を作る。動画画面と、レッスン検索の動画のモーダルで使う。
import type { Chapter, LessonDetail } from "../commands/content";
import type { LessonVideoCode, LessonVideoProps } from "./LessonVideo";

// 動画の無いレッスン（台本や音声が無いレッスン、章末復習レッスン、生成問題）では、失敗する。
export function lessonVideoOf(
  lessonId: string,
  detail: LessonDetail,
  code: LessonVideoCode,
  chapters: Chapter[],
): LessonVideoProps {
  if (
    detail.script === null ||
    detail.voice_dir === null ||
    detail.lesson.kind === "chapter_review" ||
    detail.lesson.kind === "generated"
  ) {
    throw new Error(`レッスン ${lessonId} に動画が無い`);
  }
  return {
    script: detail.script,
    durations: code.durations,
    cueReference: code.cueReference,
    scenes: code.scenes,
    voiceDir: detail.voice_dir,
    chapters,
    lesson: detail.lesson,
  };
}
