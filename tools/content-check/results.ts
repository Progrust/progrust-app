// 教材チェックツールの、時間のかかる検査（判定と描画）の記録（documents/spec/content-guidelines/check-tool.md
// 「検査の記録」、ADR 0384）。
//
// レッスンごとに、検査にエラーなく通ったときの「結果を決めるもの」を記録する。次の検査で、それが何も変わって
// いなければ、そのレッスンの検査を省く。記録が無い・読めない・合わないときは、いつも検査し直す。
//
// 記録には、ファイルの中身のハッシュと、リポジトリのルートからの相対パスだけを使う。更新の日時と絶対パスは
// 使わない。レッスンを作るスクリプト（tools/content-make/）が、別の作業ツリーに写して使うためである。
import { createHash } from "node:crypto";
import {
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";
import { isRecord } from "./video-files.ts";

const ROOT = fileURLToPath(new URL("../..", import.meta.url));
// 記録を置くディレクトリ（リポジトリのルートからの相対パス）。git に入らない。
export const RESULTS_DIR = "src-tauri/target/content-check-results";
// 記録の形を変えたら上げる。前の形の記録は使わない。
const FORMAT = 1;

export type ResultKind = "judge" | "render";

// 検査の結果を決めるもの。
export interface Inputs {
  // ファイルの一覧で表さないもの（渡す値、道具の版など）をまとめたハッシュ。
  key: string;
  // 読んだファイルの相対パスと、中身のハッシュ。
  files: Record<string, string>;
  // 探したが無かったファイルの相対パス。できると、読むファイルが変わりうる。
  missing: string[];
}

export function hash(...parts: (string | Buffer)[]): string {
  const h = createHash("sha256");
  for (const part of parts) {
    // 区切りが違うだけの並びが、同じハッシュにならないように、長さを入れる。
    h.update(`${Buffer.byteLength(part)}:`);
    h.update(part);
  }
  return h.digest("hex");
}

function hashFile(path: string): string | null {
  try {
    return hash(readFileSync(path));
  } catch {
    return null;
  }
}

function relativePath(path: string): string {
  return relative(ROOT, path).split(sep).join("/");
}

function resultPath(dir: string, kind: ResultKind, lesson: string): string {
  return join(dir, kind, `${lesson}.json`);
}

// 前に通ったときから、結果を決めるものが何も変わっていないか。
export function isUnchanged(
  dir: string,
  kind: ResultKind,
  lesson: string,
  key: string,
): boolean {
  let record: unknown;
  try {
    record = JSON.parse(readFileSync(resultPath(dir, kind, lesson), "utf8"));
  } catch {
    return false;
  }
  if (
    !isRecord(record) ||
    record.format !== FORMAT ||
    record.key !== key ||
    !isRecord(record.files) ||
    !Array.isArray(record.missing)
  ) {
    return false;
  }
  return (
    Object.entries(record.files).every(
      ([path, value]) => hashFile(resolve(ROOT, path)) === value,
    ) &&
    record.missing.every(
      (path) =>
        typeof path === "string" &&
        statSync(resolve(ROOT, path), { throwIfNoEntry: false }) === undefined,
    )
  );
}

// 通った検査を記録する。書けなくても、次に検査し直すだけなので、エラーにしない。
export function saveResult(
  dir: string,
  kind: ResultKind,
  lesson: string,
  inputs: Inputs,
): void {
  const path = resultPath(dir, kind, lesson);
  // 並べて動く別の教材チェックツールが、書きかけを読まないように、別の名前で書いてから置き換える。
  const temporary = `${path}.${process.pid}`;
  try {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(temporary, JSON.stringify({ format: FORMAT, ...inputs }));
    renameSync(temporary, path);
  } catch {
    // 記録が無いのと同じ。
  }
}

// 検査で読んだファイルの一覧から、記録する files と missing を作る。
// startedAt（検査を始めた時刻）より後に変わったファイルがあるときは、検査した中身と、いまの中身が同じとは
// 言えないので、null を返す（記録しない）。node_modules の中は、modulesKey で確かめるので入れない。
export function fileInputs(
  read: Iterable<string>,
  notFound: Iterable<string>,
  startedAt: number,
): Pick<Inputs, "files" | "missing"> | null {
  const outside = (path: string) => !path.split(sep).includes("node_modules");
  const files: Record<string, string> = {};
  for (const path of [...read].filter(outside).sort()) {
    const stat = statSync(path, { throwIfNoEntry: false });
    if (stat?.isDirectory()) continue;
    const value = hashFile(path);
    if (
      stat === undefined ||
      value === null ||
      Math.max(stat.mtimeMs, stat.ctimeMs) >= startedAt
    ) {
      return null;
    }
    files[relativePath(path)] = value;
  }
  // バンドラーは、読んだファイルを「無かった」にも入れることがある。
  const missing = [...notFound]
    .filter(outside)
    .filter((path) => path.startsWith(ROOT))
    .filter((path) => statSync(path, { throwIfNoEntry: false }) === undefined)
    .map(relativePath)
    .sort();
  return { files, missing };
}

// ディレクトリの中のすべてのファイルの、名前と中身のハッシュ。
export function directoryKey(dir: string): string {
  const files = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => !entry.isDirectory() && entry.name !== ".DS_Store")
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return hash(
    ...files.flatMap((path) => [relative(dir, path), readFileSync(path)]),
  );
}

// 検査のプログラム自身のハッシュ。入口のファイルから、import をたどって届くファイルをすべて入れる。
// 型だけの import は、動作に関わらないので、たどらない。
export function programKey(entries: string[]): string {
  return hash(
    ...programFiles(entries).flatMap((path) => [
      relativePath(path),
      readFileSync(path),
    ]),
  );
}

export function programFiles(entries: string[]): string[] {
  const seen = new Set<string>();
  const visit = (path: string) => {
    if (seen.has(path)) return;
    seen.add(path);
    const source = ts.createSourceFile(
      path,
      readFileSync(path, "utf8"),
      ts.ScriptTarget.Latest,
    );
    const follow = (specifier: ts.Node | undefined) => {
      if (
        specifier !== undefined &&
        ts.isStringLiteral(specifier) &&
        specifier.text.startsWith(".")
      ) {
        visit(resolve(dirname(path), specifier.text));
      }
    };
    const walk = (node: ts.Node) => {
      if (ts.isImportDeclaration(node)) {
        const typeOnly =
          node.importClause?.phaseModifier === ts.SyntaxKind.TypeKeyword;
        if (!typeOnly) follow(node.moduleSpecifier);
      } else if (ts.isExportDeclaration(node)) {
        if (!node.isTypeOnly) follow(node.moduleSpecifier);
      } else if (
        ts.isCallExpression(node) &&
        node.expression.kind === ts.SyntaxKind.ImportKeyword
      ) {
        follow(node.arguments[0]);
      }
      ts.forEachChild(node, walk);
    };
    walk(source);
  };
  for (const entry of entries) visit(resolve(entry));
  return [...seen].sort();
}

// 入っている npm の依存（Remotion・バンドラー・React など）の版のハッシュ。
export function modulesKey(): string {
  const lock = JSON.parse(
    readFileSync(join(ROOT, "node_modules/.package-lock.json"), "utf8"),
  ) as { packages: Record<string, { version?: string; integrity?: string }> };
  return hash(
    ...Object.entries(lock.packages)
      .map(([path, p]) => `${path} ${p.version ?? ""} ${p.integrity ?? ""}`)
      .sort(),
  );
}
