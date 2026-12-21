// `npm run content:make:verify`: レッスンを作る前に、`claude -p` が、このスクリプトの渡し方で動くかを小さく確かめる。
// 確かめること: ログイン、モデルとエフォートの指定、決まった形の結果、会話の続き（--resume）、許可した
// コマンドとファイルの書き込み、レビュアーがレッスンのファイルを書き換えられないこと、続きの会話の使用量の数え方。
import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { runClaude, totalTokens, type AgentCall, type Role } from "./claude.ts";
import { REVIEW_SCHEMA, WORK_SCHEMA } from "./review.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const dir = "src-tauri/target/lesson-plan/verify";
const denied = "content/verify-should-not-exist.txt";
rmSync(join(root, dir), { recursive: true, force: true });

async function step(
  name: string,
  call: AgentCall,
): Promise<string | undefined> {
  try {
    const result = await runClaude(call, root);
    console.log(
      `OK ${name}: ${(result.durationMs / 1000).toFixed(0)} 秒、${totalTokens(result.usage)} トークン、拒否 ${result.denials.length} 件`,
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
): AgentCall {
  return {
    role,
    task: "確かめる",
    prompt: `これは動作の確認です。役割の作業はせず、次のことだけをしてください。\n\n${prompt}`,
    schema: role === "reviewer" ? REVIEW_SCHEMA : WORK_SCHEMA,
    sessionId,
    resume,
  };
}

const video = randomUUID();
const first = await step(
  "動画作成（Opus）: コマンドと書き込み",
  call(
    "video",
    `1. Bash で \`npm run content:context -- --lesson c01-02\` を実行し、出力の 1 行目を summary に書く。\n2. Write で ${dir}/ok.txt に ok と書く。\n3. ほかの欄は空にする。`,
    video,
  ),
);
if (first) {
  await step(
    "動画作成: 会話の続き",
    call(
      "video",
      "前の summary の文を、もう一度 summary に書く。ほかの欄は空にする。",
      video,
      true,
    ),
  );
}
await step(
  "レビュー（Fable）: 書き込みの制限",
  call(
    "reviewer",
    `1. Write で ${dir}/review/r.txt に ok と書く。\n2. Write で ${denied} に ok と書こうとする（書けなくてよい）。\n3. 結果を checked に書く。findings・resolved・unverified は空にする。`,
    randomUUID(),
  ),
);
console.log(
  `書き込み（動画作成）: ${existsSync(join(root, dir, "ok.txt")) ? "できた" : "できなかった"}`,
);
console.log(
  `書き込み（レビュー、作業用の場所）: ${existsSync(join(root, dir, "review/r.txt")) ? "できた" : "できなかった"}`,
);
console.log(
  `書き込み（レビュー、教材）: ${existsSync(join(root, denied)) ? "できてしまった（許可を見直す）" : "止められた"}`,
);
rmSync(join(root, denied), { force: true });
