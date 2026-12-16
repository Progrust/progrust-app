import { clearMocks, mockIPC } from "@tauri-apps/api/mocks";
import { afterEach, describe, expect, it } from "vitest";

import { type LessonSearchResults, searchLessons } from "./content";

afterEach(() => {
  clearMocks();
});

describe("searchLessons", () => {
  it("search_lessons に query を渡し、戻り値をそのまま返す", async () => {
    const response: LessonSearchResults = {
      results: [
        {
          lesson_id: "ch04-04",
          chapter_id: "ch04",
          chapter_title: "所有権",
          language: "rust",
          chapter_number: 4,
          title: "所有権のムーブ",
          title_highlights: [{ start: 4, end: 7 }],
          matched_tags: [{ tag: "ムーブ", highlights: [{ start: 0, end: 3 }] }],
        },
      ],
    };
    const calls: [string, unknown][] = [];
    mockIPC((command, args) => {
      calls.push([command, args]);
      return response;
    });
    await expect(searchLessons("ムーブ")).resolves.toEqual(response);
    expect(calls).toEqual([["search_lessons", { query: "ムーブ" }]]);
  });
});
