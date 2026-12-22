// `npm run content:make -- --lesson <レッスン ID> [<次のレッスン ID> ...]` の入口。
// レッスンを、計画（できたレッスンのレビューも行う）・計画のレビュー・動画作成・演習問題作成の 4 つのエージェントで作る（make.ts）。
// 専用の git worktree（worktree.ts）で作り、できたらコミットしてマージし（publish.ts）、worktree を消す。
// レッスンをいくつか並べると、前のレッスンがマージされてから、次のレッスンを始める。
// 記録は、もとのリポジトリの src-tauri/target/lesson-plan/{ID}/run/ に書く（run.json・report.md・calls/）。
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { setTimeout } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { format } from "prettier";
import { ROLES_DIR, runClaude } from "./claude.ts";
import { must, run } from "./command.ts";
import {
  makeInOrder,
  makeLesson,
  parseArgs,
  resumeState,
  type LessonKind,
  type RunState,
} from "./make.ts";
import { heldFindings, publish } from "./publish.ts";
import { renderReport } from "./report.ts";
import { mergeTerms, type TermEntry } from "./review.ts";
import {
  checkBeforeStart,
  createWorktree,
  hasRemotionSkill,
  placesFor,
  removeWorktree,
} from "./worktree.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

// 役割の定義。動かしている間に、もとの作業ツリーで変わっても影響が無いように、始めに読んでおく。
const roles = readdirSync(ROLES_DIR).map((name) => ({
  name,
  text: readFileSync(join(ROLES_DIR, name), "utf8"),
}));

function log(message: string): void {
  const clock = new Date().toLocaleTimeString("ja-JP", { hour12: false });
  console.log(`[${clock}] ${message}`);
}

// 指した時刻まで待つ。Mac がスリープすると、タイマーはその間進まないので、短く区切って時計と比べる。
async function sleepUntil(time: number): Promise<void> {
  for (let rest = time - Date.now(); rest > 0; rest = time - Date.now()) {
    await setTimeout(Math.min(rest, 30_000));
  }
}

function readJson<T>(path: string): T {
  return JSON.parse(readFileSync(path, "utf8")) as T;
}

async function addTerms(
  worktree: string,
  additions: TermEntry[],
): Promise<TermEntry[]> {
  const path = join(worktree, "content/terms.json");
  const merged = mergeTerms(readJson<TermEntry[]>(path), additions);
  if (merged.added.length > 0) {
    writeFileSync(
      path,
      await format(JSON.stringify(merged.table, null, 2), { parser: "json" }),
    );
  }
  return merged.added;
}

