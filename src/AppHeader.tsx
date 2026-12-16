// ヘッダー（design-system/progrust/components/AppHeader/README.md）。
import { Clock, LoaderCircle, RefreshCw } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { MouseEvent } from "react";
import { isActiveJob, jobTypeName } from "./jobs/jobText";
import { useJobs } from "./jobs/JobsProvider";
import { menuItemOf, useNavigation } from "./router";
import { LessonSearch } from "./search/LessonSearch";
import type { MenuItem, Route } from "./router";

const MENU: { item: MenuItem; label: string; route: Route }[] = [
  { item: "home", label: "ホーム", route: { name: "home" } },
  { item: "lessons", label: "レッスン", route: { name: "lessons" } },
  { item: "generated", label: "問題生成", route: { name: "generated" } },
  { item: "settings", label: "設定", route: { name: "settings" } },
];

// ロゴだけのヘッダー。初回起動画面で使う（メインメニュー・レッスン検索・ジョブの表示は出さない）。
export function BareHeader() {
  return (
    <header className="pg-header">
      <div className="pg-logo">Progrust</div>
    </header>
  );
}

export function AppHeader() {
  const { route, navigate } = useNavigation();
  const current = menuItemOf(route);
  return (
    <header className="pg-header">
      <div className="pg-logo">Progrust</div>
      <nav className="pg-nav" aria-label="メインメニュー">
        {MENU.map(({ item, label, route: target }) => (
          <a
            key={item}
            href="#"
            aria-current={item === current ? "page" : undefined}
            onClick={(event: MouseEvent) => {
              event.preventDefault();
              navigate(target);
            }}
          >
            {label}
          </a>
        ))}
      </nav>
      <div className="pg-header-end">
        <LessonSearch />
        <JobsButton />
      </div>
    </header>
  );
}

// 右端の ⟳ と、実行中・待機中のジョブの数。押すと、ジョブの一覧をポップオーバーで開く。ジョブが無ければ出さない。
function JobsButton() {
  const { jobs } = useJobs();
  const { navigate } = useNavigation();
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const active = jobs.filter(isActiveJob);
  const shown = open && active.length > 0;

  // ポップオーバーの外を押すか Esc を押すと閉じる。
  useEffect(() => {
    if (!shown) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [shown]);

  if (active.length === 0) {
    return null;
  }
  return (
    <div className="app-jobs" ref={root}>
      <button
        type="button"
        className="pg-jobs"
        aria-label={`実行中・待機中のジョブ ${active.length} 件`}
        aria-expanded={shown}
        onClick={() => {
          setOpen(!shown);
        }}
      >
        <RefreshCw
          className="pg-icon"
          aria-hidden="true"
          size={14}
          strokeWidth={2.4}
        />
        {active.length}
      </button>
      {shown && (
        <div
          className="pg-pop pg-jobs-pop app-jobs-pop"
          role="dialog"
          aria-label="ジョブ"
        >
          <h2>ジョブ</h2>
          {active.map((job) => {
            const running = job.status === "running";
            const Icon = running ? LoaderCircle : Clock;
            return (
              <div
                key={job.job_id}
                className={`pg-job${running ? "" : " pg-job--wait"}`}
              >
                <Icon
                  className={`pg-icon${running ? " pg-spin" : ""}`}
                  aria-hidden="true"
                  size={16}
                  strokeWidth={2.2}
                />
                <div>
                  <div className="pg-job-name">{jobTypeName(job.type)}</div>
                  {job.target_title !== null && (
                    <div className="pg-job-target">{job.target_title}</div>
                  )}
                </div>
                <span className="pg-job-state">
                  {running ? "実行中" : "待機中"}
                </span>
              </div>
            );
          })}
          <div className="pg-jobs-pop-foot">
            AI のジョブは 1 件ずつ順に実行します。失敗したジョブは
            <a
              href="#"
              onClick={(event: MouseEvent) => {
                event.preventDefault();
                setOpen(false);
                navigate({ name: "settings" });
              }}
            >
              設定画面
            </a>
            から再実行できます。
          </div>
        </div>
      )}
    </div>
  );
}
