// 言葉の位置を聞く指定（documents/spec/content-format/video/voice.md「言葉の位置を聞く指定」）。
// timing.json から、文の区間ごとの声の始まりと終わり、または `say` の中の言葉が始まる秒と終わる秒を出す。
// 出す秒は、そのまま `at(文の ID, 秒)` に書けるよう、cue-reference.json の長さの音声での秒に換算する。
// 音声は作らない（VOICEPEAK を呼ばない）。
import { join } from "node:path";
import { readLessonEntries } from "../content-check/lesson-files.ts";
import { validateScript } from "../content-check/script.ts";
import {
  deepEqual,
  isRecord,
  readJsonFile,
  readSentences,
  readVideoLessons,
  videoPath,
  videoRel,
} from "../content-check/video-files.ts";
import { splitSay } from "./silence.ts";
import { phraseTime, readTimingRecord } from "./timing.ts";

export interface WhereOptions {
  contentDir: string;
  lesson: string;
  // `{文の ID}` か `{文の ID}:{言葉}`。
  queries: string[];
  log?: (line: string) => void;
  error?: (line: string) => void;
}

export interface WhereResult {
  exitCode: number;
  errors: string[];
}

// `{文の ID}:{言葉}` を、最初の `:` で分ける。
export function parseQuery(query: string): { id: string; phrase?: string } {
  const at = query.indexOf(":");
  if (at < 0) return { id: query };
  return { id: query.slice(0, at), phrase: query.slice(at + 1) };
}

// 秒を、`at` に書く形（小数第 2 位まで）にする。
export function formatSeconds(seconds: number): string {
  return (Math.round(seconds * 100) / 100).toFixed(2);
}

function readObject(
  path: string,
  rel: string,
  errors: string[],
): Record<string, unknown> {
  const result = readJsonFile(path);
  if (result.state === "missing") return {};
  if (result.state === "invalid") {
    errors.push(`${rel}: JSON として読めない（${result.message}）`);
    return {};
  }
  if (!isRecord(result.value)) {
    errors.push(`${rel}: オブジェクトでない`);
    return {};
  }
  return result.value;
}

export function findWhere(options: WhereOptions): WhereResult {
  const log = options.log ?? console.log;
  const error = options.error ?? console.error;
  const errors: string[] = [];
  const done = (): WhereResult => {
    for (const line of errors) error(`エラー: ${line}`);
    if (errors.length > 0) error(`エラー ${errors.length} 件`);
    return { exitCode: errors.length > 0 ? 1 : 0, errors };
  };

  const id = options.lesson;
  const entry = readVideoLessons(options.contentDir).find((e) => e.id === id);
  if (entry === undefined) {
    const known = readLessonEntries(options.contentDir).some(
      (e) => e.id === id,
    );
    errors.push(
      known
        ? `レッスン ${id} には動画がない（準備中か、章末復習）`
        : `レッスン ${id} が chapters.json にない`,
    );
    return done();
  }
  const scriptRel = videoRel(entry, "script.json");
  const script = readJsonFile(videoPath(entry, "script.json"));
  if (script.state !== "ok") {
    errors.push(
      script.state === "missing"
        ? `${scriptRel}: ない`
        : `${scriptRel}: JSON として読めない（${script.message}）`,
    );
    return done();
  }
  const scriptErrors = validateScript(script.value);
  if (scriptErrors.length > 0) {
    errors.push(...scriptErrors.map((m) => `${scriptRel}: ${m}`));
    return done();
  }
  const sentences = readSentences(script.value);
  const durations = readObject(
    videoPath(entry, "durations.json"),
    videoRel(entry, "durations.json"),
    errors,
  );
  const cueReference = readObject(
    videoPath(entry, "cue-reference.json"),
    videoRel(entry, "cue-reference.json"),
    errors,
  );
  const timing = readObject(
    videoPath(entry, "timing.json"),
    videoRel(entry, "timing.json"),
    errors,
  );
  const voiceFile = readJsonFile(join(options.contentDir, "voice.json"));
  const voice = voiceFile.state === "ok" ? voiceFile.value : undefined;
  if (errors.length > 0) return done();

  const make = `npm run content:voice -- --lesson ${id}`;
  for (const query of options.queries) {
    const { id: sentenceId, phrase } = parseQuery(query);
    const sentence = sentences.find((s) => s.id === sentenceId);
    if (sentence === undefined) {
      errors.push(`--where ${query}: 文 ${sentenceId} が ${scriptRel} にない`);
      continue;
    }
    const duration = durations[sentenceId];
    if (
      !isRecord(duration) ||
      typeof duration.seconds !== "number" ||
      duration.say !== sentence.say ||
      !deepEqual(duration.voice, voice)
    ) {
      errors.push(
        `--where ${query}: 文 ${sentenceId} の音声が、台本の say か voice.json と合っていない（音声が古いか、ない）。${make} で音声を作り直してから聞く`,
      );
      continue;
    }
    const record = readTimingRecord(timing[sentenceId]);
    if (
      record === undefined ||
      record.say !== sentence.say ||
      record.seconds !== duration.seconds ||
      !deepEqual(
        record.parts.map((p) => p.text),
        splitSay(sentence.say).parts.map((p) => p.text),
      )
    ) {
      errors.push(
        `--where ${query}: 文 ${sentenceId} の位置の記録が timing.json にないか、いまの音声と合っていない。${make} --all で音声を作り直してから聞く`,
      );
      continue;
    }

    const seconds = duration.seconds;
    const reference = cueReference[sentenceId];
    const hasReference =
      typeof reference === "number" && Number.isFinite(reference);
    const ratio = hasReference ? reference / seconds : 1;
    const scale = (t: number) => formatSeconds(t * ratio);
    const note = !hasReference
      ? `cue-reference.json に記録がないので、いまの音声（${seconds} 秒）での秒をそのまま出す`
      : ratio === 1
        ? `cue-reference.json の長さ（${reference} 秒）がいまの音声の長さと同じなので、いまの音声での秒をそのまま出す`
        : `cue-reference.json の長さ（${reference} 秒）の音声での秒に換算した（いまの音声 ${seconds} 秒での秒 × ${ratio.toFixed(4)}）`;

    if (phrase === undefined) {
      log(`[${id}] ${sentenceId}: 区間ごとの声の始まりと終わり（秒）。${note}`);
      record.parts.forEach((p, i) => {
        log(`  ${i + 1}. ${scale(p.start)}〜${scale(p.end)}  ${p.text}`);
      });
      continue;
    }
    const found = phraseTime(sentence.say, record.parts, phrase);
    if (!found.ok) {
      errors.push(`--where ${query}: ${found.message}`);
      continue;
    }
    log(
      `[${id}] ${sentenceId}「${phrase}」: 始まり ${scale(found.start)} 秒、終わり ${scale(found.end)} 秒（at("${sentenceId}", ${scale(found.start)})）。${note}`,
    );
  }
  return done();
}
