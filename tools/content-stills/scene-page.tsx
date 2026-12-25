// 静止画を保存するツールで、レッスンのシーンを撮るページ（page.tsx）。レッスンごとにまとめる（stills.ts）。
// シーンの描き方は、教材チェックツールの描画と同じ部品（tools/content-check/scene-frame.tsx）を使う。
import {
  SceneFrame,
  sceneDuration,
  type SceneProps,
} from "../content-check/scene-frame";
import { startPage } from "./page";

// stills.ts の SceneInput と同じ形。
type SceneInput = SceneProps & { theme: "light" | "dark"; frame: number };

startPage(({ frame, theme, ...props }: SceneInput) => ({
  still: {
    component: () => <SceneFrame {...props} />,
    theme,
    durationInFrames: sceneDuration(props),
    frame,
  },
}));
