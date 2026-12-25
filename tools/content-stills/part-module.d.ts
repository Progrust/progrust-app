// 見た目の部品を撮るページ（part-page.tsx）が読み込む、レッスンの見た目の部品（video/parts/{名前}.tsx）。
// バンドルのときに、stills.ts がレッスンのファイルに向ける。default export と states が無いことも
// ページで確かめるので、どちらも省けるものとして扱う。
declare module "progrust-stills-part" {
  const Part: import("react").ComponentType<{ state: number }> | undefined;
  export default Part;
  export const states: unknown;
}
