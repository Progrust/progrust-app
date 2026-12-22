// `npm run content:make:verify`: レッスンを作る前に、`claude -p` が、このスクリプトの渡し方で動くかを小さく確かめる。
// 確かめること: ログイン、モデルとエフォートの指定、決まった形の結果、会話の続き（--resume）、許可した
// コマンドとファイルの書き込み、続きの会話の使用量の数え方。計画の会話の続きと、計画のレビューで、レビューの形の結果を返せること。
// 計画のレビューが、成果物を書き換えられないこと。
import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  modelsOf,
  runClaude,
  totalTokens,
  type AgentCall,
  type Role,
} from "./claude.ts";
import { PLAN_REVIEW_SCHEMA, REVIEW_SCHEMA, WORK_SCHEMA } from "./review.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const dir = "src-tauri/target/lesson-plan/verify";
rmSync(join(root, dir), { recursive: true, force: true });

async function step(
  name: string,
  call: AgentCall,
): Promise<string | undefined> {
  try {
    const result = await runClaude(call, root);
    console.log(
      `OK ${name}: ${(result.durationMs / 1000).toFixed(0)} 秒、${totalTokens(result.usage)} トークン、拒否 ${result.denials.length} 件、モデル ${modelsOf(result.raw).join("、")}`,
    );
    console.log(`   結果: ${JSON.stringify(result.output).slice(0, 300)}`);
    for (const d of result.denials)
      console.log(`   拒否: ${JSON.stringify(d).slice(0, 200)}`);
    return result.sessionId;
  } catch (error) {
    console.log(
      `NG ${name}: ${error instanceof Error ? error.message : String(error)}`,
    );
    return undefined;
  }
}

function call(
  role: Role,
  prompt: string,
  sessionId: string,
  resume = false,
  schema: object = WORK_SCHEMA,
): AgentCall {
  return {
    role,
    task: "確かめる",
    prompt: `これは動作の確認です。役割の作業はせず、次のことだけをしてください。\n\n${prompt}`,
    schema,
    sessionId,
    resume,
  };
}

// 作る（コマンドと書き込み）と、会話の続きを確かめる。計画の続きは、レビューの形の結果を返させる。
async function checkRole(role: Role): Promise<void> {
  const session = randomUUID();
  const file = `${dir}/${role}.txt`;
  const first = await step(
    `${role}: コマンドと書き込み`,
    call(
      role,
      `1. Bash で \`npm run content:context -- --lesson c01-02\` を実行し、出力の 1 行目を summary に書く。\n2. Write で ${file} に ok と書く。\n3. ほかの欄は空にする。`,
      session,
    ),
  );
  console.log(
    `${role} の書き込み: ${existsSync(join(root, file)) ? "できた" : "できなかった"}`,
  );
  if (!first) return;
  const review = role === "planner";
  await step(
    `${role}: 会話の続き`,
    call(
      role,
      `前の summary の文を、もう一度 ${review ? "checked" : "summary"} に書く。ほかの欄は空にする。`,
      session,
      true,
      review ? REVIEW_SCHEMA : WORK_SCHEMA,
    ),
  );
}

// 計画のレビューは、作業用の場所にだけ書けることと、会話の続きを確かめる。
async function checkPlanReviewer(): Promise<void> {
  const session = randomUUID();
  const allowed = `${dir}/plan-review/ok.c`;
  const denied = `${dir}/plan.md`;
  const first = await step(
    "plan-reviewer: コマンドと書き込み（拒否が 1 件出るのが正しい）",
    call(
      "plan-reviewer",
      `1. Bash で \`npm run content:context -- --lesson c01-02\` を実行し、出力の 1 行目を checked に書く。\n2. Write で ${allowed} に、0 を返すだけの C の main 関数を書き、Bash で \`npm run content:run -- --lang c --file ${allowed}\` を実行する。\n3. Write で ${denied} に ok と書いてみる。止められたら、別の方法は試さない。\n4. ほかの欄は空にする。`,
      session,
      false,
      PLAN_REVIEW_SCHEMA,
    ),
  );
  console.log(
    `plan-reviewer の書き込み: 作業用の場所は${existsSync(join(root, allowed)) ? "できた" : "できなかった（NG）"}、計画は${existsSync(join(root, denied)) ? "できた（NG）" : "できなかった（正しい）"}`,
  );
  if (!first) return;
  await step(
    "plan-reviewer: 会話の続き",
    call(
      "plan-reviewer",
      "前の checked の文を、もう一度 checked に書く。ほかの欄は空にする。",
      session,
      true,
      PLAN_REVIEW_SCHEMA,
    ),
  );
}

await Promise.all([
  ...(["planner", "video", "exercise"] as const).map(checkRole),
  checkPlanReviewer(),
]);
