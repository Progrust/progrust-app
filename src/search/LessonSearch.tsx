// ヘッダーのレッスン検索窓（documents/spec/screens/lesson-search.md）。
// 入力が止まってから 200ms 後に search_lessons を呼び、結果をドロップダウンに出す。
import { Search } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { listChapters, searchLessons } from "../commands/content";
import type { Chapter, LessonSearchResult } from "../commands/content";
import { useLessonModal } from "./lessonModalContext";
import { SearchResults } from "./SearchResults";

// 入力が止まってから検索するまでの時間（ミリ秒）。
export const SEARCH_DELAY_MS = 200;

export function LessonSearch() {
  const { openLessonModal } = useLessonModal();
  const listId = useId();
  const root = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  // 最後に返ってきた、いまの入力の結果。入力が変わると null に戻す。
  const [results, setResults] = useState<LessonSearchResult[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState(0);
  const [chapters, setChapters] = useState<Chapter[] | null>(null);
  const chaptersRequested = useRef(false);

  // 入力が止まってから検索する。入力が変わったら、返ってくる前の検索の結果は捨てる。
  useEffect(() => {
    if (query.trim() === "") {
      return;
    }
    let stale = false;
    const timer = setTimeout(() => {
      searchLessons(query).then(
        (found) => {
          if (!stale) {
            setResults(found.results);
            setFailed(false);
            setSelected(0);
          }
        },
        () => {
          if (!stale) {
            setResults(null);
            setFailed(true);
          }
        },
      );
    }, SEARCH_DELAY_MS);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [query]);

  // レッスンの番号（4-4）を出すために、章とレッスンの並びを、最初の結果が出るときに 1 度だけ読む。
  const hasResults = results !== null && results.length > 0;
  useEffect(() => {
    if (!hasResults || chaptersRequested.current) {
      return;
    }
    chaptersRequested.current = true;
    listChapters().then(
      (loaded) => {
        setChapters(loaded.chapters);
      },
      () => {
        // 読めないときは、章の番号だけを出す。
      },
    );
  }, [hasResults]);

  // ドロップダウンの外側のクリックで閉じる。
  useEffect(() => {
    if (!open) {
      return;
    }
    const onPointerDown = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [open]);

  // キーで選んだ行が見えるように、ドロップダウンをスクロールする。
  useEffect(() => {
    document
      .getElementById(`${listId}-${selected}`)
      ?.scrollIntoView?.({ block: "nearest" });
  }, [listId, selected, results]);

  const shown = open && query.trim() !== "" && (results !== null || failed);
  const list = results ?? [];

  const choose = (result: LessonSearchResult) => {
    setOpen(false);
    openLessonModal(result.lesson_id);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.nativeEvent.isComposing) {
      return;
    }
    if (event.key === "Escape") {
      // 検索窓の種類（search）の Esc による入力の消去を止める。入力は消さない。
      event.preventDefault();
      setOpen(false);
      return;
    }
    if (!shown || list.length === 0) {
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelected((selected + 1) % list.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelected((selected - 1 + list.length) % list.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const result = list[selected];
      if (result !== undefined) {
        choose(result);
      }
    }
  };

  return (
    <div className="app-search" ref={root}>
      <label
        className={`pg-search${query.length > 0 ? " pg-search--active" : ""}`}
      >
        <Search
          className="pg-icon"
          aria-hidden="true"
          size={15}
          strokeWidth={2.2}
        />
        <span className="pg-sr">レッスン検索</span>
        <input
          type="search"
          placeholder="レッスン検索"
          aria-label="レッスン検索"
          role="combobox"
          aria-expanded={shown}
          aria-controls={shown && list.length > 0 ? listId : undefined}
          aria-activedescendant={
            shown && list.length > 0 ? `${listId}-${selected}` : undefined
          }
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            // 前の入力の結果は出さない。
            setResults(null);
            setFailed(false);
            setOpen(event.target.value.trim() !== "");
          }}
          onClick={() => {
            if (query.trim() !== "") {
              setOpen(true);
            }
          }}
          onKeyDown={onKeyDown}
        />
        {query.length > 0 && (
          <span className="pg-kbd">
            <kbd>Esc</kbd>
          </span>
        )}
      </label>
      {shown &&
        (failed ? (
          <div className="pg-pop pg-results app-search-pop">
            <div className="pg-results-foot">検索できませんでした</div>
          </div>
        ) : (
          <SearchResults
            id={listId}
            results={list}
            chapters={chapters}
            selected={selected}
            onSelect={choose}
            onHover={setSelected}
          />
        ))}
    </div>
  );
}
