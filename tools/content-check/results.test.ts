// 教材チェックツールの検査の記録（documents/spec/content-guidelines/check-tool.md「検査の記録」）のテスト。
// 描画の記録は render.test.ts でも確かめる。
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { checkJudge, type JudgeRun } from "./judge.ts";
import {
  directoryKey,
  fileInputs,
  isUnchanged,
  programFiles,
  saveResult,
} from "./results.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "progrust-results-"));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

function write(path: string, text: string): string {
  const full = join(dir, path);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, text);
  return full;
}

const LATER = () => Date.now() + 60_000;

describe("記録", () => {
  function saved() {
    const lesson = write("index.tsx", "a");
    const shared = write("shared.ts", "b");
    const inputs = fileInputs([lesson, shared, dir], [], LATER());
    if (inputs === null) throw new Error("記録できない");
    saveResult(join(dir, "results"), "render", "x", { key: "k", ...inputs });
    return { lesson, shared };
  }
  const unchanged = (key = "k") =>
    isUnchanged(join(dir, "results"), "render", "x", key);

  it("何も変わっていなければ、合う。中身が同じなら、日時が変わっても合う", () => {
    const { shared } = saved();
    expect(unchanged()).toBe(true);
    utimesSync(shared, 1, 1);
    expect(unchanged()).toBe(true);
  });

  it("レッスンのファイルか共通のファイルが変わるか消えると、合わない", () => {
    const { lesson, shared } = saved();
    writeFileSync(shared, "c");
    expect(unchanged()).toBe(false);
    writeFileSync(shared, "b");
    expect(unchanged()).toBe(true);
    writeFileSync(lesson, "c");
    expect(unchanged()).toBe(false);
    rmSync(lesson);
    expect(unchanged()).toBe(false);
  });

  it("key が違うときと、記録が無いか壊れているときは、合わない", () => {
    saved();
    expect(unchanged("別")).toBe(false);
    expect(isUnchanged(join(dir, "results"), "judge", "x", "k")).toBe(false);
    write("results/render/x.json", '{"format":1,"key":"k"');
    expect(unchanged()).toBe(false);
  });

  it("無かったファイルができると、合わない", () => {
    const absent = relative(root, join(dir, "shared.tsx"));
    saveResult(join(dir, "results"), "render", "x", {
      key: "k",
      files: {},
      missing: [absent],
    });
    expect(unchanged()).toBe(true);
    write("shared.tsx", "");
    expect(unchanged()).toBe(false);
  });

  it("検査を始めた後に変わったか消えたファイルがあるときは、記録を作らない", () => {
    const file = write("a.ts", "a");
    expect(fileInputs([file], [], LATER())).not.toBeNull();
    expect(fileInputs([file], [], Date.now() - 60_000)).toBeNull();
    expect(fileInputs([join(dir, "none.ts")], [], LATER())).toBeNull();
  });

  it("node_modules の中のファイルは、一覧に入れない", () => {
    const file = write("node_modules/a/index.js", "a");
    expect(fileInputs([file], [], LATER())).toEqual({ files: {}, missing: [] });
  });
});

describe("検査のプログラム自身", () => {
  it("import をたどって届くファイルを入れ、型だけの import はたどらない", () => {
    write("b.ts", 'export * from "./c.ts";');
    write("c.ts", "export const c = 1;");
    write("d.ts", "export const d = 1;");
    write("t.ts", "export type T = 1;");
    const a = write(
      "a.ts",
      'import type { T } from "./t.ts";\nimport { c } from "./b.ts";\nimport "node:fs";\nexport const f = async (): Promise<T> => { await import("./d.ts"); return c as T; };',
    );
    expect(programFiles([a]).map((path) => relative(dir, path))).toEqual([
      "a.ts",
      "b.ts",
      "c.ts",
      "d.ts",
    ]);
  });

  it("描画の検査のプログラムは、バンドルとフレームの位置を決めるファイルを含む", () => {
    const files = programFiles([
      join(root, "tools/content-check/render.ts"),
      join(root, "tools/content-check/render-css-loader.ts"),
    ]).map((path) => relative(root, path));
    expect(files).toEqual(
      expect.arrayContaining([
        "src/video/timeline.ts",
        "tools/content-check/render-setup.ts",
        "tools/content-check/video-files.ts",
        "tools/lesson-css.ts",
      ]),
    );
  });
});

