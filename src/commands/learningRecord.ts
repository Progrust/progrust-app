// 学習記録・分析のコマンド（documents/spec/architecture/commands/learning-record.md）。
import { invoke } from "@tauri-apps/api/core";
import type { Language } from "./content";

export type NextLesson = {
  lesson_id: string;
  chapter_id: string;
  chapter_title: string;
  // レッスンの言語と、属する章の番号（同じ言語の章の中での位置）。
  language: Language;
  chapter_number: number;
  title: string;
  summary: string;
  // 進捗があれば true。false は未着手（「始める」）。
  started: boolean;
};

export type ChapterCount = {
  id: string;
  title: string;
  language: Language;
  number: number;
  // 準備中のレッスンを数えない。準備中でないレッスンが 1 つも無い章は total が 0。
  completed: number;
  total: number;
};

export type AnalysisState = "none" | "ok" | "unreadable";

export type ElementSummary = {
  id: string;
  name: string;
  // 要素マスタの chapter。
  chapter_id: string;
  level: number;
  provisional: boolean;
};

export type DashboardAnalysis = {
  state: AnalysisState;
  weak_elements: ElementSummary[];
  review_due_elements: ElementSummary[];
  regressed_elements: ElementSummary[];
  last_4_weeks: number[];
  summary_md: string | null;
};

export type Dashboard = {
  // すべて完了していて無いときは null。
  next_lesson: NextLesson | null;
  // どちらも準備中のレッスンを数えない。
  lesson_counts: { completed: number; total: number };
  // 章ごとの完了率に表示する章（9 章まで）。学習順。
  chapters: ChapterCount[];
  // 分析に関する項目。state が ok でないときは、要素の配列と last_4_weeks が空で、summary_md が null。
  analysis: DashboardAnalysis;
};

// トップページに表示する値を、バックエンドから受け取る。
export function getDashboard(): Promise<Dashboard> {
  return invoke<Dashboard>("get_dashboard");
}

// frontmatter を解析できず、集計から除外した学習記録。
export type UnreadableRecord = {
  // records/ の中のファイル名。
  file_name: string;
  // 解析できなかった理由。
  reason: string;
};

export type UnreadableRecords = {
  // ファイル名の順。
  records: UnreadableRecord[];
};

// 設定画面の「読み込めない学習記録」に表示する学習記録を、バックエンドから受け取る。
export function listUnreadableRecords(): Promise<UnreadableRecords> {
  return invoke<UnreadableRecords>("list_unreadable_records");
}

export type RebuildAnalysis = {
  // 登録した rebuild ジョブの ID。pending の rebuild ジョブが既にあったときは、そのジョブの ID。
  job_id: string;
};

// 設定画面の「分析を再構築」で、全記録から分析ファイルを作り直す rebuild ジョブを登録する。
export function rebuildAnalysis(): Promise<RebuildAnalysis> {
  return invoke<RebuildAnalysis>("rebuild_analysis");
}

// 設定画面の「分析のみリセット」で、確認ダイアログの後に呼ぶ。analysis.md をテンプレートに戻す（学習記録は残す）。
// 実行中の分析・再構築のジョブは止めて、リセットの後に実行し直す。
export function resetAnalysis(): Promise<null> {
  return invoke<null>("reset_analysis");
}

// 設定画面の「学習履歴をすべてリセット」で、確認ダイアログの後に呼ぶ。試行ログ・学習記録・分析・ジョブ・進捗・下書きを消す
// （生成問題と設定は残す）。実行中のジョブは止めて、出力を保存しない。
export function resetAll(): Promise<null> {
  return invoke<null>("reset_all");
}
