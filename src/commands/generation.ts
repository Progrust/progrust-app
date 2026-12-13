// 問題生成のコマンド（documents/spec/architecture/commands/generation.md）。
import { invoke } from "@tauri-apps/api/core";
import type { AnalysisState } from "./learningRecord";

export type GenerationOptionElement = {
  id: string;
  name: string;
  description: string;
  // 習熟レベル。分析ファイルに無い要素と、分析ファイルが無いか解析できないときは 0（未学習）。
  level: number;
  provisional: boolean;
};

export type GenerationOptionChapter = {
  id: string;
  title: string;
  elements: GenerationOptionElement[];
};

export type GenerationOptions = {
  // 学習順の Rust の章。C の章は含まない。
  chapters: GenerationOptionChapter[];
  // unreadable のとき、画面は習熟レベルを表示しない。
  analysis_state: AnalysisState;
  // false のとき、「苦手分野を中心にする」はオフに固定する。
  focus_weak_available: boolean;
  // 「苦手分野を中心にする」がオンのときの要素の初期値（最大 5 件）。
  focus_weak_elements: string[];
  // 難易度の初期値（1〜5）。
  recommended_difficulty: number;
};

// 生成設定画面を開いたときに、要素の一覧と習熟レベル、初期値の材料を、バックエンドから受け取る。
export function getGenerationOptions(): Promise<GenerationOptions> {
  return invoke<GenerationOptions>("get_generation_options");
}
