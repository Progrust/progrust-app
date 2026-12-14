// 生成設定画面の入力の状態と、初期値の決め方（documents/spec/exercise-generation/settings.md）。
import type {
  GenerationOptions,
  GenerationSettings,
} from "../commands/generation";

// 選べる要素の最大件数。
export const MAX_ELEMENTS = 5;
// AI へのメッセージの最大文字数。
export const MAX_MESSAGE = 1000;

// 生成設定画面を開くときに渡せる初期値。
// settings: 「同じ設定で生成」「再生成」の設定をそのまま。elements: トップページから開くときの、選んだ状態にする要素。
export type GenerationInitial =
  { settings: GenerationSettings } | { elements: string[] };

// 難易度の目安（documents/spec/exercise-generation/settings.md「難易度」）。
export const DIFFICULTY_TEXT: Record<number, string> = {
  1: "主要素を 1 つ使う短い問題。解答は 20 行程度。",
  2: "主要素に既習の要素を 1〜2 個組み合わせる。通常のレッスンの演習と同程度。",
  3: "複数の要素を組み合わせ、境界のケースへの配慮が必要。解答は 50 行程度。",
  4: "型やトレイトの設計を伴う。複数ファイルにしてもよい。",
  5: "章末復習レッスン以上。設計判断を含む複数ファイルの問題。",
};

export const DIFFICULTIES = [1, 2, 3, 4, 5];

// 文字数は、コードポイントで数える（絵文字なども 1 文字）。
export function messageLength(message: string): number {
  return Array.from(message).length;
}

// 最大文字数を超える分を切り捨てる。
export function limitMessage(message: string): string {
  const chars = Array.from(message);
  return chars.length > MAX_MESSAGE
    ? chars.slice(0, MAX_MESSAGE).join("")
    : message;
}

// 要素マスタにある要素だけを、重複なしで、最大件数まで残す。
function knownElements(options: GenerationOptions, ids: string[]): string[] {
  const known = new Set(
    options.chapters.flatMap((chapter) => chapter.elements.map((e) => e.id)),
  );
  const result: string[] = [];
  for (const id of ids) {
    if (known.has(id) && !result.includes(id)) {
      result.push(id);
    }
  }
  return result.slice(0, MAX_ELEMENTS);
}

// 画面の入力の初期値。初期値を渡されないときは、get_generation_options の初期値にする。
// 分析ファイルに要素が無いとき（focus_weak_available が false）は、「苦手分野を中心にする」をオフに固定する。
export function initialSettings(
  options: GenerationOptions,
  initial: GenerationInitial | undefined,
): GenerationSettings {
  const difficulty = options.recommended_difficulty;
  if (initial !== undefined && "settings" in initial) {
    const given = initial.settings;
    return {
      focus_weak: options.focus_weak_available && given.focus_weak,
      elements: knownElements(options, given.elements),
      difficulty: DIFFICULTIES.includes(given.difficulty)
        ? given.difficulty
        : difficulty,
      message: limitMessage(given.message),
    };
  }
  if (initial !== undefined) {
    // 選んだ要素から始めるので、要素を入れ替える「苦手分野を中心にする」はオフにする。
    return {
      focus_weak: false,
      elements: knownElements(options, initial.elements),
      difficulty,
      message: "",
    };
  }
  const focusWeak = options.focus_weak_available;
  return {
    focus_weak: focusWeak,
    elements: focusWeak
      ? knownElements(options, options.focus_weak_elements)
      : [],
    difficulty,
    message: "",
  };
}

// 「苦手分野を中心にする」を切り替えたときの要素。オンなら focus_weak_elements、オフなら空。
export function elementsForFocusWeak(
  options: GenerationOptions,
  on: boolean,
): string[] {
  return on ? knownElements(options, options.focus_weak_elements) : [];
}
