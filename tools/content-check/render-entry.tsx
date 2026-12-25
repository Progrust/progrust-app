// 教材チェックツールの描画（検査「描画」「表紙」。documents/spec/content-guidelines/check-tool.md）で、
// Remotion のバンドラーに渡す入口。レッスンごとにバンドルする（render.ts）。
//
// シーンを 1 つずつ描く Composition「Scene」を置く。描くシーンと、台本・音声の長さ・レッスン定義・章の並びは、
// inputProps（SceneProps）で受け取る。シーンの部品は、バンドルのときに
// `progrust-render-check-lesson` を、そのレッスンの video/index.tsx に向ける（render.ts）。
// シーンの描き方は scene-frame.tsx。
import { useCallback, useLayoutEffect, useRef } from "react";
import {
  Composition,
  registerRoot,
  useCurrentFrame,
  type CalculateMetadataFunction,
} from "remotion";
import { LessonTitleCountContext } from "../../src/video/hooks";
import { FPS } from "../../src/video/timeline";
import {
  HEIGHT,
  SceneFrame,
  sceneDuration,
  WIDTH,
  type SceneProps,
} from "./scene-frame";

// 表示している LessonTitle の数を、描いたフレームとともにブラウザの console に出す印。render.ts が読む。
const TITLE_COUNT_PREFIX = "progrust-render-check:lesson-title";

function CountedScene(props: SceneProps) {
  const frame = useCurrentFrame();
  // LessonTitle が知らせる数を足し合わせる。子の useLayoutEffect は親より先に走るので、
  // 下の useLayoutEffect は、そのフレームで表示している数を出す。
  const titles = useRef(0);
  const countTitle = useCallback((delta: 1 | -1) => {
    titles.current += delta;
  }, []);
  useLayoutEffect(() => {
    console.log(`${TITLE_COUNT_PREFIX} frame=${frame} count=${titles.current}`);
  });
  return (
    <LessonTitleCountContext.Provider value={countTitle}>
      <SceneFrame {...props} />
    </LessonTitleCountContext.Provider>
  );
}

const calculateMetadata: CalculateMetadataFunction<SceneProps> = ({
  props,
}) => ({ durationInFrames: sceneDuration(props) });

// 描くときは、いつも inputProps で渡す。既定の値は、型のためだけに置く。
const NO_PROPS: SceneProps = {
  sceneId: "",
  script: { scenes: [], sentences: [] },
  durations: {},
  cueReference: {},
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
      id="Scene"
      component={CountedScene}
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
