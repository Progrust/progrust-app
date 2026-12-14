// ジョブのコマンドとイベント（documents/spec/architecture/commands/jobs.md、
// documents/spec/claude-integration/job-queue.md）。
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";

// ジョブの種類。record は学習記録の作成、analysis は分析ファイルの更新、rebuild は分析ファイルの再構築、
// generate は演習問題の生成。
export type JobType = "record" | "analysis" | "rebuild" | "generate";

// ジョブの状態。
export type JobStatus = "pending" | "running" | "done" | "failed";

// ジョブの失敗の分類。AI 呼び出しのエラーの分類に、出力不正を表す invalid_output を足したもの。
export type JobFailureCategory =
  "not_logged_in" | "rate_limited" | "timeout" | "other" | "invalid_output";

// ジョブが最後に失敗したときのエラー。detail は other と invalid_output の詳細（invalid_output では、検証に
// 通らなかった理由）。ほかの分類では null。
export type JobFailure = {
  category: JobFailureCategory;
  detail: string | null;
};

// ジョブ。jobs.json のジョブの項目と、対象の表示名。
export type Job = {
  job_id: string;
  type: JobType;
  // record の対象の試行セッション。ほかの種類では null。
  session_id: string | null;
  // analysis の対象の学習記録。ほかの種類では null。
  record_id: string | null;
  // generate の対象の生成問題。ほかの種類では null。
  generation_id: string | null;
  status: JobStatus;
  // 失敗した回数。手動の再実行で 0 に戻る。
  attempts: number;
  // 再実行を待っているときの、次に実行してよい日時（時差を付けた ISO 8601）。待っていないときは null。
  next_attempt_at: string | null;
  // 最後に失敗したときのエラー。失敗していなければ null。
  last_error: JobFailure | null;
  created_at: string;
  updated_at: string;
  // ジョブの対象の表示名。record は試行セッションのレッスンのタイトル、analysis は学習記録のタイトル、
  // generate は生成問題のタイトル（決まる前は null）、rebuild は null。
  target_title: string | null;
};

// list_jobs の戻り値。
export type JobList = {
  // 登録の古い順。
  jobs: Job[];
};

// jobs.json にあるジョブを、登録の古い順に受け取る。
export function listJobs(): Promise<JobList> {
  return invoke<JobList>("list_jobs");
}

// failed のジョブを再実行する（設定画面の「失敗したジョブ」の再実行ボタン）。pending に戻り、attempts が 0、
// next_attempt_at が null になった後のジョブで解決する。job_updated も届く。ジョブが無いときは not_found、
// failed でないときと、type が generate のときは invalid_state で拒否される。
export function retryJob(jobId: string): Promise<Job> {
  return invoke<Job>("retry_job", { job_id: jobId });
}

// ジョブを登録したときと、ジョブの状態が変わるたびのイベント。
const JOB_UPDATED = "job_updated";

// イベント job_updated の内容。
export type JobUpdated = {
  // 状態が変わった後のジョブ。
  job: Job;
};

// job_updated の受け取りを始める。受け取りをやめる関数で解決する。
// やめるのに失敗しても（画面を離れる途中など）、何もしない。
export async function listenJobUpdated(
  handler: (event: JobUpdated) => void,
): Promise<() => void> {
  const unlisten = await listen<JobUpdated>(JOB_UPDATED, (event) =>
    handler(event.payload),
  );
  return () => {
    // listen の返す関数は、実際には Promise を返す。
    Promise.resolve(unlisten()).catch(() => {});
  };
}
