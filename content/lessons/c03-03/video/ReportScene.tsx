// メモリの検査の報告。コードと、AddressSanitizer の実際の報告（説明に使う行だけ）を上下に並べる（1.16 倍に寄せる）。
// 報告の行を読むあいだ、読んでいる行と、その行が指すコードの行だけを残して、ほかを淡くする。
// コードのラベル（main.c）の分の高さを含めて、1.16 倍で映す範囲に収める。
import type { CSSProperties } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  clamp01,
  CodeBlock,
  easeOut,
  enter,
  FRAMES,
  progress,
  sceneOpacity,
  useCues,
  useLesson,
} from "../../../../src/video";

// 見出しが無いので、内容の上に 40 の余白を残して寄せる。
const VIEW = { x: 14, y: 109, scale: 1.16 };
const CODE_WIDTH = 544;
const WIDTH = 987;
const CODE_LINES = [5, 6, 7, 8, 9, 10];
// 読み上げに触れない行。この場面では差し込まず、高さ 0 で隠す（ラベル付きのコードの行数を 1 行減らすため）。
const HIDDEN_CODE_LINE = 11;
const REPORT_LINES = [1, 2, 3, 4, 5, 6, 7];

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

// 淡くする度合いを、合図ごとに切り替える。steps は [合図, 残す行] の並び（合図の順）。
// 合図より前は、どの行も淡くしない。
function dimFor(
  frame: number,
  all: number[],
  steps: [number, number[]][],
): Record<number, { dim: number }> {
  const result: Record<number, { dim: number }> = {};
  for (const line of all) {
    let dim = 0;
    for (const [cue, keep] of steps) {
      const p = progress(frame, cue, FRAMES.dim, easeOut);
      const target = keep.includes(line) ? 0 : 1;
      dim = dim + (target - dim) * p;
    }
    result[line] = { dim };
  }
  return result;
}

export function ReportScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const { lessonNumber, lessonTitle } = useLesson();

  // 合図（文の開始からの秒）。
  const codeIn = at("a1", 0.05); // 「同じコードを」
  const reportIn = at("a1", 3.45); // 「コードの下の報告が出ます」
  const firstLines = at("a2", 0.05); // 「一行目の、ヒープユーズアフターフリーは」
  const thirdLine = at("a3", 0.05); // 「三行目は」
  const line10 = at("a3", 1.82); // 「メインドットシーの十行目で」
  const following = at("a3", 5.94); // 「続く行は」
  const line7 = at("a3", 7.95); // 「七行目で解放し」
  const line5 = at("a3", 9.49); // 「五行目で確保した」

  const code = enter(frame, codeIn);
  const report = enter(frame, reportIn);
  const codeDim = dimFor(frame, CODE_LINES, [
    [firstLines, [10]],
    [thirdLine, [10]],
    [following, [5, 7]],
  ]);
  const reportDim = dimFor(frame, REPORT_LINES, [
    [firstLines, [1, 2]],
    [thirdLine, [3]],
    [following, [4, 5, 6, 7]],
  ]);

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
              {
                line: 10,
                text: "*score",
                progress: drawAt(frame, line10, following),
              },
              { line: 7, text: "free", progress: drawAt(frame, line7) },
              { line: 5, text: "malloc", progress: drawAt(frame, line5) },
            ]}
            errors={[{ line: 10, text: "*score" }]}
            lines={{ ...codeDim, [HIDDEN_CODE_LINE]: { open: 0 } }}
          />
        </div>
        <div
          className="fade-right"
          style={{
            position: "absolute",
            left: 72,
            // コード（ラベル付き 6 行。高さ約 263）の下に、目安どおり 24 を空ける。
            top: 436,
            width: WIDTH,
            ...rise(report.opacity, report.translateY),
          }}
        >
          <CodeBlock block="report" lines={reportDim} />
        </div>
      </div>
    </Camera>
  );
}
