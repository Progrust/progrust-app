// レッスンを作るスクリプトが、役割ごとのエージェントを `claude -p` で動かす部分。
import { spawn } from "node:child_process";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { childEnv } from "./command.ts";
import { isFiveHourLimit } from "./limit.ts";

export type Role = "planner" | "plan-reviewer" | "video" | "exercise";

interface RoleConfig {
  model: string;
  effort: string;
  // ファイルを書き換えるか。書き換えない役割（計画のレビュー）は、確かめるコードを置く作業用の場所にだけ書ける。
  writes: boolean;
  tools: string[];
}

// どの役割も使うコマンドと道具。
const COMMON_TOOLS = [
  "Read",
  "Glob",
  "Grep",
  "WebFetch",
  "WebSearch",
  "Bash(npm run content:context *)",
  "Bash(npm run content:run *)",
  "Bash(npm run content:check)",
  "Bash(npm run content:check *)",
  "Bash(ls *)",
  "Bash(git status *)",
  "Bash(git diff *)",
];

// 役割ごとのモデル・エフォート・道具。計画（できたレッスンのレビューも行う）と計画のレビューは Opus 5.6、動画と演習は Sonnet 5.6 で、エフォートはどれも high。
// 別名（opus・sonnet）は、Claude Code の版によって前のモデルを指すので、モデルの ID で書く。
export const ROLES: Record<Role, RoleConfig> = {
  planner: {
    model: "claude-opus-5-6",
    effort: "high",
    writes: true,
    tools: ["Bash(npm run content:stills *)", "Bash(npm run lint)"],
  },
  "plan-reviewer": {
    model: "claude-opus-5-6",
    effort: "high",
    writes: false,
    tools: [
      "Write(src-tauri/target/lesson-plan/*/plan-review/**)",
      "Edit(src-tauri/target/lesson-plan/*/plan-review/**)",
    ],
  },
  video: {
    model: "claude-sonnet-5-6",
    effort: "high",
    writes: true,
    tools: [
      "Skill",
      "Bash(npm run content:voice *)",
      "Bash(npm run content:stills *)",
      "Bash(npm run lint)",
      "Bash(npm run lint:ts)",
      "Bash(npm run lint:css)",
    ],
  },
  exercise: {
    model: "claude-sonnet-5-6",
    effort: "high",
    writes: true,
    tools: [],
  },
};

// 役割の定義（システムプロンプトに足す文書）の置き場所。
export const ROLES_DIR = fileURLToPath(new URL("./roles", import.meta.url));

export function rolePromptFile(role: Role, rolesDir = ROLES_DIR): string {
  return join(rolesDir, `${role}.md`);
}

// 5 時間の利用の制限で止まった。待てば、同じ会話の続きから動かせる。
export class UsageLimitError extends Error {
  // 止まるまでに使った分。
  readonly usage: Usage;
  readonly durationMs: number;

  constructor(message: string, usage: Usage, durationMs: number) {
    super(message);
    this.usage = usage;
    this.durationMs = durationMs;
  }
}

// 続けようとした会話が残っていない。
export class SessionNotFoundError extends Error {}

export interface AgentCall {
  role: Role;
  // 記録に残す作業の名前（例: 「作る」「直す 1」）。
  task: string;
  prompt: string;
  schema: object;
  // 新しく始める会話の ID か、続ける会話の ID。
  sessionId: string;
  resume: boolean;
}

// `claude` に渡す引数。プロンプトは引数でなく標準入力で渡す（道具の一覧の引数が後ろの値を取り込むため）。
export function claudeArgs(call: AgentCall, rolesDir = ROLES_DIR): string[] {
  const config = ROLES[call.role];
  return [
    "-p",
    "--model",
    config.model,
    "--effort",
    config.effort,
    "--output-format",
    "json",
    "--json-schema",
    JSON.stringify(call.schema),
    "--append-system-prompt-file",
    rolePromptFile(call.role, rolesDir),
    ...(call.resume
      ? ["--resume", call.sessionId]
      : ["--session-id", call.sessionId]),
    "--permission-mode",
    config.writes ? "acceptEdits" : "default",
    // 時間とトークンを役割ごとに数えるため、サブエージェントは使わせない。
    "--disallowedTools",
    "Agent",
    ...(config.writes ? [] : ["NotebookEdit"]),
    "--allowedTools",
    ...COMMON_TOOLS,
    ...config.tools,
  ];
}

