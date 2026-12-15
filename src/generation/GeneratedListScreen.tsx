// 生成問題一覧。画面の配置は design-system/ui-design/GenList.dc.html・GenEmpty.dc.html、
// 決まりは documents/spec/screens/generation-screens.md「生成問題一覧」と
// documents/spec/exercise-generation/list-and-exercise.md。
import { CircleAlert, Loader, Plus, Trash2, Wand2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";
import { chapterBadge, chapterColor } from "../chapterNumbers";
import { commandErrorMessage } from "../commands/error";
import {
  deleteGenerated,
  getGenerationOptions,
  listGenerated,
  requestGeneration,
} from "../commands/generation";
import type { GeneratedItem, GenerationOptions } from "../commands/generation";
import { listenJobUpdated } from "../commands/jobs";
import { useEnvironmentStatus } from "../environment/useEnvironmentStatus";
import { useJobs } from "../jobs/JobsProvider";
import { useNavigation } from "../router";
import {
  GenerationToolBanners,
  generationToolsMissing,
} from "./GenerationToolBanners";
import "./generation.css";

// 日時（RFC 3339）を「10/31 15:10」の形にする。読めない値は、そのまま返す。
function formatDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${date.getMonth() + 1}/${date.getDate()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

type ElementInfo = { name: string; chapterNumber: number };

// 要素の ID から、名前と章の番号を引く表。
function elementTable(options: GenerationOptions | null) {
  const table = new Map<string, ElementInfo>();
  options?.chapters.forEach((chapter, index) => {
    for (const element of chapter.elements) {
      table.set(element.id, {
        name: element.name,
        chapterNumber: index + 1,
      });
    }
  });
  return table;
}

export function GeneratedListScreen() {
  const { navigate } = useNavigation();
  const { refreshJobs } = useJobs();
  // 生成に要るツールが見つからないときは、「再生成」を無効にする（ADR 0329）。
  const { noClaude, noCargo, unavailable } = generationToolsMissing(
    useEnvironmentStatus(),
  );
  const [items, setItems] = useState<GeneratedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [options, setOptions] = useState<GenerationOptions | null>(null);
  // 確認ダイアログで削除を尋ねている問題。
  const [deleting, setDeleting] = useState<GeneratedItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // 再生成を呼んでいる問題の ID。
  const [regenerating, setRegenerating] = useState<string | null>(null);
  const [regenerateError, setRegenerateError] = useState<{
    id: string;
    message: string;
  } | null>(null);
  const alive = useRef(true);

  const reload = useCallback(async () => {
    try {
      const list = await listGenerated();
      if (alive.current) {
        setItems(list.items);
        setFailed(false);
      }
    } catch (error) {
      console.error("list_generated に失敗した", error);
      if (alive.current) {
        setFailed(true);
      }
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    // 取りこぼさないよう、受け取りを始めてから読む。
    let stop: (() => void) | null = null;
    let cancelled = false;
    listenJobUpdated(() => {
      void reload();
    }).then(
      (unlisten) => {
        if (cancelled) {
          unlisten();
        } else {
          stop = unlisten;
          void reload();
        }
      },
      (error: unknown) => {
        console.error("job_updated の受け取りを始められなかった", error);
        void reload();
      },
    );
    return () => {
      cancelled = true;
      stop?.();
    };
  }, [reload]);

  // 要素の名前と章の番号を引くために読む。読めなくても、要素の ID を出して続ける。
  useEffect(() => {
    getGenerationOptions().then(
      (loaded) => {
        if (alive.current) {
          setOptions(loaded);
        }
      },
      (error: unknown) => {
        console.error("get_generation_options に失敗した", error);
      },
    );
  }, []);

  const elements = elementTable(options);

  const confirmDelete = () => {
    if (deleting === null || deleteBusy) {
      return;
    }
    setDeleteBusy(true);
    setDeleteError(null);
    deleteGenerated(deleting.meta.generation_id).then(
      async () => {
        if (!alive.current) {
          return;
        }
        setDeleting(null);
        setDeleteBusy(false);
        await Promise.all([reload(), refreshJobs()]);
      },
      (error: unknown) => {
        console.error("delete_generated に失敗した", error);
        if (alive.current) {
          setDeleteError(commandErrorMessage(error));
          setDeleteBusy(false);
          // 状態が変わっていることがあるので、一覧を読み直す。
          void reload();
        }
      },
    );
  };

  const regenerate = (item: GeneratedItem) => {
    if (regenerating !== null || unavailable) {
      return;
    }
    const id = item.meta.generation_id;
    setRegenerating(id);
    setRegenerateError(null);
    requestGeneration(item.meta.settings).then(
      async () => {
        if (!alive.current) {
          return;
        }
        setRegenerating(null);
        await Promise.all([reload(), refreshJobs()]);
      },
      (error: unknown) => {
        console.error("request_generation に失敗した", error);
        if (alive.current) {
          setRegenerateError({ id, message: commandErrorMessage(error) });
          setRegenerating(null);
        }
      },
    );
  };

  const openSettings = () => navigate({ name: "generationSettings" });

  return (
    <main className="gen-list-wrap">
      <div className="gen-list-head">
        <div>
          <h1>生成問題</h1>
          <p>
            学習の分析をもとに、AI
            が作った演習問題です。新しい順に並べています。
          </p>
        </div>
        <div className="gen-list-head-end">
          <button
            type="button"
            className="pg-btn pg-btn--accent pg-btn--lg"
            onClick={openSettings}
          >
            <Plus
              className="pg-icon"
              aria-hidden="true"
              size={16}
              strokeWidth={2.4}
            />
            新しい問題を生成
          </button>
        </div>
      </div>

      {items?.some((i) => i.meta.status === "failed") === true && (
        <GenerationToolBanners
          noClaude={noClaude}
          noCargo={noCargo}
          what="失敗した問題は再生成できません。"
        />
      )}

      {failed && items === null && (
        <p role="alert">生成問題を読み込めませんでした。</p>
      )}
      {items !== null && items.length === 0 && (
        <section className="pg-empty" aria-label="生成問題がありません">
          <span className="pg-empty-icon">
            <Wand2
              className="pg-icon"
              aria-hidden="true"
              size={20}
              strokeWidth={2.2}
            />
          </span>
          <h2>まだ生成した問題はありません</h2>
          <p>
            苦手な要素や復習したい要素を選ぶと、AI
            がその要素を使う演習問題を作ります。
            <br />
            生成には数分かかります。そのあいだもレッスンを続けられます。
          </p>
          <button
            type="button"
            className="pg-btn pg-btn--accent pg-btn--lg"
            onClick={openSettings}
          >
            新しい問題を生成
          </button>
        </section>
      )}
      {items !== null && items.length > 0 && (
        <ul className="pg-gen-list">
          {items.map((item) => (
            <li key={item.meta.generation_id}>
              <GeneratedRow
                item={item}
                elements={elements}
                regenerating={regenerating === item.meta.generation_id}
                regenerateUnavailable={unavailable}
                regenerateError={
                  regenerateError?.id === item.meta.generation_id
                    ? regenerateError.message
                    : null
                }
                onOpen={() =>
                  navigate({
                    name: "exercise",
                    lessonId: `gen-${item.meta.generation_id}`,
                  })
                }
                onSame={() =>
                  navigate({
                    name: "generationSettings",
                    initial: { settings: item.meta.settings },
                  })
                }
                onRegenerate={() => regenerate(item)}
                onDelete={() => {
                  setDeleteError(null);
                  setDeleting(item);
                }}
              />
            </li>
          ))}
        </ul>
      )}

      {deleting !== null && (
        <DeleteDialog
          item={deleting}
          busy={deleteBusy}
          error={deleteError}
          onCancel={() => setDeleting(null)}
          onConfirm={confirmDelete}
        />
      )}
    </main>
  );
}

function DifficultyMeter({ difficulty }: { difficulty: number }) {
  return (
    <span className="pg-diff">
      <span className="pg-meter" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => (
          <i key={i} className={i <= difficulty ? "on" : ""} />
        ))}
      </span>
      難易度 {difficulty}
    </span>
  );
}

function GeneratedRow({
  item,
  elements,
  regenerating,
  regenerateUnavailable,
  regenerateError,
  onOpen,
  onSame,
  onRegenerate,
  onDelete,
}: {
  item: GeneratedItem;
  elements: Map<string, ElementInfo>;
  regenerating: boolean;
  regenerateUnavailable: boolean;
  regenerateError: string | null;
  onOpen: () => void;
  onSame: () => void;
  onRegenerate: () => void;
  onDelete: () => void;
}) {
  const { meta } = item;
  const generating = meta.status === "generating";
  const ready = meta.status === "ready";
  const failedStatus = meta.status === "failed";
  const title =
    meta.title ??
    (generating ? "問題を生成しています" : "問題を生成できませんでした");
  // ready の問題は lesson.json の要素、それ以外は生成設定で選んだ要素。
  const ids = ready
    ? [
        ...(item.primary_elements ?? []),
        ...(item.secondary_elements ?? []).filter(
          (id) => !(item.primary_elements ?? []).includes(id),
        ),
      ]
    : meta.settings.elements;
  const deleteLabel = generating
    ? "生成を止めて削除"
    : failedStatus
      ? "失敗した生成を削除"
      : `${title} を削除`;
  const created =
    ready && meta.ready_at !== null ? meta.ready_at : meta.created_at;
  return (
    <div className={`pg-gen${generating ? " pg-gen--busy" : ""}`}>
      <div>
        <p className="pg-gen-title">
          {generating && (
            <span className="pg-status pg-status--wait">
              <Loader
                className="pg-icon pg-spin"
                aria-hidden="true"
                size={12}
                strokeWidth={2.6}
              />
              生成中
            </span>
          )}
          {failedStatus && (
            <span className="pg-status pg-status--ng">
              <CircleAlert
                className="pg-icon"
                aria-hidden="true"
                size={12}
                strokeWidth={2.6}
              />
              失敗
            </span>
          )}
          {ready && meta.completion_count === 0 && (
            <span className="pg-status pg-status--todo">未着手</span>
          )}
          {ready && meta.completion_count > 0 && (
            <span className="pg-status pg-status--done">完了</span>
          )}
          {title}
        </p>
        {generating && (
          <p className="pg-gen-sum">
            生成と検証が終わると、通知でお知らせします。
          </p>
        )}
        {ready && meta.summary !== null && (
          <p className="pg-gen-sum">{meta.summary}</p>
        )}
        <div className="pg-gen-meta">
          <div className="pg-gen-els">
            {ids.map((id) => {
              const info = elements.get(id);
              return (
                <span className="pg-elchip" key={id}>
                  {info !== undefined && (
                    <span
                      className="pg-badge pg-badge--sm"
                      data-chapter={chapterColor(info.chapterNumber)}
                    >
                      {chapterBadge("rust", info.chapterNumber)}
                    </span>
                  )}
                  {info?.name ?? id}
                </span>
              );
            })}
          </div>
          <DifficultyMeter difficulty={meta.settings.difficulty} />
          <span>
            {formatDate(created)} に{ready ? "作成" : "依頼"}
            {ready && meta.completion_count > 0
              ? ` ・ 正解 ${meta.completion_count} 回`
              : ""}
          </span>
          {item.recording && <span>学習記録を作っています</span>}
        </div>
      </div>
      <div className="pg-gen-actions">
        {ready && (
          <button type="button" className="pg-btn" onClick={onOpen}>
            開く
          </button>
        )}
        {ready && (
          <button
            type="button"
            className="pg-btn pg-btn--text"
            onClick={onSame}
          >
            同じ設定で生成
          </button>
        )}
        {failedStatus && (
          <button
            type="button"
            className="pg-btn"
            disabled={regenerating || regenerateUnavailable}
            onClick={onRegenerate}
          >
            再生成
          </button>
        )}
        <button
          type="button"
          className="pg-icon-btn pg-icon-btn--md"
          aria-label={deleteLabel}
          title={
            item.recording
              ? "学習記録を作っている間は削除できません"
              : deleteLabel
          }
          disabled={item.recording}
          onClick={onDelete}
        >
          <Trash2
            className="pg-icon"
            aria-hidden="true"
            size={16}
            strokeWidth={2.2}
          />
        </button>
      </div>
      {failedStatus && (
        <div className="pg-gen-error" role="note">
          <CircleAlert
            className="pg-icon"
            aria-hidden="true"
            size={14}
            strokeWidth={2.4}
          />
          <div>
            {meta.error ?? "生成に失敗しました。"}
            <br />
            <span className="gen-muted">
              「再生成」は同じ設定で新しく生成します。
            </span>
            {regenerateError !== null && (
              <>
                <br />
                <span role="alert">{regenerateError}</span>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// 削除の確認のダイアログ（design-system/progrust/components/Dialog）。Esc と幕のクリックで閉じ、
// 開いたら「キャンセル」にフォーカスを移す。
function DeleteDialog({
  item,
  busy,
  error,
  onCancel,
  onConfirm,
}: {
  item: GeneratedItem;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);
  const generating = item.meta.status === "generating";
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
      className="pg-scrim gen-overlay"
      onClick={handleScrimClick}
      onKeyDown={handleKeyDown}
    >
      <div
        className="pg-dialog"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="delete-generated-title"
        aria-describedby="delete-generated-desc"
      >
        <h2 id="delete-generated-title">
          {generating
            ? "生成を止めて削除しますか？"
            : "この問題を削除しますか？"}
        </h2>
        <p id="delete-generated-desc">
          {generating
            ? "生成を止めて、この問題を削除します。途中までの結果は残りません。"
            : "この問題と書きかけのコードを削除します。学習記録は削除しません。元に戻せません。"}
        </p>
        {error !== null && <p role="alert">{error}</p>}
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
            disabled={busy}
            onClick={onConfirm}
          >
            削除
          </button>
        </div>
      </div>
    </div>
  );
}
