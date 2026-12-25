// テスト用の見た目の部品（tools/content-stills/stills.test.ts）。表示が終わったとページが知らせるとき
// （tools/content-stills/page.tsx の done）に、この部品が見えていなければ、描画の失敗にする。
// Thumbnail は、中身を透明で描いてから、別の処理で見えるようにする。はじめの描画に時間をかけると、
// React は、その処理を後に回す。書体を先に読み込んでおき、その待ちの間に見えるようになるのを防ぐ。
import { AbsoluteFill } from "remotion";

export const states = 1;

await document.fonts.load("16px Murecho");
await document.fonts.ready;

// 状態の数だけを尋ねられたときは、描かない。
let rendered = false;

const still = window.progrustStill;
const { done } = still;
still.done = (failure, value) => {
  const notVisible =
    rendered && !isVisible(document.getElementById("visible-test"))
      ? "中身が見える前に、表示が終わったと知らせた"
      : null;
  done(failure ?? notVisible, value);
};

function isVisible(element: Element | null) {
  if (element === null) return false;
  for (let e: Element | null = element; e !== null; e = e.parentElement) {
    if (getComputedStyle(e).opacity !== "1") return false;
  }
  return true;
}

export default function Visible() {
  rendered = true;
  const end = performance.now() + 20;
  while (performance.now() < end);
  return <AbsoluteFill id="visible-test" />;
}
