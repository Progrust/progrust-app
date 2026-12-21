// 教材の動画の静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）の、描画しない部分。
// 引数の解析、撮るフレームの選び方、ファイル名を決める。
import { basename, extname } from "node:path";
import { FRAMES } from "../../src/video/motion.ts";
import {
  createCues,
  type SceneTiming,
  type Timeline,
} from "../../src/video/timeline.ts";

export type Theme = "light" | "dark";

export type Mode =
  // レッスンの全シーンの、各文の終わり。
  | { kind: "lesson" }
  // 合図 at(sentence, seconds) と同じ位置の 1 枚。
  | { kind: "at"; sentence: string; seconds: number }
  // 見た目の部品。path はレッスンのディレクトリからの相対パス。
  | { kind: "part"; path: string; state?: number };

export interface StillsArgs {
  contentDir: string;
  // 保存先の親のディレクトリ。レッスンごとに `{outDir}/{レッスン ID}/` に保存する。
  outDir: string;
  lessons: string[];
  mode: Mode;
  // --theme で指定したテーマ。省いたときは undefined（モードごとの既定）。
  themes?: Theme[];
}

export type ParseResult =
  { ok: true; args: StillsArgs } | { ok: false; error: string };

const USAGE =
  "使い方: npm run content:stills -- --lesson <レッスン ID> [--at <文の ID>[:<秒>] | --part <部品のファイル> [--state <番号>]] [--theme light|dark|both] [--out <ディレクトリ>] [--content <教材のディレクトリ>]";

// コマンドの引数を解析する。defaults は --content・--out を省いたときの値。
export function parseArgs(
  argv: string[],
  defaults: { contentDir: string; outDir: string },
): ParseResult {
  const fail = (error: string): ParseResult => ({
    ok: false,
    error: `${error}\n${USAGE}`,
  });
  const known = [
    "--lesson",
    "--content",
    "--out",
    "--at",
    "--part",
    "--state",
    "--theme",
  ];
  const lessons: string[] = [];
  // --lesson 以外は、1 回だけ指定できる。
  const options = new Map<string, string>();
  for (let i = 0; i < argv.length; i += 2) {
    const name = argv[i];
    const value = argv[i + 1];
    if (!known.includes(name)) {
      return fail(`知らない引数 ${name} がある`);
    }
    if (value === undefined || value.startsWith("--")) {
      return fail(`${name} の値がない`);
    }
    if (name === "--lesson") {
      lessons.push(value);
    } else if (options.has(name)) {
      return fail(`${name} を 2 回指定している`);
    } else {
      options.set(name, value);
    }
  }
  const contentDir = options.get("--content") ?? defaults.contentDir;
  const outDir = options.get("--out") ?? defaults.outDir;
  const at = options.get("--at");
  const part = options.get("--part");
  const state = options.get("--state");
  const theme = options.get("--theme");

  if (lessons.length === 0) {
    return fail("--lesson でレッスン ID を指定する");
  }
  if (at !== undefined && part !== undefined) {
    return fail("--at と --part は一緒に指定できない");
  }
  if ((at !== undefined || part !== undefined) && lessons.length > 1) {
    return fail("--at・--part を使うときは、--lesson を 1 つだけ指定する");
  }
  if (state !== undefined && part === undefined) {
    return fail("--state は --part と一緒に指定する");
  }

  let themes: Theme[] | undefined;
  if (theme !== undefined) {
    if (theme === "light" || theme === "dark") themes = [theme];
    else if (theme === "both") themes = ["light", "dark"];
    else return fail(`--theme は light・dark・both のどれか（${theme}）`);
  }

  let mode: Mode = { kind: "lesson" };
  if (at !== undefined) {
    const parsed = parseAt(at);
    if (parsed === undefined) {
      return fail(
        `--at は「文の ID」か「文の ID:秒」で書く（例: m3:1.2）（${at}）`,
      );
    }
    mode = { kind: "at", ...parsed };
  } else if (part !== undefined) {
    if (state !== undefined && !/^[1-9]\d*$/.test(state)) {
      return fail(`--state は 1 以上の整数（${state}）`);
    }
    mode = {
      kind: "part",
      path: part,
      state: state === undefined ? undefined : Number(state),
    };
  }
  return { ok: true, args: { contentDir, outDir, lessons, mode, themes } };
}

// `m3:1.2` を文の ID と秒に分ける。秒を省くと 0。
function parseAt(
  text: string,
): { sentence: string; seconds: number } | undefined {
  const i = text.lastIndexOf(":");
  const sentence = i < 0 ? text : text.slice(0, i);
  const secondsText = i < 0 ? "0" : text.slice(i + 1);
  if (sentence === "" || !/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(secondsText)) {
    return undefined;
  }
  return { sentence, seconds: Number(secondsText) };
}

