// 教材の動画の静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）の、描画しない部分のテスト。
import { describe, expect, it } from "vitest";
import type { Script } from "../../src/commands/content.ts";
import {
  computeTimeline,
  type CueReference,
  type Durations,
} from "../../src/video/timeline.ts";
import {
  atShots,
  lessonShots,
  parseArgs,
  partName,
  partShots,
  sentenceEndFrames,
  type ParseResult,
  type StillsArgs,
} from "./plan.ts";

const defaults = { contentDir: "/repo/content", outDir: "/repo/out" };

function parsed(argv: string[]): StillsArgs {
  const result = parseArgs(argv, defaults);
  if (!result.ok) throw new Error(result.error);
  return result.args;
}

function errorOf(result: ParseResult): string {
  if (result.ok) throw new Error("エラーにならなかった");
  return result.error.split("\n")[0];
}

describe("引数", () => {
  it("--lesson だけなら、レッスンの全シーンを撮る。--content・--out を省くと既定の場所", () => {
    expect(parsed(["--lesson", "c01-01"])).toEqual({
      contentDir: "/repo/content",
      outDir: "/repo/out",
      lessons: ["c01-01"],
      mode: { kind: "lesson" },
      themes: undefined,
    });
  });

  it("--lesson は複数指定できる。--content・--out で場所を変えられる", () => {
    expect(
      parsed([
        "--lesson",
        "a",
        "--content",
        "/c",
        "--lesson",
        "b",
        "--out",
        "/o",
      ]),
    ).toMatchObject({ contentDir: "/c", outDir: "/o", lessons: ["a", "b"] });
  });

  it("--at は文の ID と秒に分ける。秒を省くと 0、負の秒も書ける", () => {
    expect(parsed(["--lesson", "a", "--at", "m3:1.2"]).mode).toEqual({
      kind: "at",
      sentence: "m3",
      seconds: 1.2,
    });
    expect(parsed(["--lesson", "a", "--at", "m3"]).mode).toEqual({
      kind: "at",
      sentence: "m3",
      seconds: 0,
    });
    expect(parsed(["--lesson", "a", "--at", "m3:-0.5"]).mode).toEqual({
      kind: "at",
      sentence: "m3",
      seconds: -0.5,
    });
  });

  it("--part と --state", () => {
    expect(
      parsed(["--lesson", "a", "--part", "video/parts/HeapView.tsx"]).mode,
    ).toEqual({
      kind: "part",
      path: "video/parts/HeapView.tsx",
      state: undefined,
    });
    expect(
      parsed(["--lesson", "a", "--part", "video/parts/H.tsx", "--state", "2"])
        .mode,
    ).toEqual({ kind: "part", path: "video/parts/H.tsx", state: 2 });
  });

  it("--theme は light・dark・both", () => {
    expect(parsed(["--lesson", "a", "--theme", "light"]).themes).toEqual([
      "light",
    ]);
    expect(parsed(["--lesson", "a", "--theme", "dark"]).themes).toEqual([
      "dark",
    ]);
    expect(parsed(["--lesson", "a", "--theme", "both"]).themes).toEqual([
      "light",
      "dark",
    ]);
  });

  it("誤った指定はエラーにする", () => {
    const error = (argv: string[]) => errorOf(parseArgs(argv, defaults));
    expect(error([])).toBe("--lesson でレッスン ID を指定する");
    expect(error(["--lesson"])).toBe("--lesson の値がない");
    expect(error(["--lesson", "a", "--frame", "3"])).toBe(
      "知らない引数 --frame がある",
    );
    expect(error(["--lesson", "a", "--at", "m1", "--at", "m2"])).toBe(
      "--at を 2 回指定している",
    );
    expect(error(["--lesson", "a", "--at", "m1", "--part", "p.tsx"])).toBe(
      "--at と --part は一緒に指定できない",
    );
    expect(error(["--lesson", "a", "--lesson", "b", "--at", "m1"])).toBe(
      "--at・--part を使うときは、--lesson を 1 つだけ指定する",
    );
    expect(error(["--lesson", "a", "--state", "1"])).toBe(
      "--state は --part と一緒に指定する",
    );
    expect(error(["--lesson", "a", "--part", "p.tsx", "--state", "0"])).toBe(
      "--state は 1 以上の整数（0）",
    );
    expect(error(["--lesson", "a", "--theme", "sepia"])).toBe(
      "--theme は light・dark・both のどれか（sepia）",
    );
    expect(error(["--lesson", "a", "--at", "m1:abc"])).toBe(
      "--at は「文の ID」か「文の ID:秒」で書く（例: m3:1.2）（m1:abc）",
    );
  });
});

// 既定の lead 0.9 秒（27 フレーム）・pause_after 0.45 秒（14 フレーム）・tail 0.7 秒（21 フレーム）。
const script: Script = {
  scenes: [
    { id: "title", name: "表紙" },
    { id: "code", name: "コード" },
  ],
  sentences: [
    { id: "t1", scene: "title", text: "", say: "" },
    { id: "c1", scene: "code", text: "", say: "" },
    { id: "c2", scene: "code", text: "", say: "" },
  ],
};
const voice = { narrator: "N", speed: 100, pause: 0.2, emotion: {} };
const durations: Durations = {
  t1: { seconds: 1, say: "", voice },
  c1: { seconds: 1, say: "", voice },
  c2: { seconds: 2, say: "", voice },
};
// c2 の正の秒には 2 を掛ける（2.0 秒 ÷ 1.0 秒）。
const cueReference: CueReference = { c2: 1 };
// title: t1 は 27〜57、長さ 78。code: c1 は 27〜57、c2 は 71〜131、長さ 152。
const timeline = computeTimeline(script, durations, cueReference);

