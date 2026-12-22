// レッスンを、計画・計画のレビュー・動画・演習の 4 つのエージェントで作るスクリプトの流れ。
// 計画は、動画と演習を作る前に、別のエージェントがレビューし、計画のエージェントが直す。
// できたレッスンのレビューは、計画のエージェントが、計画を作った会話の続きで行う。
// 親のエージェントは置かず、このスクリプトが順番・並列・指摘の振り分け・再レビューを決める。
import {
  SessionNotFoundError,
  UsageLimitError,
  type AgentCall,
  type AgentResult,
  type Role,
  type Usage,
} from "./claude.ts";
import { retryTime } from "./limit.ts";
import {
  forRereview,
  PLAN_REVIEW_SCHEMA,
  REVIEW_SCHEMA,
  route,
  stillOpen,
  WORK_SCHEMA,
  type Finding,
  type Fixer,
  type Maker,
  type PlanReviewOutput,
  type PlanTarget,
  type ReviewOutput,
  type Routed,
  type TermEntry,
  type WorkOutput,
} from "./review.ts";

// 再レビューの上限の回数（計画のレビューと、できたレッスンのレビューのそれぞれ）。
// できたレッスンのレビューで、超えて残った重い指摘は、直さずに報告に書く。
// 計画のレビューでは、最後にもう 1 回だけ直し、確かめ直していないことを報告に書く（誤りの残る計画から作らせないため）。
export const MAX_REREVIEWS = 2;

export type LessonKind = "lesson" | "video_only" | "chapter_review";

// 引数を読む。誤っているときは、エラーの文を返す。
// レッスン ID を並べると、その順に 1 つずつ作る。
// --resume を付けると、最初のレッスンを、途中で止まった記録（run.json）の続きから動かす。残りは新しく作る。
export function parseArgs(
  argv: string[],
): { lessons: string[]; resume: boolean } | string {
  const resume = argv.includes("--resume");
  const [option, ...lessons] = argv.filter((arg) => arg !== "--resume");
  if (option !== "--lesson" || lessons.length === 0) {
    return "使い方: npm run content:make -- --lesson <レッスン ID> [<次のレッスン ID> ...] [--resume]";
  }
  const wrong = lessons.find((id) => !/^(c|ch)\d{2}-(\d{2}|review)$/.test(id));
  if (wrong !== undefined) return `レッスン ID の形が違います: ${wrong}`;
  if (new Set(lessons).size < lessons.length) {
    return "同じレッスン ID が 2 回以上あります。";
  }
  return { lessons, resume };
}

// レッスンを、並べた順に 1 つずつ作る。次のレッスンは、前のレッスンがマージされてから始める（前のレッスンの
// 設計メモと台本を読んで作るため）。1 つでも失敗したら、そこで止まり、失敗したものから後のレッスンを返す。
export async function makeInOrder(
  lessons: string[],
  resume: boolean,
  makeOne: (lesson: string, resume: boolean) => Promise<void>,
): Promise<{ remaining: string[]; error?: unknown }> {
  for (const [index, lesson] of lessons.entries()) {
    try {
      await makeOne(lesson, resume && index === 0);
    } catch (error) {
      return { remaining: lessons.slice(index), error };
    }
  }
  return { remaining: [] };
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
  // 5 時間の利用の制限で止まるまでに使った分。
  spent?: { usage: Usage; durationMs: number };
}

export interface CheckRecord {
  when: string;
  command: string;
  ok: boolean;
  output: string;
}

// 計画のレビューの記録。
export interface PlanReviewState {
  // 計画のレビューと直しが終わり、動画と演習に進んでよいか。
  done: boolean;
  reviews: { task: string; output: PlanReviewOutput }[];
  // 計画のレビューの指摘（再レビューで新しく見つかったものを含む）。
  findings: Finding<PlanTarget>[];
  // 再レビューの上限を超えたので、直した結果を確かめていない重い指摘。
  unconfirmed: Finding<PlanTarget>[];
}

export interface RunState {
  lesson: string;
  kind: LessonKind;
  startedAt: number;
  finishedAt?: number;
  // 途中で止まったとき（エージェントの呼び出しが失敗したとき）の時刻。
  stoppedAt?: number;
  // 止まってから続きを動かすまでの時間と、利用の制限の解除を待った時間の合計。かかった時間から除く。
  pausedMs?: number;
  sessions: Partial<Record<Role, string>>;
  calls: CallRecord[];
  works: { role: Maker; task: string; output: WorkOutput }[];
  planReview: PlanReviewState;
  reviews: { task: string; output: ReviewOutput }[];
  // 最初のレビューの指摘（宛先は振り分けた後のもの）。
  findings: Finding[];
  // 再レビューの上限を超えて、残った重い指摘。
  remaining: Finding[];
  addedTerms: TermEntry[];
  checks: CheckRecord[];
  // 重い指摘が残ったので、マージせずに止めて、ユーザーに知らせたか。
  held?: boolean;
  // レッスンの pull request の番号と、マージされたことを確かめた時刻。
  pullRequest?: number;
  mergedAt?: number;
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
  // 指した時刻まで待つ。
  sleepUntil: (time: number) => Promise<void>;
  log: (message: string) => void;
  // 途中の状態を書き出す（スクリプトが途中で止まっても、そこまでの記録を残すため）。
  save: (state: RunState) => void;
}

