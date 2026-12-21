// レッスンを作るスクリプトの、エージェントに返させる結果の形と、レビューの指摘の振り分け。

// 作成のエージェント（計画・動画・演習）。
export type Maker = "planner" | "video" | "exercise";
// 指摘の宛先。outside は、レッスンの外のファイル（documents/・tools/・ほかのレッスンなど）で、エージェントには直させない。
export type Target = Maker | "outside";
export type Severity = "high" | "low";

export interface Finding {
  id: string;
  severity: Severity;
  target: Target;
  location: string;
  problem: string;
  evidence: string;
  suggestion: string;
}

export interface ReviewOutput {
  findings: Finding[];
  // 再レビューで、渡された指摘ごとの判定。最初のレビューでは空。
  resolved: { id: string; ok: boolean; note: string }[];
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

export const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    findings: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: text,
          severity: { type: "string", enum: ["high", "low"] },
          target: {
            type: "string",
            enum: ["planner", "video", "exercise", "outside"],
          },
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
    },
    resolved: {
      type: "array",
      items: {
        type: "object",
        properties: { id: text, ok: { type: "boolean" }, note: text },
        required: ["id", "ok", "note"],
      },
    },
    checked: text,
    unverified: texts,
  },
  required: ["findings", "resolved", "checked", "unverified"],
};

export type Routed = Record<Target, Finding[]>;

// 指摘を宛先ごとに分ける。そのレッスンで動かしていないエージェント宛ての指摘は、直せないので outside に回す。
export function route(findings: Finding[], active: Maker[]): Routed {
  const routed: Routed = { planner: [], video: [], exercise: [], outside: [] };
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
  return (["planner", "video", "exercise"] as const)
    .flatMap((maker) => routed[maker])
    .filter((finding) => finding.severity === "high");
}

// 再レビューの結果から、まだ直っていない重い指摘を出す。直っていないと判定されたもの（判定の無いものを含む）と、
// 新しく見つかった重い指摘。
export function stillOpen(asked: Finding[], review: ReviewOutput): Finding[] {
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
