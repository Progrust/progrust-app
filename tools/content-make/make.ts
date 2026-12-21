// レッスンを、計画・動画・演習・レビューの 4 つのエージェントで作るスクリプトの流れ。
// 親のエージェントは置かず、このスクリプトが順番・並列・指摘の振り分け・再レビューを決める。
import type { AgentCall, AgentResult, Role } from "./claude.ts";
import {
  forRereview,
  REVIEW_SCHEMA,
  route,
  stillOpen,
  WORK_SCHEMA,
  type Finding,
  type Maker,
  type ReviewOutput,
  type Routed,
  type TermEntry,
  type WorkOutput,
} from "./review.ts";

// 再レビューの上限の回数。超えて残った重い指摘は、直さずに報告に書く。
export const MAX_REREVIEWS = 2;

export type LessonKind = "lesson" | "video_only" | "chapter_review";

// 引数を読む。誤っているときは、エラーの文を返す。
// --resume を付けると、途中で止まった記録（run.json）の続きから動かす。
export function parseArgs(
  argv: string[],
): { lesson: string; resume: boolean } | string {
  const resume = argv.includes("--resume");
  const rest = argv.filter((arg) => arg !== "--resume");
  if (rest.length !== 2 || rest[0] !== "--lesson") {
    return "使い方: npm run content:make -- --lesson <レッスン ID> [--resume]";
  }
  const lesson = rest[1];
  if (!/^(c|ch)\d{2}-(\d{2}|review)$/.test(lesson)) {
    return `レッスン ID の形が違います: ${lesson}`;
  }
  return { lesson, resume };
}

// レッスンの種類ごとに動かす作成のエージェント。計画は、どの種類でも動かす。
export function makersFor(kind: LessonKind): Maker[] {
  switch (kind) {
    case "video_only":
      return ["planner", "video"];
    case "chapter_review":
      return ["planner", "exercise"];
    case "lesson":
      return ["planner", "video", "exercise"];
  }
}

export interface CallRecord {
  role: Role;
  task: string;
  startedAt: number;
  result?: AgentResult;
  error?: string;
}

export interface CheckRecord {
  when: string;
  command: string;
  ok: boolean;
  output: string;
}

export interface RunState {
  lesson: string;
  kind: LessonKind;
  startedAt: number;
  finishedAt?: number;
  // 途中で止まったとき（エージェントの呼び出しが失敗したとき）の時刻。
  stoppedAt?: number;
  // 止まってから続きを動かすまでの時間の合計。かかった時間から除く。
  pausedMs?: number;
  sessions: Partial<Record<Role, string>>;
  calls: CallRecord[];
  works: { role: Maker; task: string; output: WorkOutput }[];
  reviews: { task: string; output: ReviewOutput }[];
  // 最初のレビューの指摘（宛先は振り分けた後のもの）。
  findings: Finding[];
  // 再レビューの上限を超えて、残った重い指摘。
  remaining: Finding[];
  addedTerms: TermEntry[];
  checks: CheckRecord[];
}

// スクリプトが外の世界に触れる部分。テストで差し替える。
export interface Environment {
  runAgent: (call: AgentCall) => Promise<AgentResult>;
  // `npm run …` を動かし、通ったかと出力を返す。
  runCheck: (command: string) => Promise<{ ok: boolean; output: string }>;
  // 演習のエージェントが返した語を訳語の表に足し、足した語を返す。
  addTerms: (terms: TermEntry[]) => Promise<TermEntry[]>;
  newSessionId: () => string;
  now: () => number;
  log: (message: string) => void;
  // 途中の状態を書き出す（スクリプトが途中で止まっても、そこまでの記録を残すため）。
  save: (state: RunState) => void;
}

const MAKER_NAMES: Record<Role, string> = {
  planner: "計画",
  video: "動画作成",
  exercise: "演習問題作成",
  reviewer: "レビュー",
};

const KIND_NAMES: Record<LessonKind, string> = {
  lesson: "通常のレッスン（動画と演習）",
  video_only: "動画のみのレッスン",
  chapter_review: "章末復習レッスン（演習のみ）",
};

function minutes(ms: number): string {
  return `${(ms / 60000).toFixed(1)} 分`;
}

