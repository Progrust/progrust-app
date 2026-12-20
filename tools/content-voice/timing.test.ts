// 言葉の位置の計算（timing.ts）のテスト。
import { describe, expect, it } from "vitest";
import { findSilences, SILENCE, trimCommaPauses } from "./silence.ts";
import {
  charWeight,
  KANJI_WEIGHT,
  measureParts,
  phraseTime,
  readingWeight,
  readTimingRecord,
  timeInPart,
  trimmedFrame,
  voiceEdges,
  type TimedPart,
} from "./timing.ts";
import { frameCount, type Wav } from "./wav.ts";

const RATE = 8000;

// 音（振幅 8000 の矩形波）と無音を、秒で並べた音声を作る。
type Part = { tone: number } | { silence: number };
function makeWav(parts: Part[]): Wav {
  const values: number[] = [];
  for (const part of parts) {
    const n = Math.round(("tone" in part ? part.tone : part.silence) * RATE);
    for (let i = 0; i < n; i++) {
      values.push("tone" in part ? (i % 2 === 0 ? 8000 : -8000) : 0);
    }
  }
  return { sampleRate: RATE, channels: 1, samples: Int16Array.from(values) };
}

describe("読みの長さ", () => {
  it("かなと「ー」「っ」と英数字は 1、小書きのかなと句読点・記号・空白は 0、漢字は定数", () => {
    expect(readingWeight("きゃっきゃ")).toBe(3);
    expect(readingWeight("シャットダウン")).toBe(6);
    expect(readingWeight("ラーメン")).toBe(4);
    expect(readingWeight("ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ")).toBe(0);
    expect(readingWeight("Vec2")).toBe(4);
    expect(readingWeight("ＡＢ１")).toBe(3);
    expect(readingWeight("、。「」（）・？！　 ")).toBe(0);
    expect(readingWeight("所有権", 2)).toBe(6);
    expect(readingWeight("人々", 2)).toBe(4);
    expect(readingWeight("値")).toBe(KANJI_WEIGHT);
    expect(charWeight("を")).toBe(1);
  });

  it("漢字の定数は、測定で決めた 1.75 である（ADR 0351）", () => {
    expect(KANJI_WEIGHT).toBe(1.75);
  });
});

describe("voiceEdges と trimmedFrame", () => {
  it("声の出始めは先頭に接する無音の終わり、出終わりは末尾に接する無音の始まり", () => {
    const wav = makeWav([
      { silence: 0.05 },
      { tone: 0.4 },
      { silence: 0.5 },
      { tone: 0.3 },
      { silence: 0.3 },
    ]);
    expect(voiceEdges(wav)).toEqual({ start: 400, end: 10000 });
    const noEdges = makeWav([{ tone: 0.1 }, { silence: 0.5 }, { tone: 0.1 }]);
    expect(voiceEdges(noEdges)).toEqual({ start: 0, end: 5600 });
    const silent = makeWav([{ silence: 0.1 }]);
    expect(voiceEdges(silent)).toEqual({ start: 0, end: 800 });
  });

  it("取り除いた範囲より後のフレームは、取り除いた長さだけ前にずらし、範囲の中のフレームは範囲の始まりにする", () => {
    const ranges = [
      { start: 100, end: 200 },
      { start: 500, end: 600 },
    ];
    expect(
      [50, 100, 150, 200, 300, 500, 550, 600, 700].map((f) =>
        trimmedFrame(f, ranges),
      ),
    ).toEqual([50, 100, 100, 100, 200, 400, 400, 400, 500]);
    expect(trimmedFrame(300, [])).toBe(300);
  });
});

describe("measureParts", () => {
  // 「、」0.5 秒、「。」0.9 秒、子音の前の短い無音 0.06 秒を含む音声。
  const parts: Part[] = [
    { silence: 0.05 },
    { tone: 0.4 },
    { silence: 0.5 },
    { tone: 0.3 },
    { silence: 0.06 },
    { tone: 0.3 },
    { silence: 0.9 },
    { tone: 0.4 },
    { silence: 0.35 },
    { tone: 0.3 },
    { silence: 0.3 },
  ];
  const say = "このレッスンでは、所有権を学びます。つぎに、代入を見ます。";

  it("区間ごとの声の始まりと終わりを、切り詰めた後の音声での秒で返す", () => {
    const raw = makeWav(parts);
    const trimmed = trimCommaPauses(raw, say, 0.2);
    if (!trimmed.ok) throw new Error(trimmed.message);
    const timed = measureParts(raw, say, trimmed.silences, trimmed.ranges);
    expect(timed).toEqual([
      { text: "このレッスンでは", start: 0.05, end: 0.45 },
      { text: "所有権を学びます", start: 0.65, end: 1.31 },
      { text: "つぎに", start: 2.21, end: 2.61 },
      { text: "代入を見ます", start: 2.81, end: 3.11 },
    ]);
    // 切り詰めた後の音声の、先頭と末尾の無音と、句読点にあたる無音の端と一致する。
    const out = trimmed.wav;
    const edges = findSilences(out, SILENCE.noiseDb)
      .filter(
        (s) =>
          s.start === 0 ||
          s.end === frameCount(out) ||
          s.end - s.start >= SILENCE.minSeconds * RATE,
      )
      .flatMap((s) => [s.start / RATE, s.end / RATE]);
    expect(timed.flatMap((p) => [p.start, p.end])).toEqual(edges.slice(1, -1));
  });

  it("句読点と無音の数が合わないときは、例外を投げる", () => {
    const raw = makeWav(parts);
    expect(() => measureParts(raw, "このレッスンでは。", [], [])).not.toThrow();
    expect(() => measureParts(raw, say, [], [])).toThrow("3 か所");
  });
});

