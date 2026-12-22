// レッスンを作るスクリプト（tools/content-make/）の、流れ・指摘の振り分け・再レビュー・報告のテスト。
import { describe, expect, it } from "vitest";
import {
  claudeArgs,
  modelsOf,
  parseResult,
  type AgentCall,
  type AgentResult,
  type Role,
} from "./claude.ts";
import {
  makeLesson,
  makersFor,
  parseArgs,
  resumeState,
  type Environment,
  type LessonKind,
  type RunState,
} from "./make.ts";
import { renderReport } from "./report.ts";
import {
  forRereview,
  mergeTerms,
  PLAN_REVIEW_SCHEMA,
  REVIEW_SCHEMA,
  route,
  stillOpen,
  type Finding,
  type PlanReviewOutput,
  type PlanTarget,
  type ReviewOutput,
  type Target,
  type TermEntry,
  type WorkOutput,
} from "./review.ts";

function finding<T extends Target | PlanTarget>(
  id: string,
  severity: "high" | "low",
  target: T,
): Finding<T> {
  return {
    id,
    severity,
    target,
    location: "",
    problem: id,
    evidence: "",
    suggestion: "",
  };
}

function work(overrides: Partial<WorkOutput> = {}): WorkOutput {
  return {
    summary: "",
    fixes: [],
    unverified: [],
    outside: [],
    terms: [],
    ...overrides,
  };
}

function review(overrides: Partial<ReviewOutput> = {}): ReviewOutput {
  return {
    findings: [],
    resolved: [],
    edited: [],
    checked: "",
    unverified: [],
    ...overrides,
  };
}

function planReview(
  overrides: Partial<PlanReviewOutput> = {},
): PlanReviewOutput {
  return {
    findings: [],
    resolved: [],
    checked: "",
    unverified: [],
    ...overrides,
  };
}

// エージェントの返事を、呼んだ順に決めておく環境。計画のレビューは、決めなければ、指摘なしを 1 回返す。
function fakeEnvironment(given: Partial<Record<Role, unknown[]>>) {
  const answers: Partial<Record<Role, unknown[]>> = {
    "plan-reviewer": [planReview()],
    ...given,
  };
  const calls: AgentCall[] = [];
  const terms: TermEntry[][] = [];
  let clock = 0;
  let session = 0;
  const env: Environment = {
    runAgent: (call) => {
      calls.push(call);
      const queue = answers[call.role] ?? [];
      const output = queue.shift();
      if (output === undefined)
        return Promise.reject(new Error(`${call.role} の返事が無い`));
      clock += 60_000;
      const result: AgentResult = {
        sessionId: call.sessionId,
        output,
        usage: { input: 1, output: 10, cacheRead: 100, cacheWrite: 1000 },
        durationMs: 60_000,
        costUsd: 0,
        denials: [],
        raw: {},
      };
      return Promise.resolve(result);
    },
    runCheck: () => Promise.resolve({ ok: true, output: "" }),
    addTerms: (added) => {
      terms.push(added);
      return Promise.resolve(added);
    },
    newSessionId: () => `s${++session}`,
    now: () => clock,
    log: () => {},
    save: () => {},
  };
  return { env, calls, terms };
}

function tasks(calls: AgentCall[]): string[] {
  return calls.map((c) => `${c.role}:${c.task}`);
}

describe("parseArgs", () => {
  it("--lesson とレッスン ID を読む", () => {
    expect(parseArgs(["--lesson", "c01-02"])).toEqual({
      lesson: "c01-02",
      resume: false,
    });
    expect(parseArgs(["--lesson", "ch03-review", "--resume"])).toEqual({
      lesson: "ch03-review",
      resume: true,
    });
  });

  it("引数が違うときは、エラーの文を返す", () => {
    expect(typeof parseArgs([])).toBe("string");
    expect(typeof parseArgs(["--lesson", "x01"])).toBe("string");
  });
});

