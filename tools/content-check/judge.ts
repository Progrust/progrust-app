// 検査「模範解答」「初期コード」（documents/spec/content-guidelines/check-tool.md）。
//
// アプリと同じ判定処理で判定するために、バックエンドのクレートに置いた判定だけを行うプログラム
// （src-tauri/src/bin/progrust-judge.rs）を起動し、判定結果を JSON で受け取る（ADR 0208）。プログラムは、検査のはじめに
// 1 回だけビルドし、自分だけの一時ディレクトリに写したものを起動する（ADR 0372）。
//
// - 演習のあるレッスン（動画のみのレッスンと準備中のレッスンを除く）ごとに、模範解答（solution/）と
//   初期コード（starter/）を、この順に 1 つずつ判定する。作業領域が 1 つなので、同時には判定しない。
// - 模範解答の判定結果が passed でなければ「模範解答」、初期コードの判定結果が passed なら「初期コード」のエラーにする。
// - 判定できなかったとき（プログラムが 0 以外で終わった、JSON を読めないなど）も、その検査のエラーにする。
// - 許可クレートを使う演習（dependencies が空でない演習）も、ほかの演習と同じく判定する。判定の前に、判定だけを行う
//   プログラムが、判定の作業領域で初回準備をする（ADR 0242）。初回準備にはネットワークが要る。初回準備に失敗したときは、
//   プログラムが 0 以外で終わるので、その検査のエラーになる。
// - lesson.json が読めないレッスン、exercise が無いレッスン、solution/・starter/ が無いレッスンは判定しない
//   （「構成」「定義」が報告する）。
// - C のレッスンも、同じプログラムが C の判定処理（メモリの検査つき）で判定する。「模範解答」のエラーには、
//   memory_error のテストケースの kind と location を入れる。
// - macOS でないとき（process.platform が darwin でないとき。CI の ubuntu-latest など）は、C のレッスンを判定せず、
//   プログラムも起動しない。判定しなかったレッスンを、警告「C の判定」に出す（ADR 0276）。
// - 前に通ったときから、判定の結果を決めるものが何も変わっていないレッスンは、判定を省く（results.ts）。
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { release } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildCargoProgram,
  type CargoProgramResult,
} from "../cargo-program.ts";
import {
  isCLesson,
  isDirectory,
  isPrepared,
  readLessonEntries,
  readLessonJson,
  type LessonEntry,
} from "./lesson-files.ts";
import {
  directoryKey,
  hash,
  isUnchanged,
  programKey,
  saveResult,
} from "./results.ts";
import type { CheckOptions, Finding } from "./types.ts";

export const SOLUTION_CHECK = "模範解答";
export const STARTER_CHECK = "初期コード";
export const C_JUDGE_WARNING = "C の判定";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
// 判定だけを行うプログラムの名前（src-tauri/src/bin/progrust-judge.rs）。
export const JUDGE_BIN = "progrust-judge";
// ビルドの出力を、エラーの文に入れる行数の上限。
const BUILD_OUTPUT_LINES = 20;

export type Files = "solution" | "starter";

// 判定だけを行うプログラムが返す判定結果（spec/exercise-runner/submit.md「判定結果」に、ビルドの出力を足したもの）。
// C のレッスンでは、memory_error のテストケースの detail が { kind, location, report } になる
// （spec/exercise-runner/c-submit.md「判定結果」）。
export interface Judgement {
  status: string;
  passed: number;
  total: number;
  cases: { name: string; status: string; detail: unknown }[];
  build_output: string;
}

export type JudgeRun =
  { ok: true; judgement: Judgement } | { ok: false; message: string };

// 判定を行う環境。テストで、OS と、判定だけを行うプログラムの起動を差し替える。
export interface JudgeEnvironment {
  // process.platform の値。darwin でないときは、C のレッスンを判定しない。
  platform: NodeJS.Platform;
  // 判定だけを行うプログラムを起動して、判定結果を受け取る。
  run: (entry: LessonEntry, files: Files, options: CheckOptions) => JudgeRun;
}

