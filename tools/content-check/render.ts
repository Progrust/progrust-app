// 検査「描画」「表紙」（documents/spec/content-guidelines/check-tool.md）。
// 準備中でないレッスンの動画を、画面なしの Chrome で描画する（技術検証は
// documents/verification/issue-7-render-check-in-ci.md）。
//
// - レッスンごとに、入口（render-entry.tsx）を Remotion のバンドラーでバンドルする（render-setup.ts）。
//   レッスン専用の CSS の変換は、アプリの Vite のプラグインと同じものを使う。
// - シーンごとに、最初のフレーム、各文の開始位置のフレーム、最後のフレームを描画する。音声は鳴らさない。
// - 描画で起きたエラー（例外と、ブラウザの console のエラー）を、レッスン・シーン・フレームとともに報告する。
// - 最初のシーンで表示している LessonTitle の数を数え、1 つでないと「表紙」のエラーにする。
// - 前に通ったときから、描画の結果を決めるものが何も変わっていないレッスンは、描画を省く（results.ts）。
//   読んだファイルは、バンドラーが記録したものを使うので、共通部品を変えると、それを使うレッスンはすべて描画し直す。
// - 複数のレッスンとフレームを、並べて描画する。1 本終わるごとに記録するので、途中で止めても、続きから進む。
//
// 台本・音声の長さ・lesson.json・index.tsx のどれかが無いか読めないレッスンは、描画しない
// （「構成」「定義」「台本」「音声」が報告する）。
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import type { HeadlessBrowser } from "@remotion/renderer";
import { numberWithinLanguage } from "../../src/chapterNumbers.ts";
import type {
  Chapter,
  Language,
  LessonDefinition,
  Script,
} from "../../src/commands/content.ts";
import {
  computeTimeline,
  type CueReference,
  type Durations,
  type Timeline,
} from "../../src/video/timeline.ts";
import { isFile, readLessonJson, type LessonEntry } from "./lesson-files.ts";
import {
  bundleLesson,
  firstLine,
  openRenderBrowser,
  ROOT,
} from "./render-setup.ts";
import {
  fileInputs,
  hash,
  isUnchanged,
  modulesKey,
  programKey,
  saveResult,
  type Inputs,
} from "./results.ts";
import type { CheckOptions, Finding } from "./types.ts";
import {
  isRecord,
  readJsonFile,
  readVideoLessons,
  videoPath,
  videoRel,
} from "./video-files.ts";

export const RENDER_CHECK = "描画";
export const COVER_CHECK = "表紙";

const ENTRY = fileURLToPath(new URL("./render-entry.tsx", import.meta.url));
// バンドラーが動かすので、バンドラーの記録にも、このファイルからの import にも出てこないもの。
const CSS_LOADER = fileURLToPath(
  new URL("./render-css-loader.ts", import.meta.url),
);
// 同時に描くフレームの数。測ると、4 より増やしても速くならなかった。
const FRAMES = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
// 同時に進めるレッスンの数。1 本を描いている間に、次の 1 本をバンドルする。
const LESSONS = 2;
// 入口が読み込む、レッスンの video/index.tsx の名前（render-lesson.d.ts）。
export const LESSON_MODULE = "progrust-render-check-lesson";
// 入口が console に出す、表示している LessonTitle の数の印（render-entry.tsx）。
const TITLE_COUNT =
  /^progrust-render-check:lesson-title frame=(\d+) count=(-?\d+)$/;

// render-entry.tsx の RenderProps と同じ形。theme は、静止画を保存するツール（tools/content-stills/）だけが渡す。
export type RenderProps = {
  sceneId: string;
  script: Script;
  durations: Durations;
  cueReference: CueReference;
  lesson: LessonDefinition;
  chapters: Chapter[];
  theme?: "light" | "dark";
};

interface Target {
  entry: LessonEntry;
  props: Omit<RenderProps, "sceneId">;
  timeline: Timeline;
}

