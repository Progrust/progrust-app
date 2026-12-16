// 画面右下のトースト（design-system/progrust/components/Toast/README.md、
// documents/spec/screens/notifications.md）。複数のときは、下から上へ積む。
// 問題生成の完了・失敗とジョブの失敗と、読み込めないファイルの退避で使う。種類・本文・操作は呼び出し側が決める
// （文面は jobToasts.ts と recoveredToasts.ts）。
import { CircleAlert, CircleCheck, X } from "lucide-react";
import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import type { ReactNode } from "react";

export type ToastInput = {
  // ng は失敗（danger-ink の circle-alert）、ok は完了（ink の circle-check）。
  kind: "ok" | "ng";
  title: string;
  body: string;
  // 文字ボタンの操作。押すとトーストも閉じる。
  action?: { label: string; onClick: () => void };
};

type Toast = ToastInput & { id: number };

type Toasts = {
  // トーストを出す。閉じる関数を返す。
  showToast: (toast: ToastInput) => () => void;
};

const ToastContext = createContext<Toasts | null>(null);

export function useToasts(): Toasts {
  const toasts = useContext(ToastContext);
  if (toasts === null) {
    throw new Error("ToastProvider の外で useToasts を呼んだ");
  }
  return toasts;
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(0);
  const close = useCallback((id: number) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
  }, []);
  const showToast = useCallback(
    (input: ToastInput) => {
      const id = nextId.current++;
      setToasts((current) => [...current, { ...input, id }]);
      return () => {
        close(id);
      };
    },
    [close],
  );
  const value = useMemo(() => ({ showToast }), [showToast]);
  return (
    <ToastContext value={value}>
      {children}
      <div className="app-toasts">
        {toasts.map((toast) => (
          <ToastView
            key={toast.id}
            toast={toast}
            onClose={() => {
              close(toast.id);
            }}
          />
        ))}
      </div>
    </ToastContext>
  );
}

function ToastView({ toast, onClose }: { toast: Toast; onClose: () => void }) {
  const failed = toast.kind === "ng";
  const Icon = failed ? CircleAlert : CircleCheck;
  const { action } = toast;
  return (
    <div
      className={`pg-pop pg-toast${failed ? " pg-toast--ng" : ""}`}
      role={failed ? "alert" : "status"}
    >
      <Icon
        className="pg-icon"
        aria-hidden="true"
        size={18}
        strokeWidth={2.2}
      />
      <div>
        <p className="pg-toast-title">{toast.title}</p>
        <p className="pg-toast-body">{toast.body}</p>
        {action !== undefined && (
          <div className="pg-toast-actions">
            <button
              type="button"
              className="pg-btn pg-btn--sm pg-btn--text"
              onClick={() => {
                action.onClick();
                onClose();
              }}
            >
              {action.label}
            </button>
          </div>
        )}
      </div>
      <button
        type="button"
        className="pg-icon-btn pg-icon-btn--md"
        aria-label="閉じる"
        onClick={onClose}
      >
        <X className="pg-icon" aria-hidden="true" size={15} strokeWidth={2.2} />
      </button>
    </div>
  );
}
