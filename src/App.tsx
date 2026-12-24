import { useEffect, useMemo, useState } from "react";
import "./App.css";
import { AppHeader, BareHeader } from "./AppHeader";
import { ChatMemory, ChatMemoryContext } from "./chat/chatMemory";
import { getSettings, updateSettings } from "./commands/settings";
import type { Settings } from "./commands/settings";
import { ExerciseScreen } from "./exercise/ExerciseScreen";
import { GeneratedListScreen } from "./generation/GeneratedListScreen";
import { GenerationSettingsScreen } from "./generation/GenerationSettingsScreen";
import { JobsProvider } from "./jobs/JobsProvider";
import { HomeScreen } from "./home/HomeScreen";
import { LessonsScreen } from "./lessons/LessonsScreen";
import { OnboardingScreen } from "./onboarding/OnboardingScreen";
import { RecoveredFileToasts } from "./notifications/RecoveredFileToasts";
import { ToastProvider } from "./notifications/Toasts";
import { NavigationContext } from "./router";
import type { Route } from "./router";
import { focusScrollArea } from "./scrollArea";
import { useLessonModal } from "./search/lessonModalContext";
import { LessonModalProvider } from "./search/LessonModalProvider";
import { SettingsScreen } from "./settings/SettingsScreen";
import { VideoScreen } from "./video/VideoScreen";

// ヘッダーの下の高さに合わせて配置し、要るところだけを画面の中でスクロールする画面（レッスン一覧は、2 つの領域を
// 別々にスクロールする）。ほかの画面は、縦に長いページとして、ヘッダーの下の全体をスクロールする。
function isFixedHeight(route: Route): boolean {
  return (
    route.name === "home" ||
    route.name === "lessons" ||
    route.name === "video" ||
    route.name === "exercise"
  );
}

// アプリの全体。トーストは、初回起動画面の上でも出せるよう、画面の選び方の外に置く。読み込めないファイルを
// 退避したことの知らせは、起動時に受け取りを始める（documents/spec/screens/notifications.md）。
export function App() {
  return (
    <ToastProvider>
      <RecoveredFileToasts />
      <StartScreen />
    </ToastProvider>
  );
}

// 起動時の画面の選び方（documents/spec/screens/first-launch.md）。
// 設定の first_launch_completed が false（settings.json が無いときを含む）なら初回起動画面、true ならトップページ。
// 設定を読めなかったときは、アプリを使えなくならないよう、トップページを表示する。
function StartScreen() {
  const [settings, setSettings] = useState<Settings | "loading" | "failed">(
    "loading",
  );
  useEffect(() => {
    let cancelled = false;
    getSettings().then(
      (loaded) => {
        if (!cancelled) {
          setSettings(loaded);
        }
      },
      (error: unknown) => {
        console.error("get_settings に失敗した", error);
        if (!cancelled) {
          setSettings("failed");
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, []);
  if (settings === "loading") {
    return <div className="app app-window" />;
  }
  if (settings !== "failed" && !settings.first_launch_completed) {
    const current = settings;
    return (
      <div className="app app-window">
        <BareHeader />
        <div className="app-scroll" tabIndex={-1} ref={focusScrollArea}>
          <OnboardingScreen
            onStart={async () => {
              const saved = await updateSettings({
                ...current,
                first_launch_completed: true,
              });
              setSettings(saved);
            }}
          />
        </div>
      </div>
    );
  }
  return <MainApp />;
}

function MainApp() {
  const [route, setRoute] = useState<Route>({ name: "home" });
  // 質疑応答の会話とチャットパネルの幅。画面を移っても残すため、画面の外で持つ。
  const [chatMemory] = useState(() => new ChatMemory());
  const navigation = useMemo(
    () => ({
      route,
      navigate: (next: Route) => {
        chatMemory.enter(next);
        setRoute(next);
      },
    }),
    [route, chatMemory],
  );
  return (
    <NavigationContext value={navigation}>
      <ChatMemoryContext value={chatMemory}>
        <JobsProvider>
          <LessonModalProvider>
            <AppFrame route={route} />
          </LessonModalProvider>
        </JobsProvider>
      </ChatMemoryContext>
    </NavigationContext>
  );
}

// ヘッダーと画面。レッスン検索の動画のモーダルを開いている間は、操作できなくし（inert）、
// Tab でもフォーカスが下の画面に移らないようにする（documents/spec/screens/lesson-search.md）。
function AppFrame({ route }: { route: Route }) {
  const { isOpen } = useLessonModal();
  return (
    <div className="app app-window" inert={isOpen}>
      <AppHeader />
      {isFixedHeight(route) ? (
        <Screen route={route} />
      ) : (
        // 画面ごとに作り直し、画面を切り替えたら、いちばん上から表示する。
        <div
          key={route.name}
          className="app-scroll"
          tabIndex={-1}
          ref={focusScrollArea}
        >
          <Screen route={route} />
        </div>
      )}
    </div>
  );
}

// いまの画面。各画面の中身は、後のタスクで作る。
function Screen({ route }: { route: Route }) {
  switch (route.name) {
    case "home":
      return <HomeScreen />;
    case "lessons":
      return <LessonsScreen />;
    case "video":
      // レッスンが変わったら（「次のレッスンへ」）、状態を作り直す。
      return <VideoScreen key={route.lessonId} lessonId={route.lessonId} />;
    case "exercise":
      // レッスンが変わったら、前のレッスンのコードと表示を残さないよう、状態を作り直す。
      return <ExerciseScreen key={route.lessonId} lessonId={route.lessonId} />;
    case "generated":
      return <GeneratedListScreen />;
    case "generationSettings":
      return <GenerationSettingsScreen initial={route.initial} />;
    case "settings":
      return <SettingsScreen />;
  }
}
