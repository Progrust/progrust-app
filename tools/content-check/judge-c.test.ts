// 教材チェックツールの検査「模範解答」「初期コード」の、C のレッスンのテスト
// （documents/spec/content-guidelines/check-tool.md、ADR 0276）。
//
// - どの OS でも実行するテスト: macOS でないときに C のレッスンを判定せず、判定だけを行うプログラムも起動せずに、
//   警告「C の判定」を出すこと（OS は差し替える）と、判定結果の JSON の memory_error から「模範解答」のエラーの文を
//   作ること（判定だけを行うプログラムの起動を差し替える）。
// - macOS のときだけ実行するテスト: 実物の cargo と clang で、C のレッスンの模範解答・初期コードを判定する
//   （spec/non-functional/testing.md「CI」）。
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import type { CargoProgramResult } from "../cargo-program.ts";
import {
  C_JUDGE_WARNING,
  cargoEnvironment,
  checkJudge,
  SOLUTION_CHECK,
  STARTER_CHECK,
  type Files,
  type Judgement,
  type JudgeEnvironment,
  type JudgeRun,
} from "./judge.ts";
import { report } from "./run.ts";
import type { CheckOptions, Finding } from "./types.ts";

// 実物の判定は、判定だけを行うプログラムを cargo でビルドするので、長めにする。
const JUDGE_TIMEOUT = 1_200_000;

const C_EXERCISE = {
  layout: "single",
  judge: { mode: "stdout", target: "main.c" },
  dependencies: [],
  readonly_files: [],
  case_labels: {},
};

const RUST_EXERCISE = {
  layout: "single",
  judge: { mode: "stdout", target: "src/main.rs" },
  dependencies: [],
  readonly_files: [],
  case_labels: {},
};

const C_CASES = JSON.stringify([
  { name: "基本", stdin: "3\n", expected_stdout: "3\n" },
  { name: "負の数", stdin: "-1\n", expected_stdout: "-1\n" },
]);

// 標準入力の整数を、確保した領域に入れてから出力する。`body` は、確保した領域 p に n を入れた後の行（8 行目から）。
function cProgram(body: string[]): string {
  return [
    "#include <stdio.h>",
    "#include <stdlib.h>",
    "int main(void) {",
    "    int n;",
    '    if (scanf("%d", &n) != 1) return 1;',
    "    int *p = malloc(sizeof(int));",
    "    *p = n;",
    ...body,
    "    return 0;",
    "}",
    "",
  ].join("\n");
}

const ECHO = cProgram(['    printf("%d\\n", *p);', "    free(p);"]);
// 9 行目で、解放した領域を読む。
const USE_AFTER_FREE = cProgram(["    free(p);", '    printf("%d\\n", *p);']);
// 解放し忘れる。
const LEAK = cProgram(['    printf("%d\\n", *p);']);
const PLUS_ONE = cProgram(['    printf("%d\\n", *p + 1);', "    free(p);"]);

interface LessonSpec {
  chapter: string;
  kind?: string;
  exercise?: Record<string, unknown>;
  files: Record<string, string>;
}

function cLesson(solution: string, starter: string): LessonSpec {
  return {
    chapter: "c01",
    exercise: C_EXERCISE,
    files: {
      "exercise/cases.json": C_CASES,
      "exercise/solution/main.c": solution,
      "exercise/starter/main.c": starter,
    },
  };
}

function write(path: string, content: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
}

// 教材のディレクトリを作る。章は、レッスンの chapter の順に並べる（c01 は C の章）。
function makeContent(lessons: Record<string, LessonSpec>): string {
  const dir = mkdtempSync(join(tmpdir(), "progrust-judge-c-"));
  const chapters = new Map<string, string[]>();
  for (const [id, spec] of Object.entries(lessons)) {
    chapters.set(spec.chapter, [...(chapters.get(spec.chapter) ?? []), id]);
    const lesson: Record<string, unknown> = {
      id,
      chapter: spec.chapter,
      kind: spec.kind ?? "lesson",
      title: id,
    };
    if (spec.exercise) lesson.exercise = spec.exercise;
    write(join(dir, "lessons", id, "lesson.json"), JSON.stringify(lesson));
    for (const [path, content] of Object.entries(spec.files)) {
      write(join(dir, "lessons", id, path), content);
    }
  }
  write(
    join(dir, "chapters.json"),
    JSON.stringify(
      [...chapters].map(([id, ids]) => ({
        id,
        ...(id.startsWith("c0") ? { language: "c" } : {}),
        title: "章",
        description: "説明",
        lessons: ids,
      })),
    ),
  );
  return dir;
}

function optionsOf(contentDir: string): CheckOptions {
  return { contentDir, curriculumDir: contentDir };
}

function judged(judgement: Partial<Judgement>): JudgeRun {
  return {
    ok: true,
    judgement: {
      status: "passed",
      passed: 2,
      total: 2,
      cases: [],
      build_output: "",
      ...judgement,
    },
  };
}

