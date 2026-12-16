// レッスン検索の結果のドロップダウン（design-system/progrust/components/SearchResults/README.md）。
// 一致した部分は、バックエンドが返す範囲（UTF-16 の添字）のまま `<mark>` で囲む。
import type { MouseEvent, ReactNode } from "react";
import { chapterBadge, chapterColor, lessonNumber } from "../chapterNumbers";
import type {
  Chapter,
  LessonSearchResult,
  SearchHighlight,
} from "../commands/content";

// 文字列を、範囲の部分を `<mark>` で囲んで出す。
export function Highlighted({
  text,
  highlights,
}: {
  text: string;
  highlights: SearchHighlight[];
}) {
  const parts: ReactNode[] = [];
  let position = 0;
  for (const { start, end } of highlights) {
    if (start < position || end <= start || end > text.length) {
      continue;
    }
    if (start > position) {
      parts.push(text.slice(position, start));
    }
    parts.push(<mark key={start}>{text.slice(start, end)}</mark>);
    position = end;
  }
  if (position < text.length) {
    parts.push(text.slice(position));
  }
  return <>{parts}</>;
}

// 結果のレッスンの番号の表示（「4-4」「C3-3」）。章の中の位置が分からないときは、章の番号だけにする。
export function resultNumber(
  result: LessonSearchResult,
  chapters: Chapter[] | null,
): string {
  const chapter = chapters?.find((item) => item.id === result.chapter_id);
  const index = chapter?.lessons.findIndex(
    (item) => item.id === result.lesson_id,
  );
  if (index === undefined || index < 0) {
    return chapterBadge(result.language, result.chapter_number);
  }
  return lessonNumber(result.language, result.chapter_number, index);
}

export function SearchResults({
  id,
  results,
  chapters,
  selected,
  onSelect,
  onHover,
}: {
  id: string;
  results: LessonSearchResult[];
  chapters: Chapter[] | null;
  selected: number;
  onSelect: (result: LessonSearchResult) => void;
  onHover: (index: number) => void;
}) {
  return (
    <div className="pg-pop pg-results app-search-pop">
      {results.length > 0 && (
        <div role="listbox" id={id} aria-label="レッスン検索の結果">
          {results.map((result, index) => (
            <div
              key={result.lesson_id}
              id={`${id}-${index}`}
              className="pg-result"
              role="option"
              aria-selected={index === selected}
              onMouseDown={(event: MouseEvent) => {
                // 検索窓からフォーカスを外さない（モーダルを閉じたとき、検索窓に戻すため）。
                event.preventDefault();
              }}
              onMouseMove={() => {
                if (index !== selected) {
                  onHover(index);
                }
              }}
              onClick={() => {
                onSelect(result);
              }}
            >
              <span className="pg-result-meta">
                <span
                  className="pg-badge pg-badge--sm"
                  data-chapter={chapterColor(result.chapter_number)}
                >
                  {chapterBadge(result.language, result.chapter_number)}
                </span>
                <b>{result.chapter_title}</b>
              </span>
              <span className="pg-result-h">
                {resultNumber(result, chapters)}{" "}
                <Highlighted
                  text={result.title}
                  highlights={result.title_highlights}
                />
              </span>
              {result.matched_tags.length > 0 && (
                <span className="pg-result-tags">
                  検索ワード
                  {result.matched_tags.map((tag) => (
                    <span key={tag.tag} className="pg-tag">
                      <Highlighted text={tag.tag} highlights={tag.highlights} />
                    </span>
                  ))}
                </span>
              )}
            </div>
          ))}
        </div>
      )}
      <div className="pg-results-foot">
        {results.length === 0
          ? "一致するレッスンはありません"
          : `${results.length} 件 ・ ↑↓ で選び、Enter で開く`}
      </div>
    </div>
  );
}
