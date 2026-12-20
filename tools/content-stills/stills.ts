// 教材の動画の静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）の本体。
// 教材チェックツールの描画（tools/content-check/render.ts）と同じ仕組み（入口のバンドル・画面なしの Chrome）で、
// レッスンの動画のシーンか、見た目の部品を描画し、PNG で保存する。音声は鳴らさない。
//
// - レッスンの全シーン: 各文の終わりをライトで、各シーンの最後をダークでも撮る（plan.ts の lessonShots）。
// - --at: 合図 at と同じ位置を 1 枚撮る（plan.ts の atShots）。
// - --part: 見た目の部品を、状態の番号ごとに撮る（plan.ts の partShots、part-entry.tsx）。
//
// 描画のエラー（例外と、ブラウザの console のエラー）は報告する。撮れたものは保存する。
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  realpathSync,
  rmSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { HeadlessBrowser } from "@remotion/renderer";
import type {
  Chapter,
  LessonDefinition,
  Script,
} from "../../src/commands/content.ts";
import {
  computeTimeline,
  type CueReference,
  type Durations,
  type Timeline,
} from "../../src/video/timeline.ts";
import type { CodeBlockData } from "../../src/video/hooks.ts";
import {
  isFile,
  readLessonEntries,
  readLessonJson,
  type LessonEntry,
} from "../content-check/lesson-files.ts";
import {
  LESSON_MODULE,
  readChapters,
  type RenderProps,
} from "../content-check/render.ts";
import {
  bundleLesson,
  firstLine,
  openRenderBrowser,
} from "../content-check/render-setup.ts";
import {
  isRecord,
  readJsonFile,
  videoPath,
} from "../content-check/video-files.ts";
import {
  atShots,
  lessonShots,
  partName,
  partShots,
  type SceneShot,
  type StillsArgs,
  type Theme,
} from "./plan.ts";

const SCENE_ENTRY = fileURLToPath(
  new URL("../content-check/render-entry.tsx", import.meta.url),
);
const PART_ENTRY = fileURLToPath(new URL("./part-entry.tsx", import.meta.url));
// part-entry.tsx が読み込む、見た目の部品の名前（part-module.d.ts）。
const PART_MODULE = "progrust-stills-part";
// part-entry.tsx が、見た目の部品で合図を使ったときに出すエラーの文言の始まり。
const CUES_IN_PART = "見た目の部品では合図（useCues）を使わない";

// part-entry.tsx の PartProps と同じ形。
type PartProps = {
  state: number;
  states: number;
  theme: Theme;
  codeBlocks: CodeBlockData[];
  lesson: LessonDefinition;
  chapters: Chapter[];
};

export interface StillsResult {
  // 保存したファイル（絶対パス）。撮った順。
  files: string[];
  // 描画のエラーと、撮る前に分かったエラー。
  errors: string[];
}

// 撮る前に読むもの。
interface LessonInput {
  entry: LessonEntry;
  lesson: LessonDefinition;
  script: Script;
  chapters: Chapter[];
  // 保存先（`{outDir}/{レッスン ID}/`）。
  outDir: string;
}

class InputError extends Error {}

// エラーの 1 行目。ブラウザから届いたエラーの先頭の「Error: 」は除く。
function errorText(e: unknown): string {
  return firstLine(e).replace(/^Error: /, "");
}

// JSON のファイルを読む。無いか読めないときは InputError。
function readRequiredJson(
  entry: LessonEntry,
  path: string,
  hint = "",
): Record<string, unknown> {
  const rel = relative(entry.dir, path);
  const result = readJsonFile(path);
  if (result.state === "missing") {
    throw new InputError(`レッスン ${entry.id} の ${rel} が無い${hint}`);
  }
  if (result.state === "invalid") {
    throw new InputError(
      `レッスン ${entry.id} の ${rel} を読めない: ${result.message}`,
    );
  }
  if (!isRecord(result.value)) {
    throw new InputError(`レッスン ${entry.id} の ${rel} がオブジェクトでない`);
  }
  return result.value;
}

function readLessonInput(args: StillsArgs, id: string): LessonInput {
  const entry = readLessonEntries(args.contentDir).find((e) => e.id === id);
  if (entry === undefined) {
    throw new InputError(
      `${join(args.contentDir, "chapters.json")} に、レッスン ${id} が無い`,
    );
  }
  const lesson = readLessonJson(entry);
  if (lesson.state === "missing") {
    throw new InputError(`レッスン ${id} の lesson.json が無い`);
  }
  if (lesson.state === "invalid") {
    throw new InputError(
      `レッスン ${id} の lesson.json を読めない: ${lesson.message}`,
    );
  }
  const script = readRequiredJson(entry, videoPath(entry, "script.json"));
  return {
    entry,
    lesson: lesson.value as LessonDefinition,
    script: script as Script,
    chapters: readChapters(args.contentDir),
    outDir: resolve(args.outDir, id),
  };
}

