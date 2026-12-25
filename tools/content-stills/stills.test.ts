// 教材の動画の静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）の、描画のテスト。
// テスト用のレッスンは tools/fixtures/content-stills/content/lessons/demo/ にある。
// 描画には macOS の WebKit を使うので、macOS のときだけ実行する。
import { spawnSync } from "node:child_process";
import {
  copyFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Mode, Theme } from "./plan.ts";
import { takeStills, type StillsResult } from "./stills.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));
const contentDir = join(root, "tools/fixtures/content-stills/content");
const lessonDir = join(contentDir, "lessons/demo");

const onMac = describe.skipIf(process.platform !== "darwin");
const RENDER_TIMEOUT = 60_000;
const dirs: string[] = [];

function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), "progrust-content-stills-test-"));
  dirs.push(dir);
  return dir;
}

afterAll(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function take(
  mode: Mode,
  options: { content?: string; out?: string; themes?: Theme[] } = {},
): Promise<StillsResult> {
  return takeStills({
    contentDir: options.content ?? contentDir,
    outDir: options.out ?? tempDir(),
    lessons: ["demo"],
    mode,
    themes: options.themes,
  });
}

// PNG の左上の画素の色（RGB）。最初の行の最初の画素は、どのフィルタでも生の値のまま。
function topLeftPixel(path: string): [number, number, number] {
  const png = readFileSync(path);
  const chunks: Buffer[] = [];
  let colorType = -1;
  for (let at = 8; at < png.length;) {
    const length = png.readUInt32BE(at);
    const type = png.toString("ascii", at + 4, at + 8);
    const data = png.subarray(at + 8, at + 8 + length);
    if (type === "IHDR") colorType = data[9];
    if (type === "IDAT") chunks.push(data);
    at += 12 + length;
  }
  // RGB（2）か RGBA（6）だけを扱う。
  expect([2, 6]).toContain(colorType);
  const raw = inflateSync(Buffer.concat(chunks));
  return [raw[1], raw[2], raw[3]];
}

const brightness = ([r, g, b]: [number, number, number]) => r + g + b;

onMac("レッスンの全シーン", () => {
  let out: string;
  let result: StillsResult;

  beforeAll(async () => {
    out = tempDir();
    // 前に撮った画像は消し、ほかのファイルは消さない。
    mkdirSync(join(out, "demo"));
    writeFileSync(join(out, "demo/old.png"), "");
    writeFileSync(join(out, "demo/memo.txt"), "");
    result = await take({ kind: "lesson" }, { out });
  }, RENDER_TIMEOUT);

  it("各文の終わりをライトで、各シーンの最後をダークでも保存し、パスを撮った順に返す", () => {
    expect(result.errors).toEqual([]);
    expect(result.files).toEqual(
      [
        "01-title-t1-light.png",
        "01-title-t1-dark.png",
        "02-code-c1-light.png",
        "02-code-c2-light.png",
        "02-code-c2-dark.png",
      ].map((file) => join(out, "demo", file)),
    );
    for (const file of result.files) expect(existsSync(file)).toBe(true);
  });

  it("ダークでは、背景の色が暗くなる", () => {
    const light = topLeftPixel(join(out, "demo/02-code-c2-light.png"));
    const dark = topLeftPixel(join(out, "demo/02-code-c2-dark.png"));
    expect(brightness(light)).toBeGreaterThan(600);
    expect(brightness(dark)).toBeLessThan(150);
  });

  it("文で出るものが違うと、画像も違う", () => {
    expect(readFileSync(join(out, "demo/02-code-c1-light.png"))).not.toEqual(
      readFileSync(join(out, "demo/02-code-c2-light.png")),
    );
  });

  it("画面の解像度によらず、動画の基準サイズの画像にする", () => {
    const png = readFileSync(join(out, "demo/01-title-t1-light.png"));
    // IHDR の幅と高さ。
    expect([png.readUInt32BE(16), png.readUInt32BE(20)]).toEqual([1280, 720]);
  });

  it("前に撮った画像は消し、ほかのファイルは残す", () => {
    expect(existsSync(join(out, "demo/old.png"))).toBe(false);
    expect(existsSync(join(out, "demo/memo.txt"))).toBe(true);
  });
});

onMac("シーンの描画のエラー", () => {
  it(
    "描画できないシーンはエラーにし、console のエラーが出た画像と、ほかのシーンの画像は保存する",
    async () => {
      // 教材チェックツールの描画のテスト用のレッスン（tools/content-check/render.test.ts）を使う。
      const out = tempDir();
      const result = await takeStills({
        contentDir: join(root, "tools/fixtures/render-check/content"),
        outDir: out,
        lessons: ["broken"],
        mode: { kind: "lesson" },
      });
      expect(result.files).toEqual(
        [
          "01-title-t1-light.png",
          "01-title-t1-dark.png",
          "05-image-i1-light.png",
          "05-image-i1-dark.png",
        ].map((file) => join(out, "broken", file)),
      );
      expect(result.errors).toHaveLength(8);
      expect(result.errors).toContain(
        "レッスン broken のシーン unknown のフレーム 67（文 u1 の終わり、light）: 描画に失敗した: シーン unknown の合図が、台本にない文 zz を指している",
      );
      expect(result.errors).toContainEqual(
        expect.stringMatching(
          /^レッスン broken のシーン image のフレーム 67（文 i1 の終わり、dark）: ブラウザの console のエラー: .*404/,
        ),
      );
    },
    RENDER_TIMEOUT,
  );

  it(
    "動画のコードを読み込むときの例外と、バンドルできないコードも、エラーにする",
    async () => {
      const content = tempDir();
      const lesson = join(content, "lessons/demo");
      cpSync(lessonDir, lesson, { recursive: true });
      copyFileSync(
        join(contentDir, "chapters.json"),
        join(content, "chapters.json"),
      );
      const index = join(lesson, "video/index.tsx");
      const at: Mode = { kind: "at", sentence: "t1", seconds: 0 };

      writeFileSync(
        index,
        'throw new Error("読み込めない"); export default {};\n',
      );
      expect(await take(at, { content })).toEqual({
        files: [],
        errors: [
          'レッスン demo のシーン title のフレーム 27（at("t1", 0)、light）: 描画に失敗した: 読み込めない',
        ],
      });

      writeFileSync(index, 'import "./missing";\nexport default {};\n');
      const broken = await take(at, { content });
      expect(broken.files).toEqual([]);
      expect(broken.errors).toEqual([
        expect.stringMatching(
          /^レッスン demo の動画のコードをバンドルできない: .+/,
        ),
      ]);
    },
    RENDER_TIMEOUT,
  );
});

onMac("見た目の部品", () => {
  it(
    "すべての状態をライトで、最後の状態をダークでも保存する",
    async () => {
      const out = tempDir();
      const result = await take(
        { kind: "part", path: "video/parts/CodeSteps.tsx" },
        { out },
      );
      expect(result.errors).toEqual([]);
      expect(result.files).toEqual(
        [
          "part-CodeSteps-state1-light.png",
          "part-CodeSteps-state2-light.png",
          "part-CodeSteps-state3-light.png",
          "part-CodeSteps-state3-dark.png",
        ].map((file) => join(out, "demo", file)),
      );
      const [state1, , state3, dark] = result.files;
      expect(readFileSync(state1)).not.toEqual(readFileSync(state3));
      expect(brightness(topLeftPixel(state3))).toBeGreaterThan(600);
      expect(brightness(topLeftPixel(dark))).toBeLessThan(150);
    },
    RENDER_TIMEOUT,
  );

  it(
    "寄せでステージの外が映るところも、テーマの背景の色になる",
    async () => {
      const result = await take(
        { kind: "part", path: "video/parts/OffStage.tsx" },
        { themes: ["light", "dark"] },
      );
      expect(result.errors).toEqual([]);
      const [light, dark] = result.files.map(topLeftPixel).map(brightness);
      expect(light).toBeGreaterThan(600);
      expect(dark).toBeLessThan(150);
    },
    RENDER_TIMEOUT,
  );

  it(
    "中身が見えるようになってから撮る",
    async () => {
      const result = await take({
        kind: "part",
        path: "video/parts/Visible.tsx",
      });
      expect(result.errors).toEqual([]);
      expect(result.files).toHaveLength(2);
    },
    RENDER_TIMEOUT,
  );

  it(
    "台本と lesson.json があれば、音声の長さ・index.tsx が無くても撮れる",
    async () => {
      // 部品は src/video を相対パスで読み込むので、parts/ は写さずにリンクを張る。
      const content = tempDir();
      mkdirSync(join(content, "lessons/demo/video"), { recursive: true });
      copyFileSync(
        join(contentDir, "chapters.json"),
        join(content, "chapters.json"),
      );
      copyFileSync(
        join(lessonDir, "lesson.json"),
        join(content, "lessons/demo/lesson.json"),
      );
      copyFileSync(
        join(lessonDir, "video/script.json"),
        join(content, "lessons/demo/video/script.json"),
      );
      symlinkSync(
        join(lessonDir, "video/parts"),
        join(content, "lessons/demo/video/parts"),
      );
      const out = tempDir();
      const result = await take(
        { kind: "part", path: "video/parts/CodeSteps.tsx", state: 2 },
        { content, out },
      );
      expect(result).toEqual({
        files: [join(out, "demo/part-CodeSteps-state2-light.png")],
        errors: [],
      });

      // シーンを撮るときは、音声の長さが要る。
      expect(await take({ kind: "lesson" }, { content })).toEqual({
        files: [],
        errors: [
          "レッスン demo の video/durations.json が無い（音声を作るツール npm run content:voice で作る）",
        ],
      });
    },
    RENDER_TIMEOUT,
  );

  it(
    "部品の中で合図を使うと、エラーになる",
    async () => {
      const result = await take({
        kind: "part",
        path: "video/parts/UsesCues.tsx",
      });
      expect(result.files).toEqual([]);
      expect(result.errors).toHaveLength(2);
      expect(result.errors[0]).toBe(
        "レッスン demo の video/parts/UsesCues.tsx の状態 1（light）: 描画に失敗した: 見た目の部品では合図（useCues）を使わない。状態は props の state で受け取る（合図は、部品を使うシーンの側で使う）",
      );
    },
    RENDER_TIMEOUT,
  );

  it(
    "状態の数が無い部品と、状態の数より大きい状態は、エラーになる",
    async () => {
      expect(
        await take({ kind: "part", path: "video/parts/NoStates.tsx" }),
      ).toEqual({
        files: [],
        errors: [
          "レッスン demo の video/parts/NoStates.tsx を描画できない: 見た目の部品のファイルに、状態の数（`export const states = 3` のような 1 以上の整数）がない",
        ],
      });
      expect(
        await take({
          kind: "part",
          path: "video/parts/CodeSteps.tsx",
          state: 4,
        }),
      ).toEqual({
        files: [],
        errors: [
          "レッスン demo: 見た目の部品 CodeSteps の状態は 3 個なので、状態 4 はない",
        ],
      });
    },
    RENDER_TIMEOUT,
  );

  it("レッスンのディレクトリの外と、無いファイルは、描画せずにエラーにする", async () => {
    expect(
      (await take({ kind: "part", path: "../ok/video/index.tsx" })).errors,
    ).toEqual([
      "--part には、レッスン demo のディレクトリの中のファイルを、そこからの相対パスで指定する（../ok/video/index.tsx）",
    ]);
    expect(
      (await take({ kind: "part", path: "video/parts/Missing.tsx" })).errors,
    ).toEqual(["レッスン demo に video/parts/Missing.tsx が無い"]);
  });
});

onMac("npm run content:stills のコマンド", () => {
  it(
    "--at で 1 枚撮り、保存したパスを 1 行ずつ出力する",
    () => {
      const out = tempDir();
      const result = spawnSync(
        "node",
        [
          join(root, "tools/content-stills/main.ts"),
          "--content",
          contentDir,
          "--lesson",
          "demo",
          "--out",
          out,
          "--at",
          "c2:0.3",
          "--theme",
          "both",
        ],
        { encoding: "utf8" },
      );
      expect(result.status).toBe(0);
      expect(result.stdout.trim().split("\n")).toEqual([
        join(out, "demo/02-code-at-c2-0.3s-light.png"),
        join(out, "demo/02-code-at-c2-0.3s-dark.png"),
      ]);
    },
    RENDER_TIMEOUT,
  );

  it("引数の誤りと、無いレッスンは、0 以外で終わる", () => {
    const run = (args: string[]) =>
      spawnSync("node", [join(root, "tools/content-stills/main.ts"), ...args], {
        encoding: "utf8",
      });
    const noLesson = run(["--content", contentDir]);
    expect(noLesson.status).not.toBe(0);
    expect(noLesson.stderr).toContain("--lesson でレッスン ID を指定する");

    const unknown = run(["--content", contentDir, "--lesson", "zz"]);
    expect(unknown.status).not.toBe(0);
    expect(unknown.stdout).toBe("");
    expect(unknown.stderr).toContain(
      `エラー: ${join(contentDir, "chapters.json")} に、レッスン zz が無い`,
    );
  });
});
