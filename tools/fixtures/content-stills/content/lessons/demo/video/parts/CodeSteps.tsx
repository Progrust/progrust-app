// テスト用のレッスン（tools/content-stills/stills.test.ts）の見た目の部品。
// 状態 1: コードだけ。状態 2: s にマーカーを引く。状態 3: 説明の callout を足す。
import { CodeBlock, useLesson } from "../../../../../../../../src/video";

export const states = 3;

export default function CodeSteps({
  state,
  markProgress = 1,
}: {
  state: number;
  // 動きのために、シーンの側から渡す（このツールは渡さない）。
  markProgress?: number;
}) {
  const { lessonTitle } = useLesson();
  return (
    <div className="video-stage" data-layout="code">
      <p>{lessonTitle}</p>
      <CodeBlock
        block="main"
        marks={
          state >= 2 ? [{ line: 2, text: "s", progress: markProgress }] : []
        }
      />
      {state >= 3 && <div className="callout">s は String の値を持つ変数</div>}
    </div>
  );
}