export interface Usage {
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
}

export function totalTokens(usage: Usage): number {
  return usage.input + usage.output + usage.cacheRead + usage.cacheWrite;
}

export function addUsage(a: Usage, b: Usage): Usage {
  return {
    input: a.input + b.input,
    output: a.output + b.output,
    cacheRead: a.cacheRead + b.cacheRead,
    cacheWrite: a.cacheWrite + b.cacheWrite,
  };
}

export const NO_USAGE: Usage = {
  input: 0,
  output: 0,
  cacheRead: 0,
  cacheWrite: 0,
};

export interface AgentResult {
  sessionId: string;
  output: unknown;
  usage: Usage;
  durationMs: number;
  costUsd: number;
  // 許可が無くて使えなかった道具（あとで許可を見直すため）。
  denials: unknown[];
  raw: unknown;
}

function numberAt(value: unknown, key: string): number {
  if (typeof value !== "object" || value === null) return 0;
  const found = (value as Record<string, unknown>)[key];
  return typeof found === "number" ? found : 0;
}

// 実際に動いたモデルの ID。続きの会話では、前の回に動いたモデルも含む。
export function modelsOf(raw: unknown): string[] {
  if (typeof raw !== "object" || raw === null) return [];
  const usage = (raw as Record<string, unknown>).modelUsage;
  return typeof usage === "object" && usage !== null ? Object.keys(usage) : [];
}

// `--output-format json` の結果を読む。
export function parseResult(stdout: string): AgentResult {
  const data = JSON.parse(stdout) as Record<string, unknown>;
  // usage は、その回だけの使用量。modelUsage は、続きの会話（--resume）では前の回からの累計になるので使わない。
  const usage: Usage = {
    input: numberAt(data.usage, "input_tokens"),
    output: numberAt(data.usage, "output_tokens"),
    cacheRead: numberAt(data.usage, "cache_read_input_tokens"),
    cacheWrite: numberAt(data.usage, "cache_creation_input_tokens"),
  };
  const durationMs = numberAt(data, "duration_ms");
  if (
    (data.is_error === true || data.structured_output === undefined) &&
    isFiveHourLimit(String(data.result))
  ) {
    throw new UsageLimitError(String(data.result), usage, durationMs);
  }
  if (data.is_error === true) {
    throw new Error(`エージェントが失敗した: ${String(data.result)}`);
  }
  if (data.structured_output === undefined) {
    throw new Error(
      `エージェントが決まった形の結果を返さなかった: ${String(data.result)}`,
    );
  }
  return {
    sessionId: String(data.session_id),
    output: data.structured_output,
    usage,
    durationMs,
    costUsd: numberAt(data, "total_cost_usd"),
    denials: Array.isArray(data.permission_denials)
      ? data.permission_denials
      : [],
    raw: data,
  };
}

// エージェントを 1 回動かす。cwd は、エージェントが作業するリポジトリ（worktree）のルート。
// 会話は cwd ごとに保存されるので、続きの会話は、前と同じ cwd で動かす。
export function runClaude(
  call: AgentCall,
  cwd: string,
  rolesDir = ROLES_DIR,
): Promise<AgentResult> {
  return new Promise((resolve, reject) => {
    const child = spawn("claude", claudeArgs(call, rolesDir), {
      cwd,
      env: childEnv(),
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      stderr += chunk;
    });
    child.on("error", (error) => {
      reject(new Error(`claude を起動できない: ${error.message}`));
    });
    child.on("close", (code) => {
      try {
        resolve(parseResult(stdout));
      } catch (error) {
        if (error instanceof UsageLimitError) {
          reject(error);
          return;
        }
        if (stderr.includes("No conversation found with session ID")) {
          reject(new SessionNotFoundError(stderr.trim()));
          return;
        }
        const message = error instanceof Error ? error.message : String(error);
        reject(
          new Error(
            `${call.role} の ${call.task} が失敗した（終了コード ${code}）: ${message}\n${stderr.trim()}`,
          ),
        );
      }
    });
    child.stdin.end(call.prompt);
  });
}
