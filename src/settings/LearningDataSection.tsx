// 設定画面の「学習データ」の区分。決まりは documents/spec/screens/settings-screen.md「設定項目」「リセット操作」、
// documents/spec/architecture/commands/learning-record.md・settings.md・jobs.md。
// 配置は design-system/ui-design/Settings.dc.html と ResetDialog.dc.html。
import {
  CircleAlert,
  FolderOpen,
  SquareArrowOutUpRight,
  TriangleAlert,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { asCommandError, commandErrorMessage } from "../commands/error";
import { retryJob } from "../commands/jobs";
import type { Job, JobFailureCategory } from "../commands/jobs";
import {
  listUnreadableRecords,
  rebuildAnalysis,
  resetAll,
  resetAnalysis,
} from "../commands/learningRecord";
import type { UnreadableRecord } from "../commands/learningRecord";
import { openInOs } from "../commands/settings";
import type { OpenTarget } from "../commands/settings";
import { useJobs } from "../jobs/JobsProvider";
import { jobFailureMessage, jobTypeName } from "../jobs/jobText";
import { Row, Section } from "./SettingsParts";

const ICON = { size: 14, strokeWidth: 2.4, "aria-hidden": true } as const;
const LIST_ICON = { size: 16, strokeWidth: 2.2, "aria-hidden": true } as const;

const CATEGORY_LABEL: Record<JobFailureCategory, string> = {
  not_logged_in: "未ログイン",
  rate_limited: "利用上限",
  timeout: "タイムアウト",
  invalid_output: "出力不正",
  other: "その他",
};

type Notice = { kind: "info" | "error"; text: string };

export function LearningDataSection() {
  const { jobs, refreshJobs } = useJobs();
  const [notice, setNotice] = useState<Notice | null>(null);
  const [records, setRecords] = useState<UnreadableRecord[]>([]);
  const [dialog, setDialog] = useState<"analysis" | "all" | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const loadRecords = useCallback(() => {
    listUnreadableRecords()
      .then((result) => {
        if (alive.current) {
          setRecords(result.records);
        }
      })
      .catch((error: unknown) => {
        console.error("list_unreadable_records に失敗した", error);
      });
  }, []);
  useEffect(() => {
    loadRecords();
  }, [loadRecords]);

  // generate のジョブは出さない。生成の失敗は生成問題一覧で扱う（ADR 0310）。
  const failed = jobs.filter(
    (job) => job.status === "failed" && job.type !== "generate",
  );

  const open = (target: OpenTarget, fileName: string | null, name: string) => {
    setNotice(null);
    openInOs(target, fileName).catch((error: unknown) => {
      console.error("open_in_os に失敗した", error);
      const code = asCommandError(error)?.code;
      setNotice({
        kind: "error",
        text:
          code === "not_found"
            ? `${name}がまだありません。`
            : `${name}を開けませんでした。`,
      });
    });
  };

  const rebuild = () => {
    setNotice(null);
    rebuildAnalysis().then(
      () => {
        setNotice({
          kind: "info",
          text: "分析の再構築のジョブを登録しました。ヘッダーのジョブの一覧で進み具合を確かめられます。",
        });
      },
      (error: unknown) => {
        console.error("rebuild_analysis に失敗した", error);
        setNotice({ kind: "error", text: commandErrorMessage(error) });
      },
    );
  };

  const reset = (kind: "analysis" | "all") => {
    setBusy(true);
    setNotice(null);
    (kind === "all" ? resetAll() : resetAnalysis()).then(
      async () => {
        await refreshJobs();
        loadRecords();
        if (alive.current) {
          setBusy(false);
          setDialog(null);
          setNotice({
            kind: "info",
            text:
              kind === "all"
                ? "学習履歴をすべてリセットしました。"
                : "分析をリセットしました。",
          });
        }
      },
      (error: unknown) => {
        console.error("リセットに失敗した", error);
        if (alive.current) {
          setBusy(false);
          setDialog(null);
          setNotice({ kind: "error", text: commandErrorMessage(error) });
        }
      },
    );
  };

  const retry = (job: Job) => {
    setNotice(null);
    retryJob(job.job_id).then(
      () => refreshJobs(),
      (error: unknown) => {
        console.error("retry_job に失敗した", error);
        setNotice({ kind: "error", text: commandErrorMessage(error) });
      },
    );
  };

  return (
    <Section id="s-data" title="学習データ">
      {notice !== null && (
        <p role={notice.kind === "error" ? "alert" : "status"}>{notice.text}</p>
      )}
      <Row
        title="学習記録"
        help={
          <>
            AI が演習ごとに作った記録です。<code>records/</code> を OS
            の既定のアプリで開きます。
          </>
        }
      >
        <button
          type="button"
          className="pg-btn"
          aria-label="学習記録をエディタで開く"
          onClick={() => {
            open("records", null, "学習記録のフォルダ");
          }}
        >
          <FolderOpen className="pg-icon" {...ICON} />
          エディタで開く
        </button>
      </Row>
      <Row
        title="分析ファイル"
        help={
          <>
            得意・苦手の分析です。<code>analysis/analysis.md</code> を開きます。
          </>
        }
      >
        <button
          type="button"
          className="pg-btn"
          aria-label="分析ファイルをエディタで開く"
          onClick={() => {
            open("analysis", null, "分析ファイル");
          }}
        >
          <SquareArrowOutUpRight className="pg-icon" {...ICON} />
          エディタで開く
        </button>
      </Row>
      <Row
        title="分析を再構築"
        help="すべての学習記録から、分析ファイルを作り直します。バックグラウンドのジョブとして実行します。"
      >
        <button type="button" className="pg-btn" onClick={rebuild}>
          再構築
        </button>
      </Row>
      <Row
        title="分析のみリセット"
        help="分析ファイルを初期の状態に戻します。学習記録は残ります。"
      >
        <button
          type="button"
          className="pg-btn"
          onClick={() => {
            setDialog("analysis");
          }}
        >
          分析をリセット
        </button>
      </Row>
      <Row
        title="学習履歴をすべてリセット"
        help="試行ログ・学習記録・分析・進捗・下書きを削除します。生成した問題は残ります。"
      >
        <button
          type="button"
          className="pg-btn"
          onClick={() => {
            setDialog("all");
          }}
        >
          すべてリセット
        </button>
      </Row>
      <Row
        title="失敗したジョブ"
        help="再実行を 3 回しても失敗し、止まっているジョブです。"
        below={
          failed.length > 0 && (
            <ul className="settings-sublist" aria-label="失敗したジョブ">
              {failed.map((job) => (
                <FailedJobItem key={job.job_id} job={job} onRetry={retry} />
              ))}
            </ul>
          )
        }
      >
        <span className="pg-count">
          <b>{failed.length}</b> 件
        </span>
      </Row>
      <Row
        title="読み込めない学習記録"
        help="先頭の設定（frontmatter）を解析できず、分析の集計から外している記録です。"
        below={
          records.length > 0 && (
            <ul className="settings-sublist" aria-label="読み込めない学習記録">
              {records.map((record) => (
                <li key={record.file_name}>
                  <TriangleAlert
                    className="pg-icon settings-sub-warn"
                    {...LIST_ICON}
                  />
                  <div className="settings-sub-main">
                    <b>
                      <code>records/{record.file_name}</code>
                    </b>
                    <span>{record.reason}</span>
                  </div>
                  <button
                    type="button"
                    className="pg-btn pg-btn--sm pg-btn--outline"
                    aria-label={`${record.file_name}をエディタで開く`}
                    onClick={() => {
                      open("record", record.file_name, record.file_name);
                    }}
                  >
                    エディタで開く
                  </button>
                </li>
              ))}
            </ul>
          )
        }
      >
        <span className="pg-count">
          <b>{records.length}</b> 件
        </span>
      </Row>
      {dialog !== null && (
        <ResetDialog
          kind={dialog}
          busy={busy}
          onCancel={() => {
            setDialog(null);
          }}
          onConfirm={() => {
            reset(dialog);
          }}
        />
      )}
    </Section>
  );
}

function FailedJobItem({
  job,
  onRetry,
}: {
  job: Job;
  onRetry: (job: Job) => void;
}) {
  const target = [jobTypeName(job.type), job.target_title]
    .filter((part) => part !== null)
    .join(" ・ ");
  const category = job.last_error?.category ?? "other";
  const detail =
    category === "other" ? (job.last_error?.detail?.trim() ?? "") : "";
  return (
    <li>
      <CircleAlert className="pg-icon settings-sub-ng" {...LIST_ICON} />
      <div className="settings-sub-main">
        <b>{target}</b>
        <span>
          {CATEGORY_LABEL[category]}：{jobFailureMessage(job.last_error)}
        </span>
        {detail !== "" && (
          <details className="settings-field-detail">
            <summary>詳細</summary>
            <pre>{detail}</pre>
          </details>
        )}
      </div>
      <button
        type="button"
        className="pg-btn pg-btn--sm pg-btn--outline"
        aria-label={`${target}を再実行`}
        onClick={() => {
          onRetry(job);
        }}
      >
        再実行
      </button>
    </li>
  );
}

const CONFIRM_TEXT = "リセット";

// リセットの確認ダイアログ（design-system/progrust/components/Dialog）。「すべてリセット」は、「リセット」と入力するまで
// 実行できない。Esc と幕のクリックで閉じ、開いたら最初の入力欄（なければキャンセル）にフォーカスを移す。
function ResetDialog({
  kind,
  busy,
  onCancel,
  onConfirm,
}: {
  kind: "analysis" | "all";
  busy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    (inputRef.current ?? cancelRef.current)?.focus();
  }, []);
  const all = kind === "all";
  const ready = !all || typed === CONFIRM_TEXT;

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !busy) {
      event.stopPropagation();
      onCancel();
    }
  };
  const handleScrimClick = (event: MouseEvent) => {
    if (event.target === event.currentTarget && !busy) {
      onCancel();
    }
  };

  return (
    <div
      className="pg-scrim settings-overlay"
      onClick={handleScrimClick}
      onKeyDown={handleKeyDown}
    >
      <div
        className="pg-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="reset-title"
        aria-describedby="reset-desc"
      >
        <h2 id="reset-title">
          {all
            ? "学習履歴をすべてリセットしますか？"
            : "分析をリセットしますか？"}
        </h2>
        <p id="reset-desc">
          {all
            ? "試行ログ・学習記録・分析・進捗・下書きを削除し、すべてのレッスンが未着手に戻ります。生成した問題は残ります。この操作は取り消せません。"
            : "分析ファイルを初期の状態に戻します。学習記録は残ります。実行中の分析のジョブは止めて、リセットの後にやり直します。"}
        </p>
        {all && (
          <div className="pg-field">
            <label htmlFor="reset-confirm">
              確認のため「{CONFIRM_TEXT}」と入力してください
            </label>
            <input
              id="reset-confirm"
              ref={inputRef}
              className="pg-input"
              autoComplete="off"
              placeholder={CONFIRM_TEXT}
              value={typed}
              disabled={busy}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
            />
          </div>
        )}
        <div className="pg-dialog-actions">
          <button
            type="button"
            className="pg-btn"
            ref={cancelRef}
            disabled={busy}
            onClick={onCancel}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="pg-btn pg-btn--danger"
            disabled={busy || !ready}
            onClick={onConfirm}
          >
            {all ? "すべてリセット" : "分析をリセット"}
          </button>
        </div>
      </div>
    </div>
  );
}
