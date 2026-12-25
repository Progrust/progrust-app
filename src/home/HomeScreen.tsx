// トップページ。画面の配置は design-system/ui-design/Main.dc.html、
// 決まりは documents/spec/screens/top-page.md。
import { CircleAlert, Check, ListChecks } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import type { MouseEvent, ReactNode } from "react";
import {
  chapterBadge,
  chapterColor,
  findLesson,
  numberChapters,
} from "../chapterNumbers";
import { listChapters } from "../commands/content";
import type { ChapterList } from "../commands/content";
import { getDashboard } from "../commands/learningRecord";
import type { Dashboard, ElementSummary } from "../commands/learningRecord";
import {
  CargoBanner,
  ClangBanner,
  ClaudeBanner,
  CratesBanner,
  useEnvironmentStatus,
} from "../environment";
import { Markdown } from "../markdown/Markdown";
import { useNavigation } from "../router";
import "./home.css";

const EMPTY_ANALYSIS = "演習に正解すると、ここに分析が表示されます";
const UNREADABLE_ANALYSIS = "分析ファイルを読み込めません";

// ダッシュボードと章の並びを読み込んで、トップページを表示する。
export function HomeScreen() {
  const [data, setData] = useState<{
    dashboard: Dashboard;
    chapters: ChapterList;
  } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let cancelled = false;
    Promise.all([getDashboard(), listChapters()]).then(
      ([dashboard, chapters]) => {
        if (!cancelled) {
          setData({ dashboard, chapters });
        }
      },
      () => {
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
      <main className="pgx-home">
        <p role="alert">トップページを読み込めませんでした。</p>
      </main>
    );
  }
  if (data === null) {
    return <main className="pgx-home" aria-busy="true" />;
  }
  return <Home dashboard={data.dashboard} chapters={data.chapters} />;
}

