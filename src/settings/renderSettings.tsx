// 設定画面のテスト用。アプリの中と同じように、ナビゲーション・トースト・ジョブの一覧の中に置いて表示する。
import { render } from "@testing-library/react";
import { JobsProvider } from "../jobs/JobsProvider";
import { ToastProvider } from "../notifications/Toasts";
import { NavigationContext } from "../router";
import { SettingsScreen } from "./SettingsScreen";

const navigation = { route: { name: "settings" } as const, navigate: () => {} };

export function renderSettings() {
  return render(
    <NavigationContext value={navigation}>
      <ToastProvider>
        <JobsProvider>
          <SettingsScreen />
        </JobsProvider>
      </ToastProvider>
    </NavigationContext>,
  );
}
