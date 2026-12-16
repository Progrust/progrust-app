// 動画画面のキーボードショートカット（documents/spec/screens/video-screen.md「キーボードショートカット」）。
// Space で再生と一時停止、← / → で 5 秒戻る・進む。
// レッスン検索の動画のモーダルを開いている間は、下の動画画面のプレーヤーには効かせない
// （documents/spec/screens/lesson-search.md、ADR 0331）。呼び出し側が enabled で切る。
import { useEffect, useRef } from "react";

export type PlayerShortcutHandlers = {
  onTogglePlay: () => void;
  onSkipBack: () => void;
  onSkipForward: () => void;
};

// 文字の入力欄（input・textarea・contenteditable の要素）か。
function isTextInput(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) {
    return false;
  }
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target.isContentEditable ||
    target.closest("[contenteditable]:not([contenteditable='false'])") !== null
  );
}

export function usePlayerShortcuts(
  handlers: PlayerShortcutHandlers,
  enabled = true,
): void {
  // 毎回 window に付け直さないよう、最新の関数と、効かせるかどうかを ref に持つ。
  const ref = useRef(handlers);
  const enabledRef = useRef(enabled);
  useEffect(() => {
    ref.current = handlers;
    enabledRef.current = enabled;
  });

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        !enabledRef.current ||
        event.defaultPrevented ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey ||
        event.shiftKey ||
        isTextInput(event.target)
      ) {
        return;
      }
      switch (event.code) {
        case "Space":
          if (event.repeat) {
            return;
          }
          event.preventDefault();
          ref.current.onTogglePlay();
          return;
        case "ArrowLeft":
          event.preventDefault();
          ref.current.onSkipBack();
          return;
        case "ArrowRight":
          event.preventDefault();
          ref.current.onSkipForward();
          return;
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);
}