describe("makersFor", () => {
  it.each<[LessonKind, string[]]>([
    ["lesson", ["planner", "video", "exercise"]],
    ["video_only", ["planner", "video"]],
    ["chapter_review", ["planner", "exercise"]],
  ])("%s", (kind, makers) => {
    expect(makersFor(kind)).toEqual(makers);
  });
});

describe("route", () => {
  it("宛先ごとに分け、動かしていないエージェント宛ての指摘は outside に回す", () => {
    const routed = route(
      [
        finding("R1", "high", "video"),
        finding("R2", "low", "exercise"),
        finding("R3", "high", "outside"),
      ],
      ["planner", "video"],
    );
    expect(routed.video.map((f) => f.id)).toEqual(["R1"]);
    expect(routed.exercise).toEqual([]);
    expect(routed.outside.map((f) => f.id)).toEqual(["R2", "R3"]);
  });

  it("再レビューには、直させた重い指摘だけを回す", () => {
    const routed = route(
      [
        finding("R1", "high", "video"),
        finding("R2", "low", "video"),
        finding("R3", "high", "outside"),
        finding("R4", "high", "exercise"),
      ],
      ["planner", "video", "exercise"],
    );
    expect(forRereview(routed).map((f) => f.id)).toEqual(["R1", "R4"]);
  });
});

describe("stillOpen", () => {
  it("直っていない指摘・判定の無い指摘と、新しい重い指摘を返す", () => {
    const asked = [
      finding("R1", "high", "video"),
      finding("R2", "high", "exercise"),
      finding("R3", "high", "video"),
    ];
    const open = stillOpen(
      asked,
      review({
        resolved: [
          { id: "R1", ok: true, note: "" },
          { id: "R2", ok: false, note: "まだ" },
        ],
        findings: [
          finding("R1-1", "high", "video"),
          finding("R1-2", "low", "video"),
        ],
      }),
    );
    expect(open.map((f) => f.id)).toEqual(["R2", "R3", "R1-1"]);
    expect(open[0].evidence).toContain("まだ");
  });
});

describe("mergeTerms", () => {
  it("表に無い語だけを足す", () => {
    const merged = mergeTerms(
      [{ term: "参照", avoid: [] }],
      [
        { term: "参照", avoid: ["x"] },
        { term: "標準出力", avoid: [] },
        { term: "標準出力", avoid: [] },
      ],
    );
    expect(merged.added.map((t) => t.term)).toEqual(["標準出力"]);
    expect(merged.table.map((t) => t.term)).toEqual(["参照", "標準出力"]);
  });
});