// シーンを撮るときに、追加で読むもの（音声の長さ・合図を合わせたときの長さ・index.tsx）から、
// タイムラインを決める。
function readTimeline(input: LessonInput): {
  durations: Durations;
  cueReference: CueReference;
  timeline: Timeline;
} {
  const { entry } = input;
  const durations = readRequiredJson(
    entry,
    videoPath(entry, "durations.json"),
    "（音声を作るツール npm run content:voice で作る）",
  ) as Durations;
  const cuePath = videoPath(entry, "cue-reference.json");
  const cueReference = (
    isFile(cuePath) ? readRequiredJson(entry, cuePath) : {}
  ) as CueReference;
  if (!isFile(videoPath(entry, "index.tsx"))) {
    throw new InputError(`レッスン ${entry.id} の video/index.tsx が無い`);
  }
  try {
    return {
      durations,
      cueReference,
      timeline: computeTimeline(input.script, durations, cueReference),
    };
  } catch (e) {
    throw new InputError(
      `レッスン ${entry.id} の台本と音声の長さから、シーンと文の位置を決められない: ${firstLine(e)}`,
    );
  }
}

// 保存先のディレクトリを作り、前に撮った画像（直下の .png）を消す。ほかのファイルは消さない。
function prepareOutDir(dir: string) {
  mkdirSync(dir, { recursive: true });
  for (const name of readdirSync(dir)) {
    if (name.endsWith(".png")) {
      rmSync(join(dir, name), { force: true });
    }
  }
}

// 1 枚を描画して保存する。描画できなかったときと、console にエラーが出たときは、エラーの文言を返す
// （console のエラーのときも、画像は保存する）。
async function renderOne(
  serveUrl: string,
  browser: HeadlessBrowser,
  compositionId: string,
  inputProps: Record<string, unknown>,
  frame: number,
  output: string,
): Promise<{ saved: boolean; errors: string[] }> {
  const { renderStill, selectComposition } = await import("@remotion/renderer");
  const logs: { type: string; text: string }[] = [];
  try {
    const composition = await selectComposition({
      serveUrl,
      id: compositionId,
      inputProps,
      puppeteerInstance: browser,
      logLevel: "error",
    });
    await renderStill({
      composition,
      serveUrl,
      frame,
      output,
      imageFormat: "png",
      inputProps,
      puppeteerInstance: browser,
      logLevel: "error",
      onBrowserLog: (log) => logs.push({ type: log.type, text: log.text }),
    });
  } catch (e) {
    return { saved: false, errors: [`描画に失敗した: ${errorText(e)}`] };
  }
  return {
    saved: true,
    errors: logs
      .filter((log) => log.type === "error")
      .map((log) => `ブラウザの console のエラー: ${errorText(log.text)}`),
  };
}