export function Home({
  dashboard,
  chapters,
  today,
}: {
  dashboard: Dashboard;
  chapters: ChapterList;
  // 学習ペースの週の初日を求める日。省略すると、いまの日。
  today?: Date;
}) {
  const { navigate } = useNavigation();
  const environment = useEnvironmentStatus();
  const numbered = useMemo(() => numberChapters(chapters.chapters), [chapters]);
  const next = dashboard.next_lesson;
  const found = next === null ? null : findLesson(numbered, next.lesson_id);
  const openLessons = (event: MouseEvent) => {
    event.preventDefault();
    navigate({ name: "lessons" });
  };

  let hero: ReactNode;
  if (next === null) {
    hero = (
      <section className="pg-hero pgx-hero-done" aria-label="次にやること">
        <div className="pg-emblem">
          <Check aria-hidden="true" size={36} strokeWidth={2.8} />
        </div>
        <div className="pg-hero-body">
          <p className="pg-hero-eyebrow">
            {dashboard.lesson_counts.completed} /{" "}
            {dashboard.lesson_counts.total} レッスン完了
          </p>
          <h1 className="pg-hero-title">すべてのレッスンを完了しました</h1>
          <p className="pg-hero-desc">
            苦手な要素を中心に、AI が新しい演習問題を作れます。
          </p>
        </div>
        <button
          type="button"
          className="pg-btn pg-btn--accent pg-btn--xl"
          onClick={() => navigate({ name: "generationSettings" })}
        >
          問題を生成する
        </button>
      </section>
    );
  } else if (found === null) {
    hero = <p role="alert">次のレッスンを読み込めませんでした。</p>;
  } else {
    const { lesson, number } = found.lesson;
    const minutes =
      lesson.estimated_minutes === null
        ? ""
        : `目安 ${lesson.estimated_minutes} 分。`;
    hero = (
      <section
        className="pg-hero"
        data-chapter={found.chapter.color}
        aria-label="次のレッスン"
      >
        <div className="pg-emblem">
          <small>{found.chapter.label}</small>
          <b>{number}</b>
        </div>
        <div className="pg-hero-body">
          <p className="pg-hero-eyebrow">
            次のレッスン{"　"}
            {next.chapter_title}
          </p>
          <h1 className="pg-hero-title">{next.title}</h1>
          <p className="pg-hero-desc">
            {next.summary}
            {minutes}
          </p>
        </div>
        <button
          type="button"
          className="pg-btn pg-btn--accent pg-btn--xl"
          onClick={() =>
            navigate(
              lesson.kind === "chapter_review"
                ? { name: "exercise", lessonId: next.lesson_id }
                : { name: "video", lessonId: next.lesson_id },
            )
          }
        >
          {next.started ? "続きから" : "始める"}
        </button>
      </section>
    );
  }

  const analysisMessage =
    dashboard.analysis.state === "unreadable"
      ? UNREADABLE_ANALYSIS
      : EMPTY_ANALYSIS;
  const hasAnalysis = dashboard.analysis.state === "ok";

  return (
    <main className="pgx-home">
      {environment !== null && (
        <div className="pgx-banners">
          <CargoBanner cargo={environment.cargo} />
          <ClangBanner clang={environment.clang} />
          <CratesBanner crates={environment.crates} where="home" />
          <ClaudeBanner claude={environment.claude} />
        </div>
      )}
      <div className="pgx-home-row pgx-home-top">
        {hero}
        <section className="pg-panel pgx-summary" aria-label="総評">
          <h2>総評</h2>
          {hasAnalysis ? (
            dashboard.analysis.summary_md !== null && (
              <div className="pgx-summary-body">
                <Markdown source={dashboard.analysis.summary_md} />
              </div>
            )
          ) : (
            <div className="pg-panel-empty">
              <p>{analysisMessage}</p>
            </div>
          )}
        </section>
      </div>

      <section className="pgx-chapter-progress" aria-label="章ごとの進み具合">
        <div className="pgx-chapter-progress-head">
          <h2>章ごとの進み具合</h2>
          <span>
            <b>{dashboard.lesson_counts.completed}</b> /{" "}
            {dashboard.lesson_counts.total} レッスン完了
          </span>
        </div>
        <nav className="pg-tiles" aria-label="章の一覧">
          {dashboard.chapters.map((count) => (
            <ChapterTileView
              key={count.id}
              count={count}
              current={next !== null && next.chapter_id === count.id}
              onOpen={openLessons}
            />
          ))}
          <a className="pg-tile pg-tile--more" href="#" onClick={openLessons}>
            レッスン一覧を開く
          </a>
        </nav>
      </section>

      {hasAnalysis && (
        <div className="pgx-home-row pgx-home-fill">
          <AttentionPanel analysis={dashboard.analysis} numbered={numbered} />
          <PacePanel
            weeks={dashboard.analysis.last_4_weeks}
            today={today ?? new Date()}
          />
        </div>
      )}
      {dashboard.analysis.state === "unreadable" && (
        <div className="pg-banner pg-banner--ng" role="alert">
          <CircleAlert
            className="pg-icon"
            aria-hidden="true"
            size={16}
            strokeWidth={2.2}
          />
          <p>
            <b>分析ファイルを読み込めません。</b>
            analysis.md
            の先頭の設定（frontmatter）を解析できませんでした。設定画面の「分析を再構築」で、学習記録から作り直せます。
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
      {dashboard.analysis.state === "none" && (
        <section className="pg-panel pgx-home-fill" aria-label="学習の分析">
          <h2>学習の分析</h2>
          <div className="pg-panel-empty">
            <span className="pg-empty-icon">
              <ListChecks aria-hidden="true" size={18} strokeWidth={2.2} />
            </span>
            <p>{analysisMessage}</p>
            <p className="pgx-muted pgx-home-note">
              苦手な要素・復習するとよい要素・学習ペースを、AI
              が学習記録から分析します。
            </p>
          </div>
        </section>
      )}
    </main>
  );
}

// 章の番号と言語は、get_dashboard の chapters[] の number・language を使う。
function ChapterTileView({
  count,
  current,
  onOpen,
}: {
  count: Dashboard["chapters"][number];
  current: boolean;
  onOpen: (event: MouseEvent) => void;
}) {
  const preparing = count.total === 0;
  const percent = preparing
    ? 0
    : Math.round((count.completed / count.total) * 100);
  return (
    <a
      className="pg-tile"
      href="#"
      data-chapter={chapterColor(count.number)}
      aria-current={current ? "true" : undefined}
      onClick={onOpen}
    >
      <div className="pg-tile-head">
        <span className="pg-badge">
          {chapterBadge(count.language, count.number)}
        </span>
        <span className="pg-tile-name">{count.title}</span>
        {current && <span className="pg-tile-state">学習中</span>}
      </div>
      <div className="pg-tile-foot">
        <div className="pg-progress">
          <span style={{ width: `${percent}%` }} />
        </div>
        <span className="pg-tile-count">
          {preparing ? "準備中" : `${count.completed}/${count.total}`}
        </span>
      </div>
    </a>
  );
}

// 気をつけたい要素の行に出す印。
type Mark = { text: string; className: string };

const LEVEL_MARKS: { [level: number]: Mark } = {
  1: { text: "よく間違える", className: "pg-element-note--weak" },
  2: { text: "たまに間違える", className: "pg-element-note--unsure" },
};
const REGRESSED_MARK: Mark = { text: "定着度が低下", className: "" };
const REVIEW_DUE_MARK: Mark = { text: "復習推奨", className: "" };

type AttentionRow = { element: ElementSummary; mark: Mark };

// 苦手分野、定着度が低下した要素、復習推奨の順に並べ、同じ要素は最初に出たところの 1 行にまとめる
// （documents/spec/screens/top-page.md、ADR 0298）。各配列の中の順は、バックエンドが決めた順のまま。
function attentionRows(analysis: Dashboard["analysis"]): AttentionRow[] {
  const rows: AttentionRow[] = [];
  const seen = new Set<string>();
  const add = (
    elements: ElementSummary[],
    markOf: (e: ElementSummary) => Mark,
  ) => {
    for (const element of elements) {
      if (!seen.has(element.id)) {
        seen.add(element.id);
        rows.push({ element, mark: markOf(element) });
      }
    }
  };
  add(
    analysis.weak_elements,
    (e) =>
      LEVEL_MARKS[e.level] ?? {
        text: "苦手",
        className: "pg-element-note--weak",
      },
  );
  add(analysis.regressed_elements, () => REGRESSED_MARK);
  add(analysis.review_due_elements, () => REVIEW_DUE_MARK);
  return rows;
}

function AttentionPanel({
  analysis,
  numbered,
}: {
  analysis: Dashboard["analysis"];
  numbered: ReturnType<typeof numberChapters>;
}) {
  const { navigate } = useNavigation();
  const rows = attentionRows(analysis);
  const lastRowStart = Math.floor((rows.length - 1) / 2) * 2;
  return (
    <section className="pg-panel" aria-label="気をつけたい要素">
      <div className="pgx-panel-head">
        <h2>気をつけたい要素</h2>
      </div>
      {rows.length === 0 ? (
        <div className="pg-panel-empty">
          <p>いまは、気をつけたい要素はありません</p>
        </div>
      ) : (
        <ul className="pg-elements pgx-elements">
          {rows.map(({ element, mark }, index) => {
            const chapter = numbered.find(
              (item) => item.chapter.id === element.chapter_id,
            );
            return (
              <li key={element.id}>
                <a
                  className="pg-element"
                  href="#"
                  style={
                    index >= lastRowStart ? { borderBottom: 0 } : undefined
                  }
                  onClick={(event) => {
                    event.preventDefault();
                    navigate({
                      name: "generationSettings",
                      initial: { elements: [element.id] },
                    });
                  }}
                >
                  <span
                    className="pg-badge"
                    data-chapter={
                      chapter === undefined ? undefined : chapter.color
                    }
                  >
                    {chapter === undefined ? "" : chapter.badge}
                  </span>
                  <span>{element.name}</span>
                  <span className="pgx-element-notes">
                    {element.provisional && (
                      <span className="pg-element-note">データ不足</span>
                    )}
                    <span
                      className={`pg-element-note ${mark.className}`.trim()}
                    >
                      {mark.text}
                    </span>
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

const PACE_BAR_MAX_PX = 72;

// 今日を含む週の月曜日から 1 週ずつさかのぼった 4 週の初日を、古い順に「月/日」で返す。
function weekStarts(today: Date, count: number): string[] {
  const monday = new Date(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  return Array.from({ length: count }, (_, index) => {
    const start = new Date(monday);
    start.setDate(start.getDate() - 7 * (count - 1 - index));
    return `${start.getMonth() + 1}/${start.getDate()}`;
  });
}

function PacePanel({ weeks, today }: { weeks: number[]; today: Date }) {
  const starts = weekStarts(today, weeks.length);
  const max = Math.max(0, ...weeks);
  const label = weeks
    .map((count, index) =>
      index === weeks.length - 1 ? `今週${count}件` : `${count}件`,
    )
    .join("、");
  return (
    <section className="pg-panel" aria-label="学習ペース">
      <h2>
        学習ペース{" "}
        <span className="pgx-pace-note">直近 {weeks.length} 週の記録数</span>
      </h2>
      <div
        className="pg-pace pgx-pace"
        role="img"
        aria-label={`直近${weeks.length}週の記録数。${label}`}
      >
        {weeks.map((count, index) => {
          const now = index === weeks.length - 1;
          return (
            <div key={index} className={now ? "is-now" : undefined}>
              <b>{count}</b>
              <i
                style={{
                  height: `${max === 0 ? 0 : (count / max) * PACE_BAR_MAX_PX}px`,
                }}
              />
              <small>{now ? "今週" : starts[index]}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}
