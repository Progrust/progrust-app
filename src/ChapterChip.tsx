// 画面上部の文脈に置く、章の番号と名前のチップ（design-system/progrust/components/ChapterBadge/README.md）。
// 文字は、Rust の章は「第4章 所有権」、C の章は「C 第1章 C の基本」の形にする。
// 章の色は、置いた範囲の data-chapter で決まる。
import { chapterLabel } from "./chapterNumbers";
import type { Language } from "./commands/content";

export type ChipChapter = {
  language: Language;
  number: number;
  title: string;
};

export function ChapterChip({ chapter }: { chapter: ChipChapter }) {
  return (
    <span className="pg-chip">
      {chapterLabel(chapter.language, chapter.number)} {chapter.title}
    </span>
  );
}
