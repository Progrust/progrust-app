import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { emit } from "@tauri-apps/api/event";
import { act, cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { CHAT_DELTA, CHAT_FINISHED } from "../commands/chat";
import type { ChatContext } from "../commands/chat";
import { ChatMemory, ChatMemoryContext, useChatPanelWidth } from "./chatMemory";
import { useChat } from "./useChat";

const LESSON = "ch04-04";

let sent: Record<string, unknown>[];
let memory: ChatMemory;

beforeEach(() => {
  sent = [];
  memory = new ChatMemory();
  mockIPC(
    (command, args) => {
      if (command === "send_chat") {
        sent.push(args as Record<string, unknown>);
      }
      return null;
    },
    { shouldMockEvents: true },
  );
});

afterEach(() => {
  cleanup();
  clearMocks();
});

const wrapper = ({ children }: { children: ReactNode }) => (
  <ChatMemoryContext value={memory}>{children}</ChatMemoryContext>
);

function openChat(context: ChatContext, lessonId = LESSON) {
  return renderHook(() => useChat({ lessonId, context }), { wrapper });
}

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

async function answer(text: string, finish = true) {
  const request_id = sent[sent.length - 1].request_id;
  await act(async () => {
    await emit(CHAT_DELTA, { request_id, text });
    if (finish) {
      await emit(CHAT_FINISHED, {
        request_id,
        status: "completed",
        error: null,
      });
    }
  });
}

describe("会話を残す範囲", () => {
  it("同じレッスンの演習画面へ移って戻っても、会話が残り、続きとして送れる", async () => {
    memory.enter({ name: "video", lessonId: LESSON });
    const first = openChat("video");
    act(() => void first.result.current.send("最初の質問"));
    await settle();
    await answer("最初の回答");
    memory.enter({ name: "exercise", lessonId: LESSON });
    first.unmount();
    // 解説の会話は、動画の会話と分ける。
    const explanation = openChat("explanation");
    expect(explanation.result.current.exchanges).toEqual([]);
    explanation.unmount();

    memory.enter({ name: "video", lessonId: LESSON });
    const second = openChat("video");
    expect(second.result.current.exchanges).toMatchObject([
      { question: "最初の質問", answer: "最初の回答", status: "completed" },
    ]);
    act(() => void second.result.current.send("続きの質問"));
    await settle();
    expect(sent[1].history).toEqual([
      { question: "最初の質問", answer: "最初の回答" },
    ]);
  });

  it("回答中に移ると、止めるまでの回答を「停止」として残し、戻った後に次の質問を送れる", async () => {
    memory.enter({ name: "video", lessonId: LESSON });
    const first = openChat("video");
    act(() => void first.result.current.send("途中の質問"));
    await settle();
    await answer("ここまで", false);
    memory.enter({ name: "exercise", lessonId: LESSON });
    first.unmount();

    memory.enter({ name: "video", lessonId: LESSON });
    const second = openChat("video");
    expect(second.result.current.exchanges).toMatchObject([
      { answer: "ここまで", status: "stopped" },
    ]);
    expect(second.result.current.answering).toBe(false);
    let accepted = false;
    act(() => {
      accepted = second.result.current.send("次の質問");
    });
    expect(accepted).toBe(true);
    await settle();
  });

  it("リセットすると、前の会話を引き継がずに送れ、演習画面へ移って戻っても戻らない", async () => {
    memory.enter({ name: "video", lessonId: LESSON });
    const first = openChat("video");
    act(() => void first.result.current.send("前の質問"));
    await settle();
    // 回答中は、リセットできない。
    let accepted = true;
    act(() => {
      accepted = first.result.current.reset();
    });
    expect(accepted).toBe(false);
    expect(first.result.current.exchanges).toHaveLength(1);
    await answer("前の回答");
    act(() => {
      accepted = first.result.current.reset();
    });
    expect(accepted).toBe(true);
    expect(first.result.current.exchanges).toEqual([]);

    memory.enter({ name: "exercise", lessonId: LESSON });
    first.unmount();
    memory.enter({ name: "video", lessonId: LESSON });
    const second = openChat("video");
    expect(second.result.current.exchanges).toEqual([]);
    act(() => void second.result.current.send("新しい質問"));
    await settle();
    expect(sent[1].history).toEqual([]);
  });

  it.each([
    ["レッスン一覧", { name: "lessons" } as const],
    ["別のレッスン", { name: "video", lessonId: "ch04-05" } as const],
  ])("%sへ移ると、会話は消える", async (_, route) => {
    memory.enter({ name: "video", lessonId: LESSON });
    const first = openChat("video");
    act(() => void first.result.current.send("消える質問"));
    await settle();
    // 回答中に離れて、外れるときの後始末が後から届いても、残さない。
    memory.enter(route);
    first.unmount();
    memory.enter({ name: "video", lessonId: LESSON });
    expect(openChat("video").result.current.exchanges).toEqual([]);
  });
});

describe("チャットパネルの幅", () => {
  it("変えた幅は、別のレッスンへ移っても残り、動画と解説で分ける", () => {
    memory.enter({ name: "video", lessonId: LESSON });
    const first = renderHook(() => useChatPanelWidth("video"), { wrapper });
    expect(first.result.current[0]).toBe(340);
    act(() => first.result.current[1](500));
    expect(first.result.current[0]).toBe(500);
    first.unmount();
    memory.enter({ name: "video", lessonId: "ch04-05" });
    const next = renderHook(
      () => [
        useChatPanelWidth("video")[0],
        useChatPanelWidth("explanation")[0],
      ],
      { wrapper },
    );
    expect(next.result.current).toEqual([500, 360]);
  });
});
