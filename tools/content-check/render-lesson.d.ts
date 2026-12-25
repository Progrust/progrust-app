// シーンを描く部品（scene-frame.tsx）が読み込む、レッスンの動画の入口（video/index.tsx）。
// バンドルのときに、render.ts と tools/content-stills/stills.ts がレッスンのファイルに向ける。
declare module "progrust-render-check-lesson" {
  const scenes: { [sceneId: string]: import("react").ComponentType };
  export default scenes;
}
