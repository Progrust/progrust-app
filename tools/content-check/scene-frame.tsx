// レッスンの動画のシーンを 1 つ、アプリの LessonVideo と同じ文脈（合図・レッスン・code_blocks）で描く部品。
// 教材チェックツールの描画の入口（render-entry.tsx）と、静止画を保存するツールの入口
// （tools/content-stills/scene-page.tsx）が使う。音声は鳴らさない。
//
// 描くシーンの部品は、バンドルのときに `progrust-render-check-lesson` を、そのレッスンの video/index.tsx に
// 向けて読み込む。章カラーは章の番号から決める。テーマは、アプリと同じく祖先の要素の data-theme で決まる。
// 無ければ既定（ライト）になる。
import { useMemo } from "react";
import { AbsoluteFill } from "remotion";
import scenes from "progrust-render-check-lesson";
import "../../design-system/progrust/tokens.css";
import "../../design-system/progrust-video/tokens.css";
import "../../design-system/progrust/components/bundle.css";
import "../../design-system/progrust-video/components/bundle.css";
import { chapterColor } from "../../src/chapterNumbers";
import type {
  Chapter,
  LessonDefinition,
  Script,
} from "../../src/commands/content";
import {
  CodeBlocksContext,
  CuesContext,
  LessonContext,
} from "../../src/video/hooks";
import { lessonInfo } from "../../src/video/lesson";
import {
  computeTimeline,
  createCues,
  type CueReference,
  type Durations,
} from "../../src/video/timeline";

export type SceneProps = {
  sceneId: string;
  script: Script;
  durations: Durations;
  cueReference: CueReference;
  lesson: LessonDefinition;
  chapters: Chapter[];
};

export const WIDTH = 1280;
export const HEIGHT = 720;

// シーンの長さ（フレーム数）を、台本と音声の長さから決める。
export function sceneDuration(props: SceneProps): number {
  const timeline = computeTimeline(
    props.script,
    props.durations,
    props.cueReference,
  );
  const scene = timeline.scenes.find((s) => s.id === props.sceneId);
  if (scene === undefined) {
    throw new Error(`シーン ${props.sceneId} がタイムラインにない`);
  }
  return scene.durationInFrames;
}

export function SceneFrame({
  sceneId,
  script,
  durations,
  cueReference,
  lesson,
  chapters,
}: SceneProps) {
  const timeline = useMemo(
    () => computeTimeline(script, durations, cueReference),
    [script, durations, cueReference],
  );
  const cues = useMemo(
    () => createCues(timeline, sceneId),
    [timeline, sceneId],
  );
  const info = useMemo(() => lessonInfo(chapters, lesson), [chapters, lesson]);
  const codeBlocks = useMemo(() => script.code_blocks ?? [], [script]);

  const Scene = scenes[sceneId];
  if (Scene === undefined) {
    throw new Error(`index.tsx に、シーン ${sceneId} の部品がない`);
  }
  return (
    <AbsoluteFill data-chapter={chapterColor(info.chapterNumber)}>
      <AbsoluteFill data-lesson={lesson.id}>
        <LessonContext.Provider value={info}>
          <CodeBlocksContext.Provider value={codeBlocks}>
            <CuesContext.Provider value={cues}>
              <Scene />
            </CuesContext.Provider>
          </CodeBlocksContext.Provider>
        </LessonContext.Provider>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
