// 静止画を保存するツールで、見た目の部品（documents/spec/content-format/video/scenes.md「見た目の部品」）を
// 撮るページ（page.tsx）。部品ごとにまとめる（stills.ts）。
//
// 部品を 1 つの状態で描く。部品は、まとめるときに `progrust-stills-part` を、そのレッスンの
// video/parts/{名前}.tsx に向ける（stills.ts）。
//
// シーンと同じ文脈（レッスン・code_blocks）と、章カラー（data-chapter）・
// レッスン専用の CSS の範囲（data-lesson）を与える。合図（useCues）は与えず、使うとエラーにする。
//
// 部品は、page.tsx より先に読み込む。テスト用の部品（Visible.tsx）が、page.tsx の使う done を差し替えるため。
import { AbsoluteFill } from "remotion";
import * as part from "progrust-stills-part";
import "../../design-system/progrust/tokens.css";
import "../../design-system/progrust-video/tokens.css";
import "../../design-system/progrust/components/bundle.css";
import "../../design-system/progrust-video/components/bundle.css";
import { chapterColor } from "../../src/chapterNumbers";
import type { Chapter, LessonDefinition } from "../../src/commands/content";
import {
  CodeBlocksContext,
  CuesContext,
  LessonContext,
  type CodeBlockData,
} from "../../src/video/hooks";
import { lessonInfo } from "../../src/video/lesson";
import type { Cues } from "../../src/video/timeline";
import { startPage } from "./page";

// stills.ts の PartInput と同じ形。
type PartInput = {
  // 描く状態の番号（1 から）。null のときは、描かずに状態の数だけを返す。
  state: number | null;
  theme: "light" | "dark";
  codeBlocks: CodeBlockData[];
  lesson: LessonDefinition;
  chapters: Chapter[];
};

// 見た目の部品で合図を使ったときのエラーの文言。stills.ts も、この文言で見分ける。
const CUES_IN_PART =
  "見た目の部品では合図（useCues）を使わない。状態は props の state で受け取る";

// useCues() が返す値。どのプロパティを読んでも（at・endOf の分割代入を含む）、エラーにする。
const NO_CUES = new Proxy({} as Cues, {
  get() {
    throw new Error(CUES_IN_PART);
  },
});

// 部品の default export と states を確かめる。違っていたら、描く前にエラーにする。
function readPart() {
  const Part = part.default;
  if (Part === undefined || Part === null) {
    throw new Error(
      "見た目の部品のファイルが、部品を default export していない",
    );
  }
  const states: unknown = part.states;
  if (typeof states !== "number" || !Number.isInteger(states) || states < 1) {
    throw new Error(
      "見た目の部品のファイルに、状態の数（`export const states = 3` のような 1 以上の整数）がない",
    );
  }
  return { Part, states };
}

startPage(({ state, theme, codeBlocks, lesson, chapters }: PartInput) => {
  const { Part, states } = readPart();
  if (state === null) return { still: null, value: states };
  const info = lessonInfo(chapters, lesson);
  const component = () => (
    <AbsoluteFill data-chapter={chapterColor(info.chapterNumber)}>
      <AbsoluteFill data-lesson={lesson.id}>
        <LessonContext.Provider value={info}>
          <CodeBlocksContext.Provider value={codeBlocks}>
            <CuesContext.Provider value={NO_CUES}>
              <Part state={state} />
            </CuesContext.Provider>
          </CodeBlocksContext.Provider>
        </LessonContext.Provider>
      </AbsoluteFill>
    </AbsoluteFill>
  );
  return {
    still: { component, theme, durationInFrames: 1, frame: 0 },
    value: states,
  };
});
