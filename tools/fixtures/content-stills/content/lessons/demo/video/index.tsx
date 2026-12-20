// テスト用のレッスン（tools/content-stills/stills.test.ts）。見た目の部品を使うシーンを持つ動画。
import { interpolate, useCurrentFrame } from "remotion";
import { LessonTitle, useCues } from "../../../../../../../src/video";
import CodeSteps from "./parts/CodeSteps";

function TitleScene() {
  return (
    <div className="video-stage" data-layout="title">
      <LessonTitle />
    </div>
  );
}

// 文 c1 で状態 1、c2 の開始で状態 2（マーカーを 0.25 秒で引く）、c2 の 0.6 秒後に状態 3。
// cue-reference.json により、c2 の正の秒には 2 を掛ける（2.0 秒 ÷ 1.0 秒）。
function CodeScene() {
  const frame = useCurrentFrame();
  const { at } = useCues();
  const state = frame >= at("c2", 0.6) ? 3 : frame >= at("c2") ? 2 : 1;
  const markProgress = interpolate(frame, [at("c2"), at("c2", 0.25)], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return <CodeSteps state={state} markProgress={markProgress} />;
}

export default {
  title: TitleScene,
  code: CodeScene,
};
