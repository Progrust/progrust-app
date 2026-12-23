// 開発用ツールが使う、バックエンドのクレートのプログラム（src-tauri/src/bin/ の progrust-judge・progrust-run）を、
// ビルドして起動できるようにする（ADR 0372）。
//
// `cargo run` では起動しない。cargo は、ビルドし直すものが無くても、実行のたびに src-tauri/target/debug/ の実行ファイルを
// 消して置き直す。macOS は、置き直した実行ファイルを起動のときに検査するので、検査の途中でほかの cargo が同じ
// ファイルを置き直すと、起動したプログラムを SIGKILL で止める。そこで、`cargo build` でビルドした実行ファイルを
// 自分だけの一時ディレクトリに写し、写したほうを起動する。
import { spawnSync } from "node:child_process";
import { constants, copyFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

// プログラムをビルドする Cargo の feature。アプリの .app には入れない（ADR 0222）。
const FEATURE = "content-check";
// ほかの cargo が実行ファイルを消してから置き直すまでの間に写そうとしたときに、待って写し直す回数と間隔。
const COPY_ATTEMPTS = 100;
const COPY_INTERVAL_MS = 20;

export interface CargoProgram {
  // 起動する実行ファイル（写したもの）の絶対パス。
  path: string;
  // 写したものを消す。
  remove: () => void;
}

export type CargoProgramResult =
  | { ok: true; program: CargoProgram }
  // status は cargo の終了コード。起動できなかったときと、ビルドのほかで失敗したときは null。
  | { ok: false; status: number | null; message: string };

// `cargo build` に渡す引数。root はリポジトリのルート。
export function buildArgs(bin: string, root: string): string[] {
  return [
    "build",
    "--manifest-path",
    resolve(root, "src-tauri/Cargo.toml"),
    "--locked",
    "--quiet",
    "--features",
    FEATURE,
    "--bin",
    bin,
    // 実行ファイルのパスを標準出力の JSON から得る。コンパイラの診断は、標準エラー出力に出る。
    "--message-format=json-render-diagnostics",
  ];
}

// `cargo build` の標準出力（1 行に 1 つの JSON）から、プログラムの実行ファイルのパスを得る。無いときは null。
export function executableOf(stdout: string, bin: string): string | null {
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("{")) continue;
    const message = JSON.parse(line) as {
      reason?: string;
      target?: { name?: string };
      executable?: string | null;
    };
    if (
      message.reason === "compiler-artifact" &&
      message.target?.name === bin &&
      message.executable
    ) {
      return message.executable;
    }
  }
  return null;
}

function sleep(ms: number) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

// 実行ファイルを写す。無いときは、ほかの cargo が置き直すのを待って、写し直す。
export function copyExecutable(
  from: string,
  to: string,
  wait: () => void = () => sleep(COPY_INTERVAL_MS),
): void {
  for (let attempt = 1; ; attempt++) {
    try {
      copyFileSync(from, to, constants.COPYFILE_FICLONE);
      return;
    } catch (error) {
      const missing = (error as NodeJS.ErrnoException).code === "ENOENT";
      if (!missing || attempt >= COPY_ATTEMPTS) throw error;
      wait();
    }
  }
}

// プログラムをビルドし、自分だけの一時ディレクトリに写す。使い終わったら remove を呼ぶ。
export function buildCargoProgram(
  bin: string,
  root: string,
  cargo = "cargo",
): CargoProgramResult {
  const build = spawnSync(cargo, buildArgs(bin, root), {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (build.error) {
    return {
      ok: false,
      status: null,
      message: `cargo を起動できない: ${build.error.message}`,
    };
  }
  if (build.status !== 0) {
    return {
      ok: false,
      status: build.status,
      message:
        build.stderr.trim() ||
        `cargo build の終了コード ${build.status ?? build.signal}`,
    };
  }
  const executable = executableOf(build.stdout, bin);
  if (executable === null) {
    return {
      ok: false,
      status: null,
      message: `cargo build の出力に ${bin} の実行ファイルが無い`,
    };
  }
  const dir = mkdtempSync(join(tmpdir(), `${bin}-`));
  const remove = () => rmSync(dir, { recursive: true, force: true });
  const path = join(dir, bin);
  try {
    copyExecutable(executable, path);
  } catch (error) {
    remove();
    return {
      ok: false,
      status: null,
      message: `${bin} の実行ファイルを写せない: ${(error as Error).message}`,
    };
  }
  return { ok: true, program: { path, remove } };
}
