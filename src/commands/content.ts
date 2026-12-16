// 教材のコマンド（documents/spec/architecture/commands/content.md）。
import { invoke } from "@tauri-apps/api/core";

export type LessonKind =
  "lesson" | "video_only" | "chapter_review" | "generated";

// 準備中のレッスンでは、in_preparation 以外が null になる。
export type LessonSummary = {
  id: string;
  kind: LessonKind | null;
  title: string | null;
  summary: string | null;
  estimated_minutes: number | null;
  in_preparation: boolean;
};

// 章とレッスンの言語（documents/spec/content-format/chapters-json.md）。
export type Language = "c" | "rust";

export type Chapter = {
  id: string;
  title: string;
  description: string;
  language: Language;
  // 同じ言語の章の中での位置（最初の章が 1）。
  number: number;
  lessons: LessonSummary[];
};

export type ChapterList = {
  chapters: Chapter[];
};

// レッスン定義（documents/spec/content-format/lesson-json.md）。
export type LessonDefinition = {
  id: string;
  // 属する章の ID。生成問題では無い。
  chapter?: string;
  kind: LessonKind;
  title: string;
  summary?: string;
  tags?: string[];
  primary_elements: string[];
  secondary_elements: string[];
  estimated_minutes?: number;
  exercise?: {
    layout: "single" | "multi";
    judge: {
      mode: "stdout" | "test";
      target: string;
      min_learner_tests?: number;
    };
    dependencies: string[];
    readonly_files: string[];
    case_labels: { [name: string]: string };
  };
};

// 動画の台本（documents/spec/content-format/video/script-json.md）。
export type Script = {
  ai_note?: string;
  code_blocks?: {
    id: string;
    label?: string;
    language: string;
    code: string;
    start_line?: number;
    diff?: boolean;
  }[];
  scenes: { id: string; name: string; lead?: number; tail?: number }[];
  sentences: {
    id: string;
    scene: string;
    text: string;
    say: string;
    pause_after?: number;
  }[];
};

export type Exercise = {
  problem_md: string;
  explanation_md: string;
  starter_files: { [path: string]: string };
};

export type LessonDetail = {
  lesson: LessonDefinition;
  // レッスンの言語と、属する章の番号（list_chapters の chapters[].number）。生成問題では rust と null。
  language: Language;
  chapter_number: number | null;
  script: Script | null;
  voice_dir: string | null;
  exercise: Exercise | null;
};

// 章とレッスンの並びを、バックエンドから受け取る。
export function listChapters(): Promise<ChapterList> {
  return invoke<ChapterList>("list_chapters");
}

// レッスンの定義・台本・音声のディレクトリ・演習の内容を、バックエンドから受け取る。
export function getLesson(lessonId: string): Promise<LessonDetail> {
  return invoke<LessonDetail>("get_lesson", { lesson_id: lessonId });
}

// 元の文字列の中の範囲。位置は UTF-16 の単位（JavaScript の文字列の添字）で、end は範囲の直後。
export type SearchHighlight = {
  start: number;
  end: number;
};

// レッスン検索の結果の 1 件（documents/spec/architecture/commands/content.md「search_lessons」）。
export type LessonSearchResult = {
  lesson_id: string;
  chapter_id: string;
  chapter_title: string;
  // レッスンの言語と、属する章の番号（get_lesson の同名の項目）。
  language: Language;
  chapter_number: number;
  title: string;
  title_highlights: SearchHighlight[];
  // 一致した検索ワード（lesson.json の tags）と、その中で一致した範囲。
  matched_tags: { tag: string; highlights: SearchHighlight[] }[];
};

export type LessonSearchResults = {
  results: LessonSearchResult[];
};

// 検索窓に入力した文字列で、レッスンを検索する。
export function searchLessons(query: string): Promise<LessonSearchResults> {
  return invoke<LessonSearchResults>("search_lessons", { query });
}
