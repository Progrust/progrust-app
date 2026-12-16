// 設定画面の「アプリ」の区分。決まりは documents/spec/screens/settings-screen.md「設定項目」、
// documents/spec/non-functional/logging.md「フォルダを開く」、documents/spec/architecture/commands/settings.md
// 「open_in_os」。配置は design-system/ui-design/Settings.dc.html。
import { FolderOpen } from "lucide-react";
import { useState } from "react";
import { asCommandError } from "../commands/error";
import { openInOs } from "../commands/settings";
import { Row, Section } from "./SettingsParts";

const ICON = { size: 14, strokeWidth: 2.4, "aria-hidden": true } as const;

export function AppSection({ version }: { version: string }) {
  const [error, setError] = useState<string | null>(null);

  // 開けなかったときは、「学習データ」の区分の「開く」ボタンと同じく、区分の中にエラーを出す。
  const openLogs = () => {
    setError(null);
    openInOs("logs").catch((reason: unknown) => {
      console.error("open_in_os に失敗した", reason);
      setError(
        asCommandError(reason)?.code === "not_found"
          ? "ログのフォルダがまだありません。"
          : "ログのフォルダを開けませんでした。",
      );
    });
  };

  return (
    <Section id="s-app" title="アプリ">
      {error !== null && <p role="alert">{error}</p>}
      <Row title="バージョン" help={`Progrust ${version}`}>
        {null}
      </Row>
      <Row
        title="ログ"
        help={
          <>
            アプリの動作の記録です（7 日分）。<code>logs/</code> を OS
            の既定のアプリで開きます。
          </>
        }
      >
        <button
          type="button"
          className="pg-btn"
          aria-label="ログのフォルダを開く"
          onClick={openLogs}
        >
          <FolderOpen className="pg-icon" {...ICON} />
          フォルダを開く
        </button>
      </Row>
    </Section>
  );
}