// 判定だけを行うプログラムの起動を差し替える。起動したレッスンとファイルを calls に残す。
function fakeEnvironment(
  platform: NodeJS.Platform,
  results: Record<string, Partial<Record<Files, JudgeRun>>>,
): { environment: JudgeEnvironment; calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    environment: {
      platform,
      run: (entry, files) => {
        calls.push(`${entry.id}/${files}`);
        const result = results[entry.id]?.[files];
        if (!result) throw new Error(`想定しない判定: ${entry.id}/${files}`);
        return result;
      },
    },
  };
}

const WRONG_STARTER = judged({ status: "wrong", passed: 0 });

const dirs: string[] = [];
afterEach(() => {
  for (const dir of dirs.splice(0))
    rmSync(dir, { recursive: true, force: true });
});

function content(lessons: Record<string, LessonSpec>): string {
  const dir = makeContent(lessons);
  dirs.push(dir);
  return dir;
}

describe("macOS でないとき", () => {
  const lessons: Record<string, LessonSpec> = {
    "c01-01": cLesson(ECHO, PLUS_ONE),
    // 演習の無い C のレッスンは、判定の対象でないので、警告も出さない。
    "c01-02": { chapter: "c01", kind: "video_only", files: {} },
    "ch01-01": {
      chapter: "ch01",
      exercise: RUST_EXERCISE,
      files: {
        "exercise/cases.json": C_CASES,
        "exercise/solution/src/main.rs": "fn main() {}\n",
        "exercise/starter/src/main.rs": "fn main() {}\n",
      },
    },
  };

  it("C のレッスンを判定せず、判定だけを行うプログラムも起動せずに、警告「C の判定」を出す", () => {
    const { environment, calls } = fakeEnvironment("linux", {
      "ch01-01": { solution: judged({}), starter: WRONG_STARTER },
    });
    const findings = checkJudge(optionsOf(content(lessons)), environment);
    // Rust のレッスンは、これまでどおり判定する。
    expect(calls).toEqual(["ch01-01/solution", "ch01-01/starter"]);
    expect(findings).toEqual([
      {
        severity: "warning",
        check: C_JUDGE_WARNING,
        file: "lessons/c01-01/exercise",
        lesson: "c01-01",
        message: expect.stringContaining("macOS でない"),
      },
    ]);
    // 警告だけなので、CI は失敗しない。
    expect(report(findings).exitCode).toBe(0);
  });

  it("OS を渡さないときは、process.platform で決める", () => {
    const platform = Object.getOwnPropertyDescriptor(process, "platform")!;
    Object.defineProperty(process, "platform", { value: "linux" });
    try {
      // C のレッスンだけなので、判定だけを行うプログラムをビルドも起動もしない。
      const findings = checkJudge(
        optionsOf(content({ "c01-01": cLesson(ECHO, PLUS_ONE) })),
      );
      expect(findings).toEqual([
        expect.objectContaining({
          severity: "warning",
          check: C_JUDGE_WARNING,
          lesson: "c01-01",
        }),
      ]);
    } finally {
      Object.defineProperty(process, "platform", platform);
    }
  });
});

describe("macOS のとき（判定結果を差し替える）", () => {
  it("C のレッスンの模範解答・初期コードを、この順に判定する", () => {
    const { environment, calls } = fakeEnvironment("darwin", {
      "c01-01": { solution: judged({}), starter: WRONG_STARTER },
    });
    const findings = checkJudge(
      optionsOf(content({ "c01-01": cLesson(ECHO, PLUS_ONE) })),
      environment,
    );
    expect(calls).toEqual(["c01-01/solution", "c01-01/starter"]);
    expect(findings).toEqual([]);
  });

  it("模範解答のエラーに、memory_error のテストケースの kind と location を入れる", () => {
    const { environment } = fakeEnvironment("darwin", {
      "c01-01": {
        solution: judged({
          status: "wrong",
          passed: 0,
          cases: [
            {
              name: "基本",
              status: "memory_error",
              detail: {
                kind: "use_after_free",
                location: "main.c:9",
                report: "ERROR: AddressSanitizer: heap-use-after-free",
              },
            },
            {
              name: "負の数",
              status: "memory_error",
              detail: {
                kind: "leak",
                location: null,
                report:
                  "解放されていない領域が 1 件あります（合計 4 バイト）。",
              },
            },
          ],
        }),
        starter: WRONG_STARTER,
      },
    });
    const findings = checkJudge(
      optionsOf(content({ "c01-01": cLesson(USE_AFTER_FREE, PLUS_ONE) })),
      environment,
    );
    expect(findings).toEqual([
      {
        severity: "error",
        check: SOLUTION_CHECK,
        file: "lessons/c01-01/exercise/solution",
        lesson: "c01-01",
        message: expect.stringContaining(
          "失敗したテストケース: 基本（memory_error、kind: use_after_free、location: main.c:9）、" +
            "負の数（memory_error、kind: leak、location: null）",
        ),
      },
    ]);
    expect(findings[0].message).toContain("heap-use-after-free");
  });

  it("初期コードが正解になると、「初期コード」のエラーになる", () => {
    const { environment } = fakeEnvironment("darwin", {
      "c01-01": { solution: judged({}), starter: judged({}) },
    });
    const findings = checkJudge(
      optionsOf(content({ "c01-01": cLesson(ECHO, ECHO) })),
      environment,
    );
    expect(findings).toEqual([
      expect.objectContaining({
        severity: "error",
        check: STARTER_CHECK,
        lesson: "c01-01",
        message: expect.stringContaining("passed、2/2 件通過"),
      }),
    ]);
  });
});

