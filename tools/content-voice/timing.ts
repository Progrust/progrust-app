// 言葉の位置（documents/spec/content-format/video/voice.md「言葉の位置（timing.json）」）。
// 音声を作るときに、文の途中の句読点で区切った区間ごとの、声の始まりと終わりの秒を測る。
// 区間の中の言葉の位置は、区間の声の始まりから終わりまでを、読みの長さの割合で按分して決める。
import { isRecord } from "../content-check/video-files.ts";
import {
  findSilences,
  splitSay,
  SILENCE,
  type MarkedSilence,
  type SayPart,
  type Silence,
} from "./silence.ts";
import { frameCount, type Wav } from "./wav.ts";

// 漢字 1 字の読みの長さ（かな 1 字を 1 とする）。値と決めた理由は ADR 0351。
export const KANJI_WEIGHT = 1.75;

// 読みの長さを持たない小書きのかな（前のかなと合わせて 1 拍に読む）。
const SMALL_KANA = new Set([..."ぁぃぅぇぉゃゅょゎァィゥェォャュョヮ"]);
const KANA = /^[\u3041-\u3096\u30a1-\u30fa\u30fc]$/u;
const KANJI = /^[\p{Script=Han}]$/u;
const ALNUM = /^[0-9A-Za-z０-９Ａ-Ｚａ-ｚ]$/u;

// 1 文字の読みの長さ。かな（「ー」「っ」を含む）と英数字は 1、小書きの「ゃ」などは 0、漢字は `kanji`、
// 句読点・記号・空白は 0。
export function charWeight(ch: string, kanji = KANJI_WEIGHT): number {
  if (SMALL_KANA.has(ch)) return 0;
  if (KANA.test(ch) || ALNUM.test(ch)) return 1;
  if (KANJI.test(ch)) return kanji;
  return 0;
}

// 文字列の読みの長さ。
export function readingWeight(text: string, kanji = KANJI_WEIGHT): number {
  let sum = 0;
  for (const ch of text) sum += charWeight(ch, kanji);
  return sum;
}

// 区間の声の始まりと終わり（秒）。
export interface TimedPart {
  text: string;
  start: number;
  end: number;
}

// 文の記録（timing.json の 1 件）。
export interface TimingRecord {
  say: string;
  seconds: number;
  parts: TimedPart[];
}

// 声の出始めと出終わり（フレーム）。先頭に接する無音の終わりと、末尾に接する無音の始まり。
export function voiceEdges(
  wav: Wav,
  noiseDb: number = SILENCE.noiseDb,
): Silence {
  const total = frameCount(wav);
  const silences = findSilences(wav, noiseDb);
  const first = silences[0];
  const last = silences[silences.length - 1];
  const start = first !== undefined && first.start === 0 ? first.end : 0;
  const end = last !== undefined && last.end === total ? last.start : total;
  return start < end ? { start, end } : { start: 0, end: total };
}

// 切り詰める前の音声のフレームを、範囲（前から順に並び、重ならない）を取り除いた後のフレームに換算する。
// 取り除いた範囲の中のフレームは、その範囲の始まりにあたるフレームにする。
export function trimmedFrame(frame: number, ranges: Silence[]): number {
  let removed = 0;
  for (const r of ranges) {
    if (r.start >= frame) break;
    removed += Math.min(frame, r.end) - r.start;
  }
  return frame - removed;
}

function round3(seconds: number): number {
  return Math.round(seconds * 1000) / 1000;
}

// 区間ごとの声の始まりと終わりを、切り詰めた後の音声での秒で返す。
// `raw` は切り詰める前の音声、`silences` はその中の句読点にあたる無音（`say` の文の途中の句読点と
// 対応づけたもの）、`ranges` は切り詰めで取り除いた範囲。
export function measureParts(
  raw: Wav,
  say: string,
  silences: MarkedSilence[],
  ranges: Silence[],
): TimedPart[] {
  const { parts } = splitSay(say);
  if (parts.length !== silences.length + 1) {
    throw new Error(
      `文の途中の句読点が ${parts.length - 1} か所あるが、無音が ${silences.length} か所ある`,
    );
  }
  const edges = voiceEdges(raw);
  const seconds = (frame: number) =>
    round3(trimmedFrame(frame, ranges) / raw.sampleRate);
  return parts.map((part, i) => ({
    text: part.text,
    start: seconds(i === 0 ? edges.start : silences[i - 1].end),
    end: seconds(i === parts.length - 1 ? edges.end : silences[i].start),
  }));
}

// 区間の中の、`offset`（区間の文字列の中の位置）の秒。区間の声の始まりから終わりまでを、
// 区間の文字の読みの長さの割合で按分する。区間の読みの長さが 0 のときは、区間の始まりとする。
export function timeInPart(
  part: TimedPart,
  offset: number,
  kanji = KANJI_WEIGHT,
): number {
  const total = readingWeight(part.text, kanji);
  if (total === 0) return part.start;
  const before = readingWeight(part.text.slice(0, offset), kanji);
  return part.start + ((part.end - part.start) * before) / total;
}

export type PhraseResult =
  { ok: true; start: number; end: number } | { ok: false; message: string };

// `say` の中の部分文字列 `phrase` が始まる秒と終わる秒（いまの音声での秒）。
// 句読点の上で始まる言葉は次の区間の声の始まりから、句読点の上で終わる言葉は前の区間の声の終わりまでとする。
export function phraseTime(
  say: string,
  parts: TimedPart[],
  phrase: string,
  kanji = KANJI_WEIGHT,
): PhraseResult {
  if (phrase === "") return { ok: false, message: "言葉が空である" };
  const first = say.indexOf(phrase);
  if (first < 0) return { ok: false, message: `「${phrase}」が say にない` };
  if (say.indexOf(phrase, first + 1) >= 0) {
    return {
      ok: false,
      message: `「${phrase}」が say に 2 か所以上ある。前後の文字を足して、1 か所に決まるようにする`,
    };
  }
  const last = first + phrase.length;
  const spans = splitSay(say).parts;
  if (spans.length !== parts.length) {
    return { ok: false, message: "timing.json の区間の数が say と合わない" };
  }
  // 言葉と重なる区間。
  const hit = spans
    .map((span, i) => ({ span, i }))
    .filter(({ span }) => span.start < last && first < span.end);
  if (hit.length === 0) {
    return { ok: false, message: `「${phrase}」が句読点と空白だけである` };
  }
  const head = hit[0];
  const tail = hit[hit.length - 1];
  const at = (span: SayPart, i: number, index: number) =>
    timeInPart(
      parts[i],
      Math.min(Math.max(index, span.start), span.end) - span.start,
      kanji,
    );
  return {
    ok: true,
    start: at(head.span, head.i, first),
    end: at(tail.span, tail.i, last),
  };
}

// timing.json の 1 件の形を確かめる。形が違えば undefined。
export function readTimingRecord(value: unknown): TimingRecord | undefined {
  if (
    !isRecord(value) ||
    typeof value.say !== "string" ||
    typeof value.seconds !== "number" ||
    !Array.isArray(value.parts)
  ) {
    return undefined;
  }
  const parts: TimedPart[] = [];
  for (const p of value.parts) {
    if (
      !isRecord(p) ||
      typeof p.text !== "string" ||
      typeof p.start !== "number" ||
      typeof p.end !== "number"
    ) {
      return undefined;
    }
    parts.push({ text: p.text, start: p.start, end: p.end });
  }
  return { say: value.say, seconds: value.seconds, parts };
}
