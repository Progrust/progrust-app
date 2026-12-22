// レッスンを作るスクリプトの、エージェントに返させる結果の形と、レビューの指摘の振り分け。

// 作成のエージェント（計画・動画・演習）。
export type Maker = "planner" | "video" | "exercise";
// 指摘を直させるエージェント。計画のファイルは、レビューをする計画のエージェントが、レビューの中で自分で直す。
export type Fixer = Exclude<Maker, "planner">;
// 指摘の宛先。outside は、レッスンの外のファイル（documents/・tools/・ほかのレッスンなど）で、エージェントには直させない。
export type Target = Fixer | "outside";
export type Severity = "high" | "low";

// 計画のレビューの指摘の宛先。動画と演習はまだ無いので、計画か、レッスンの外だけになる。
export type PlanTarget = "planner" | "outside";

export interface Finding<T = Target> {
  id: string;
  severity: Severity;
  target: T;
  location: string;
  problem: string;
  evidence: string;
  suggestion: string;
}

interface Findings<T> {
  findings: Finding<T>[];
  // 再レビューで、渡された指摘ごとの判定。最初のレビューでは空。
  resolved: { id: string; ok: boolean; note: string }[];
}

// 計画のレビューの結果。
export interface PlanReviewOutput extends Findings<PlanTarget> {
  checked: string;
  unverified: string[];
}

// できたレッスンのレビューの結果。
export interface ReviewOutput extends Findings<Target> {
  // レビューの中で、計画のエージェントが自分で直した計画のファイルと、直した内容。
  edited: string[];
  checked: string;
  unverified: string[];
}

export interface TermEntry {
  term: string;
  code?: string;
  avoid: string[];
  note?: string;
}

export interface WorkOutput {
  summary: string;
  // 直す作業で、渡された指摘ごとの結果。作る作業では空。
  fixes: { id: string; done: boolean; note: string }[];
  unverified: string[];
  // レッスンの外のファイルを変える必要、見つけた問題、決められなかったこと。
  outside: string[];
  // 訳語の表に足す語。演習のエージェントだけが使う（並列で動く間、訳語の表は動画のエージェントだけが書くため）。
  terms: TermEntry[];
}

const text = { type: "string" };
const texts = { type: "array", items: text };

export const WORK_SCHEMA = {
  type: "object",
  properties: {
    summary: text,
    fixes: {
      type: "array",
      items: {
        type: "object",
        properties: { id: text, done: { type: "boolean" }, note: text },
        required: ["id", "done", "note"],
      },
    },
    unverified: texts,
    outside: texts,
    terms: {
      type: "array",
      items: {
        type: "object",
        properties: { term: text, code: text, avoid: texts, note: text },
        required: ["term", "avoid"],
      },
    },
  },
  required: ["summary", "fixes", "unverified", "outside", "terms"],
};

function findingsSchema(targets: string[]): object {
  return {
    type: "array",
    items: {
      type: "object",
      properties: {
        id: text,
        severity: { type: "string", enum: ["high", "low"] },
        target: { type: "string", enum: targets },
        location: text,
        problem: text,
        evidence: text,
        suggestion: text,
      },
      required: [
        "id",
        "severity",
        "target",
        "location",
        "problem",
        "evidence",
        "suggestion",
      ],
    },
  };
}

const RESOLVED_SCHEMA = {
  type: "array",
  items: {
    type: "object",
    properties: { id: text, ok: { type: "boolean" }, note: text },
    required: ["id", "ok", "note"],
  },
};

export const PLAN_REVIEW_SCHEMA = {
  type: "object",
  properties: {
    findings: findingsSchema(["planner", "outside"]),
    resolved: RESOLVED_SCHEMA,
    checked: text,
    unverified: texts,
  },
  required: ["findings", "resolved", "checked", "unverified"],
};

export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    findings: findingsSchema(["video", "exercise", "outside"]),
    resolved: RESOLVED_SCHEMA,
    edited: texts,
    checked: text,
    unverified: texts,
  },
  required: ["findings", "resolved", "edited", "checked", "unverified"],
};

export type Routed = Record<Target, Finding[]>;

// 指摘を宛先ごとに分ける。そのレッスンで動かしていないエージェント宛ての指摘は、直せないので outside に回す。
export function route(findings: Finding[], active: Maker[]): Routed {
  const routed: Routed = { video: [], exercise: [], outside: [] };
  for (const finding of findings) {
    const target =
      finding.target !== "outside" && active.includes(finding.target)
        ? finding.target
        : "outside";
    routed[target].push(finding);
  }
  return routed;
}

// 再レビューに回す指摘: 重い指摘のうち、エージェントに直させたもの。
export function forRereview(routed: Routed): Finding[] {
  return [...routed.video, ...routed.exercise].filter(
    (finding) => finding.severity === "high",
  );
}

// 再レビューの結果から、まだ直っていない重い指摘を出す。直っていないと判定されたもの（判定の無いものを含む）と、
// 新しく見つかった重い指摘。
export function stillOpen<T>(
  asked: Finding<T>[],
  review: Findings<T>,
): Finding<T>[] {
  const ok = new Set(review.resolved.filter((r) => r.ok).map((r) => r.id));
  const notes = new Map(review.resolved.map((r) => [r.id, r.note]));
  const remaining = asked
    .filter((finding) => !ok.has(finding.id))
    .map((finding) => {
      const note = notes.get(finding.id);
      return note
        ? { ...finding, evidence: `${finding.evidence}\n再レビュー: ${note}` }
        : finding;
    });
  const askedIds = new Set(asked.map((finding) => finding.id));
  const added = review.findings.filter(
    (finding) => finding.severity === "high" && !askedIds.has(finding.id),
  );
  return [...remaining, ...added];
}

// 訳語の表に、まだ無い語だけを足した表を返す。足した語も返す。
export function mergeTerms(
  table: TermEntry[],
  additions: TermEntry[],
): { table: TermEntry[]; added: TermEntry[] } {
  const known = new Set(table.map((entry) => entry.term));
  const added: TermEntry[] = [];
  for (const entry of additions) {
    if (known.has(entry.term)) continue;
    known.add(entry.term);
    added.push(entry);
  }
  return { table: [...table, ...added], added };
}