const MAKER_NAMES: Record<Role, string> = {
  planner: "計画",
  "plan-reviewer": "計画のレビュー",
  video: "動画作成",
  exercise: "演習問題作成",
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

function newPlanReview(): PlanReviewState {
  return { done: false, reviews: [], findings: [], unconfirmed: [] };
}

export function createPrompt(
  role: Maker,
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
  }
}

export function planReviewPrompt(lesson: string, kind: LessonKind): string {
  return `レッスン ${lesson}（${KIND_NAMES[kind]}）の計画ができました。動画と演習を作り始める前に、レビューしてください。役割の定義の「作業: 計画のレビュー」に従います。計画: src-tauri/target/lesson-plan/${lesson}/plan.md`;
}

export function planFixPrompt(findings: Finding<PlanTarget>[]): string {
  return `計画のレビューの指摘です。計画を直してください。役割の定義の「作業: 計画を直す」に従います。fixes に、指摘の id ごとの結果を書きます。\n\n${json(findings)}`;
}

export function planRereviewPrompt(
  findings: Finding<PlanTarget>[],
  fix: WorkOutput,
): string {
  const ids = new Set(findings.map((finding) => finding.id));
  const notes = {
    fixes: fix.fixes.filter((item) => ids.has(item.id)),
    summary: fix.summary,
  };
  return `前のレビューの重い指摘について、計画のエージェントが計画を直しました。役割の定義の「作業: 再レビュー」に従い、resolved に指摘の id ごとの判定を書いてください。\n\n確かめる指摘:\n\n${json(findings)}\n\n直しの記録:\n\n${json(notes)}`;
}

export function reviewPrompt(lesson: string, kind: LessonKind): string {
  return `あなたの計画から、レッスン ${lesson}（${KIND_NAMES[kind]}）ができました。全体をレビューしてください。役割の定義の「作業: レビュー」に従います。`;
}

export function fixPrompt(findings: Finding[], edited: string[]): string {
  const change =
    edited.length > 0
      ? `\n\nレビューの中で、計画のエージェントが、次のファイルを直しました。前に読んだ内容が変わっているので、関わるところは読み直してください。\n\n${edited.map((item) => `- ${item}`).join("\n")}`
      : "";
  return `レビューの指摘を直してください。役割の定義の「作業: 直す」に従います。fixes に、指摘の id ごとの結果を書きます。\n\n${json(findings)}${change}`;
}

export function rereviewPrompt(
  findings: Finding[],
  fixes: { role: Maker; output: WorkOutput }[],
  last: boolean,
): string {
  const notes = fixes.map((fix) => ({
    role: fix.role,
    fixes: fix.output.fixes,
    summary: fix.output.summary,
  }));
  const note = last
    ? "これが最後の再レビューです。この後に直す作業は無いので、動画や演習の直しが要る変更を、計画のファイルにしないでください。"
    : "";
  return `前のレビューの重い指摘を直しました。役割の定義の「作業: 再レビュー」に従い、resolved に指摘の id ごとの判定を書いてください。${note}\n\n直した指摘:\n\n${json(findings)}\n\n直した役割の記録:\n\n${json(notes)}`;
}