describe("timeInPart と phraseTime", () => {
  it("区間の声の始まりから終わりまでを、読みの長さの割合で按分する", () => {
    const part = { text: "あいうえ", start: 1, end: 2 };
    expect(timeInPart(part, 0)).toBe(1);
    expect(timeInPart(part, 2)).toBe(1.5);
    expect(timeInPart(part, 4)).toBe(2);
    // 漢字 3 字（2 × 3）とかな 2 字で 8。「所有権」の後は 6 ÷ 8。
    expect(timeInPart({ text: "所有権をみ", start: 0, end: 8 }, 3, 2)).toBe(6);
    // 読みの長さが 0 の区間は、区間の始まりとする。
    expect(timeInPart({ text: "「」", start: 3, end: 4 }, 1)).toBe(3);
  });

  const say = "ヒープにあり、エスワンがその所有者です。つぎに、代入を見ます。";
  const parts: TimedPart[] = [
    { text: "ヒープにあり", start: 0.05, end: 0.65 },
    { text: "エスワンがその所有者です", start: 0.85, end: 2.05 },
    { text: "つぎに", start: 2.95, end: 3.25 },
    { text: "代入を見ます", start: 3.45, end: 4.05 },
  ];

  it("言葉が始まる秒と終わる秒を返す", () => {
    expect(phraseTime(say, parts, "ヒープにあり")).toEqual({
      ok: true,
      start: 0.05,
      end: 0.65,
    });
    const inner = phraseTime(say, parts, "プにあ");
    expect(inner.ok && inner.start).toBeCloseTo(0.05 + 0.6 * (2 / 6), 9);
    expect(inner.ok && inner.end).toBeCloseTo(0.05 + 0.6 * (5 / 6), 9);
    // 「エスワンがその」7、「所有者」6、「です」2 で 15。
    const kanji = phraseTime(say, parts, "所有者", 2);
    expect(kanji.ok && kanji.start).toBeCloseTo(0.85 + 1.2 * (7 / 15), 9);
    expect(kanji.ok && kanji.end).toBeCloseTo(0.85 + 1.2 * (13 / 15), 9);
  });

  it("句読点をまたぐ言葉は、句読点の前の区間で始まり、後の区間で終わる。句読点の上の端は、声のある側に寄せる", () => {
    // 「エスワンがその所有者です」は、漢字 1.75 × 3 とかな 9 で 14.25。
    const across = phraseTime(say, parts, "あり、エスワン");
    expect(across.ok && across.start).toBeCloseTo(0.05 + 0.6 * (4 / 6), 9);
    expect(across.ok && across.end).toBeCloseTo(0.85 + 1.2 * (4 / 14.25), 9);
    expect(phraseTime(say, parts, "。つぎに、")).toEqual({
      ok: true,
      start: 2.95,
      end: 3.25,
    });
    const end = phraseTime(say, parts, "す。つぎ");
    expect(end.ok && end.start).toBeCloseTo(0.85 + 1.2 * (13.25 / 14.25), 9);
    expect(end.ok && end.end).toBeCloseTo(2.95 + 0.3 * (2 / 3), 9);
  });

  it("見つからない言葉・2 か所以上ある言葉・空の言葉・句読点だけの言葉はエラーにする", () => {
    expect(phraseTime(say, parts, "ラスト")).toMatchObject({
      ok: false,
      message: expect.stringContaining("say にない"),
    });
    expect(phraseTime(say, parts, "に")).toMatchObject({
      ok: false,
      message: expect.stringContaining("2 か所以上"),
    });
    expect(phraseTime(say, parts, "")).toMatchObject({ ok: false });
    expect(
      phraseTime(
        "はい、そうです",
        [
          { text: "はい", start: 0, end: 1 },
          { text: "そうです", start: 1.2, end: 2 },
        ],
        "、",
      ),
    ).toMatchObject({
      ok: false,
      message: expect.stringContaining("句読点と空白だけ"),
    });
    expect(phraseTime(say, parts.slice(1), "つぎに")).toMatchObject({
      ok: false,
      message: expect.stringContaining("区間の数"),
    });
  });
});

describe("readTimingRecord", () => {
  it("形の正しい記録を読み、形の違う記録は undefined にする", () => {
    const record = {
      say: "はい、そうです。",
      seconds: 1.5,
      parts: [
        { text: "はい", start: 0.05, end: 0.4 },
        { text: "そうです", start: 0.6, end: 1.2 },
      ],
    };
    expect(readTimingRecord(record)).toEqual(record);
    expect(readTimingRecord({ ...record, seconds: "1.5" })).toBeUndefined();
    expect(readTimingRecord({ ...record, parts: [{ text: "はい" }] })).toBe(
      undefined,
    );
    expect(readTimingRecord(null)).toBeUndefined();
  });
});
