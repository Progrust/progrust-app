// できたレッスンを、コミットし、pull request を作り、CI が通ってマージされるまで待つ部分。
// 手順は、documents/conventions/changes.md「コミットとマージ」に合わせる。ユーザーには尋ねない（ADR 0362）。
import { must, type Run } from "./command.ts";
import type { RunState } from "./make.ts";
import type { Places } from "./worktree.ts";

const POLL_INTERVAL = 20_000;
// CI は 1〜2 分で終わる。これを過ぎたら、何かがおかしいので、人が見る。
const MERGE_TIMEOUT = 60 * 60_000;

export interface PublishEnvironment {
  run: Run;
  now: () => number;
  sleepUntil: (time: number) => Promise<void>;
  log: (message: string) => void;
  save: (state: RunState) => void;
}

// マージせずに止める理由（直しきれなかった重い指摘と、直した結果を確かめていない重い指摘）。
export function heldFindings(state: RunState): string[] {
  return [...state.planReview.unconfirmed, ...state.remaining].map(
    (f) => `${f.id}（${f.location}）: ${f.problem}`,
  );
}

// レッスンを作るときに変えてよいファイル。
export function allowedFile(lesson: string, file: string): boolean {
  return (
    file.startsWith(`content/lessons/${lesson}/`) ||
    [
      "content/terms.json",
      "content/phrases.md",
      "content/readings.json",
    ].includes(file)
  );
}

// 変更をすべてステージし、main から変わったファイルが、変えてよいものだけかを確かめる。
async function stage(
  lesson: string,
  worktree: string,
  run: Run,
): Promise<void> {
  await must(run, "git", ["add", "--all"], worktree);
  const base = await must(
    run,
    "git",
    ["merge-base", "HEAD", "origin/main"],
    worktree,
  );
  const files = (
    await must(
      run,
      "git",
      ["diff", "--cached", "--name-only", "--no-renames", "-z", base],
      worktree,
    )
  )
    .split("\0")
    .filter((file) => file !== "");
  if (files.length === 0) throw new Error("コミットする変更がありません。");
  const outside = files.filter((file) => !allowedFile(lesson, file));
  if (outside.length > 0) {
    throw new Error(
      `レッスンの外のファイルが変わっているので、コミットしません。\n${outside.map((file) => `- ${file}`).join("\n")}`,
    );
  }
}

async function hasStaged(worktree: string, run: Run): Promise<boolean> {
  return !(await run("git", ["diff", "--cached", "--quiet"], worktree)).ok;
}

interface PullRequest {
  state: "OPEN" | "CLOSED" | "MERGED";
  mergeable: string;
  headRefOid: string;
  // CI がまだ始まっていないときは、空か null になる。
  statusCheckRollup:
    | {
        name?: string;
        context?: string;
        conclusion?: string;
        state?: string;
      }[]
    | null;
}

const FAILED = new Set([
  "FAILURE",
  "ERROR",
  "CANCELLED",
  "TIMED_OUT",
  "ACTION_REQUIRED",
  "STARTUP_FAILURE",
]);

// pull request の本文。リポジトリは公開なので、エージェントの文や手元のパスを含む報告は載せない。
function body(state: RunState): string {
  const count = state.planReview.findings.length + state.findings.length;
  return `\`npm run content:make\` で、レッスン ${state.lesson} を作りました。

- レビューの指摘: ${count} 件（計画 ${state.planReview.findings.length} 件、できたレッスン ${state.findings.length} 件）
- 確かめたこと: \`npm run check\`、\`npm run content:check\`、\`npm run secrets:check\`
- 確かめていないこと: アプリでの受講（音声の読みと間、動きの滑らかさ、音声と絵のずれ）

🤖 Generated with [Claude Code](https://claude.com/claude-code)
`;
}

