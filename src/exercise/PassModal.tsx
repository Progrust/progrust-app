// 正解のモーダル（documents/spec/screens/exercise-screen.md「正解したとき」、ADR 0046、
// design-system/progrust/components/PassModal、design-system/ui-design/Exercise.dc.html）。
// 左に解説と「問題文」「提出したコード」のタブ、右に解説への質疑応答（チャットパネル。会話は演習画面が持つ）、
// 下に「閉じてコードを見る」「レッスン一覧へ」「次のレッスンへ」を置く。Esc と × で閉じる。
// 章カラーが効くように、演習画面（data-chapter の付いた main）の中に置く。
import { ArrowRight, Check, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { ChapterChip } from "../ChapterChip";
import type { ChipChapter } from "../ChapterChip";
import type { Language } from "../commands/content";
import type { DraftFiles } from "../commands/progress";
import { CHAT_PANEL_WIDTH, useChatPanelWidth } from "../chat/chatMemory";
import { ChatPanel } from "../chat/ChatPanel";
import { Splitter } from "../Splitter";
import type { UseChat } from "../chat/useChat";
import type { ClaudeStatus } from "../commands/environment";
import { Markdown } from "../markdown/Markdown";
import { ReadonlyCodeFiles } from "./ReadonlyCodeFiles";

// チャットパネルを広げても残す、解説の側の幅（px）と、境界の取っ手の幅（exerciseScreen.css の max-width と同じ）。
const PASS_MAIN_MIN_WIDTH = 420;
const SPLIT_V_SIZE = 14;

export type PassTab = "explanation" | "problem" | "code";

const TABS: { id: PassTab; label: string }[] = [
  { id: "explanation", label: "解説" },
  { id: "problem", label: "問題文" },
  { id: "code", label: "提出したコード" },
];

export type PassModalProps = {
  // 一覧へ戻るボタンの名前。レッスンは「レッスン一覧へ」、生成問題は「生成問題一覧へ」。
  listLabel: string;
  // 通ったテストケースの数。
  total: number;
  // 「4-4 所有権のムーブ」のようなレッスンの番号と名前。
  lessonLabel: string;
  // 章のチップ。章の並びを読めなかったときは null。
  chapter: ChipChapter | null;
  explanationMd: string;
  problemMd: string;
  // 提出したコード。
  files: DraftFiles;
  // 演習の言語。提出したコードの色分けに使う。
  language: Language;
  // 提出したコードを見せるエディタの文字サイズ。
  fontSize: number;
  // 「次のレッスンへ」に添える、次のレッスンの番号と名前。次のレッスンが無いときは null で、ボタンを出さない。
  nextLabel: string | null;
  // 解説についての質疑応答の会話。モーダルを閉じても残すため、演習画面が持つ。
  chat: UseChat;
  // `claude` の検出の状態。読み込むまでは null。
  claude: ClaudeStatus | null;
  // 画面を移っている途中か。途中は、移るボタンを押せない。
  leaving: boolean;
  onClose: () => void;
  onLessons: () => void;
  onNext: () => void;
};

export function PassModal({
  listLabel,
  total,
  lessonLabel,
  chapter,
  explanationMd,
  problemMd,
  files,
  language,
  fontSize,
  nextLabel,
  chat,
  claude,
  leaving,
  onClose,
  onLessons,
  onNext,
}: PassModalProps) {
  const [tab, setTab] = useState<PassTab>("explanation");
  const [chatWidth, setChatWidth] = useChatPanelWidth("explanation");
  const bodyRef = useRef<HTMLDivElement>(null);
  const firstTabRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    firstTabRef.current?.focus();
  }, []);

  const handleKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
    }
  };

  return (
    <div className="pg-scrim exercise-overlay" onKeyDown={handleKeyDown}>
      <div
        className="pg-pass"
        role="dialog"
        aria-modal="true"
        aria-labelledby="pass-title"
      >
        <div className="pg-pass-head">
          <span className="pg-pass-mark">
            <Check
              className="pg-icon"
              aria-hidden="true"
              size={26}
              strokeWidth={3}
            />
          </span>
          <div className="exercise-pass-head-text">
            <h2 className="pg-pass-title" id="pass-title">
              正解
            </h2>
            <p className="pg-pass-sub">
              {total} 件のテストがすべて通りました。{lessonLabel}{" "}
              を完了しました。
            </p>
          </div>
          {chapter !== null && <ChapterChip chapter={chapter} />}
          <button
            type="button"
            className="pg-icon-btn pg-icon-btn--md"
            aria-label="閉じてコードを見る"
            onClick={onClose}
          >
            <X
              className="pg-icon"
              aria-hidden="true"
              size={16}
              strokeWidth={2.2}
            />
          </button>
        </div>
        <div
          className="pg-pass-body"
          ref={bodyRef}
          style={{ "--chat-panel-width": `${chatWidth}px` } as object}
        >
          <div className="pg-pass-main">
            <div className="pg-pass-tabs">
              <div className="pg-tabs" role="tablist" aria-label="正解後の表示">
                {TABS.map((item, index) => (
                  <button
                    key={item.id}
                    type="button"
                    className="pg-tab"
                    role="tab"
                    id={`pass-tab-${item.id}`}
                    aria-selected={tab === item.id}
                    aria-controls="pass-panel"
                    ref={index === 0 ? firstTabRef : undefined}
                    onClick={() => setTab(item.id)}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
            <div
              className={tab === "code" ? "pg-pass-code" : "pg-pass-scroll"}
              role="tabpanel"
              id="pass-panel"
              aria-labelledby={`pass-tab-${tab}`}
            >
              {tab === "explanation" ? (
                <Markdown source={explanationMd} onBg />
              ) : tab === "problem" ? (
                <Markdown source={problemMd} onBg />
              ) : (
                <div className="pg-editor">
                  <ReadonlyCodeFiles
                    files={files}
                    language={language}
                    fontSize={fontSize}
                    name="提出したコード"
                  />
                </div>
              )}
            </div>
          </div>
          <Splitter
            orientation="vertical"
            label="解説と質問パネルの境界"
            value={chatWidth}
            min={CHAT_PANEL_WIDTH.explanation.min}
            max={() =>
              (bodyRef.current?.clientWidth ?? 0) -
              SPLIT_V_SIZE -
              PASS_MAIN_MIN_WIDTH
            }
            direction={-1}
            onChange={setChatWidth}
          />
          <ChatPanel
            chat={chat}
            title="解説について質問する"
            placeholder="解説や自分のコードについて質問"
            empty={{
              title: "解説について質問できます",
              text: "自分のコードと模範解答の違い、より Rust らしい書き方など、気になったことを聞いてみましょう。",
            }}
            claude={claude}
          />
        </div>
        <div className="pg-pass-foot">
          <button
            type="button"
            className="pg-btn pg-btn--text"
            onClick={onClose}
          >
            閉じてコードを見る
          </button>
          <button
            type="button"
            className="pg-btn pg-btn--lg"
            disabled={leaving}
            onClick={onLessons}
          >
            {listLabel}
          </button>
          {nextLabel !== null && (
            <button
              type="button"
              className="pg-btn pg-btn--accent pg-btn--xl"
              disabled={leaving}
              onClick={onNext}
            >
              次のレッスンへ
              <span className="pg-btn-sub">{nextLabel}</span>
              <ArrowRight
                className="pg-icon"
                aria-hidden="true"
                size={16}
                strokeWidth={2.4}
              />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
