// レッスンを作るスクリプトの報告（report.md）。
import {
  addUsage,
  modelsOf,
  NO_USAGE,
  totalTokens,
  type Role,
  type Usage,
} from "./claude.ts";
import type { CallRecord, RunState } from "./make.ts";
import type { Finding, PlanTarget, Target } from "./review.ts";

// Issue #488 で測った、前の仕組み（ディレクターと 5 つの役割）で c01-01 を作ったときの値。
export const BASELINE = { minutes: 224, tokens: 132_500_000 };

const ROLE_NAMES: Record<Role, string> = {
  planner: "計画",
  "plan-reviewer": "計画のレビュー",
  video: "動画作成",
  exercise: "演習問題作成",
};

const TARGET_NAMES: Record<Target | PlanTarget, string> = {
  planner: "計画",
  video: "動画",
  exercise: "演習",
  outside: "レッスンの外",
};

function million(tokens: number): string {
  return `${(tokens / 1_000_000).toFixed(2)} 百万`;
}

function minutes(ms: number): string {
  return (ms / 60000).toFixed(1);
}

function cell(value: string): string {
  return value.replace(/\|/g, "\\|").replace(/\n/g, " ");
}

export function usageByRole(
  state: RunState,
): Map<Role, { usage: Usage; ms: number }> {
  const byRole = new Map<Role, { usage: Usage; ms: number }>();
  for (const call of state.calls) {
    const spent = call.result ?? call.spent;
    if (!spent) continue;
    const sum = byRole.get(call.role) ?? { usage: NO_USAGE, ms: 0 };
    byRole.set(call.role, {
      usage: addUsage(sum.usage, spent.usage),
      ms: sum.ms + spent.durationMs,
    });
  }
  return byRole;
}

// 呼び出しごとの行。計画と、できたレッスンのレビューは同じエージェントが行うので、作業ごとに分けて見られるようにする。
function callLines(calls: CallRecord[]): string[] {
  return calls.flatMap((call) => {
    const spent = call.result ?? call.spent;
    if (!spent) return [];
    const task = call.result ? call.task : `${call.task}（利用の制限で中断）`;
    return [
      `| ${ROLE_NAMES[call.role]} | ${task} | ${minutes(spent.durationMs)} | ${million(totalTokens(spent.usage))} | ${million(spent.usage.output)} | ${modelsOf(call.result?.raw).join("、")} |`,
    ];
  });
}

function findingLines(findings: Finding<Target | PlanTarget>[]): string[] {
  if (findings.length === 0) return ["なし", ""];
  return [
    "| ID | 重さ | 宛先 | 場所 | 問題 |",
    "| --- | --- | --- | --- | --- |",
    ...findings.map(
      (f) =>
        `| ${cell(f.id)} | ${f.severity === "high" ? "重い" : "軽い"} | ${TARGET_NAMES[f.target]} | ${cell(f.location)} | ${cell(f.problem)} |`,
    ),
    "",
  ];
}

function bullets(items: string[]): string[] {
  return items.length === 0
    ? ["なし", ""]
    : [...items.map((item) => `- ${item}`), ""];
}

