// ジョブの一覧を持つ（アプリ全体で 1 つ）。最初に list_jobs で読み、job_updated で更新する。
// ジョブが再実行しても失敗して failed になったら、トーストで知らせる
// （documents/spec/screens/notifications.md）。成功は通知しない。
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";
import { listJobs, listenJobUpdated } from "../commands/jobs";
import type { Job } from "../commands/jobs";
import { useToasts } from "../notifications/Toasts";
import { useNavigation } from "../router";
import { jobFailureMessage, jobTypeName } from "./jobText";

type Jobs = {
  // 登録の古い順。
  jobs: Job[];
  // list_jobs を呼び直して、一覧を作り直す（設定画面のリセットの後に使う）。
  refreshJobs: () => Promise<void>;
};

const JobsContext = createContext<Jobs | null>(null);

export function useJobs(): Jobs {
  const jobs = useContext(JobsContext);
  if (jobs === null) {
    throw new Error("JobsProvider の外で useJobs を呼んだ");
  }
  return jobs;
}

// job_updated で来たジョブを、一覧に入れる（無ければ末尾に足す）。
function upsert(jobs: Job[], job: Job): Job[] {
  const index = jobs.findIndex((item) => item.job_id === job.job_id);
  if (index < 0) {
    return [...jobs, job];
  }
  return jobs.map((item, i) => (i === index ? job : item));
}

function isNewer(a: Job, b: Job): boolean {
  return Date.parse(a.updated_at) > Date.parse(b.updated_at);
}

export function JobsProvider({ children }: { children: ReactNode }) {
  const [jobs, setJobs] = useState<Job[]>([]);
  const { showToast } = useToasts();
  const { navigate } = useNavigation();
  // 最後に見たジョブの状態。failed への変わり目だけトーストを出すために使う。
  const lastStatus = useRef(new Map<string, Job["status"]>());
  const loaded = useRef(false);
  const notify = useCallback(
    (job: Job) => {
      showToast({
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
      });
    },
    [showToast, navigate],
  );

  // 読み込んだ一覧に変える。最初の読み込みでは、読み込みの間に job_updated で届いた、より新しいジョブを残す。
  const apply = useCallback((loadedJobs: Job[], merge: boolean) => {
    for (const job of loadedJobs) {
      if (!lastStatus.current.has(job.job_id)) {
        lastStatus.current.set(job.job_id, job.status);
      }
    }
    setJobs((current) => {
      if (!merge) {
        lastStatus.current = new Map(
          loadedJobs.map((job) => [job.job_id, job.status]),
        );
        return loadedJobs;
      }
      let next = loadedJobs;
      for (const job of current) {
        const same = next.find((item) => item.job_id === job.job_id);
        if (same === undefined || isNewer(job, same)) {
          next = upsert(next, job);
        }
      }
      return next;
    });
  }, []);

  const refreshJobs = useCallback(async () => {
    try {
      const list = await listJobs();
      apply(list.jobs, false);
    } catch (error) {
      console.error("list_jobs に失敗した", error);
    }
  }, [apply]);

  useEffect(() => {
    let cancelled = false;
    let stop: (() => void) | null = null;
    void (async () => {
      try {
        // 取りこぼさないよう、受け取りを先に始める。
        const unlisten = await listenJobUpdated(({ job }) => {
          const before = lastStatus.current.get(job.job_id);
          lastStatus.current.set(job.job_id, job.status);
          setJobs((current) => upsert(current, job));
          if (job.status === "failed" && before !== "failed") {
            notify(job);
          }
        });
        if (cancelled) {
          unlisten();
          return;
        }
        stop = unlisten;
      } catch (error) {
        console.error("job_updated の受け取りを始められなかった", error);
      }
      try {
        const list = await listJobs();
        if (!cancelled && !loaded.current) {
          loaded.current = true;
          apply(list.jobs, true);
        }
      } catch (error) {
        console.error("list_jobs に失敗した", error);
      }
    })();
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [apply, notify]);

  const value = useMemo(() => ({ jobs, refreshJobs }), [jobs, refreshJobs]);
  return <JobsContext value={value}>{children}</JobsContext>;
}