// 5 時間の利用の制限で止まった会話を、続きから動かすときの頼み方。
export function continuePrompt(prompt: string): string {
  return `利用の制限で、作業の途中で止まりました。制限が解除されたので、続きから進めてください。もうできているところは、作り直さないでください。止まったときに書きかけだったファイルがあれば、中身を確かめてから続けてください。\n\n頼んでいる作業は、次のとおりです。\n\n${prompt}`;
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
  // 計画のレビューの途中で止まったときは、計画のレビューを、新しい会話で最初からやり直す。
  if (!state.planReview.done) {
    state.planReview = newPlanReview();
    delete state.sessions["plan-reviewer"];
  }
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
    planReview: newPlanReview(),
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

  // 待った時間を、並列に動く役割で二重に数えないための、最後に待ち終わった時刻。
  let waitedTo = 0;

  // 5 時間の利用の制限が解除されるまで待つ。
  async function waitForReset(message: string): Promise<void> {
    const from = env.now();
    const until = retryTime(message, from);
    const time = new Date(until).toLocaleTimeString("ja-JP", { hour12: false });
    env.log(`利用の制限に達しました（${message}）。${time} まで待ちます`);
    state.stoppedAt ??= from;
    env.save(state);
    await env.sleepUntil(until);
    const to = env.now();
    state.pausedMs =
      (state.pausedMs ?? 0) + Math.max(0, to - Math.max(from, waitedTo));
    waitedTo = to;
    delete state.stoppedAt;
  }

  async function call(
    role: Role,
    task: string,
    prompt: string,
    schema: object,
  ): Promise<unknown> {
    // この作業の前からある会話か。
    const continued = state.sessions[role] !== undefined;
    let resume = continued;
    let text = prompt;
    for (;;) {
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
          prompt: text,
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
        if (error instanceof UsageLimitError) {
          record.spent = { usage: error.usage, durationMs: error.durationMs };
          await waitForReset(error.message);
          // 同じ会話の続きから動かす。
          resume = true;
          text = continuePrompt(prompt);
        } else if (
          error instanceof SessionNotFoundError &&
          resume &&
          !continued
        ) {
          // 始めてすぐに制限で止まり、会話が残っていないときは、新しい会話で始める。
          delete state.sessions[role];
          resume = false;
          text = prompt;
        } else {
          state.stoppedAt = env.now();
          throw error;
        }
      } finally {
        env.save(state);
      }
    }
  }

  async function work(
    role: Maker,
    task: string,
    prompt: string,
  ): Promise<WorkOutput> {
    const output = (await call(role, task, prompt, WORK_SCHEMA)) as WorkOutput;
    state.works.push({ role, task, output });
    // 並列に動く、もう片方の役割が失敗しても、できた作業を記録に残す。
    env.save(state);
    return output;
  }

  async function planReview(
    task: string,
    prompt: string,
  ): Promise<PlanReviewOutput> {
    const output = (await call(
      "plan-reviewer",
      task,
      prompt,
      PLAN_REVIEW_SCHEMA,
    )) as PlanReviewOutput;
    state.planReview.reviews.push({ task, output });
    return output;
  }

  // 計画のレビュー → 計画のエージェントが直す → 重い指摘だけ再レビュー。
  // 動画と演習がまだ無いので、チェック（content:check）は通らない。ここでは動かさない。
  async function reviewPlan(): Promise<void> {
    const { findings, unconfirmed } = state.planReview;
    const first = await planReview("レビュー", planReviewPrompt(lesson, kind));
    findings.push(...first.findings);
    let open = first.findings.filter((f) => f.target === "planner");
    for (let round = 1; open.length > 0; round++) {
      const fix = await work(
        "planner",
        `計画を直す ${round}`,
        planFixPrompt(open),
      );
      const asked = open.filter((f) => f.severity === "high");
      if (asked.length === 0) break;
      if (round > MAX_REREVIEWS) {
        unconfirmed.push(...asked);
        break;
      }
      const again = await planReview(
        `再レビュー ${round}`,
        planRereviewPrompt(asked, fix),
      );
      const remaining = stillOpen(asked, again);
      findings.push(
        ...remaining.filter((f) => !findings.some((g) => g.id === f.id)),
      );
      open = remaining.filter((f) => f.target === "planner");
    }
    state.planReview.done = true;
    env.save(state);
  }

  async function review(task: string, prompt: string): Promise<ReviewOutput> {
    const output = (await call(
      "planner",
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

  // 2. 計画のレビュー
  if (!state.planReview.done) await reviewPlan();

  // 3. 動画と演習を並列に作る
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

  // 4. できたレッスンのレビュー（1 回だけ）。計画のエージェントが、計画を作った会話の続きで行う。
  let latest = await review("レビュー", reviewPrompt(lesson, kind));
  let routed: Routed = route(latest.findings, makers);
  state.findings = Object.values(routed).flat();

  // 5. 直す → 重い指摘だけ、計画のエージェントが再レビュー
  let rounds = 0;
  for (;;) {
    const fixed = await fixRound(routed, rounds + 1, latest.edited);
    const asked = forRereview(routed);
    if (fixed.length > 0 || latest.edited.length > 0) {
      await check(`直した後（${rounds + 1} 回目）`);
    }
    if (asked.length === 0) break;
    rounds += 1;
    latest = await review(
      `再レビュー ${rounds}`,
      rereviewPrompt(asked, fixed, rounds === MAX_REREVIEWS),
    );
    const open = stillOpen(asked, latest);
    if (open.length === 0) {
      if (latest.edited.length > 0) await check(`再レビュー ${rounds} の後`);
      break;
    }
    routed = route(open, makers);
    // 再レビューで新しく見つかった、レッスンの外の指摘も報告に載せる。
    state.findings.push(
      ...routed.outside.filter(
        (f) => !state.findings.some((g) => g.id === f.id),
      ),
    );
    if (rounds === MAX_REREVIEWS) {
      state.remaining = forRereview(routed);
      if (latest.edited.length > 0) await check(`再レビュー ${rounds} の後`);
      break;
    }
  }

  async function fixRound(
    target: Routed,
    round: number,
    edited: string[],
  ): Promise<{ role: Maker; output: WorkOutput }[]> {
    const fixers = (["video", "exercise"] as const).filter(
      (fixer: Fixer) => target[fixer].length > 0,
    );
    const outputs = await Promise.all(
      fixers.map((fixer) =>
        work(fixer, `直す ${round}`, fixPrompt(target[fixer], edited)),
      ),
    );
    const added = outputs.flatMap((output) => output.terms);
    if (added.length > 0) state.addedTerms.push(...(await env.addTerms(added)));
    return fixers.map((role, i) => ({ role, output: outputs[i] }));
  }

  state.finishedAt = env.now();
  env.save(state);
  return state;
}
