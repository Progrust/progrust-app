// ジョブの種類・状態・失敗の分類の、画面に出す文。
// 種類と状態は documents/spec/screens/common-layout.md と design-system/progrust/components/JobPopover/README.md、
// 失敗の分類は documents/spec/claude-integration/errors.md「分類」に従う。
import { aiErrorMessage } from "../claude/aiErrorMessage";
import type { Job, JobFailure, JobType } from "../commands/jobs";

export function jobTypeName(type: JobType): string {
  switch (type) {
    case "record":
      return "学習記録の作成";
    case "analysis":
      return "分析の更新";
    case "generate":
      return "問題の生成";
    case "rebuild":
      return "分析の再構築";
  }
}

// 実行中・待機中のジョブ（ヘッダーの数とポップオーバーに出すもの）。done と failed は含めない。
export function isActiveJob(job: Job): boolean {
  return job.status === "running" || job.status === "pending";
}

// 失敗の分類の表示の文。出力不正は、AI の出力が形式に合わなかったこと。
export function jobFailureMessage(failure: JobFailure | null): string {
  if (failure === null) {
    return aiErrorMessage({ category: "other", detail: null }).message;
  }
  if (failure.category === "invalid_output") {
    return "AI の出力が形式に合いませんでした";
  }
  return aiErrorMessage({ category: failure.category, detail: failure.detail })
    .message;
}