describe("撮るフレーム", () => {
  it("文の終わりは、次の文の開始の 1 つ前。シーンの最後の文は、シーンの出入りのフェード（10 フレーム）が始まる 1 つ前", () => {
    expect(sentenceEndFrames(timeline.scenes[0])).toEqual([67]);
    expect(sentenceEndFrames(timeline.scenes[1])).toEqual([70, 141]);
  });

  it("音声も間も 0 の文の終わりは、その文の開始より前にしない", () => {
    const zero = computeTimeline(
      {
        scenes: [{ id: "s", name: "", lead: 0, tail: 0 }],
        sentences: [
          { id: "a", scene: "s", text: "", say: "", pause_after: 0 },
          { id: "b", scene: "s", text: "", say: "" },
        ],
      },
      { a: { seconds: 0, say: "", voice }, b: { seconds: 1, say: "", voice } },
      {},
    );
    expect(sentenceEndFrames(zero.scenes[0])).toEqual([0, 19]);
  });
});

describe("レッスンの全シーン", () => {
  it("各文の終わりをライトで撮り、各シーンの最後をダークでも撮る。ファイル名はシーンの順の番号・シーン・文・テーマ", () => {
    expect(
      lessonShots(timeline).map((s) => [s.file, s.sceneId, s.frame, s.theme]),
    ).toEqual([
      ["01-title-t1-light.png", "title", 67, "light"],
      ["01-title-t1-dark.png", "title", 67, "dark"],
      ["02-code-c1-light.png", "code", 70, "light"],
      ["02-code-c2-light.png", "code", 141, "light"],
      ["02-code-c2-dark.png", "code", 141, "dark"],
    ]);
  });

  it("テーマを指定すると、各文の終わりをそのテーマで撮る", () => {
    expect(lessonShots(timeline, ["dark"]).map((s) => s.file)).toEqual([
      "01-title-t1-dark.png",
      "02-code-c1-dark.png",
      "02-code-c2-dark.png",
    ]);
  });
});

describe("--at", () => {
  it("合図 at と同じ位置（cue-reference.json の比を掛ける）を撮る。既定はライト", () => {
    // 71 + round(0.3 × 2 × 30)
    expect(atShots(timeline, "c2", 0.3)).toEqual([
      {
        sceneId: "code",
        frame: 89,
        theme: "light",
        file: "02-code-at-c2-0.3s-light.png",
        label: 'at("c2", 0.3)',
      },
    ]);
    // 負の秒には比を掛けない。71 − 15
    expect(atShots(timeline, "c2", -0.5)[0].frame).toBe(56);
    expect(
      atShots(timeline, "t1", 0, ["light", "dark"]).map((s) => s.file),
    ).toEqual(["01-title-at-t1-0s-light.png", "01-title-at-t1-0s-dark.png"]);
  });

  it("台本にない文と、シーンの範囲の外の位置は、エラーにする", () => {
    expect(() => atShots(timeline, "zz", 0)).toThrow("台本に文 zz がない");
    expect(() => atShots(timeline, "c2", 2)).toThrow(
      'at("c2", 2) の位置（フレーム 191）が、シーン code の範囲（フレーム 0〜151）の外にある',
    );
    expect(() => atShots(timeline, "c1", -1)).toThrow(
      "シーン code の範囲（フレーム 0〜151）の外にある",
    );
  });
});

describe("見た目の部品", () => {
  it("部品の名前は、ファイル名から拡張子を除いたもの", () => {
    expect(partName("video/parts/HeapView.tsx")).toBe("HeapView");
  });

  it("すべての状態をライトで撮り、最後の状態をダークでも撮る", () => {
    expect(partShots("HeapView", 3)).toEqual([
      { state: 1, theme: "light", file: "part-HeapView-state1-light.png" },
      { state: 2, theme: "light", file: "part-HeapView-state2-light.png" },
      { state: 3, theme: "light", file: "part-HeapView-state3-light.png" },
      { state: 3, theme: "dark", file: "part-HeapView-state3-dark.png" },
    ]);
  });

  it("状態を指定すると、その状態だけを撮る。テーマを省くとライト", () => {
    expect(partShots("H", 3, 2).map((s) => s.file)).toEqual([
      "part-H-state2-light.png",
    ]);
    expect(partShots("H", 3, 2, ["light", "dark"]).map((s) => s.file)).toEqual([
      "part-H-state2-light.png",
      "part-H-state2-dark.png",
    ]);
  });

  it("テーマだけを指定すると、すべての状態をそのテーマで撮る", () => {
    expect(partShots("H", 2, undefined, ["dark"]).map((s) => s.file)).toEqual([
      "part-H-state1-dark.png",
      "part-H-state2-dark.png",
    ]);
  });

  it("状態の数より大きい状態はエラーにする", () => {
    expect(() => partShots("H", 3, 4)).toThrow(
      "見た目の部品 H の状態は 3 個なので、状態 4 はない",
    );
  });
});
