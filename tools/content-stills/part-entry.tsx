// 教材の動画の静止画を保存するツール（documents/spec/content-guidelines/stills-tool.md）で、見た目の部品
// （documents/spec/content-format/video/scenes.md「見た目の部品」）を撮るときに、Remotion のバンドラーに渡す入口。
// 部品ごとにバンドルする（stills.ts）。
//
// 部品を 1 つの状態で描く Composition「Part」を置く。状態の番号・テーマ・台本の code_blocks・レッスン定義・
// 章の並びは、inputProps（PartProps）で受け取る。部品は、バンドルのときに `progrust-stills-part` を、
// そのレッスンの video/parts/{名前}.tsx に向ける（stills.ts）。
//
// シーンと同じ文脈（レッスン・code_blocks）と、テーマ（data-theme）・章カラー（data-chapter）・
// レッスン専用の CSS の範囲（data-lesson）を与える。合図（useCues）は与えず、使うとエラーにする。
import { useMemo } from "react";
import {
  AbsoluteFill,
  Composition,
  registerRoot,
  type CalculateMetadataFunction,
} from "remotion";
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
import { FPS, type Cues } from "../../src/video/timeline";

// stills.ts の PartProps と同じ形。
type PartProps = {
  // 描く状態の番号（1 から）。
  state: number;
  // 部品の状態の数。描くときは 0 を渡し、calculateMetadata が部品の states で埋める（stills.ts が読む）。
  states: number;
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

const WIDTH = 1280;
const HEIGHT = 720;

// 部品の default export と states を確かめる。違っていたら、描く前にエラーにする。
function partStates(): number {
  if (part.default === undefined || part.default === null) {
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
  return states;
}

function PartFrame(props: PartProps) {
  const { state, theme, codeBlocks, lesson, chapters } = props;
  const info = useMemo(() => lessonInfo(chapters, lesson), [chapters, lesson]);
  const Part = part.default;
  if (Part === undefined) {
    throw new Error(
      "見た目の部品のファイルが、部品を default export していない",
    );
  }
  return (
    <AbsoluteFill data-theme={theme}>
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
    </AbsoluteFill>
  );
}

// 部品の状態の数を、props に入れて返す（selectComposition の結果から読む）。
const calculateMetadata: CalculateMetadataFunction<PartProps> = ({ props }) => {
  const states = partStates();
  if (!Number.isInteger(props.state) || props.state < 1) {
    throw new Error(`状態の番号 ${props.state} が 1 以上の整数でない`);
  }
  return { props: { ...props, states } };
};

// 描くときは、いつも inputProps で渡す。既定の値は、型のためだけに置く。
const NO_PROPS: PartProps = {
  state: 1,
  states: 0,
  theme: "light",
  codeBlocks: [],
  lesson: {
    id: "",
    chapter: "",
    kind: "lesson",
    title: "",
    primary_elements: [],
    secondary_elements: [],
  },
  chapters: [],
};

function Root() {
  return (
    <Composition
      id="Part"
      component={PartFrame}
      width={WIDTH}
      height={HEIGHT}
      fps={FPS}
      durationInFrames={1}
      defaultProps={NO_PROPS}
      calculateMetadata={calculateMetadata}
    />
  );
}

registerRoot(Root);