describe("makeLesson", () => {
  it("計画の後に動画と演習を作り、レビューの指摘を宛先に直させ、重い指摘だけを再レビューする。レビューは計画のエージェントが、計画の会話の続きで行う", async () => {
    const { env, calls, terms } = fakeEnvironment({
      video: [work(), work({ fixes: [{ id: "R1", done: true, note: "" }] })],
      exercise: [work({ terms: [{ term: "標準出力", avoid: [] }] }), work()],
      planner: [
        work(),
        review({
          findings: [
            finding("R1", "high", "video"),
            finding("R2", "low", "exercise"),
            finding("R3", "low", "outside"),
          ],
        }),
        review({ resolved: [{ id: "R1", ok: true, note: "" }] }),
      ],
    });
    const state = await makeLesson("c01-02", "lesson", env);
    expect(tasks(calls)).toEqual([
      "planner:作る",
      "plan-reviewer:レビュー",
      "video:作る",
      "exercise:作る",
      "planner:レビュー",
      "video:直す 1",
      "exercise:直す 1",
      "planner:再レビュー 1",
    ]);
    // レビューは、計画を作った会話の続きで、レビューの形の結果を返させる。
    expect(calls[4].resume).toBe(true);
    expect(calls[4].sessionId).toBe(calls[0].sessionId);
    expect(calls[4].schema).toBe(REVIEW_SCHEMA);
    // 再レビューも同じ会話の続きで、重い指摘だけを渡す。
    const rereview = calls[7];
    expect(rereview.resume).toBe(true);
    expect(rereview.sessionId).toBe(calls[0].sessionId);
    expect(rereview.prompt).toContain("R1");
    expect(rereview.prompt).not.toContain('"R2"');
    // 直しは、作ったエージェントの会話の続きで頼む。
    expect(calls[5].resume).toBe(true);
    expect(calls[5].sessionId).toBe(calls[2].sessionId);
    expect(terms).toEqual([[{ term: "標準出力", avoid: [] }]]);
    expect(state.remaining).toEqual([]);
    expect(state.findings.map((f) => f.id).sort()).toEqual(["R1", "R2", "R3"]);
    expect(state.finishedAt).toBeDefined();
  });

  it("軽い指摘だけなら、直して、再レビューしない", async () => {
    const { env, calls } = fakeEnvironment({
      planner: [work(), review({ findings: [finding("R1", "low", "video")] })],
      video: [work(), work()],
    });
    await makeLesson("c01-01", "video_only", env);
    expect(tasks(calls)).toEqual([
      "planner:作る",
      "plan-reviewer:レビュー",
      "video:作る",
      "planner:レビュー",
      "video:直す 1",
    ]);
  });

  it("計画のエージェントがレビューの中で直したことを、指摘を直すエージェントに伝え、チェックをする", async () => {
    const { env, calls } = fakeEnvironment({
      planner: [
        work(),
        review({
          edited: ["script.json の m2 の text"],
          findings: [finding("R1", "low", "video")],
        }),
      ],
      video: [work(), work()],
      exercise: [work()],
    });
    await makeLesson("c01-02", "lesson", env);
    expect(tasks(calls).slice(4)).toEqual(["planner:レビュー", "video:直す 1"]);
    expect(calls[5].prompt).toContain("script.json の m2 の text");
  });

  it("指摘が無くても、計画のエージェントが自分で直したら、チェックをする", async () => {
    const run = async (edited: string[]) => {
      const { env } = fakeEnvironment({
        planner: [work(), review({ edited })],
        video: [work()],
      });
      const state = await makeLesson("c01-01", "video_only", env);
      return [...new Set(state.checks.map((c) => c.when))];
    };
    expect(await run([])).toEqual(["作った後"]);
    expect(await run(["design.md"])).toEqual([
      "作った後",
      "直した後（1 回目）",
    ]);
  });

  it("再レビューは 2 回までにし、残った重い指摘を報告に残す", async () => {
    const stillWrong = review({
      resolved: [{ id: "R1", ok: false, note: "まだ" }],
    });
    const { env, calls } = fakeEnvironment({
      video: [work(), work(), work()],
      exercise: [work()],
      planner: [
        work(),
        review({ findings: [finding("R1", "high", "video")] }),
        stillWrong,
        stillWrong,
      ],
    });
    const state = await makeLesson("c01-02", "lesson", env);
    expect(tasks(calls).slice(4)).toEqual([
      "planner:レビュー",
      "video:直す 1",
      "planner:再レビュー 1",
      "video:直す 2",
      "planner:再レビュー 2",
    ]);
    // 後に直す作業が無いことを、最後の再レビューだけに伝える。
    expect(calls[6].prompt).not.toContain("最後の再レビュー");
    expect(calls[8].prompt).toContain("最後の再レビュー");
    expect(state.remaining.map((f) => f.id)).toEqual(["R1"]);
    expect(renderReport(state)).toContain("| R1 | 重い | 動画 |");
  });

  it("レビューで止まった記録の続きからは、作り終えた役割を飛ばし、レビューから始める", async () => {
    // 1 回目: レビューの呼び出しが失敗して止まる。
    const first = fakeEnvironment({
      planner: [work()],
      video: [work()],
      exercise: [work()],
    });
    const saved: RunState[] = [];
    first.env.save = (state) => saved.push(structuredClone(state));
    await expect(makeLesson("c01-03", "lesson", first.env)).rejects.toThrow();
    const stopped = saved.at(-1)!;
    expect(stopped.stoppedAt).toBeDefined();

    // 2 回目: 10 分後に続きから動かす。
    const restored = resumeState(stopped, stopped.stoppedAt! + 600_000);
    if (typeof restored === "string") throw new Error(restored);
    expect(restored.pausedMs).toBe(600_000);
    const second = fakeEnvironment({
      video: [work()],
      planner: [review({ findings: [finding("R1", "low", "video")] })],
    });
    const state = await makeLesson("c01-03", "lesson", second.env, restored);
    expect(tasks(second.calls)).toEqual(["planner:レビュー", "video:直す 1"]);
    // レビューは、1 回目に計画を作った会話の続きで行う。
    expect(second.calls[0].resume).toBe(true);
    expect(second.calls[0].sessionId).toBe(stopped.sessions.planner);
    // 直しは、1 回目に作った動画作成の会話の続きで頼む。
    expect(second.calls[1].sessionId).toBe(stopped.sessions.video);
    expect(state.finishedAt).toBeDefined();
    expect(renderReport(state)).toContain("止まっていた 10.0 分");
  });

  it("最後まで進んだ記録と、最初のレビューより後で止まった記録は、続きから動かさない", () => {
    const base = {
      lesson: "c01-03",
      kind: "lesson",
      startedAt: 0,
      sessions: {},
      calls: [],
      works: [],
      planReview: { done: true, reviews: [], findings: [], unconfirmed: [] },
      reviews: [],
      findings: [],
      remaining: [],
      addedTerms: [],
      checks: [],
    } satisfies RunState;
    expect(typeof resumeState({ ...base, finishedAt: 1 }, 2)).toBe("string");
    expect(
      typeof resumeState(
        { ...base, reviews: [{ task: "レビュー", output: review() }] },
        2,
      ),
    ).toBe("string");
  });
});