async function withBundle<T>(
  input: LessonInput,
  entryPoint: string,
  alias: { [name: string]: string },
  use: (serveUrl: string) => Promise<T>,
): Promise<T> {
  const work = mkdtempSync(join(tmpdir(), "progrust-content-stills-"));
  try {
    let serveUrl: string;
    try {
      serveUrl = await bundleLesson({
        entryPoint,
        videoDir: realpathSync(videoPath(input.entry, "")),
        lessonId: input.entry.id,
        aliases: alias,
        workDir: work,
      });
    } catch (e) {
      throw new InputError(
        `レッスン ${input.entry.id} の動画のコードをバンドルできない: ${firstLine(e)}`,
      );
    }
    return await use(serveUrl);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// 撮る前に決める、レッスンごとの仕事。
type Job =
  | {
      kind: "scene";
      input: LessonInput;
      durations: Durations;
      cueReference: CueReference;
      shots: SceneShot[];
    }
  | {
      kind: "part";
      input: LessonInput;
      // 部品のファイル（絶対パス）と、指定されたとおりの相対パス。
      path: string;
      relPath: string;
    };

// 撮るものを、描画の前に決める。足りないファイルや誤った指定は InputError。
function prepareJob(args: StillsArgs, input: LessonInput): Job {
  const { entry } = input;
  const { mode } = args;
  if (mode.kind === "part") {
    const path = resolve(entry.dir, mode.path);
    const inLesson = relative(entry.dir, path);
    if (inLesson.startsWith("..") || isAbsolute(inLesson)) {
      throw new InputError(
        `--part には、レッスン ${entry.id} のディレクトリの中のファイルを、そこからの相対パスで指定する（${mode.path}）`,
      );
    }
    if (!isFile(path)) {
      throw new InputError(`レッスン ${entry.id} に ${mode.path} が無い`);
    }
    return { kind: "part", input, path, relPath: mode.path };
  }
  const { durations, cueReference, timeline } = readTimeline(input);
  let shots: SceneShot[];
  try {
    shots =
      mode.kind === "at"
        ? atShots(timeline, mode.sentence, mode.seconds, args.themes)
        : lessonShots(timeline, args.themes);
  } catch (e) {
    throw new InputError(`レッスン ${entry.id}: ${firstLine(e)}`);
  }
  return { kind: "scene", input, durations, cueReference, shots };
}

// シーンを撮る（レッスンの全シーンか、--at の 1 枚）。
async function takeSceneStills(
  job: Extract<Job, { kind: "scene" }>,
  browser: HeadlessBrowser,
  result: StillsResult,
) {
  const { input, durations, cueReference, shots } = job;
  prepareOutDir(input.outDir);
  const videoDir = realpathSync(videoPath(input.entry, ""));
  await withBundle(
    input,
    SCENE_ENTRY,
    { [LESSON_MODULE]: join(videoDir, "index.tsx") },
    async (serveUrl) => {
      for (const shot of shots) {
        const inputProps: RenderProps = {
          sceneId: shot.sceneId,
          script: input.script,
          durations,
          cueReference,
          lesson: input.lesson,
          chapters: input.chapters,
          theme: shot.theme,
        };
        const output = join(input.outDir, shot.file);
        const { saved, errors } = await renderOne(
          serveUrl,
          browser,
          "Scene",
          inputProps,
          shot.frame,
          output,
        );
        if (saved) result.files.push(output);
        for (const message of errors) {
          result.errors.push(
            `レッスン ${input.entry.id} のシーン ${shot.sceneId} のフレーム ${shot.frame}（${shot.label}、${shot.theme}）: ${message}`,
          );
        }
      }
    },
  );
}

// 見た目の部品を撮る。
async function takePartStills(
  args: StillsArgs,
  job: Extract<Job, { kind: "part" }>,
  browser: HeadlessBrowser,
  result: StillsResult,
) {
  const { input, path, relPath } = job;
  const { entry } = input;
  const name = partName(path);
  const requested = args.mode.kind === "part" ? args.mode.state : undefined;
  const baseProps: PartProps = {
    state: 1,
    states: 0,
    theme: "light",
    codeBlocks: input.script.code_blocks ?? [],
    lesson: input.lesson,
    chapters: input.chapters,
  };
  prepareOutDir(input.outDir);
  await withBundle(
    input,
    PART_ENTRY,
    { [PART_MODULE]: realpathSync(path) },
    async (serveUrl) => {
      // 状態の数を、部品の states から読む（part-entry.tsx の calculateMetadata）。
      const { selectComposition } = await import("@remotion/renderer");
      let states: number;
      try {
        const composition = await selectComposition({
          serveUrl,
          id: "Part",
          inputProps: baseProps,
          puppeteerInstance: browser,
          logLevel: "error",
        });
        states = Number(composition.props.states);
      } catch (e) {
        throw new InputError(
          `レッスン ${entry.id} の ${relPath} を描画できない: ${errorText(e)}`,
        );
      }
      let shots;
      try {
        shots = partShots(name, states, requested, args.themes);
      } catch (e) {
        throw new InputError(`レッスン ${entry.id}: ${firstLine(e)}`);
      }
      for (const shot of shots) {
        const inputProps: PartProps = {
          ...baseProps,
          state: shot.state,
          theme: shot.theme,
        };
        const output = join(input.outDir, shot.file);
        const { saved, errors } = await renderOne(
          serveUrl,
          browser,
          "Part",
          inputProps,
          0,
          output,
        );
        if (saved) result.files.push(output);
        for (const message of errors) {
          const hint = message.includes(CUES_IN_PART)
            ? "（合図は、部品を使うシーンの側で使う）"
            : "";
          result.errors.push(
            `レッスン ${entry.id} の ${relPath} の状態 ${shot.state}（${shot.theme}）: ${message}${hint}`,
          );
        }
      }
    },
  );
}

// 引数に従って静止画を撮る。
export async function takeStills(args: StillsArgs): Promise<StillsResult> {
  const result: StillsResult = { files: [], errors: [] };
  const jobs: Job[] = [];
  for (const id of args.lessons) {
    try {
      jobs.push(prepareJob(args, readLessonInput(args, id)));
    } catch (e) {
      if (!(e instanceof InputError)) throw e;
      result.errors.push(e.message);
    }
  }
  if (jobs.length === 0) return result;

  let browser: HeadlessBrowser;
  try {
    // 画面なしの Chrome（Chrome Headless Shell）が無ければ、ダウンロードする。
    browser = await openRenderBrowser();
  } catch (e) {
    result.errors.push(
      `画面なしの Chrome を用意できないので、描画できない: ${firstLine(e)}`,
    );
    return result;
  }
  try {
    for (const job of jobs) {
      try {
        if (job.kind === "part") {
          await takePartStills(args, job, browser, result);
        } else {
          await takeSceneStills(job, browser, result);
        }
      } catch (e) {
        if (!(e instanceof InputError)) throw e;
        result.errors.push(e.message);
      }
    }
  } finally {
    await browser.close({ silent: true });
  }
  return result;
}