// コミットからマージまで行い、マージされた pull request の先頭のコミットを返す。
// 途中で失敗したときは、エラーにする。もう一度呼ぶと、済んだところは飛ばして続ける。
export async function publish(
  state: RunState,
  lessonTitle: string,
  { worktree, branch }: Places,
  env: PublishEnvironment,
): Promise<string> {
  const { run, log } = env;
  const { lesson } = state;
  const title = `content: レッスン ${lesson}「${lessonTitle}」を作る`;

  const view = async (): Promise<PullRequest | undefined> => {
    const result = await run(
      "gh",
      [
        "pr",
        "view",
        String(state.pullRequest),
        "--json",
        "state,mergeable,headRefOid,statusCheckRollup",
      ],
      worktree,
    );
    return result.ok ? (JSON.parse(result.stdout) as PullRequest) : undefined;
  };
  const merged = (pr: PullRequest): string => {
    state.mergedAt ??= env.now();
    env.save(state);
    return pr.headRefOid;
  };

  // 前に動かしたときに、マージまで済んでいた。
  if (state.pullRequest !== undefined) {
    const pr = await view();
    if (pr?.state === "MERGED") return merged(pr);
  }

  // 1. チェックとコミット
  await stage(lesson, worktree, run);
  if (state.pullRequest === undefined || (await hasStaged(worktree, run))) {
    for (const script of ["check", "content:check"]) {
      log(`npm run ${script} を実行します`);
      await must(run, "npm", ["run", script], worktree);
    }
    // チェックが書いたファイルがあれば、ここで見つける。
    await stage(lesson, worktree, run);
  }
  if (await hasStaged(worktree, run)) {
    await must(
      run,
      "git",
      [
        "commit",
        "-m",
        title,
        "-m",
        "Co-Authored-By: Claude <noreply@anthropic.com>",
      ],
      worktree,
    );
    log("コミットしました");
  }

  // 2. push と pull request
  await must(run, "npm", ["run", "secrets:check"], worktree);
  await must(run, "git", ["push", "-u", "origin", branch], worktree);
  if (state.pullRequest === undefined) {
    const list = () =>
      must(
        run,
        "gh",
        ["pr", "list", "--head", branch, "--state", "open", "--json", "number"],
        worktree,
      ).then((text) => (JSON.parse(text) as { number: number }[])[0]?.number);
    let number = await list();
    if (number === undefined) {
      await must(
        run,
        "gh",
        [
          "pr",
          "create",
          "--base",
          "main",
          "--head",
          branch,
          "--title",
          title,
          "--body-file",
          "-",
        ],
        worktree,
        body(state),
      );
      number = await list();
    }
    if (number === undefined) {
      throw new Error("作った pull request が見つかりません。");
    }
    state.pullRequest = number;
    env.save(state);
  }
  const number = state.pullRequest;
  log(`pull request #${number} を作り、CI が通ったらマージするようにします`);

  // 3. 自動マージ。--admin は、CI を待たずにマージしてしまうので使わない。
  await must(
    run,
    "gh",
    [
      "pr",
      "merge",
      String(number),
      "--auto",
      "--squash",
      "--subject",
      `${title} (#${number})`,
    ],
    worktree,
  );

  // 4. マージされるまで待つ。
  const head = await must(run, "git", ["rev-parse", "HEAD"], worktree);
  const limit = env.now() + MERGE_TIMEOUT;
  while (env.now() < limit) {
    // ネットワークの一時的なエラーで読めないときと、push したコミットがまだ反映されていないときは、次の回に確かめる。
    const pr = await view();
    if (pr?.state === "MERGED") return merged(pr);
    if (pr?.state === "CLOSED") {
      throw new Error(`pull request #${number} が、マージされずに閉じられた。`);
    }
    if (pr?.headRefOid === head) {
      if (pr.mergeable === "CONFLICTING") {
        throw new Error(
          `pull request #${number} が、main の変更と衝突しています。${worktree} で origin/main を取り込んで直してください。`,
        );
      }
      const failed = (pr.statusCheckRollup ?? []).filter((c) =>
        FAILED.has(c.conclusion || c.state || ""),
      );
      if (failed.length > 0) {
        throw new Error(
          `pull request #${number} の CI が失敗した: ${failed.map((c) => c.name ?? c.context).join("、")}`,
        );
      }
    }
    await env.sleepUntil(env.now() + POLL_INTERVAL);
  }
  throw new Error(
    `pull request #${number} が、${MERGE_TIMEOUT / 60_000} 分待ってもマージされません。`,
  );
}
