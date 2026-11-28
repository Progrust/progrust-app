// メモリの検査なしで実行した結果。前のシーンと同じコードと、実行の出力を上下に並べ、右に callout を置く（1.2 倍に寄せる）。
// 出力は、ある環境（macOS）で 1 回実行したときの実際の出力である。
import type { CSSProperties } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  clamp01,
  CodeBlock,
  easeOut,
  enter,
  exit,
  FRAMES,
  progress,
  sceneOpacity,
  useCues,
  useLesson,
} from "../../../../src/video";

// 見出しが無く、内容の上下に同じくらいの空きが残るように、y を上へずらす。
const VIEW = { x: 32, y: 29, scale: 1.2 };
const CODE_WIDTH = 544;
const SIDE_LEFT = 72 + CODE_WIDTH + 32;
const SIDE_WIDTH = 987 - CODE_WIDTH - 32;

// on で引き始め、off で消す（off を省くと消さない）マーカーの進み具合。
function drawAt(frame: number, on: number, off?: number): number {
  const drawn = progress(frame, on, FRAMES.draw, easeOut);
  const erased =
    off === undefined ? 0 : progress(frame, off, FRAMES.exit + 2, easeOut);
  return clamp01(drawn - erased);
}

function rise(opacity: number, translateY: number): CSSProperties {
  return { opacity, transform: `translateY(${translateY}px)` };
}

export function RunScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const { lessonNumber, lessonTitle } = useLesson();

  // 合図（文の開始からの秒）。
  const codeIn = at("r1", 0.05); // 「前のコードを」
  const outputIn = at("r1", 3.66); // 「コードの下に出しました」
  const not80 = at("r2", 2.25); // 「八十ではなく」
  const is7 = at("r2", 3.48); // 「カウントに入れた、ななです」
  const reusedNote = at("r2", 6.16); // 「解放した領域が、次の確保で、使い回されたためです」
  const oneRun = at("r3", 0.05); // 「ただし、この結果は」

  const code = enter(frame, codeIn);
  const output = enter(frame, outputIn);
  const calloutA = enter(frame, reusedNote);
  const calloutAOut = exit(frame, oneRun);
  const calloutB = enter(frame, oneRun + FRAMES.exit);
  const calloutBox: CSSProperties = {
    position: "absolute",
    left: SIDE_LEFT,
    top: 149,
    maxWidth: SIDE_WIDTH,
  };

  return (
    <Camera {...VIEW}>
      <div
        className="video-stage"
        data-lesson-label={`${lessonNumber} ${lessonTitle}`}
        style={{ opacity: sceneOpacity(frame, durationInFrames) }}
      >
        <div
          style={{
            position: "absolute",
            left: 72,
            top: 149,
            width: CODE_WIDTH,
            ...rise(code.opacity, code.translateY),
          }}
        >
          <CodeBlock
            block="main"
            marks={[
              { line: 6, text: "80", progress: drawAt(frame, not80) },
              { line: 9, text: "7", progress: drawAt(frame, is7) },
            ]}
            errors={[{ line: 10, text: "*score" }]}
          />
        </div>
        <div
          style={{
            position: "absolute",
            left: 72,
            top: 462,
            width: CODE_WIDTH,
            ...rise(output.opacity, output.translateY),
          }}
        >
          <CodeBlock block="run-output" />
        </div>
        <div
          className="callout ng"
          style={{
            ...calloutBox,
            ...rise(
              Math.min(calloutA.opacity, calloutAOut.opacity),
              calloutA.translateY,
            ),
          }}
        >
          解放した領域が、次の確保で使い回されました。
        </div>
        <div
          className="callout warn"
          style={{
            ...calloutBox,
            ...rise(calloutB.opacity, calloutB.translateY),
          }}
        >
          この結果は、ある環境で 1
          回実行したときのものです。実行のたびに変わりえます。
        </div>
      </div>
    </Camera>
  );
}
