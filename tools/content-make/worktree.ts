// レッスンを作る git worktree の用意と片付け。
// 起動した作業ツリー（main など）には触れずに作るので、スクリプトの動作中も、そこで別の作業ができる。
import { constants, cpSync, existsSync, mkdirSync, rmdirSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { RESULTS_DIR } from "../content-check/results.ts";
import { must, type Run } from "./command.ts";

const REMOTION_SKILL = ".claude/skills/remotion-best-practices";
const PLAN_DIR = "src-tauri/target/lesson-plan";

export interface Places {
  // もとのリポジトリ（worktree でない作業ツリー）のルート。
  main: string;
  // レッスンを作る worktree。会話の続き（--resume）は同じパスでしか動かないので、レッスン ID だけで決める。
  // リポジトリの中に置くと、中のファイルが検索や開発サーバーの対象になるので、隣に置く。
  worktree: string;
  branch: string;
  // 記録（run.json・report.md・calls/）。worktree を消しても残るように、もとのリポジトリに置く。
  runDir: string;
}

export async function placesFor(
  lesson: string,
  root: string,
  run: Run,
): Promise<Places> {
  const gitDir = await must(
    run,
    "git",
    ["rev-parse", "--path-format=absolute", "--git-common-dir"],
    root,
  );
  const main = dirname(gitDir);
  return {
    main,
    worktree: join(dirname(main), `${basename(main)}-worktrees`, lesson),
    branch: `content/${lesson}`,
    runDir: join(main, PLAN_DIR, lesson, "run"),
  };
}

// 作り始めてよいかを確かめる。何時間も動かした後で止まらないように、先に確かめる。
export async function checkBeforeStart(
  lesson: string,
  { main, worktree, branch }: Places,
  run: Run,
): Promise<void> {
  if (existsSync(worktree)) {
    throw new Error(
      `${worktree} がすでにあります。途中で止まったレッスンの続きは、--resume を付けて動かしてください。作り直すときは、次の 2 つで消してから動かしてください。\n  git worktree remove --force ${worktree}\n  git branch -D ${branch}`,
    );
  }
  const auth = await run("gh", ["auth", "status"], main);
  if (!auth.ok) {
    throw new Error(`GitHub にログインしていません。\n${auth.output}`);
  }
  await must(run, "git", ["fetch", "origin", "main"], main);
  const lessonExists = await run(
    "git",
    ["cat-file", "-e", `origin/main:content/lessons/${lesson}`],
    main,
  );
  if (lessonExists.ok) {
    throw new Error(
      `レッスン ${lesson} は、すでに main にあります。作り直すときは、main から消してから動かしてください。`,
    );
  }
  const local = await must(run, "git", ["branch", "--list", branch], main);
  if (local !== "") {
    throw new Error(
      `ブランチ ${branch} がすでにあります。要らなければ、git branch -D ${branch} で消してから動かしてください。`,
    );
  }
  const remote = await must(
    run,
    "git",
    ["ls-remote", "--heads", "origin", branch],
    main,
  );
  if (remote !== "") {
    throw new Error(`GitHub に、ブランチ ${branch} がすでにあります。`);
  }
}

// ファイルの中身を共有する写し（APFS のクローン）にして、時間と容量を使わないようにする。
function copy(from: string, to: string, dereference = false): void {
  cpSync(from, to, {
    recursive: true,
    mode: constants.COPYFILE_FICLONE,
    dereference,
    verbatimSymlinks: !dereference,
  });
}

// 最新の main（origin/main）から worktree を作り、git に入らないもの（依存、スキル、ビルド結果）と、
// レッスンのひな形を用意する。途中で失敗したら、作った worktree とブランチを消す。
export async function createWorktree(
  lesson: string,
  places: Places,
  run: Run,
  log: (message: string) => void,
): Promise<void> {
  const { main, worktree, branch } = places;
  await checkBeforeStart(lesson, places, run);
  log(`worktree ${worktree} を作ります`);
  mkdirSync(dirname(worktree), { recursive: true });
  await must(
    run,
    "git",
    ["worktree", "add", "--no-track", "-b", branch, worktree, "origin/main"],
    main,
  );
  try {
    log("依存を入れ、ツールをビルドし、もとの教材を検査します（数分）");
    await must(run, "npm", ["ci"], worktree);
    // Remotion が描画に使うブラウザ。無ければ、最初の描画のときに Remotion が取ってくる。
    const browser = "node_modules/.remotion";
    if (existsSync(join(main, browser))) {
      copy(join(main, browser), join(worktree, browser));
    }
    // 教材チェックツールの記録。無いと、もとの教材をすべて検査し直すので、レッスンが増えるほど時間がかかる。
    const results = join(main, RESULTS_DIR);
    if (existsSync(results)) copy(results, join(worktree, RESULTS_DIR));
    const skill = join(main, REMOTION_SKILL);
    if (existsSync(skill)) {
      copy(skill, join(worktree, REMOTION_SKILL), true);
    }
    // エージェントのコマンドが、初回のビルドと準備で時間切れにならないように、先に済ませる。
    await must(
      run,
      "cargo",
      [
        "build",
        "--manifest-path",
        "src-tauri/Cargo.toml",
        "--locked",
        "--features",
        "content-check",
        "--bins",
      ],
      worktree,
    );
    await must(run, "npm", ["run", "content:check"], worktree);
    await must(
      run,
      "npm",
      ["run", "-s", "content:new", "--", "--lesson", lesson],
      worktree,
    );
  } catch (error) {
    // エージェントが動く前なので、消して失うものは無い。
    await run("git", ["worktree", "remove", "--force", worktree], main);
    await run("git", ["branch", "-D", branch], main);
    removeEmptyParent(worktree);
    throw error;
  }
}

export function hasRemotionSkill(worktree: string): boolean {
  return existsSync(join(worktree, REMOTION_SKILL));
}

function removeEmptyParent(worktree: string): void {
  try {
    rmdirSync(dirname(worktree));
  } catch {
    // ほかのレッスンの worktree があるときは、残す。
  }
}

// マージした後に、計画などの記録をもとのリポジトリに写し、worktree とブランチを消す。
// git に入っていない変更が残っていると、git worktree remove は失敗する。そのときは、消さずに残す（--force は付けない）。
// merged は、マージされた pull request の先頭のコミット。
export async function removeWorktree(
  lesson: string,
  { main, worktree, branch }: Places,
  merged: string,
  run: Run,
): Promise<void> {
  const head = await must(run, "git", ["rev-parse", "HEAD"], worktree);
  if (head !== merged) {
    throw new Error(
      `${worktree} に、マージされていないコミットがあるので、消さずに残します。`,
    );
  }
  const plan = join(worktree, PLAN_DIR, lesson);
  if (existsSync(plan)) copy(plan, join(main, PLAN_DIR, lesson));
  // 作ったレッスンの記録も戻す。次のレッスンの worktree で、検査し直さずに済む。
  const results = join(worktree, RESULTS_DIR);
  if (existsSync(results)) copy(results, join(main, RESULTS_DIR));
  await must(run, "git", ["worktree", "remove", worktree], main);
  // squash でマージするので、git からはマージ済みに見えない。上でマージを確かめたので、-D で消す。
  await must(run, "git", ["branch", "-D", branch], main);
  removeEmptyParent(worktree);
}