describe("makeLesson の計画のレビュー", () => {
  it("動画と演習を作る前に、計画とは別の会話でレビューし、計画のエージェントに直させ、重い指摘だけを再レビューする", async () => {
    const { env, calls } = fakeEnvironment({
      planner: [
        work(),
        work({
          fixes: [
            { id: "P1", done: true, note: "直した" },
            { id: "P2", done: true, note: "直した" },
          ],
        }),
        review(),
      ],
      "plan-reviewer": [
        planReview({
          findings: [
            finding("P1", "high", "planner"),
            finding("P2", "low", "planner"),
            finding("P3", "high", "outside"),
          ],
        }),
        planReview({ resolved: [{ id: "P1", ok: true, note: "" }] }),
      ],
      video: [work()],
      exercise: [work()],
    });
    const state = await makeLesson("c01-02", "lesson", env);
    expect(tasks(calls)).toEqual([
      "planner:作る",
      "plan-reviewer:レビュー",
      "planner:計画を直す 1",
      "plan-reviewer:再レビュー 1",
      "video:作る",
      "exercise:作る",
      "planner:レビュー",
    ]);
    // レビューは新しい会話で、計画のレビューの形の結果を返させる。
    expect(calls[1].resume).toBe(false);
    expect(calls[1].sessionId).not.toBe(calls[0].sessionId);
    expect(calls[1].schema).toBe(PLAN_REVIEW_SCHEMA);
    // 直しは、計画を作った会話の続きで、軽い指摘も渡す。レッスンの外の指摘は渡さない。
    expect(calls[2].sessionId).toBe(calls[0].sessionId);
    expect(calls[2].prompt).toContain('"P1"');
    expect(calls[2].prompt).toContain('"P2"');
    expect(calls[2].prompt).not.toContain('"P3"');
    // 再レビューは、レビューの会話の続きで、重い指摘だけを渡す。
    expect(calls[3].resume).toBe(true);
    expect(calls[3].sessionId).toBe(calls[1].sessionId);
    expect(calls[3].prompt).toContain('"P1"');
    expect(calls[3].prompt).not.toContain('"P2"');
    expect(state.planReview.done).toBe(true);
    expect(state.planReview.unconfirmed).toEqual([]);
    // できたレッスンのレビューの指摘とは分けて記録する。
    expect(state.findings).toEqual([]);
    const report = renderReport(state);
    expect(report).toContain("| P1 | 重い | 計画 |");
    expect(report.slice(report.indexOf("### レッスンの外の指摘"))).toContain(
      "| P3 | 重い | レッスンの外 |",
    );
  });

  it("軽い指摘だけなら、直して、再レビューせずに作り始める", async () => {
    const { env, calls } = fakeEnvironment({
      planner: [work(), work(), review()],
      "plan-reviewer": [
        planReview({ findings: [finding("P1", "low", "planner")] }),
      ],
      video: [work()],
    });
    await makeLesson("c01-01", "video_only", env);
    expect(tasks(calls)).toEqual([
      "planner:作る",
      "plan-reviewer:レビュー",
      "planner:計画を直す 1",
      "video:作る",
      "planner:レビュー",
    ]);
  });

  it("再レビューは 2 回までにし、残った重い指摘は、もう 1 回だけ直して、確かめていないことを報告に残す", async () => {
    const stillWrong = planReview({
      resolved: [{ id: "P1", ok: false, note: "まだ" }],
      findings: [finding("P1-1", "low", "planner")],
    });
    const { env, calls } = fakeEnvironment({
      planner: [work(), work(), work(), work(), review()],
      "plan-reviewer": [
        planReview({ findings: [finding("P1", "high", "planner")] }),
        stillWrong,
        stillWrong,
      ],
      video: [work()],
      exercise: [work()],
    });
    const state = await makeLesson("c01-02", "lesson", env);
    expect(tasks(calls)).toEqual([
      "planner:作る",
      "plan-reviewer:レビュー",
      "planner:計画を直す 1",
      "plan-reviewer:再レビュー 1",
      "planner:計画を直す 2",
      "plan-reviewer:再レビュー 2",
      "planner:計画を直す 3",
      "video:作る",
      "exercise:作る",
      "planner:レビュー",
    ]);
    // 直っていない理由を、次の直しに渡す。
    expect(calls[4].prompt).toContain("再レビュー: まだ");
    expect(state.planReview.unconfirmed.map((f) => f.id)).toEqual(["P1"]);
    expect(state.planReview.findings.map((f) => f.id)).toEqual(["P1"]);
  });

  it("計画のレビューの途中で止まったら、計画は作り直さず、計画のレビューを新しい会話で最初からやり直す", async () => {
    // 1 回目: 再レビューの呼び出しが失敗して止まる。
    const first = fakeEnvironment({
      planner: [work(), work()],
      "plan-reviewer": [
        planReview({ findings: [finding("P1", "high", "planner")] }),
      ],
    });
    const saved: RunState[] = [];
    first.env.save = (state) => saved.push(structuredClone(state));
    await expect(makeLesson("c01-03", "lesson", first.env)).rejects.toThrow();
    const stopped = saved.at(-1)!;
    expect(stopped.planReview.done).toBe(false);

    const restored = resumeState(stopped, stopped.stoppedAt!);
    if (typeof restored === "string") throw new Error(restored);
    const second = fakeEnvironment({
      planner: [review()],
      video: [work()],
      exercise: [work()],
    });
    const state = await makeLesson("c01-03", "lesson", second.env, restored);
    expect(tasks(second.calls)).toEqual([
      "plan-reviewer:レビュー",
      "video:作る",
      "exercise:作る",
      "planner:レビュー",
    ]);
    expect(second.calls[0].resume).toBe(false);
    expect(state.planReview.findings).toEqual([]);
  });
});

