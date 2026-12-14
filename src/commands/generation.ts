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

export type GenerationStatus = "generating" | "ready" | "failed";

// 生成設定（meta.json の settings。documents/spec/exercise-generation/settings.md）。
export type GenerationSettings = {
  focus_weak: boolean;
  // 選んだ要素の ID（最大 5 件）。
  elements: string[];
  // 難易度（1〜5）。
  difficulty: number;
  // AI へのメッセージ（最大 1,000 文字）。
  message: string;
};

// 生成問題の meta.json（documents/spec/exercise-generation/storage.md）。日時は RFC 3339 の文字列。
export type GenerationMeta = {
  schema_version: number;
  generation_id: string;
  status: GenerationStatus;
  settings: GenerationSettings;
  created_at: string;
  // ready になるまでは null。
  ready_at: string | null;
  title: string | null;
  summary: string | null;
  // failed のときの理由。それ以外は null。
  error: string | null;
  completion_count: number;
  last_completed_at: string | null;
  last_passed_session_id: string | null;
};

// 生成問題一覧の 1 件。
export type GeneratedItem = {
  meta: GenerationMeta;
  // lesson.json の要素。ready でないときは null。
  primary_elements: string[] | null;
  secondary_elements: string[] | null;
  // その生成問題の試行セッションの記録ジョブが pending か running のとき true。true の間、「削除」を無効にする。
  recording: boolean;
};

export type GeneratedList = {
  // 新しい順。
  items: GeneratedItem[];
};

export type GenerationRequested = {
  generation_id: string;
  job_id: string;
};

// 生成問題一覧に出す生成問題を、新しい順に受け取る。job_updated を受けたら呼び直して、状態と recording を更新する。
export function listGenerated(): Promise<GeneratedList> {
  return invoke<GeneratedList>("list_generated");
}

// 生成問題を削除する（確認ダイアログの後に呼ぶ）。生成中なら生成を止めてから消す。生成問題が無いときは not_found、
// その問題の学習記録を作っている間（recording が true）は invalid_state で拒否される。消えたジョブの job_updated は
// 届かないので、成功して戻ったら listJobs を呼び直す。
export function deleteGenerated(generationId: string): Promise<null> {
  return invoke<null>("delete_generated", { generation_id: generationId });
}

// 生成を依頼する。設定が条件を満たさないときは invalid_argument、claude が見つからないときは claude_unavailable で
// 拒否される。生成の経過と完了は、generate ジョブの job_updated で届く。
export function requestGeneration(
  settings: GenerationSettings,
): Promise<GenerationRequested> {
  return invoke<GenerationRequested>("request_generation", { settings });
}
