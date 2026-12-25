// できたレッスンのコミットからマージまで（publish.ts）と、worktree の用意と片付け（worktree.ts）のテスト。
// git は、一時ディレクトリのリポジトリで本物を動かす。gh・npm・cargo は、動かさずに決めた返事をする。
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RESULTS_DIR } from "../content-check/results.ts";
import { childEnv, must, run as realRun, type Run } from "./command.ts";
import type { RunState } from "./make.ts";
import { heldFindings, publish } from "./publish.ts";
import {
  createWorktree,
  placesFor,
  removeWorktree,
  type Places,
} from "./worktree.ts";

// 本物の git を何度も動かすので、ほかのテストと並んで遅くなっても、時間切れにしない。
vi.setConfig({ testTimeout: 30_000, hookTimeout: 30_000 });

const LESSON = "c01-05";
const PLAN = `src-tauri/target/lesson-plan/${LESSON}`;

let dir: string;
let main: string;
let commands: string[];
let failing: string | undefined;
let pullRequest: Record<string, unknown>;
let created: boolean;
// 最後に push したコミット。
let pushed: string;
// gh pr view を何回呼んだらマージされるか。
let mergeAfter: number;

function write(root: string, path: string, text: string): void {
  mkdirSync(dirname(join(root, path)), { recursive: true });
  writeFileSync(join(root, path), text);
}

const git = (cwd: string, ...args: string[]) => must(realRun, "git", args, cwd);

const run: Run = async (command, args, cwd, input) => {
  if (command === "git") {
    if (args[0] === "push") pushed = await git(cwd, "rev-parse", "HEAD");
    return realRun(command, args, cwd, input);
  }
  const line = [command, ...args].join(" ");
  commands.push(line);
  const reply = (stdout = "") => ({ ok: true, stdout, output: stdout });
  if (failing !== undefined && line.startsWith(failing)) {
    return { ok: false, stdout: "", output: "だめ" };
  }
  if (line.includes("content:new")) {
    write(cwd, `content/lessons/${LESSON}/lesson.json`, "{}");
  }
  if (line.startsWith("gh pr list")) {
    return reply(created ? '[{"number":7}]' : "[]");
  }
  if (line.startsWith("gh pr create")) created = true;
  if (line.startsWith("gh pr view")) {
    if (mergeAfter-- <= 0) pullRequest.state = "MERGED";
    return reply(JSON.stringify({ headRefOid: pushed, ...pullRequest }));
  }
  return reply();
};

function newState(): RunState {
  return {
    lesson: LESSON,
    kind: "lesson",
    startedAt: 0,
    finishedAt: 1,
    sessions: {},
    calls: [],
    works: [],
    planReview: { done: true, reviews: [], findings: [], unconfirmed: [] },
    reviews: [],
    findings: [],
    remaining: [],
    addedTerms: [],
    checks: [],
  };
}

function environment() {
  let clock = 0;
  return {
    run,
    now: () => clock,
    sleepUntil: (time: number) => {
      clock = time;
      return Promise.resolve();
    },
    log: () => {},
    save: () => {},
  };
}

async function prepared(): Promise<Places> {
  const places = await placesFor(LESSON, main, run);
  await createWorktree(LESSON, places, run, () => {});
  commands = [];
  return places;
}

