// レッスン検索の動画のモーダルを置き、開く関数とモーダルが開いているかを、下の画面に渡す
// （documents/spec/screens/lesson-search.md、ADR 0331）。
// モーダルを開いたときにフォーカスがあった要素を覚えておき、閉じたら、その要素にフォーカスを戻す。
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";
import { useNavigation } from "../router";
import type { Route } from "../router";
import { LessonModalContext } from "./lessonModalContext";
import { VideoModal } from "./VideoModal";

type Opened = {
  lessonId: string;
  // 開く前にフォーカスがあった要素。
  returnFocus: HTMLElement | null;
  // 開くたびに変え、モーダルを作り直す。
  serial: number;
};

export function LessonModalProvider({ children }: { children: ReactNode }) {
  const { navigate } = useNavigation();
  const [opened, setOpened] = useState<Opened | null>(null);
  // 閉じた後に、フォーカスを戻す要素。
  const pendingFocus = useRef<HTMLElement | null>(null);

  const openLessonModal = useCallback((lessonId: string) => {
    // モーダルがフォーカスを取る前の要素を、開く関数が呼ばれた時点で覚える。
    const active =
      document.activeElement instanceof HTMLElement &&
      document.activeElement !== document.body
        ? document.activeElement
        : null;
    setOpened((current) => ({
      lessonId,
      // 開いたまま別のレッスンを開いたときは、最初に開く前の要素に戻す。
      returnFocus: current === null ? active : current.returnFocus,
      serial: (current?.serial ?? 0) + 1,
    }));
  }, []);

  const close = useCallback(() => {
    pendingFocus.current = opened?.returnFocus ?? null;
    setOpened(null);
  }, [opened]);

  // 「このレッスンを開く」。モーダルを閉じて、そのレッスンの画面に移る。移った先の画面で、
  // 前の画面の要素や検索窓にフォーカスを戻さない（検索窓に戻すと、動画画面のショートカットが効かない）。
  const openLesson = useCallback(
    (route: Route) => {
      pendingFocus.current = null;
      setOpened(null);
      navigate(route);
    },
    [navigate],
  );

  // 閉じて、下の画面が操作できるようになってから（App の inert が外れてから）、フォーカスを戻す。
  // 戻す要素が、もう画面に無いときは戻さない。
  useEffect(() => {
    if (opened !== null) {
      return;
    }
    const target = pendingFocus.current;
    pendingFocus.current = null;
    if (target?.isConnected === true) {
      target.focus();
    }
  }, [opened]);

  const isOpen = opened !== null;
  const value = useMemo(
    () => ({ isOpen, openLessonModal }),
    [isOpen, openLessonModal],
  );

  return (
    <LessonModalContext value={value}>
      {children}
      {opened !== null && (
        <VideoModal
          key={opened.serial}
          lessonId={opened.lessonId}
          onClose={close}
          onOpenLesson={openLesson}
        />
      )}
    </LessonModalContext>
  );
}
