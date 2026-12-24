// 質疑応答の会話とチャットパネルの幅を、画面を移っても残すための入れ物（documents/spec/qa-chat/history.md、
// documents/spec/qa-chat/screen.md、ADR 0380、ADR 0381）。アプリの全体で 1 つ作り、メモリにだけ持つ。
// 会話は、いま開いているレッスン 1 つの分だけを持つ。そのレッスンの動画画面と演習画面のほかへ移ると消える。
import { createContext, useContext, useState } from "react";
import type { ChatContext } from "../commands/chat";
import type { Route } from "../router";
import type { ChatExchange } from "./useChat";

// パネルの幅（px）の初期値と最小。初期値は、デザインシステムの ChatPanel と同じ。
export const CHAT_PANEL_WIDTH: Record<
  ChatContext,
  { initial: number; min: number }
> = {
  video: { initial: 340, min: 280 },
  explanation: { initial: 360, min: 280 },
};

export class ChatMemory {
  private lessonId: string | null = null;
  private readonly exchanges = new Map<ChatContext, readonly ChatExchange[]>();
  private readonly widths = new Map<ChatContext, number>();

  // 画面を移るときに呼ぶ。同じレッスンの動画画面と演習画面の間の移動では、会話を残す。
  enter(route: Route): void {
    const lessonId =
      route.name === "video" || route.name === "exercise"
        ? route.lessonId
        : null;
    if (lessonId !== this.lessonId) {
      this.lessonId = lessonId;
      this.exchanges.clear();
    }
  }

  load(lessonId: string, context: ChatContext): readonly ChatExchange[] {
    return lessonId === this.lessonId
      ? (this.exchanges.get(context) ?? [])
      : [];
  }

  // 離れたレッスンの会話（画面が外れるときの後始末で届くもの）は、残さない。
  save(
    lessonId: string,
    context: ChatContext,
    exchanges: readonly ChatExchange[],
  ): void {
    if (lessonId === this.lessonId) {
      this.exchanges.set(context, exchanges);
    }
  }

  width(context: ChatContext): number {
    return this.widths.get(context) ?? CHAT_PANEL_WIDTH[context].initial;
  }

  setWidth(context: ChatContext, width: number): void {
    this.widths.set(context, width);
  }
}

// 無いとき（null）は、会話も幅も、画面を開いている間だけ持つ。
export const ChatMemoryContext = createContext<ChatMemory | null>(null);

// チャットパネルの幅。変えた幅は、アプリを終了するまで、ほかのレッスンでも使う。
export function useChatPanelWidth(
  context: ChatContext,
): [number, (width: number) => void] {
  const memory = useContext(ChatMemoryContext);
  const [width, setWidth] = useState(
    () => memory?.width(context) ?? CHAT_PANEL_WIDTH[context].initial,
  );
  return [
    width,
    (next) => {
      memory?.setWidth(context, next);
      setWidth(next);
    },
  ];
}