function json(value: unknown): string {
  return "```json\n" + JSON.stringify(value, null, 2) + "\n```";
}

export function createPrompt(
  role: Role,
  lesson: string,
  kind: LessonKind,
): string {
  const head = `レッスン ${lesson}（${KIND_NAMES[kind]}）`;
  const plan = `計画: src-tauri/target/lesson-plan/${lesson}/plan.md`;
  switch (role) {
    case "planner":
      return `${head}の計画を作ってください。役割の定義の「作業: 計画を作る」に従います。`;
    case "video":
      return `${head}の動画を作ってください。役割の定義の「作業: 動画を作る」に従います。${plan}`;
    case "exercise":
      return `${head}の演習を作ってください。役割の定義の「作業: 演習を作る」に従います。${plan}`;
    case "reviewer":
      return `${head}の全体をレビューしてください。役割の定義の「作業: レビュー」に従います。`;
  }
}

export function fixPrompt(findings: Finding[], plannerChange?: string): string {
  const change = plannerChange
    ? `\n\n先に、計画のエージェントが、次のように計画を直しました。合わせて直す必要があれば直してください。\n\n${plannerChange}`
    : "";
  return `レビューの指摘を直してください。役割の定義の「作業: 直す」に従います。fixes に、指摘の id ごとの結果を書きます。\n\n${json(findings)}${change}`;
}

export function rereviewPrompt(
  findings: Finding[],
  fixes: { role: Maker; output: WorkOutput }[],
): string {
  const notes = fixes.map((fix) => ({
    role: fix.role,
    fixes: fix.output.fixes,
    summary: fix.output.summary,
  }));
  return `前のレビューの重い指摘を直しました。役割の定義の「作業: 再レビュー」に従い、resolved に指摘の id ごとの判定を書いてください。\n\n直した指摘:\n\n${json(findings)}\n\n直した役割の記録:\n\n${json(notes)}`;
}

// 途中で止まった記録から、続きを動かすための状態を作る。
// 続けられるのは、最初のレビューが終わる前までである。それより後で止まったときは、エラーの文を返す。
export function resumeState(
  previous: RunState,
  now: number,
): RunState | string {
  if (previous.finishedAt !== undefined) {
    return "この記録は最後まで進んでいます。";
  }
  if (previous.reviews.length > 0) {
    return "最初のレビューより後で止まった記録は、続きから動かせません。";
  }
  const state: RunState = structuredClone(previous);
  const stoppedAt =
    state.stoppedAt ?? state.calls.at(-1)?.startedAt ?? state.startedAt;
  state.pausedMs = (state.pausedMs ?? 0) + Math.max(0, now - stoppedAt);
  delete state.stoppedAt;
  // 一度も終わらなかった役割の会話は、残っていないことがあるので、新しく始める。
  for (const role of Object.keys(state.sessions) as Role[]) {
    if (!state.calls.some((c) => c.role === role && c.result)) {
      delete state.sessions[role];
    }
  }
  return state;
}

