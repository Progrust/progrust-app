// レッスン検索の動画のモーダル（documents/spec/screens/lesson-search.md）を、アプリのどの画面からでも
// 開くための仕組み。モーダルを置くのは LessonModalProvider（App の下）。
// 画面は、ここからモーダルを開き、モーダルが開いているか（下の画面のショートカットを効かせないか）を知る。
import { createContext, useContext } from "react";

export type LessonModal = {
  // モーダルが開いているか。開いている間は、下の画面のキーボードショートカットを効かせず、
  // 動画画面の動画は一時停止する（ADR 0331）。
  isOpen: boolean;
  // レッスン ID のレッスンの動画のモーダルを開く。
  openLessonModal: (lessonId: string) => void;
};

// LessonModalProvider の外（画面だけを描く自動テストなど）では、モーダルは開いておらず、開けない。
const CLOSED: LessonModal = {
  isOpen: false,
  openLessonModal: () => {},
};

export const LessonModalContext = createContext<LessonModal>(CLOSED);

export function useLessonModal(): LessonModal {
  return useContext(LessonModalContext);
}