describe("判定だけを行うプログラムのビルド", () => {
  // 判定結果の JSON の代わりに、起動の失敗を返すプログラム（無いパス）を渡し、ビルドした回数と片付けを数える。
  function countingBuild(result: CargoProgramResult) {
    const count = { builds: 0 };
    return {
      count,
      build: () => {
        count.builds++;
        return result;
      },
    };
  }
  const entry = {
    id: "c01-01",
    chapter: "c01",
    dir: "/none",
    rel: "lessons/c01-01",
  };

  it("何回判定しても 1 回だけビルドし、close で写したものを片付ける", () => {
    let removed = 0;
    const { build, count } = countingBuild({
      ok: true,
      program: { path: "/none/progrust-judge", remove: () => removed++ },
    });
    const environment = cargoEnvironment(build);
    expect(count.builds).toBe(0);
    for (const files of ["solution", "starter"] as const) {
      expect(environment.run(entry, files, optionsOf("/none"))).toEqual({
        ok: false,
        message: expect.stringContaining("progrust-judge を起動できない"),
      });
    }
    expect(count.builds).toBe(1);
    expect(removed).toBe(0);
    environment.close();
    expect(removed).toBe(1);
  });

  it("ビルドに失敗したら、ビルドし直さずに、どの判定も同じ理由の失敗にする", () => {
    const { build, count } = countingBuild({
      ok: false,
      status: 101,
      message: "error: broken",
    });
    const environment = cargoEnvironment(build);
    for (const files of ["solution", "starter"] as const) {
      expect(environment.run(entry, files, optionsOf("/none"))).toEqual({
        ok: false,
        message: "error: broken",
      });
    }
    expect(count.builds).toBe(1);
    environment.close();
  });
});

// ---- 実物の cargo と clang での判定（macOS のときだけ実行する） ----

describe.runIf(process.platform === "darwin")(
  "macOS のとき（実物の clang で判定する）",
  () => {
    const lessons: Record<string, LessonSpec> = {
      // 模範解答がメモリの検査でも誤りが無く、すべてのテストケースに通り、初期コードが正解にならない。
      "c01-01": cLesson(ECHO, PLUS_ONE),
      // 模範解答が、解放した領域を読む。
      "c01-02": cLesson(USE_AFTER_FREE, PLUS_ONE),
      // 模範解答が、解放し忘れる。
      "c01-03": cLesson(LEAK, PLUS_ONE),
      // 初期コードが正解になる。
      "c01-04": cLesson(ECHO, ECHO),
    };
    let contentDir = "";
    let workspaceDir = "";
    let findings: Finding[] = [];

    beforeAll(() => {
      contentDir = makeContent(lessons);
      workspaceDir = mkdtempSync(join(tmpdir(), "progrust-judge-c-workspace-"));
      findings = checkJudge({
        ...optionsOf(contentDir),
        judgeWorkspaceDir: workspaceDir,
      });
    }, JUDGE_TIMEOUT);

    afterAll(() => {
      rmSync(contentDir, { recursive: true, force: true });
      rmSync(workspaceDir, { recursive: true, force: true });
    });

    function ofLesson(lesson: string): Finding[] {
      return findings.filter((f) => f.lesson === lesson);
    }

    it("模範解答がメモリの検査でも誤りが無く、すべてのテストケースに通るレッスンは、エラーにならない", () => {
      expect(ofLesson("c01-01")).toEqual([]);
    });

    it("模範解答にメモリの誤りがあると、kind と location を示してエラーになる", () => {
      expect(ofLesson("c01-02")).toEqual([
        expect.objectContaining({
          severity: "error",
          check: SOLUTION_CHECK,
          file: "lessons/c01-02/exercise/solution",
          message: expect.stringContaining(
            "基本（memory_error、kind: use_after_free、location: main.c:9）",
          ),
        }),
      ]);
      expect(ofLesson("c01-03")).toEqual([
        expect.objectContaining({
          severity: "error",
          check: SOLUTION_CHECK,
          message: expect.stringContaining(
            "基本（memory_error、kind: leak、location: null）",
          ),
        }),
      ]);
    });

    it("初期コードが正解になると、エラーになる", () => {
      expect(ofLesson("c01-04")).toEqual([
        expect.objectContaining({
          severity: "error",
          check: STARTER_CHECK,
          file: "lessons/c01-04/exercise/starter",
          message: expect.stringContaining("passed、2/2 件通過"),
        }),
      ]);
    });

    it("警告「C の判定」は出さない", () => {
      expect(findings.filter((f) => f.check === C_JUDGE_WARNING)).toEqual([]);
    });
  },
);
