// job_updated から出すトーストの文面（documents/spec/screens/notifications.md、
// documents/spec/exercise-generation/list-and-exercise.md、documents/spec/architecture/commands/jobs.md「イベント」）。
// 文面と配置は design-system/ui-design/Main.dc.html と PartsLists.dc.html（Toast の追加の文面）に従う。
// generate のジョブの失敗は、ジョブの失敗ではなく、問題生成の失敗として 1 つだけ出す（ADR 0310）。
import type { GenerationMeta } from "../commands/generation";
import type { Job } from "../commands/jobs";
import { jobFailureMessage, jobTypeName } from "../jobs/jobText";
import type { Route } from "../router";
import type { ToastInput } from "./Toasts";

type Navigate = (route: Route) => void;

// generate 以外のジョブが、再実行しても失敗して failed になったときのトースト。
export function jobFailedToast(job: Job, navigate: Navigate): ToastInput {
  return {
    kind: "ng",
    title: `${jobTypeName(job.type)}に失敗しました`,
    body: [job.target_title, jobFailureMessage(job.last_error)]
      .filter((part) => part !== null)
      .join("："),
    action: {
      label: "設定を開く",
      onClick: () => {
        navigate({ name: "settings" });
      },
    },
  };
}

// generate のジョブが done になったときのトースト。meta は、その生成問題の meta.json（読めなかったときは null）。
// タイトルは meta の title、無ければジョブの target_title を使う。難易度は meta があるときだけ書く。
export function generationDoneToast(
  job: Job,
  meta: GenerationMeta | null,
  navigate: Navigate,
): ToastInput {
  const title = meta?.title ?? job.target_title;
  const difficulty =
    meta === null ? "" : `（難易度 ${String(meta.settings.difficulty)}）`;
  const subject = title === null ? "新しい問題" : `「${title}」`;
  const { generation_id: generationId } = job;
  return {
    kind: "ok",
    title: "問題を生成しました",
    body: `${subject}${difficulty}が生成問題一覧に増えました。`,
    action:
      generationId === null
        ? undefined
        : {
            label: "開く",
            onClick: () => {
              // 生成問題を開くときのレッスン ID は gen-{generation_id}。
              navigate({ name: "exercise", lessonId: `gen-${generationId}` });
            },
          },
  };
}

// generate のジョブが failed になったときのトースト。本文は、生成問題一覧に出すのと同じ meta.json の error。
// meta が無いか、error が無いときは、ジョブの失敗の分類の文にする。
export function generationFailedToast(
  job: Job,
  meta: GenerationMeta | null,
  navigate: Navigate,
): ToastInput {
  const reason = meta?.error ?? jobFailureMessage(job.last_error);
  const title = meta?.title ?? job.target_title;
  return {
    kind: "ng",
    title: "問題を生成できませんでした",
    body: [title, reason].filter((part) => part !== null).join("："),
    action: {
      label: "一覧を開く",
      onClick: () => {
        navigate({ name: "generated" });
      },
    },
  };
}
