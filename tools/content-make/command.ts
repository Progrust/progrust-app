// スクリプトが、git・gh・npm・cargo のコマンドを動かす部分。
import { spawn } from "node:child_process";

export interface CommandResult {
  ok: boolean;
  stdout: string;
  // 標準出力と標準エラー出力の、終わりのほう（エラーを見せるため）。
  output: string;
}

// コマンドを動かす。テストで差し替える。input は標準入力に渡す文。
export type Run = (
  command: string,
  args: string[],
  cwd: string,
  input?: string,
) => Promise<CommandResult>;

// 子のコマンドに渡す環境変数。`npm run content:make` で npm が足したもの（INIT_CWD など）は、起動したディレクトリを
// 指していて、worktree の中で動かす npm のコマンドを誤らせるので除く。
export function childEnv(env = process.env): NodeJS.ProcessEnv {
  return Object.fromEntries(
    Object.entries(env).filter(
      ([name]) => name !== "INIT_CWD" && !/^npm_/i.test(name),
    ),
  );
}

export const run: Run = (command, args, cwd, input) =>
  new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: childEnv() });
    let stdout = "";
    let output = "";
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      stdout += chunk;
      output += chunk;
    });
    child.stderr.setEncoding("utf8").on("data", (chunk: string) => {
      output += chunk;
    });
    child.on("error", (error) => {
      resolve({ ok: false, stdout: "", output: error.message });
    });
    child.on("close", (code) => {
      resolve({
        ok: code === 0,
        stdout,
        output: output.trim().split("\n").slice(-80).join("\n"),
      });
    });
    child.stdin.on("error", () => {});
    child.stdin.end(input ?? "");
  });

// 失敗したらエラーにして、標準出力を返す。
export async function must(
  run: Run,
  command: string,
  args: string[],
  cwd: string,
  input?: string,
): Promise<string> {
  const result = await run(command, args, cwd, input);
  if (!result.ok) {
    throw new Error(
      `${[command, ...args].join(" ")} が失敗しました。\n${result.output}`,
    );
  }
  return result.stdout.trim();
}