beforeEach(async () => {
  dir = realpathSync(mkdtempSync(join(tmpdir(), "content-make-")));
  main = join(dir, "app");
  commands = [];
  failing = undefined;
  created = false;
  pushed = "";
  mergeAfter = 2;
  pullRequest = {
    state: "OPEN",
    mergeable: "MERGEABLE",
    statusCheckRollup: [],
  };
  await git(dir, "init", "-q", "--bare", "-b", "main", "origin.git");
  await git(dir, "clone", "-q", join(dir, "origin.git"), "app");
  await git(main, "switch", "-q", "-C", "main");
  await git(main, "config", "user.name", "test");
  await git(main, "config", "user.email", "test@example.com");
  await git(main, "config", "commit.gpgsign", "false");
  write(main, ".gitignore", "src-tauri/target/\n");
  write(main, "content/terms.json", "[]\n");
  write(main, "src/app.ts", "1\n");
  await git(main, "add", "--all");
  await git(main, "commit", "-q", "-m", "first");
  await git(main, "push", "-q", "-u", "origin", "main");
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe("createWorktree", () => {
  it("もとの作業ツリーに変更があっても、それに触れずに、隣に worktree を作る", async () => {
    write(main, "src/app.ts", "作業中\n");
    const places = await prepared();
    expect(places.worktree).toBe(join(dir, "app-worktrees", LESSON));
    expect(readFileSync(join(places.worktree, "src/app.ts"), "utf8")).toBe(
      "1\n",
    );
    expect(readFileSync(join(main, "src/app.ts"), "utf8")).toBe("作業中\n");
    expect(await git(main, "branch", "--show-current")).toBe("main");
    expect(await git(places.worktree, "branch", "--show-current")).toBe(
      `content/${LESSON}`,
    );
    // worktree の中から見ても、もとのリポジトリは同じ。
    expect(await placesFor(LESSON, places.worktree, run)).toEqual(places);
  });

  it("用意の途中で失敗したら、作った worktree とブランチを消す", async () => {
    failing = "npm run content:check";
    await expect(prepared()).rejects.toThrow("だめ");
    expect(existsSync(join(dir, "app-worktrees"))).toBe(false);
    expect(await git(main, "branch", "--list", "content/*")).toBe("");
  });

  it("worktree・ブランチ・レッスンがすでにあるときは、消さずに止まる", async () => {
    const places = await prepared();
    await expect(prepared()).rejects.toThrow("--resume");
    expect(existsSync(places.worktree)).toBe(true);
    await git(main, "worktree", "remove", "--force", places.worktree);
    await expect(prepared()).rejects.toThrow("ブランチ");
    expect(await git(main, "branch", "--list", "content/*")).not.toBe("");
  });
});

describe("publish と removeWorktree", () => {
  it("チェックしてコミットし、自動マージを待ち、記録を写してから worktree とブランチを消す", async () => {
    write(main, `${RESULTS_DIR}/render/c01-01.json`, "前\n");
    const places = await prepared();
    expect(
      readFileSync(
        join(places.worktree, RESULTS_DIR, "render/c01-01.json"),
        "utf8",
      ),
    ).toBe("前\n");
    write(places.worktree, `${RESULTS_DIR}/render/${LESSON}.json`, "新\n");
    write(places.worktree, "content/terms.json", "[1]\n");
    write(places.worktree, `${PLAN}/plan.md`, "計画\n");
    const state = newState();
    const head = await publish(state, "題", places, environment());

    expect(commands.map((c) => c.split(" ").slice(0, 3).join(" "))).toEqual([
      "npm run check",
      "npm run secrets:check",
      "gh pr list",
      "gh pr create",
      "gh pr list",
      "gh pr merge",
      "gh pr view",
      "gh pr view",
      "gh pr view",
    ]);
    const merge = commands.find((c) => c.startsWith("gh pr merge"));
    expect(merge).toBe(
      `gh pr merge 7 --auto --squash --subject content: レッスン ${LESSON}「題」を作る (#7)`,
    );
    expect(state.pullRequest).toBe(7);
    expect(state.mergedAt).toBeDefined();
    expect(
      await git(join(dir, "origin.git"), "rev-parse", `content/${LESSON}`),
    ).toBe(head);

    await removeWorktree(LESSON, places, head, run);
    expect(existsSync(join(dir, "app-worktrees"))).toBe(false);
    expect(await git(main, "branch", "--list", "content/*")).toBe("");
    expect(readFileSync(join(main, PLAN, "plan.md"), "utf8")).toBe("計画\n");
    expect(
      readFileSync(join(main, RESULTS_DIR, `render/${LESSON}.json`), "utf8"),
    ).toBe("新\n");
  });

  it("レッスンの外のファイルが変わっていたら、コミットしない", async () => {
    const places = await prepared();
    write(places.worktree, "src/app.ts", "2\n");
    await expect(
      publish(newState(), "題", places, environment()),
    ).rejects.toThrow("src/app.ts");
    expect(await git(places.worktree, "rev-parse", "HEAD")).toBe(
      await git(main, "rev-parse", "HEAD"),
    );
    expect(commands).toEqual([]);
  });

  it.each(["npm run check", "npm run secrets:check"])(
    "%s が通らなければ、push しない",
    async (command) => {
      const places = await prepared();
      failing = command;
      await expect(
        publish(newState(), "題", places, environment()),
      ).rejects.toThrow("だめ");
      expect(
        await git(join(dir, "origin.git"), "branch", "--list", "content/*"),
      ).toBe("");
      expect(commands.some((c) => c.startsWith("gh"))).toBe(false);
    },
  );

  it("CI の失敗と main との衝突では止まり、続きから動かすと、済んだところを飛ばす", async () => {
    const places = await prepared();
    const state = newState();
    mergeAfter = 100;
    pullRequest.statusCheckRollup = [{ name: "check", conclusion: "FAILURE" }];
    await expect(publish(state, "題", places, environment())).rejects.toThrow(
      "CI が失敗した: check",
    );
    pullRequest.statusCheckRollup = [];
    pullRequest.mergeable = "CONFLICTING";
    await expect(publish(state, "題", places, environment())).rejects.toThrow(
      "衝突",
    );
    pullRequest.mergeable = "MERGEABLE";
    commands = [];
    mergeAfter = 1;
    await publish(state, "題", places, environment());
    expect(commands).not.toContain("npm run check");
    expect(commands.some((c) => c.startsWith("gh pr create"))).toBe(false);
  });

  it("マージされないまま時間が過ぎたら止まる", async () => {
    const places = await prepared();
    mergeAfter = Infinity;
    await expect(
      publish(newState(), "題", places, environment()),
    ).rejects.toThrow("60 分");
  });

  it("マージされていないコミットや、コミットしていない変更があれば、worktree を消さない", async () => {
    const places = await prepared();
    const head = await publish(newState(), "題", places, environment());
    await expect(
      removeWorktree(LESSON, places, "別のコミット", run),
    ).rejects.toThrow("残します");
    write(places.worktree, "content/terms.json", "[2]\n");
    await expect(removeWorktree(LESSON, places, head, run)).rejects.toThrow(
      "git worktree remove",
    );
    expect(existsSync(places.worktree)).toBe(true);
  });
});

describe("heldFindings", () => {
  it("直しきれなかった重い指摘と、直した結果を確かめていない重い指摘を返す", () => {
    const state = newState();
    expect(heldFindings(state)).toEqual([]);
    const base = { severity: "high", evidence: "", suggestion: "" } as const;
    state.remaining = [
      { ...base, id: "R1", target: "video", location: "s1", problem: "誤り" },
    ];
    state.planReview.unconfirmed = [
      { ...base, id: "P1", target: "planner", location: "s2", problem: "抜け" },
    ];
    expect(heldFindings(state)).toEqual(["P1（s2）: 抜け", "R1（s1）: 誤り"]);
  });
});

describe("childEnv", () => {
  it("起動したディレクトリを指す、npm の環境変数を渡さない", () => {
    expect(
      childEnv({ PATH: "/bin", INIT_CWD: "/a", npm_config_local_prefix: "/a" }),
    ).toEqual({ PATH: "/bin" });
  });
});