// 1 つのレッスンを、マージまで作る。止まったときは、エラーにする。
async function makeOne(lesson: string, resume: boolean): Promise<void> {
  const places = await placesFor(lesson, root, run);
  const { worktree, runDir } = places;
  const runJson = join(runDir, "run.json");

  let previous: RunState | undefined;
  if (resume) {
    if (!existsSync(worktree) || !existsSync(runJson)) {
      throw new Error(
        `続きから動かす worktree（${worktree}）か、記録（${runJson}）がありません。`,
      );
    }
    previous = readJson<RunState>(runJson);
    // 最後まで作り終えた記録は、コミットとマージから続ける。
    if (previous.finishedAt === undefined) {
      const restored = resumeState(previous, Date.now());
      if (typeof restored === "string") {
        throw new Error(`${restored} worktree は残っています: ${worktree}`);
      }
      previous = restored;
    }
  } else {
    await createWorktree(lesson, places, run, log);
    // 前に同じレッスンを作ったときの記録を、混ぜない。
    rmSync(runDir, { recursive: true, force: true });
  }

  const definition = () =>
    readJson<{ kind: LessonKind; title: string }>(
      join(worktree, "content/lessons", lesson, "lesson.json"),
    );
  const { kind } = definition();
  if (kind !== "chapter_review" && !hasRemotionSkill(worktree)) {
    throw new Error(
      `${worktree} に .claude/skills/remotion-best-practices がありません。documents/spec/architecture/development-environment.md「エージェントのスキル」のとおりに入れてください。`,
    );
  }

  mkdirSync(join(runDir, "calls"), { recursive: true });
  const rolesDir = join(runDir, "roles");
  mkdirSync(rolesDir, { recursive: true });
  for (const { name, text } of roles) writeFileSync(join(rolesDir, name), text);

  // 続きから動かすときは、前の呼び出しの記録は書き出し済み。
  let saved = previous?.calls.length ?? 0;
  const save = (state: RunState) => {
    writeFileSync(runJson, JSON.stringify(state, null, 2));
    writeFileSync(join(runDir, "report.md"), renderReport(state));
    for (; saved < state.calls.length; saved++) {
      const call = state.calls[saved];
      if (!call.result && !call.error) break;
      const name = `${String(saved + 1).padStart(2, "0")}-${call.role}-${call.task.replace(/\s/g, "")}.json`;
      writeFileSync(join(runDir, "calls", name), JSON.stringify(call, null, 2));
    }
  };

  log(
    `レッスン ${lesson}（${kind}）を${previous ? "続きから" : ""}作ります。場所: ${worktree}、記録: ${runDir}`,
  );
  const report = join(runDir, "report.md");
  try {
    const state =
      previous?.finishedAt !== undefined
        ? previous
        : await makeLesson(
            lesson,
            kind,
            {
              runAgent: (call) => runClaude(call, worktree, rolesDir),
              runCheck: (command) => run("sh", ["-c", command], worktree),
              addTerms: (terms) => addTerms(worktree, terms),
              newSessionId: randomUUID,
              now: Date.now,
              sleepUntil,
              log,
              save,
            },
            previous,
          );
    console.log(renderReport(state).split("## 計画のレビューの指摘")[0].trim());

    // 前に知らせて止めたときは、ユーザーが見て、進めると決めたとする。
    const held = heldFindings(state);
    if (held.length > 0 && !state.held) {
      state.held = true;
      save(state);
      throw new Error(
        `直ったことを確かめられていない重い指摘が残っているので、マージせずに止めました。\n${held.map((item) => `- ${item}`).join("\n")}`,
      );
    }
    const head = await publish(state, definition().title, places, {
      run,
      now: Date.now,
      sleepUntil,
      log,
      save,
    });
    log(`pull request #${state.pullRequest} がマージされました`);
    await removeWorktree(lesson, places, head, run);
    log("worktree とブランチを消しました");
  } catch (error) {
    throw new Error(
      `${messageOf(error)}\n\nworktree を残しています: ${worktree}`,
      { cause: error },
    );
  } finally {
    console.log(`報告: ${report}`);
  }
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function main(): Promise<void> {
  const parsed = parseArgs(process.argv.slice(2));
  if (typeof parsed === "string") throw new Error(parsed);
  const { lessons, resume } = parsed;
  // 前のレッスンを何時間もかけて作った後で止まらないように、新しく作るレッスンを、始めにすべて確かめる。
  for (const lesson of resume ? lessons.slice(1) : lessons) {
    await must(
      run,
      "npm",
      ["run", "-s", "content:context", "--", "--lesson", lesson],
      root,
    );
    await checkBeforeStart(lesson, await placesFor(lesson, root, run), run);
  }

  const { remaining, error } = await makeInOrder(lessons, resume, makeOne);
  if (remaining.length === 0) return;
  const [stopped, ...rest] = remaining;
  const { worktree, runDir } = await placesFor(stopped, root, run);
  const resumable =
    existsSync(worktree) && existsSync(join(runDir, "run.json"));
  const flag = resumable ? " --resume" : "";
  const note =
    rest.length > 0 ? `（${rest.join("、")} は、まだ始めていません）` : "";
  throw new Error(
    `レッスン ${stopped} で止まりました${note}。\n${messageOf(error)}\n\n直すか、そのままでよければ、次のコマンドで続きから進めます。\n  npm run content:make -- --lesson ${remaining.join(" ")}${flag}`,
  );
}

try {
  await main();
} catch (error) {
  console.error(`エラー: ${messageOf(error)}`);
  process.exitCode = 1;
}
