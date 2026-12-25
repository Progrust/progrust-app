// アプリと同じ macOS の WebKit でページを開いて画像にするプログラム（capture.swift）を、コンパイルして動かす。
import { execFile, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
} from "node:fs";
import { availableParallelism } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { HEIGHT, WIDTH } from "./size.ts";

const SOURCE = fileURLToPath(new URL("./capture.swift", import.meta.url));
// コンパイルしたプログラムの置き場所。git に入らない。
const BUILD_DIR = fileURLToPath(
  new URL("../../src-tauri/target/content-stills-capture", import.meta.url),
);
// 同時に開くページの数。
const PAGES = Math.max(1, Math.min(4, Math.floor(availableParallelism() / 2)));
// 1 ページの時間の上限（秒）。
const TIMEOUT = 30;

// ページの結果（capture.swift の setup）。
export interface PageResult {
  // 表示できなかったときの、例外の文言。
  failure: string | null;
  // ブラウザの console のエラー（読み込めなかったファイルを含む）。
  consoleErrors: string[];
  // ページが返した値（part-page.tsx の状態の数）。
  value: unknown;
}

export type Captured =
  | { saved: boolean; page: PageResult; error: null }
  // ページを開けなかったか、画像にできなかった。
  | { saved: false; page: null; error: string };

export interface Capture {
  // ページを開き、表示が終わったら output に PNG で保存する。output が null なら、保存しない。
  take: (url: string, output: string | null) => Promise<Captured>;
  close: () => Promise<void>;
}

// プログラムをコンパイルし、パスを返す。前にコンパイルしたものがあれば、それを使う。
async function compile(): Promise<string> {
  const run = promisify(execFile);
  let version: string;
  try {
    ({ stdout: version } = await run("swiftc", ["--version"]));
  } catch {
    throw new Error(
      "swiftc を動かせない（Xcode Command Line Tools を、xcode-select --install で入れる）",
    );
  }
  const key = createHash("sha256")
    .update(readFileSync(SOURCE))
    .update(version)
    .digest("hex")
    .slice(0, 16);
  const program = join(BUILD_DIR, `capture-${key}`);
  if (existsSync(program)) return program;
  mkdirSync(BUILD_DIR, { recursive: true });
  // 同時に動くツールが、書きかけのプログラムを使わないように、できてから名前を変える。
  const work = mkdtempSync(join(BUILD_DIR, "build-"));
  try {
    const built = join(work, "capture");
    await run("swiftc", ["-O", SOURCE, "-o", built]);
    renameSync(built, program);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return program;
}

export async function openCapture(): Promise<Capture> {
  if (process.platform !== "darwin") {
    throw new Error("macOS の WebKit を使うので、macOS でだけ動く");
  }
  const program = await compile();
  const child = spawn(program, [WIDTH, HEIGHT, PAGES, TIMEOUT].map(String), {
    stdio: ["pipe", "pipe", "ignore"],
  });
  const waiting = new Map<number, (captured: Captured) => void>();
  let ended: string | null = null;
  let nextId = 0;

  const closed = new Promise<void>((resolve) => {
    const end = (reason: string) => {
      ended ??= reason;
      for (const settle of waiting.values()) {
        settle({ saved: false, page: null, error: ended });
      }
      waiting.clear();
      resolve();
    };
    child.once("error", (e) => end(e.message));
    child.once("close", (code, signal) =>
      end(`WebKit で撮るプログラムが終わった（${signal ?? code}）`),
    );
  });
  // 終わったプログラムに書いたときのエラーは、close で伝わる。
  child.stdin.on("error", () => {});
  createInterface({ input: child.stdout }).on("line", (line) => {
    const { id, ...captured } = JSON.parse(line) as Captured & { id: number };
    waiting.get(id)?.(captured);
    waiting.delete(id);
  });

  return {
    take: (url, output) =>
      new Promise((resolve) => {
        if (ended !== null) {
          resolve({ saved: false, page: null, error: ended });
          return;
        }
        const id = nextId++;
        waiting.set(id, resolve);
        child.stdin.write(`${JSON.stringify({ id, url, output })}\n`);
      }),
    close: () => {
      child.stdin.end();
      return closed;
    },
  };
}