function error(
  check: string,
  entry: LessonEntry,
  file: string,
  message: string,
): Finding {
  return {
    severity: "error",
    check,
    file: videoRel(entry, file),
    lesson: entry.id,
    message,
  };
}

// chapters.json を、useLesson() の材料の形（list_chapters の chapters）にする。
// lessonInfo は、章の ID・言語・番号・タイトルと、レッスンの ID の並びだけを使う。
// 章の番号は、アプリ（list_chapters）と同じく、同じ言語の章の中での位置とする。`language` を省いた章は Rust の章。
export function readChapters(contentDir: string): Chapter[] {
  const result = readJsonFile(join(contentDir, "chapters.json"));
  if (result.state !== "ok" || !Array.isArray(result.value)) return [];
  const records = result.value.filter(isRecord);
  const languages = records.map((c): Language =>
    c.language === "c" ? "c" : "rust",
  );
  const numbers = numberWithinLanguage(languages);
  return records.map((c, index) => ({
    id: String(c.id),
    title: String(c.title),
    description: String(c.description),
    language: languages[index],
    number: numbers[index],
    lessons: (Array.isArray(c.lessons) ? c.lessons : []).map((id) => ({
      id: String(id),
      kind: null,
      title: null,
      summary: null,
      estimated_minutes: null,
      in_preparation: false,
    })),
  }));
}

// 描画するレッスンと、描画の前に分かるエラー。
function readTargets(contentDir: string): {
  targets: Target[];
  findings: Finding[];
} {
  const chapters = readChapters(contentDir);
  const targets: Target[] = [];
  const findings: Finding[] = [];
  for (const entry of readVideoLessons(contentDir)) {
    const lesson = readLessonJson(entry);
    const script = readJsonFile(videoPath(entry, "script.json"));
    const durations = readJsonFile(videoPath(entry, "durations.json"));
    const cuePath = videoPath(entry, "cue-reference.json");
    const cues = isFile(cuePath)
      ? readJsonFile(cuePath)
      : ({ state: "ok", value: {} } as const);
    if (
      lesson.state !== "ok" ||
      script.state !== "ok" ||
      durations.state !== "ok" ||
      cues.state !== "ok" ||
      !isRecord(script.value) ||
      !isRecord(durations.value) ||
      !isRecord(cues.value) ||
      !isFile(videoPath(entry, "index.tsx"))
    ) {
      continue;
    }
    const props = {
      script: script.value as Script,
      durations: durations.value as Durations,
      cueReference: cues.value as CueReference,
      lesson: lesson.value as LessonDefinition,
      chapters,
    };
    try {
      const timeline = computeTimeline(
        props.script,
        props.durations,
        props.cueReference,
      );
      targets.push({ entry, props, timeline });
    } catch (e) {
      findings.push(
        error(
          RENDER_CHECK,
          entry,
          "script.json",
          `台本と音声の長さから、シーンと文の位置を決められないので、描画できない: ${firstLine(e)}`,
        ),
      );
    }
  }
  return { targets, findings };
}

// 描画するフレームと、その見出し（最初・文の開始・最後）。
function framesOf(scene: Timeline["scenes"][number]): Map<number, string[]> {
  const frames = new Map<number, string[]>();
  const add = (frame: number, label: string) => {
    frames.set(frame, [...(frames.get(frame) ?? []), label]);
  };
  add(0, "最初");
  for (const sentence of scene.sentences) {
    add(sentence.from, `文 ${sentence.id} の開始`);
  }
  add(scene.durationInFrames - 1, "最後");
  return new Map([...frames].sort(([a], [b]) => a - b));
}

// フレームの一覧の表示。例: 「0（最初）、18（文 m2 の開始）」。
function frameList(frames: [number, string[]][]): string {
  return frames
    .map(([frame, labels]) => `${frame}（${labels.join("・")}）`)
    .join("、");
}

