// `npm run content:make -- --lesson <レッスン ID>` の入口。
// レッスンを、計画（できたレッスンのレビューも行う）・計画のレビュー・動画作成・演習問題作成の 4 つのエージェントで作る（make.ts）。
// 記録は src-tauri/target/lesson-plan/{ID}/run/ に書く（run.json・report.md・calls/）。
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { runClaude } from "./claude.ts";
import {
  makeLesson,
  parseArgs,
  resumeState,
  type LessonKind,
  type RunState,
} from "./make.ts";
import { renderReport } from "./report.ts";
import { mergeTerms, type TermEntry } from "./review.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

function git(args: string[]): string {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8" });
  if (result.status !== 0)
    throw new Error(`git ${args.join(" ")}: ${result.stderr.trim()}`);
  return result.stdout.trim();
}

function fail(message: string): never {
  console.error(`エラー: ${message}`);
  process.exit(1);
}

function clock(): string {
  return new Date().toLocaleTimeString("ja-JP", { hour12: false });
}

function runCommand(command: string): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    const child = spawn(command, { cwd: root, shell: true });
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.on("close", (code) => {
      resolve({
        ok: code === 0,
        output: output.trim().split("\n").slice(-80).join("\n"),
      });
    });
  });
}

async function addTerms(additions: TermEntry[]): Promise<TermEntry[]> {
  const path = join(root, "content/terms.json");
  const table = JSON.parse(readFileSync(path, "utf8")) as TermEntry[];
  const merged = mergeTerms(table, additions);
  if (merged.added.length > 0) {
    writeFileSync(
      path,
      await format(JSON.stringify(merged.table, null, 2), { parser: "json" }),
    );
  }
  return merged.added;
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (typeof parsed === "string") fail(parsed);
  const { lesson, resume } = parsed;

  // ブランチ: main にいるときは、レッスンのブランチを作る。
  const branch = git(["branch", "--show-current"]);
  if (branch === "main") {
    if (git(["status", "--porcelain"]) !== "") {
      fail("main に変更が残っています。片付けてから動かしてください。");
    }
    git(["switch", "-c", `content/${lesson}`]);
    console.log(`ブランチ content/${lesson} を作りました。`);
  } else if (branch !== `content/${lesson}`) {
    console.log(`いまのブランチ ${branch} で作ります。`);
  }

  // レッスンのディレクトリとひな形。すでにあるときは止める（続きから動かすときを除く）。
  const lessonDir = join(root, "content/lessons", lesson);
  const runDir = join(root, "src-tauri/target/lesson-plan", lesson, "run");
  let previous: RunState | undefined;
  if (resume) {
    const runJson = join(runDir, "run.json");
    if (!existsSync(lessonDir) || !existsSync(runJson)) {
      fail(`続きから動かす記録がありません: ${runJson}`);
    }
    const restored = resumeState(
      JSON.parse(readFileSync(runJson, "utf8")) as RunState,
      Date.now(),
    );
    if (typeof restored === "string") fail(restored);
    previous = restored;
  } else {
    if (existsSync(lessonDir)) {
      fail(
        `${lessonDir} がすでにあります。作り直すときは消してから、途中で止まったときは --resume を付けて動かしてください。`,
      );
    }
    const created = spawnSync(
      "npm",
      ["run", "-s", "content:new", "--", "--lesson", lesson],
      {
        cwd: root,
        encoding: "utf8",
      },
    );
    if (created.status !== 0) fail(created.stderr.trim());
  }
  const kind = (
    JSON.parse(readFileSync(join(lessonDir, "lesson.json"), "utf8")) as {
      kind: LessonKind;
    }
  ).kind;
  if (
    kind !== "chapter_review" &&
    !existsSync(join(root, ".claude/skills/remotion-best-practices"))
  ) {
    fail(
      ".claude/skills/remotion-best-practices がありません。documents/spec/architecture/development-environment.md「エージェントのスキル」のとおりに入れてください。",
    );
  }

  mkdirSync(join(runDir, "calls"), { recursive: true });
  // 続きから動かすときは、前の呼び出しの記録は書き出し済み。
  let saved = previous?.calls.length ?? 0;
  const save = (state: RunState) => {
    writeFileSync(join(runDir, "run.json"), JSON.stringify(state, null, 2));
    writeFileSync(join(runDir, "report.md"), renderReport(state));
    for (; saved < state.calls.length; saved++) {
      const call = state.calls[saved];
      if (!call.result && !call.error) break;
      const name = `${String(saved + 1).padStart(2, "0")}-${call.role}-${call.task.replace(/\s/g, "")}.json`;
      writeFileSync(join(runDir, "calls", name), JSON.stringify(call, null, 2));
    }
  };

  console.log(
    `レッスン ${lesson}（${kind}）を${previous ? "続きから" : ""}作ります。記録: ${runDir}`,
  );
  let state: RunState | undefined;
  try {
    state = await makeLesson(
      lesson,
      kind,
      {
        runAgent: (call) => runClaude(call, root),
        runCheck: runCommand,
        addTerms,
        newSessionId: randomUUID,
        now: Date.now,
        log: (message) => console.log(`[${clock()}] ${message}`),
        save,
      },
      previous,
    );
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  }
  console.log(`報告: ${join(runDir, "report.md")}`);
  if (state)
    console.log(renderReport(state).split("## 計画のレビューの指摘")[0].trim());
}

await main();