describe("claudeArgs", () => {
  const call = (role: Role, resume: boolean): AgentCall => ({
    role,
    task: "作る",
    prompt: "p",
    schema: { type: "object" },
    sessionId: "id",
    resume,
  });

  it("計画と計画のレビューは Opus 5.6、動画と演習は Sonnet 5.6 で、エフォートはどれも high", () => {
    for (const [role, model] of [
      ["planner", "claude-opus-5-6"],
      ["plan-reviewer", "claude-opus-5-6"],
      ["video", "claude-sonnet-5-6"],
      ["exercise", "claude-sonnet-5-6"],
    ] as const) {
      const args = claudeArgs(call(role, false));
      expect(args[args.indexOf("--model") + 1]).toBe(model);
      expect(args[args.indexOf("--effort") + 1]).toBe("high");
    }
  });

  it("新しい会話は --session-id で、続きは --resume で始める", () => {
    expect(claudeArgs(call("video", false))).toContain("--session-id");
    expect(claudeArgs(call("video", true))).toContain("--resume");
  });

  it("計画のレビューは、確かめるコードを置く場所にだけ書ける", () => {
    const args = claudeArgs(call("plan-reviewer", false));
    expect(args[args.indexOf("--permission-mode") + 1]).toBe("default");
    expect(args.filter((arg) => /^(Write|Edit)/.test(arg))).toEqual([
      "Write(src-tauri/target/lesson-plan/*/plan-review/**)",
      "Edit(src-tauri/target/lesson-plan/*/plan-review/**)",
    ]);
    const planner = claudeArgs(call("planner", false));
    expect(planner[planner.indexOf("--permission-mode") + 1]).toBe(
      "acceptEdits",
    );
  });

  it("音声は動画作成だけが、静止画は動画作成と、レビューをする計画だけが使える", () => {
    expect(claudeArgs(call("planner", false)).join(" ")).toContain(
      "content:stills",
    );
    expect(claudeArgs(call("planner", false)).join(" ")).not.toContain(
      "content:voice",
    );
    expect(claudeArgs(call("exercise", false)).join(" ")).not.toContain(
      "content:voice",
    );
    expect(claudeArgs(call("exercise", false)).join(" ")).not.toContain(
      "content:stills",
    );
    expect(claudeArgs(call("video", false)).join(" ")).toContain(
      "content:voice",
    );
  });
});