// 判定のたびに、版を調べるために実物の rustc と clang を起動する。起動に時間がかかる環境（CI など）でも、既定の
// 5 秒で時間切れにならないように、制限時間を長くする。
describe("判定の記録", { timeout: 60_000 }, () => {
  const passed = {
    status: "passed",
    passed: 1,
    total: 1,
    cases: [],
    build_output: "",
  };
  const good: Record<string, JudgeRun> = {
    solution: { ok: true, judgement: passed },
    starter: { ok: true, judgement: { ...passed, status: "failed" } },
  };

  function lesson(id: string) {
    write(
      `content/lessons/${id}/lesson.json`,
      JSON.stringify({ id, kind: "lesson", exercise: {} }),
    );
    for (const files of ["solution", "starter"]) {
      write(`content/lessons/${id}/exercise/${files}/main.c`, files);
    }
  }

  function judge(options: { recheck?: boolean; during?: () => void } = {}) {
    const judged: string[] = [];
    const findings = checkJudge(
      {
        contentDir: join(dir, "content"),
        curriculumDir: dir,
        resultsDir: join(dir, "results"),
        recheck: options.recheck,
      },
      {
        platform: "darwin",
        run: (entry, files) => {
          judged.push(`${entry.id} ${files}`);
          options.during?.();
          return entry.id === "c01-02"
            ? { ok: false, message: "だめ" }
            : good[files];
        },
      },
    );
    return { judged, errors: findings.length };
  }

  beforeEach(() => {
    write(
      "content/chapters.json",
      JSON.stringify([{ id: "c01", lessons: ["c01-01", "c01-02"] }]),
    );
    lesson("c01-01");
    lesson("c01-02");
  });

  const first = ["c01-01 solution", "c01-01 starter"];
  const second = ["c01-02 solution", "c01-02 starter"];

  it("通ったレッスンは次に省き、エラーのレッスンは毎回判定する", () => {
    expect(judge()).toEqual({ judged: [...first, ...second], errors: 2 });
    expect(judge()).toEqual({ judged: second, errors: 2 });
    expect(judge({ recheck: true }).judged).toEqual([...first, ...second]);
  });

  it("演習のファイルが変わるか増えるか、lesson.json が変わると、判定し直す", () => {
    judge();
    const paths = [
      "exercise/starter/main.c",
      "exercise/cases.json",
      "lesson.json",
    ];
    for (const path of paths) {
      const full = join(dir, "content/lessons/c01-01", path);
      const text = path === "exercise/cases.json" ? "" : read(full);
      writeFileSync(full, `${text}\n`);
      expect(judge().judged, path).toEqual([...first, ...second]);
      expect(judge().judged, path).toEqual(second);
    }
  });

  it("判定の間に演習が変わったら、記録しない", () => {
    let count = 0;
    judge({
      during: () =>
        write("content/lessons/c01-01/exercise/cases.json", `${count++}`),
    });
    expect(judge().judged).toEqual([...first, ...second]);
  });

  function read(path: string): string {
    return readFileSync(path, "utf8");
  }
});

it("ディレクトリのハッシュは、ファイルの名前と中身で決まる", () => {
  write("d/a", "1");
  const key = directoryKey(join(dir, "d"));
  write("d/b/c", "");
  const added = directoryKey(join(dir, "d"));
  expect(added).not.toBe(key);
  rmSync(join(dir, "d/b"), { recursive: true });
  expect(directoryKey(join(dir, "d"))).toBe(key);
});