// 撮る 1 枚（シーン）。frame はシーンの先頭を 0 としたフレーム数。
export interface SceneShot {
  sceneId: string;
  frame: number;
  theme: Theme;
  // 保存するファイル名。
  file: string;
  // 報告に使う、どの位置かの説明（例: 「文 m2 の終わり」）。
  label: string;
}

// シーンの順の番号（01 から）。
function sceneNumber(index: number): string {
  return String(index + 1).padStart(2, "0");
}

// 文の終わりのフレーム。次の文の開始の 1 つ前。シーンの最後の文は、シーンの出入りのフェード
// （FRAMES.sceneFade）が始まる 1 つ前。シーンの最後のフレームは、フェードでほぼ透明になるため。
// 音声の終わりちょうどでは、文で出てくる動きが途中のことがあるため。
// 文の開始より前にはしない（音声も間も 0 の文）。
export function sentenceEndFrames(scene: SceneTiming): number[] {
  return scene.sentences.map((sentence, i) => {
    const next = scene.sentences[i + 1];
    const end =
      next === undefined
        ? scene.durationInFrames - FRAMES.sceneFade - 1
        : next.from - 1;
    return Math.max(end, sentence.from, 0);
  });
}

// レッスンの全シーンの撮り方。themes を省くと、各文の終わりをライトで撮り、各シーンの最後の文の
// 終わりをダークでも撮る。themes を指定すると、各文の終わりをそのテーマで撮る。
export function lessonShots(timeline: Timeline, themes?: Theme[]): SceneShot[] {
  return timeline.scenes.flatMap((scene, index) => {
    const ends = sentenceEndFrames(scene);
    const shot = (i: number, theme: Theme): SceneShot => {
      const sentence = scene.sentences[i].id;
      return {
        sceneId: scene.id,
        frame: ends[i],
        theme,
        file: `${sceneNumber(index)}-${scene.id}-${sentence}-${theme}.png`,
        label: `文 ${sentence} の終わり`,
      };
    };
    const indexes = scene.sentences.map((_, i) => i);
    if (themes !== undefined) {
      return themes.flatMap((theme) => indexes.map((i) => shot(i, theme)));
    }
    return [
      ...indexes.map((i) => shot(i, "light")),
      shot(indexes.length - 1, "dark"),
    ];
  });
}

// 合図 at(sentence, seconds) と同じ位置の撮り方。themes を省くとライト。
// 台本にない文と、シーンの範囲の外の位置は、エラー（例外）にする。
export function atShots(
  timeline: Timeline,
  sentence: string,
  seconds: number,
  themes: Theme[] = ["light"],
): SceneShot[] {
  const index = timeline.scenes.findIndex((s) =>
    s.sentences.some((t) => t.id === sentence),
  );
  if (index < 0) {
    throw new Error(`台本に文 ${sentence} がない`);
  }
  const scene = timeline.scenes[index];
  const frame = createCues(timeline, scene.id).at(sentence, seconds);
  if (frame < 0 || frame >= scene.durationInFrames) {
    throw new Error(
      `at("${sentence}", ${seconds}) の位置（フレーム ${frame}）が、シーン ${scene.id} の範囲（フレーム 0〜${scene.durationInFrames - 1}）の外にある`,
    );
  }
  return themes.map((theme) => ({
    sceneId: scene.id,
    frame,
    theme,
    file: `${sceneNumber(index)}-${scene.id}-at-${sentence}-${seconds}s-${theme}.png`,
    label: `at("${sentence}", ${seconds})`,
  }));
}

// 撮る 1 枚（見た目の部品）。
export interface PartShot {
  state: number;
  theme: Theme;
  file: string;
}

// 見た目の部品の名前（ファイル名から拡張子を除いたもの）。
export function partName(path: string): string {
  return basename(path, extname(path));
}

// 見た目の部品の撮り方。state も themes も省くと、すべての状態をライトで撮り、最後の状態をダークでも撮る。
// state を指定すると、その状態だけを撮る（themes を省くとライト）。themes だけを指定すると、すべての状態を
// そのテーマで撮る。状態の数より大きい state は、エラー（例外）にする。
export function partShots(
  name: string,
  states: number,
  state?: number,
  themes?: Theme[],
): PartShot[] {
  if (state !== undefined && state > states) {
    throw new Error(
      `見た目の部品 ${name} の状態は ${states} 個なので、状態 ${state} はない`,
    );
  }
  const shot = (s: number, theme: Theme): PartShot => ({
    state: s,
    theme,
    file: `part-${name}-state${s}-${theme}.png`,
  });
  const all = Array.from({ length: states }, (_, i) => i + 1);
  if (state !== undefined) {
    return (themes ?? ["light"]).map((theme) => shot(state, theme));
  }
  if (themes !== undefined) {
    return themes.flatMap((theme) => all.map((s) => shot(s, theme)));
  }
  return [...all.map((s) => shot(s, "light")), shot(states, "dark")];
}
