// まとめ。見出しと項目を、読み上げに合わせて 1 つずつ出す。最後のシーンなので、終わりで消さない（1.35 倍に寄せる）。
// 最後の文（z6。Rust がこの誤りをどう防ぐかの予告）は、言葉だけで伝え、項目にしない。
import { useCurrentFrame, useVideoConfig } from "remotion";
import {
  Camera,
  enter,
  sceneOpacity,
  useCues,
  useLesson,
} from "../../../../src/video";

const VIEW = { x: 8, y: 0, scale: 1.35 };

const ITEMS = [
  { id: "z2", text: "free した後も、ポインタにアドレスが残る" },
  { id: "z3", text: "解放した領域は、次の確保で使い回される" },
  { id: "z4", text: "解放後の使用は、メモリの検査で見つかる" },
  { id: "z5", text: "free の後に NULL を入れても、ほかのポインタは残る" },
];

export function SummaryScene() {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const { at } = useCues();
  const { lessonNumber, lessonTitle } = useLesson();
  const heading = enter(frame, at("z1", 0.83), { rise: 14 }); // 「このレッスンで分かったことを」
  return (
    <Camera {...VIEW}>
      <div
        className="video-stage"
        data-layout="summary"
        data-lesson-label={`${lessonNumber} ${lessonTitle}`}
        style={{
          opacity: sceneOpacity(frame, durationInFrames, { last: true }),
        }}
      >
        <h1
          style={{
            opacity: heading.opacity,
            transform: `translateY(${heading.translateY}px)`,
          }}
        >
          このレッスンのまとめ
        </h1>
        <ul style={{ maxWidth: 820 }}>
          {ITEMS.map((item) => {
            const shown = enter(frame, at(item.id, 0.1), { duration: 18 });
            return (
              <li
                key={item.id}
                style={{
                  opacity: shown.opacity,
                  transform: `translateY(${shown.translateY}px)`,
                }}
              >
                {item.text}
              </li>
            );
          })}
        </ul>
      </div>
    </Camera>
  );
}
