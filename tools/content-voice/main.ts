// `npm run content:voice` の入口。使い方は USAGE。
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createTools } from "./external.ts";
import { generateVoices, type VoiceOptions } from "./voice.ts";
import { findWhere, type WhereOptions } from "./where.ts";

const root = fileURLToPath(new URL("../..", import.meta.url));

export const USAGE = `音声を作るツール（documents/spec/content-format/video/voice.md）

使い方: npm run content:voice -- [指定]

台本（video/script.json）の文の音声を VOICEPEAK で 1 文ずつ作り、video/voice/{文の ID}.m4a と
video/durations.json・video/cue-reference.json・video/timing.json を書く。作り直すのは、
durations.json の say・voice が台本の say・content/voice.json と違う文と、音声ファイルがない文だけ。
台本にない文の音声と記録は消す。

指定:
  --lesson <レッスンの ID>  対象のレッスン。何度も書ける。書かなければ、動画のあるすべてのレッスン
  --all                     対象のレッスンのすべての文の音声を作り直す
  --cue <文の ID>           合図を合わせ直した文の cue-reference.json の値を、いまの音声の長さに
                            書き換える。何度も書ける。--lesson を 1 つだけ書いたときに使える
  --where <文の ID>[:<言葉>]
                            音声を作らずに、言葉の位置を出す。文の ID だけなら、文の途中の句読点で
                            区切った区間ごとの声の始まりと終わりの秒を、「文の ID:言葉」なら、say の
                            中のその言葉が始まる秒と終わる秒を出す。秒は、cue-reference.json の長さの
                            音声での秒に換算した値で、そのまま at(文の ID, 秒) に書ける。何度も書ける。
                            --lesson を 1 つだけ書いたときに使える。--all・--cue とは一緒に使えない
  --content <ディレクトリ>  教材のディレクトリ（書かなければ、リポジトリの content/）
  -h, --help                この使い方を表示する

例:
  npm run content:voice -- --lesson ch01-01
  npm run content:voice -- --lesson ch01-01 --all
  npm run content:voice -- --lesson ch01-01 --cue m5 --cue m6
  npm run content:voice -- --lesson ch01-01 --where m3 --where m3:ヒープに置かれ

作者の環境の VOICEPEAK（/Applications/voicepeak.app）と ffmpeg・ffprobe を使う。`;

export type ParsedArgs =
  | { kind: "help" }
  | { kind: "error"; message: string }
  | { kind: "run"; options: Omit<VoiceOptions, "log" | "error"> }
  | { kind: "where"; options: Omit<WhereOptions, "log" | "error"> };

export function parseVoiceArgs(args: string[]): ParsedArgs {
  let values;
  try {
    ({ values } = parseArgs({
      args,
      options: {
        lesson: { type: "string", multiple: true },
        all: { type: "boolean" },
        cue: { type: "string", multiple: true },
        where: { type: "string", multiple: true },
        content: { type: "string" },
        help: { type: "boolean", short: "h" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (e) {
    return { kind: "error", message: (e as Error).message };
  }
  if (values.help) return { kind: "help" };
  const contentDir = values.content ?? `${root}content`;
  if (values.where !== undefined) {
    if (values.lesson?.length !== 1) {
      return {
        kind: "error",
        message: "--where は、--lesson を 1 つだけ書いたときに使える",
      };
    }
    if (values.all || values.cue !== undefined) {
      return {
        kind: "error",
        message: "--where は、--all・--cue と一緒に使えない",
      };
    }
    return {
      kind: "where",
      options: {
        contentDir,
        lesson: values.lesson[0],
        queries: values.where,
      },
    };
  }
  return {
    kind: "run",
    options: {
      contentDir,
      lessons: values.lesson ?? [],
      all: values.all ?? false,
      cues: values.cue ?? [],
    },
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const parsed = parseVoiceArgs(process.argv.slice(2));
  if (parsed.kind === "help") {
    console.log(USAGE);
  } else if (parsed.kind === "error") {
    console.error(`エラー: ${parsed.message}\n\n${USAGE}`);
    process.exitCode = 1;
  } else if (parsed.kind === "where") {
    process.exitCode = findWhere(parsed.options).exitCode;
  } else {
    process.exitCode = generateVoices(parsed.options, createTools()).exitCode;
  }
}