// 判定の検査の対象にするか。対象にしないときは null。
function exerciseDir(entry: LessonEntry): string | null {
  if (isPrepared(entry)) return null;
  const lesson = readLessonJson(entry);
  if (lesson.state !== "ok") return null;
  if (lesson.value.kind === "video_only") return null;
  const exercise = lesson.value.exercise;
  if (typeof exercise !== "object" || exercise === null) return null;
  return join(entry.dir, "exercise");
}

// 判定だけを行うプログラムを起動する環境。プログラムは、はじめて判定するときに 1 回だけビルドする。
// 判定するレッスンが無ければ、ビルドもしない。使い終わったら close を呼ぶ。
export function cargoEnvironment(
  build: () => CargoProgramResult = () => buildCargoProgram(JUDGE_BIN, ROOT),
): JudgeEnvironment & { close: () => void } {
  let built: CargoProgramResult | null = null;
  return {
    platform: process.platform,
    run: (entry, files, options) => {
      built ??= build();
      if (!built.ok) return { ok: false, message: built.message };
      return runJudge(built.program.path, entry, files, options);
    },
    close: () => {
      if (built?.ok) built.program.remove();
      built = null;
    },
  };
}

function runJudge(
  program: string,
  entry: LessonEntry,
  files: Files,
  options: CheckOptions,
): JudgeRun {
  const workspace = options.judgeWorkspaceDir
    ? ["--workspace", options.judgeWorkspaceDir]
    : [];
  const result = spawnSync(
    program,
    ["--lesson", entry.dir, "--files", files, ...workspace],
    { cwd: ROOT, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  if (result.error) {
    return {
      ok: false,
      message: `${JUDGE_BIN} を起動できない: ${result.error.message}`,
    };
  }
  if (result.status !== 0) {
    const stderr = result.stderr.trim();
    return {
      ok: false,
      message: stderr || `終了コード ${result.status ?? result.signal}`,
    };
  }
  try {
    const judgement = JSON.parse(result.stdout) as Judgement;
    if (typeof judgement?.status !== "string") {
      return { ok: false, message: "判定結果に status が無い" };
    }
    return { ok: true, judgement };
  } catch (e) {
    return {
      ok: false,
      message: `判定結果を JSON として読めない: ${(e as Error).message}`,
    };
  }
}

// memory_error のテストケースの detail の kind と location。detail が形に合わないときは null。
function memoryError(
  detail: unknown,
): { kind: string; location: string | null } | null {
  if (typeof detail !== "object" || detail === null) return null;
  const { kind, location } = detail as Record<string, unknown>;
  if (typeof kind !== "string") return null;
  return { kind, location: typeof location === "string" ? location : null };
}

// 失敗したテストケース 1 件の表示。memory_error には、kind と location を付ける。
function failedCase(c: Judgement["cases"][number]): string {
  const error = c.status === "memory_error" ? memoryError(c.detail) : null;
  if (error === null) return `${c.name}（${c.status}）`;
  return `${c.name}（${c.status}、kind: ${error.kind}、location: ${error.location ?? "null"}）`;
}

// 判定結果の要約（status、通過数、失敗したテストケース、ビルドの出力）。
function summary(judgement: Judgement): string {
  const parts = [
    `${judgement.status}、${judgement.passed}/${judgement.total} 件通過`,
  ];
  const failed = judgement.cases.filter((c) => c.status !== "pass");
  if (failed.length > 0) {
    parts.push(`失敗したテストケース: ${failed.map(failedCase).join("、")}`);
    const detail = failed[0].detail;
    if (detail !== null && detail !== undefined) {
      parts.push(
        `最初の失敗の詳細: ${typeof detail === "string" ? detail : JSON.stringify(detail)}`,
      );
    }
  }
  if (judgement.status === "compile_error") {
    const lines = judgement.build_output.trimEnd().split("\n");
    const shown = lines.slice(0, BUILD_OUTPUT_LINES).join("\n");
    const rest =
      lines.length > BUILD_OUTPUT_LINES
        ? `\n（ほか ${lines.length - BUILD_OUTPUT_LINES} 行）`
        : "";
    parts.push(`ビルドの出力:\n${shown}${rest}`);
  }
  return parts.join("。");
}

// 道具の版の表示。動かせないときは空（判定もできないので、記録は残らない）。
function version(command: string, args: string[]): string {
  return spawnSync(command, args, { cwd: ROOT, encoding: "utf8" }).stdout ?? "";
}

// 判定の結果を決めるもののうち、レッスンによらないもの。判定だけを行うプログラムのソース、許可クレート（runner/）、
// Rust と C のコンパイラ、OS、この検査のプログラム。
function judgeKey(): string {
  const crate = join(ROOT, "src-tauri");
  return hash(
    programKey([fileURLToPath(import.meta.url)]),
    ...["Cargo.toml", "Cargo.lock", "build.rs"].map((f) =>
      readFileSync(join(crate, f)),
    ),
    directoryKey(join(crate, "src")),
    directoryKey(join(ROOT, "runner")),
    version("rustc", ["-vV"]),
    version("clang", ["--version"]),
    `${process.platform} ${process.arch} ${release()}`,
  );
}

function lessonKey(entry: LessonEntry, common: string): string {
  return hash(
    common,
    entry.id,
    entry.chapter,
    readFileSync(join(entry.dir, "lesson.json")),
    directoryKey(join(entry.dir, "exercise")),
  );
}

export function checkJudge(
  options: CheckOptions,
  environment?: JudgeEnvironment,
): Finding[] {
  if (environment) return judgeLessons(options, environment);
  const cargo = cargoEnvironment();
  try {
    return judgeLessons(options, cargo);
  } finally {
    cargo.close();
  }
}

function judgeLessons(
  options: CheckOptions,
  environment: JudgeEnvironment,
): Finding[] {
  const { resultsDir, recheck, onProgress } = options;
  const common = resultsDir === undefined ? "" : judgeKey();
  const findings: Finding[] = [];
  let skipped = 0;
  for (const entry of readLessonEntries(options.contentDir)) {
    const dir = exerciseDir(entry);
    if (dir === null) continue;
    const targets = (["solution", "starter"] as const).filter((files) =>
      isDirectory(join(dir, files)),
    );
    if (targets.length === 0) continue;
    // C のレッスンの判定には、clang が使える macOS が要る（spec/content-guidelines/check-tool.md）。
    if (isCLesson(entry) && environment.platform !== "darwin") {
      findings.push({
        severity: "warning",
        check: C_JUDGE_WARNING,
        file: `${entry.rel}/exercise`,
        lesson: entry.id,
        message: `macOS でないので、C のレッスンの「${SOLUTION_CHECK}」「${STARTER_CHECK}」を判定しなかった`,
      });
      continue;
    }
    const key = resultsDir === undefined ? "" : lessonKey(entry, common);
    if (
      resultsDir !== undefined &&
      !recheck &&
      isUnchanged(resultsDir, "judge", entry.id, key)
    ) {
      skipped += 1;
      continue;
    }
    onProgress?.(`判定: ${entry.id}`);
    const before = findings.length;
    for (const files of targets) {
      const check = files === "solution" ? SOLUTION_CHECK : STARTER_CHECK;
      const error = (message: string) =>
        findings.push({
          severity: "error",
          check,
          file: `${entry.rel}/exercise/${files}`,
          lesson: entry.id,
          message,
        });
      const run = environment.run(entry, files, options);
      if (!run.ok) {
        error(`判定できなかった: ${run.message}`);
        continue;
      }
      const { judgement } = run;
      if (files === "solution" && judgement.status !== "passed") {
        error(
          `模範解答が判定ですべてのテストケースに通らない（${summary(judgement)}）`,
        );
      }
      if (files === "starter" && judgement.status === "passed") {
        error(`初期コードが判定で正解になる（${summary(judgement)}）`);
      }
    }
    // 判定の間に演習が変わったときは、どちらを判定したか分からないので、記録しない。
    if (
      resultsDir !== undefined &&
      findings.length === before &&
      lessonKey(entry, common) === key
    ) {
      saveResult(resultsDir, "judge", entry.id, {
        key,
        files: {},
        missing: [],
      });
    }
  }
  if (skipped > 0) {
    onProgress?.(
      `判定: 前に通ったときから変わっていない ${skipped} 本を省いた`,
    );
  }
  return findings;
}