export function renderReport(state: RunState): string {
  const end =
    state.finishedAt ?? state.calls.at(-1)?.startedAt ?? state.startedAt;
  const wall = end - state.startedAt - (state.pausedMs ?? 0);
  const byRole = usageByRole(state);
  const total = [...byRole.values()].reduce(
    (sum, r) => addUsage(sum, r.usage),
    NO_USAGE,
  );
  const tokens = totalTokens(total);
  const failed = state.calls.filter((call) => call.error);
  const lines = [
    `# レッスン ${state.lesson} を作った記録`,
    "",
    state.finishedAt ? "最後まで進みました。" : "途中で止まりました。",
    "",
    ...(state.pausedMs
      ? [
          `途中で止まり、続きから動かしました。止まっていた ${minutes(state.pausedMs)} 分（利用の制限の解除を待った時間を含む）は、かかった時間に含めていません。`,
          "",
        ]
      : []),
    ...(state.pullRequest
      ? [
          `pull request: #${state.pullRequest}（${state.mergedAt ? "マージ済み" : "まだマージされていない"}）`,
          "",
        ]
      : []),
    "## 時間とトークン",
    "",
    `- かかった時間: ${minutes(wall)} 分（Issue #488 の値の ${((wall / 60000 / BASELINE.minutes) * 100).toFixed(0)}%。目安は 10% 以下）`,
    `- トークン: ${million(tokens)}（同じく ${((tokens / BASELINE.tokens) * 100).toFixed(0)}%）。キャッシュの読み込み ${million(total.cacheRead)}、キャッシュへの書き込み ${million(total.cacheWrite)}、出力 ${million(total.output)}、キャッシュなしの入力 ${total.input}`,
    "",
    "| 役割 | 呼んだ回数 | 動いた時間（分） | トークン |",
    "| --- | --- | --- | --- |",
    ...[...byRole.entries()].map(
      ([role, r]) =>
        `| ${ROLE_NAMES[role]} | ${state.calls.filter((c) => c.role === role && c.result).length} | ${minutes(r.ms)} | ${million(totalTokens(r.usage))} |`,
    ),
    "",
    "動画作成と演習問題作成は並列に動くので、動いた時間の合計は、かかった時間より長くなります。",
    "",
    "| 役割 | 作業 | 動いた時間（分） | トークン | うち出力 | 動いたモデル |",
    "| --- | --- | --- | --- | --- | --- |",
    ...callLines(state.calls),
    "",
    "## 計画のレビューの指摘",
    "",
    ...findingLines(state.planReview.findings),
    "### 再レビューの上限を超えたので、直した結果を確かめていない重い指摘",
    "",
    ...findingLines(state.planReview.unconfirmed),
    "## できたレッスンのレビューの指摘",
    "",
    ...findingLines(state.findings),
    "### 再レビューの上限を超えて残った重い指摘",
    "",
    ...findingLines(state.remaining),
    "### レッスンの外の指摘（Issue にするか直すかを決める）",
    "",
    ...findingLines(
      [...state.planReview.findings, ...state.findings].filter(
        (f) => f.target === "outside",
      ),
    ),
    "## 各役割から返ったこと",
    "",
    ...state.works.flatMap((w) => [
      `### ${ROLE_NAMES[w.role]}（${w.task}）`,
      "",
      w.output.summary,
      "",
      "確かめきれなかったこと:",
      "",
      ...bullets(w.output.unverified),
      "レッスンの外のこと:",
      "",
      ...bullets(w.output.outside),
    ]),
    ...state.planReview.reviews.flatMap((r) => [
      `### 計画のレビュー（${r.task}）`,
      "",
      r.output.checked,
      "",
      "確かめきれなかったこと:",
      "",
      ...bullets(r.output.unverified),
    ]),
    ...state.reviews.flatMap((r) => [
      `### できたレッスンのレビュー（${r.task}）`,
      "",
      r.output.checked,
      "",
      "計画のエージェントが自分で直したこと:",
      "",
      ...bullets(r.output.edited),
      "確かめきれなかったこと:",
      "",
      ...bullets(r.output.unverified),
    ]),
    "## 訳語の表に足した語（演習問題作成から）",
    "",
    ...bullets(
      state.addedTerms.map((t) => `${t.term}${t.note ? `: ${t.note}` : ""}`),
    ),
    "## チェック",
    "",
    ...bullets(
      state.checks.map(
        (c) => `${c.when}: ${c.command} は${c.ok ? "通った" : "通らなかった"}`,
      ),
    ),
    "## 許可が無くて使えなかった道具",
    "",
    ...bullets(
      state.calls.flatMap((c) =>
        (c.result?.denials ?? []).map(
          (d) => `${ROLE_NAMES[c.role]}（${c.task}）: ${JSON.stringify(d)}`,
        ),
      ),
    ),
    "## 失敗した呼び出し",
    "",
    ...bullets(
      failed.map((c) => `${ROLE_NAMES[c.role]}（${c.task}）: ${c.error ?? ""}`),
    ),
    "## 会話の ID（続けて頼むとき）",
    "",
    ...bullets(
      Object.entries(state.sessions).map(
        ([role, id]) => `${ROLE_NAMES[role as Role]}: ${id}`,
      ),
    ),
  ];
  return lines.join("\n");
}