// 同時に動く数を limit までにして、task を動かす関数を作る。
function limiter(limit: number) {
  let running = 0;
  const waiting: (() => void)[] = [];
  return async <T>(task: () => Promise<T>): Promise<T> => {
    if (running >= limit) {
      // 場所は、終わった task から引き継ぐので、running は変わらない。
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      running += 1;
    }
    try {
      return await task();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else running -= 1;
    }
  };
}

interface RenderContext {
  browser: HeadlessBrowser;
  // バンドルは 1 つずつ行う。Remotion のバンドラーが、終わるまで作業ディレクトリを変えるため。
  bundling: ReturnType<typeof limiter>;
  drawing: ReturnType<typeof limiter>;
}

// 1 つのフレームを描いた結果。error は描画できなかったとき。
interface Drawn {
  error?: string;
  logs: { type: string; text: string }[];
}

interface Rendered {
  findings: Finding[];
  // 読んだファイル。検査の間に変わったものがあるときと、バンドルできなかったときは null。
  files: Pick<Inputs, "files" | "missing"> | null;
}

async function renderLesson(
  target: Target,
  { browser, bundling, drawing }: RenderContext,
): Promise<Rendered> {
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const { entry, props, timeline } = target;
  const findings: Finding[] = [];
  let files: Rendered["files"] = null;
  const work = mkdtempSync(join(tmpdir(), "progrust-render-check-"));
  try {
    let serveUrl: string;
    try {
      const videoDir = realpathSync(videoPath(entry, ""));
      serveUrl = await bundling(() => {
        const startedAt = Date.now();
        return bundleLesson({
          entryPoint: ENTRY,
          videoDir,
          lessonId: entry.id,
          aliases: { [LESSON_MODULE]: join(videoDir, "index.tsx") },
          workDir: work,
          onFiles: (read, notFound) => {
            files = fileInputs(read, notFound, startedAt);
          },
        });
      });
    } catch (e) {
      const message = `動画のコードをバンドルできない: ${firstLine(e)}`;
      return {
        findings: [error(RENDER_CHECK, entry, "index.tsx", message)],
        files: null,
      };
    }

    const draw = (
      composition: Awaited<ReturnType<typeof selectComposition>>,
      inputProps: RenderProps,
      frame: number,
    ) =>
      drawing(async (): Promise<Drawn> => {
        const logs: Drawn["logs"] = [];
        try {
          await renderStill({
            composition,
            serveUrl,
            frame,
            output: null,
            inputProps,
            puppeteerInstance: browser,
            logLevel: "error",
            onBrowserLog: (log) =>
              logs.push({ type: log.type, text: log.text }),
          });
          return { logs };
        } catch (e) {
          return { error: firstLine(e), logs };
        }
      });

    const coverCounts: number[] = [];
    for (const [index, scene] of timeline.scenes.entries()) {
      const inputProps: RenderProps = { ...props, sceneId: scene.id };
      // 同じエラーは、フレームをまとめて 1 件にする。
      const failures = new Map<string, [number, string[]][]>();
      const fail = (message: string, frame: [number, string[]]) => {
        failures.set(message, [...(failures.get(message) ?? []), frame]);
      };
      let composition: Awaited<ReturnType<typeof selectComposition>>;
      try {
        composition = await selectComposition({
          serveUrl,
          id: "Scene",
          inputProps,
          puppeteerInstance: browser,
          logLevel: "error",
        });
      } catch (e) {
        findings.push(
          error(
            RENDER_CHECK,
            entry,
            "index.tsx",
            `シーン ${scene.id} を描画できない: ${firstLine(e)}`,
          ),
        );
        continue;
      }
      const drawn = await Promise.all(
        [...framesOf(scene)].map(async (frame) => ({
          frame,
          ...(await draw(composition, inputProps, frame[0])),
        })),
      );
      for (const { frame, error: message, logs } of drawn) {
        if (message !== undefined) {
          fail(message, frame);
          continue;
        }
        for (const log of logs) {
          if (log.type === "error") {
            fail(`ブラウザの console のエラー: ${firstLine(log.text)}`, frame);
          }
        }
        if (index === 0) {
          const counts = logs.flatMap((log) => {
            const m = TITLE_COUNT.exec(log.text);
            return m !== null && Number(m[1]) === frame[0]
              ? [Number(m[2])]
              : [];
          });
          coverCounts.push(counts.at(-1) ?? 0);
        }
      }
      for (const [message, frames] of failures) {
        findings.push(
          error(
            RENDER_CHECK,
            entry,
            "index.tsx",
            `シーン ${scene.id} のフレーム ${frameList(frames)}で描画に失敗した: ${message}`,
          ),
        );
      }
    }

    // 最初のシーンの、描画できたフレームのうち、LessonTitle がいちばん多いときの数。
    if (coverCounts.length > 0) {
      const first = timeline.scenes[0].id;
      const most = Math.max(...coverCounts);
      if (most === 0) {
        findings.push(
          error(
            COVER_CHECK,
            entry,
            "index.tsx",
            `最初のシーン ${first} が LessonTitle を表示していない`,
          ),
        );
      } else if (most > 1) {
        findings.push(
          error(
            COVER_CHECK,
            entry,
            "index.tsx",
            `最初のシーン ${first} が LessonTitle を ${most} 個表示している（1 つにする）`,
          ),
        );
      }
    }
    return { findings, files };
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// 描画の結果を決めるもののうち、バンドラーが読むファイルのほかのもの。
function commonKey(): string {
  return hash(
    programKey([fileURLToPath(import.meta.url), CSS_LOADER]),
    modulesKey(),
    // Remotion のバンドラーが TypeScript を変換するときに読むが、読んだファイルとして記録しない。
    readFileSync(join(ROOT, "tsconfig.json")),
    `${process.platform} ${process.arch} ${process.version}`,
  );
}

export async function checkRender({
  contentDir,
  resultsDir,
  recheck,
  onProgress,
}: CheckOptions): Promise<Finding[]> {
  const { targets: all, findings } = readTargets(contentDir);
  if (all.length === 0) return findings;

  const common = resultsDir === undefined ? "" : commonKey();
  // 動画に渡す値（台本、音声の長さ、合図の参照、lesson.json、章の並び）は、読んだ値から決める。
  const keyOf = ({ entry, props }: Target) =>
    hash(common, entry.id, JSON.stringify(props));
  const targets = all.filter(
    (target) =>
      resultsDir === undefined ||
      recheck ||
      !isUnchanged(resultsDir, "render", target.entry.id, keyOf(target)),
  );
  if (targets.length < all.length) {
    onProgress?.(
      `描画: 前に通ったときから変わっていない ${all.length - targets.length} 本を省いた`,
    );
  }
  if (targets.length === 0) return findings;

  let browser: HeadlessBrowser;
  try {
    // 画面なしの Chrome（Chrome Headless Shell）が無ければ、ダウンロードする。
    browser = await openRenderBrowser();
  } catch (e) {
    return [
      ...findings,
      ...targets.map(({ entry }) =>
        error(
          RENDER_CHECK,
          entry,
          "index.tsx",
          `画面なしの Chrome を用意できないので、描画できない: ${firstLine(e)}`,
        ),
      ),
    ];
  }
  try {
    const context: RenderContext = {
      browser,
      bundling: limiter(1),
      drawing: limiter(FRAMES),
    };
    const lessons = limiter(LESSONS);
    let done = 0;
    const rendered = await Promise.all(
      targets.map((target) =>
        lessons(async () => {
          const { entry } = target;
          const result = await renderLesson(target, context);
          if (
            resultsDir !== undefined &&
            result.findings.length === 0 &&
            result.files !== null
          ) {
            saveResult(resultsDir, "render", entry.id, {
              key: keyOf(target),
              ...result.files,
            });
          }
          done += 1;
          onProgress?.(`描画: ${entry.id}（${done}/${targets.length}）`);
          return result.findings;
        }),
      ),
    );
    findings.push(...rendered.flat());
  } finally {
    await browser.close({ silent: true });
  }
  return findings;
}
