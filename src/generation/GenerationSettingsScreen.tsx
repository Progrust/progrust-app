// 生成設定画面。画面の配置は design-system/ui-design/GenSettings.dc.html、
// 決まりは documents/spec/screens/generation-screens.md「生成設定画面」と documents/spec/exercise-generation/settings.md。
import {
  ChevronDown,
  ChevronLeft,
  TriangleAlert,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import {
  getGenerationOptions,
  requestGeneration,
} from "../commands/generation";
import type {
  GenerationOptionElement,
  GenerationOptions,
  GenerationSettings,
} from "../commands/generation";
import { commandErrorMessage } from "../commands/error";
import { chapterBadge, chapterColor } from "../chapterNumbers";
import { useEnvironmentStatus } from "../environment/useEnvironmentStatus";
import { useNavigation } from "../router";
import {
  DIFFICULTIES,
  DIFFICULTY_TEXT,
  MAX_ELEMENTS,
  MAX_MESSAGE,
  elementsForFocusWeak,
  initialSettings,
  limitMessage,
  messageLength,
} from "./generationForm";
import type { GenerationInitial } from "./generationForm";
import "./generation.css";

// 習熟レベル（0〜4）の表示。
const MASTERY: { cls: string; label: string }[] = [
  { cls: "pg-mastery--none", label: "未学習" },
  { cls: "pg-mastery--weak", label: "よく間違える" },
  { cls: "pg-mastery--unsure", label: "たまに間違える" },
  { cls: "pg-mastery--stable", label: "安定" },
  { cls: "pg-mastery--strong", label: "得意" },
];

// 生成設定画面。initial は、設定の初期値か、選んだ状態にする要素。省略すると get_generation_options の初期値。
export function GenerationSettingsScreen({
  initial,
}: {
  initial?: GenerationInitial;
}) {
  const [options, setOptions] = useState<GenerationOptions | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getGenerationOptions().then(
      (loaded) => {
        if (!cancelled) {
          setOptions(loaded);
        }
      },
      (error: unknown) => {
        console.error("get_generation_options に失敗した", error);
        if (!cancelled) {
          setFailed(true);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  if (failed) {
    return (
      <main className="gen-wrap">
        <p role="alert">生成設定を読み込めませんでした。</p>
      </main>
    );
  }
  if (options === null) {
    return <main className="gen-wrap" aria-busy="true" />;
  }
  return <GenerationSettingsForm options={options} initial={initial} />;
}

function GenerationSettingsForm({
  options,
  initial,
}: {
  options: GenerationOptions;
  initial: GenerationInitial | undefined;
}) {
  const { navigate } = useNavigation();
  const environment = useEnvironmentStatus();
  const noClaude = environment?.claude.status === "not_found";
  const [settings, setSettings] = useState<GenerationSettings>(() =>
    initialSettings(options, initial),
  );
  // 開いている章。選んだ要素のある章を開く。無ければ最初の章を開く。
  const [openChapters, setOpenChapters] = useState<ReadonlySet<string>>(() => {
    const open = new Set(
      options.chapters
        .filter((chapter) =>
          chapter.elements.some((e) => settings.elements.includes(e.id)),
        )
        .map((chapter) => chapter.id),
    );
    if (open.size === 0 && options.chapters.length > 0) {
      open.add(options.chapters[0].id);
    }
    return open;
  });
  const [tipId, setTipId] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const unreadable = options.analysis_state === "unreadable";
  const selected = new Set(settings.elements);
  const full = settings.elements.length >= MAX_ELEMENTS;
  // 選んだ要素の表示用の情報（章の番号付き）。
  const picks = useMemo(() => {
    const byId = new Map<
      string,
      { element: GenerationOptionElement; chapterNumber: number }
    >();
    options.chapters.forEach((chapter, index) => {
      for (const element of chapter.elements) {
        byId.set(element.id, { element, chapterNumber: index + 1 });
      }
    });
    return byId;
  }, [options]);

  const toggleChapter = (id: string) => {
    setOpenChapters((current) => {
      const next = new Set(current);
      if (!next.delete(id)) {
        next.add(id);
      }
      return next;
    });
  };
  const toggleElement = (id: string) => {
    setSettings((current) => {
      if (current.elements.includes(id)) {
        return {
          ...current,
          elements: current.elements.filter((item) => item !== id),
        };
      }
      if (current.elements.length >= MAX_ELEMENTS) {
        return current;
      }
      return { ...current, elements: [...current.elements, id] };
    });
  };

  const submit = () => {
    if (noClaude || submitting) {
      return;
    }
    setSubmitting(true);
    setError(null);
    requestGeneration(settings).then(
      () => {
        navigate({ name: "generated" });
      },
      (reason: unknown) => {
        console.error("request_generation に失敗した", reason);
        setError(commandErrorMessage(reason));
        setSubmitting(false);
      },
    );
  };

  const recommended = options.recommended_difficulty;
  const length = messageLength(settings.message);

  return (
    <main className="gen-wrap">
      <div className="gen-head-block">
        <button
          type="button"
          className="pg-back gen-back"
          onClick={() => navigate({ name: "generated" })}
        >
          <ChevronLeft
            className="pg-icon"
            aria-hidden="true"
            size={14}
            strokeWidth={2.4}
          />
          生成問題一覧
        </button>
        <div className="gen-head">
          <h1>新しい問題を生成</h1>
          <p>
            設定をもとに AI
            が問題を作り、模範解答が判定に通ることを確かめてから一覧に加えます。数分かかります。
          </p>
        </div>
      </div>

      {noClaude && (
        <div className="pg-banner" role="alert">
          <TriangleAlert
            className="pg-icon"
            aria-hidden="true"
            size={16}
            strokeWidth={2.2}
          />
          <p>
            <b>Claude Code が見つかりません。</b>
            問題は生成できません。設定は残しておけます。
          </p>
          <button
            type="button"
            className="pg-btn pg-btn--sm pg-btn--outline"
            onClick={() => navigate({ name: "settings" })}
          >
            設定を開く
          </button>
        </div>
      )}

      <form
        className="pg-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className="pg-form-row">
          <div>
            <h2>苦手分野を中心にする</h2>
            <p>
              分析で苦手とされた要素を初期値として選び、繰り返し躓いているところを克服できる問題にします。
            </p>
          </div>
          <div className="pg-form-ctrl">
            <label className="pg-switch">
              <input
                type="checkbox"
                role="switch"
                aria-label="苦手分野を中心にする"
                checked={settings.focus_weak}
                disabled={!options.focus_weak_available}
                onChange={(event) => {
                  const on = event.target.checked;
                  setSettings((current) => ({
                    ...current,
                    focus_weak: on,
                    elements: elementsForFocusWeak(options, on),
                  }));
                }}
              />
              オン
            </label>
          </div>
        </div>

        <div className="pg-form-row">
          <div>
            <h2>要素</h2>
            <p>
              最大 {MAX_ELEMENTS}{" "}
              件まで選べます。選ばなければ、学習済みの要素から AI
              が選びます。要素名にマウスを重ねると説明を表示します。
            </p>
          </div>
          <div className="pg-form-ctrl">
            {unreadable && (
              <div className="pg-hint gen-unreadable" role="status">
                <span>
                  分析ファイルを読み込めないため、習熟レベルを表示できません。
                </span>
                <button
                  type="button"
                  className="pg-btn pg-btn--sm pg-btn--outline"
                  onClick={() => navigate({ name: "settings" })}
                >
                  設定画面の「分析を再構築」で直せます
                </button>
              </div>
            )}
            <div className="gen-count-row">
              <span className="pg-count">
                <b>{settings.elements.length}</b> / {MAX_ELEMENTS} 件を選択
              </span>
              <button
                type="button"
                className="pg-btn pg-btn--sm pg-btn--text gen-clear"
                disabled={settings.elements.length === 0}
                onClick={() => setSettings({ ...settings, elements: [] })}
              >
                選択をすべて外す
              </button>
            </div>
            <div className="pg-picks" aria-label="選んだ要素">
              {settings.elements.length === 0 ? (
                <span className="pg-pick pg-pick--empty">
                  選んでいません（AI が選びます）
                </span>
              ) : (
                settings.elements.map((id) => {
                  const pick = picks.get(id);
                  const name = pick?.element.name ?? id;
                  return (
                    <span className="pg-pick" key={id}>
                      {pick !== undefined && (
                        <span
                          className="pg-badge pg-badge--sm"
                          data-chapter={chapterColor(pick.chapterNumber)}
                        >
                          {chapterBadge("rust", pick.chapterNumber)}
                        </span>
                      )}
                      {name}
                      <button
                        type="button"
                        aria-label={`${name} を外す`}
                        onClick={() => toggleElement(id)}
                      >
                        <X
                          className="pg-icon"
                          aria-hidden="true"
                          size={13}
                          strokeWidth={2.6}
                        />
                      </button>
                    </span>
                  );
                })
              )}
            </div>
            <div className="pg-acc">
              {options.chapters.map((chapter, index) => {
                const number = index + 1;
                const open = openChapters.has(chapter.id);
                const count = chapter.elements.filter((e) =>
                  selected.has(e.id),
                ).length;
                return (
                  <div className="pg-acc-group" key={chapter.id}>
                    <button
                      type="button"
                      className="pg-acc-head"
                      aria-expanded={open}
                      onClick={() => toggleChapter(chapter.id)}
                    >
                      <span
                        className="pg-badge"
                        data-chapter={chapterColor(number)}
                      >
                        {chapterBadge("rust", number)}
                      </span>
                      <span className="pg-acc-name">
                        第{number}章 {chapter.title}
                      </span>
                      {count > 0 && (
                        <span className="pg-acc-sel">{count} 件選択</span>
                      )}
                      <span className="pg-acc-count">
                        {chapter.elements.length} 要素
                      </span>
                      <ChevronDown
                        className="pg-icon"
                        aria-hidden="true"
                        size={16}
                        strokeWidth={2.2}
                      />
                    </button>
                    {open && (
                      <div className="pg-acc-body">
                        {chapter.elements.map((element) => (
                          <ElementRow
                            key={element.id}
                            element={element}
                            checked={selected.has(element.id)}
                            disabled={full && !selected.has(element.id)}
                            showMastery={!unreadable}
                            tip={tipId === element.id}
                            onTip={(show) =>
                              setTipId((current) =>
                                show
                                  ? element.id
                                  : current === element.id
                                    ? null
                                    : current,
                              )
                            }
                            onToggle={() => toggleElement(element.id)}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        <div className="pg-form-row">
          <div>
            <h2>難易度</h2>
            <p>
              問題の難しさとコードの規模を、5
              段階にまとめたものです。初期値は分析の推奨です。
            </p>
          </div>
          <div className="pg-form-ctrl">
            <div
              className="pg-seg gen-seg"
              role="radiogroup"
              aria-label="難易度"
            >
              {DIFFICULTIES.map((n) => (
                <button
                  key={n}
                  type="button"
                  className="pg-seg-2line"
                  role="radio"
                  aria-checked={settings.difficulty === n}
                  onClick={() => setSettings({ ...settings, difficulty: n })}
                >
                  {n}
                  {n === recommended && (
                    <span className="pg-seg-rec">推奨</span>
                  )}
                </button>
              ))}
            </div>
            <p className="pg-hint">
              <b>難易度 {settings.difficulty}</b>
              <span>{DIFFICULTY_TEXT[settings.difficulty]}</span>
            </p>
          </div>
        </div>

        <div className="pg-form-row">
          <div>
            <h2>AI へのメッセージ</h2>
            <p>任意。ほかの設定より優先されます。</p>
          </div>
          <div className="pg-form-ctrl">
            <div className="pg-field">
              <label htmlFor="gen-msg" className="pg-sr">
                AI へのメッセージ
              </label>
              <textarea
                id="gen-msg"
                className="pg-textarea"
                rows={4}
                placeholder="例: ファイルを 2 つに分ける問題にしてほしい"
                value={settings.message}
                onChange={(event) =>
                  setSettings({
                    ...settings,
                    message: limitMessage(event.target.value),
                  })
                }
              />
              <span className="pg-field-help gen-msg-count">
                {length.toLocaleString("en-US")} /{" "}
                {MAX_MESSAGE.toLocaleString("en-US")} 文字
              </span>
            </div>
          </div>
        </div>

        {error !== null && <p role="alert">{error}</p>}

        <div className="pg-form-foot">
          <span className="gen-foot-note">
            生成しているあいだもレッスンを続けられます。終わると通知でお知らせします。
          </span>
          <button
            type="button"
            className="pg-btn pg-btn--lg"
            onClick={() => navigate({ name: "generated" })}
          >
            キャンセル
          </button>
          <button
            type="submit"
            className="pg-btn pg-btn--ink pg-btn--lg"
            disabled={noClaude || submitting}
          >
            <Wand2
              className="pg-icon"
              aria-hidden="true"
              size={16}
              strokeWidth={2.2}
            />
            生成
          </button>
        </div>
      </form>
    </main>
  );
}

function ElementRow({
  element,
  checked,
  disabled,
  showMastery,
  tip,
  onTip,
  onToggle,
}: {
  element: GenerationOptionElement;
  checked: boolean;
  disabled: boolean;
  showMastery: boolean;
  tip: boolean;
  onTip: (show: boolean) => void;
  onToggle: () => void;
}) {
  const mastery = MASTERY[element.level] ?? MASTERY[0];
  return (
    <div
      className="pg-el"
      onMouseEnter={() => onTip(true)}
      onMouseLeave={() => onTip(false)}
    >
      <label className="pg-check">
        <input
          type="checkbox"
          checked={checked}
          disabled={disabled}
          onChange={onToggle}
          onFocus={() => onTip(true)}
          onBlur={() => onTip(false)}
        />
        <span className="pg-el-name">{element.name}</span>
      </label>
      {showMastery && (
        <span className="pg-el-badges">
          {element.provisional && (
            <span className="pg-mastery-note">データ不足</span>
          )}
          <span className={`pg-mastery ${mastery.cls}`}>
            {element.level > 0 && (
              <span className="pg-meter" aria-hidden="true">
                {[1, 2, 3, 4].map((i) => (
                  <i key={i} className={i <= element.level ? "on" : ""} />
                ))}
              </span>
            )}
            {mastery.label}
          </span>
        </span>
      )}
      {tip && (
        <div className="pg-tip gen-tip" role="tooltip">
          <b>{element.name}</b>
          {element.description}
          <br />
          <code>{element.id}</code>
        </div>
      )}
    </div>
  );
}