export async function makeLesson(
  lesson: string,
  kind: LessonKind,
  env: Environment,
  previous?: RunState,
): Promise<RunState> {
  const state: RunState = previous ?? {
    lesson,
    kind,
    startedAt: env.now(),
    sessions: {},
    calls: [],
    works: [],
    reviews: [],
    findings: [],
    remaining: [],
    addedTerms: [],
    checks: [],
  };
  const makers = makersFor(kind);
  // 続きから動かすときに、もう作り終えた役割。
  const made = (role: Maker) =>
    state.works.some((w) => w.role === role && w.task === "作る");

  async function call(
    role: Role,
    task: string,
    prompt: string,
    schema: object,
  ): Promise<unknown> {
    const resume = state.sessions[role] !== undefined;
    const sessionId = state.sessions[role] ?? env.newSessionId();
    state.sessions[role] = sessionId;
    const record: CallRecord = { role, task, startedAt: env.now() };
    state.calls.push(record);
    env.log(`${MAKER_NAMES[role]}: ${task}を始めます`);
    env.save(state);
    try {
      const result = await env.runAgent({
        role,
        task,
        prompt,
        schema,
        sessionId,
        resume,
      });
      record.result = result;
      env.log(
        `${MAKER_NAMES[role]}: ${task}が終わりました（${minutes(env.now() - record.startedAt)}）`,
      );
      return result.output;
    } catch (error) {
      record.error = error instanceof Error ? error.message : String(error);
      state.stoppedAt = env.now();
      throw error;
    } finally {
      env.save(state);
    }
  }

  async function work(
    role: Maker,
    task: string,
    prompt: string,
  ): Promise<WorkOutput> {
    const output = (await call(role, task, prompt, WORK_SCHEMA)) as WorkOutput;
    state.works.push({ role, task, output });
    return output;
  }

  async function review(task: string, prompt: string): Promise<ReviewOutput> {
    const output = (await call(
      "reviewer",
      task,
      prompt,
      REVIEW_SCHEMA,
    )) as ReviewOutput;
    state.reviews.push({ task, output });
    return output;
  }

  async function check(when: string): Promise<void> {
    for (const command of ["npm run content:check", "npm run lint"]) {
      const { ok, output } = await env.runCheck(command);
      state.checks.push({ when, command, ok, output });
      env.log(`${when}の ${command}: ${ok ? "通った" : "通らなかった"}`);
    }
    env.save(state);
  }

  // 1. 計画
  if (!made("planner")) {
    await work("planner", "作る", createPrompt("planner", lesson, kind));
  }

  // 2. 動画と演習を並列に作る
  const parallelMakers = makers.filter(
    (maker) => maker !== "planner" && !made(maker),
  );
  const created = await Promise.all(
    parallelMakers.map((maker) =>
      work(maker, "作る", createPrompt(maker, lesson, kind)),
    ),
  );
  const terms = created.flatMap((output) => output.terms);
  if (terms.length > 0) state.addedTerms.push(...(await env.addTerms(terms)));
  if (
    created.length > 0 ||
    !state.checks.some((c) => c.when === "作った後" && c.ok)
  ) {
    await check("作った後");
  }

  // 3. レビュー（1 回だけ）
  const first = await review(
    "レビュー",
    createPrompt("reviewer", lesson, kind),
  );
  let routed: Routed = route(first.findings, makers);
  state.findings = Object.values(routed).flat();

  // 4. 直す → 重い指摘だけ同じレビュアーが再レビュー
  let rounds = 0;
  for (;;) {
    const fixed = await fixRound(routed, rounds + 1);
    const asked = forRereview(routed);
    if (fixed.length > 0) await check(`直した後（${rounds + 1} 回目）`);
    if (asked.length === 0) break;
    rounds += 1;
    const again = await review(
      `再レビュー ${rounds}`,
      rereviewPrompt(asked, fixed),
    );
    const open = stillOpen(asked, again);
    if (open.length === 0) break;
    routed = route(open, makers);
    // 再レビューで新しく見つかった、レッスンの外の指摘も報告に載せる。
    state.findings.push(
      ...routed.outside.filter(
        (f) => !state.findings.some((g) => g.id === f.id),
      ),
    );
    if (rounds === MAX_REREVIEWS) {
      state.remaining = forRereview(routed);
      break;
    }
  }

  async function fixRound(
    target: Routed,
    round: number,
  ): Promise<{ role: Maker; output: WorkOutput }[]> {
    const task = `直す ${round}`;
    const done: { role: Maker; output: WorkOutput }[] = [];
    // 計画の直しを先にし、その内容を動画と演習のエージェントに伝える。
    let plannerChange: string | undefined;
    if (target.planner.length > 0) {
      const output = await work("planner", task, fixPrompt(target.planner));
      done.push({ role: "planner", output });
      plannerChange = output.summary;
    }
    const others = (["video", "exercise"] as const).filter(
      (maker) =>
        makers.includes(maker) && (target[maker].length > 0 || plannerChange),
    );
    const outputs = await Promise.all(
      others.map((maker) =>
        work(maker, task, fixPrompt(target[maker], plannerChange)),
      ),
    );
    others.forEach((role, i) => done.push({ role, output: outputs[i] }));
    const added = outputs.flatMap((output) => output.terms);
    if (added.length > 0) state.addedTerms.push(...(await env.addTerms(added)));
    return done;
  }

  state.finishedAt = env.now();
  env.save(state);
  return state;
}