describe("modelsOf", () => {
  it("動いたモデルの ID を返す", () => {
    expect(modelsOf({ modelUsage: { "claude-opus-5-6": {} } })).toEqual([
      "claude-opus-5-6",
    ]);
    expect(modelsOf({})).toEqual([]);
  });
});

describe("parseResult", () => {
  it("決まった形の結果と、その回だけの使用量（usage）を読む。累計になる modelUsage は使わない", () => {
    const result = parseResult(
      JSON.stringify({
        is_error: false,
        session_id: "s",
        structured_output: { ok: 1 },
        duration_ms: 5,
        total_cost_usd: 1.5,
        permission_denials: [],
        usage: {
          input_tokens: 2,
          output_tokens: 51,
          cache_read_input_tokens: 32849,
          cache_creation_input_tokens: 323,
        },
        modelUsage: {
          a: {
            inputTokens: 8,
            outputTokens: 105,
            cacheReadInputTokens: 65655,
            cacheCreationInputTokens: 33173,
          },
        },
      }),
    );
    expect(result.output).toEqual({ ok: 1 });
    expect(result.usage).toEqual({
      input: 2,
      output: 51,
      cacheRead: 32849,
      cacheWrite: 323,
    });
  });

  it("失敗した結果は、エラーにする", () => {
    expect(() =>
      parseResult(JSON.stringify({ is_error: true, result: "認証できない" })),
    ).toThrow("認証できない");
  });
});

describe("renderReport", () => {
  it("時間とトークンを、Issue #488 の値と比べて書く", () => {
    const state: RunState = {
      lesson: "c01-02",
      kind: "lesson",
      startedAt: 0,
      finishedAt: 22.4 * 60_000,
      sessions: { planner: "s1" },
      calls: [],
      works: [],
      planReview: { done: true, reviews: [], findings: [], unconfirmed: [] },
      reviews: [],
      findings: [],
      remaining: [],
      addedTerms: [],
      checks: [],
    };
    const text = renderReport(state);
    expect(text).toContain("かかった時間: 22.4 分（Issue #488 の値の 10%");
    expect(text).toContain("計画: s1");
  });
});
