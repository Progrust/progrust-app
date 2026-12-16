// 設定のコマンド（documents/spec/architecture/commands/settings.md）。
import { invoke } from "@tauri-apps/api/core";
import { listen } from "@tauri-apps/api/event";
import type { AiError } from "../claude/aiErrorMessage";

export type AppVersion = {
  version: string;
};

// アプリのバージョンを、バックエンドから受け取る。
export function getAppVersion(): Promise<AppVersion> {
  return invoke<AppVersion>("get_app_version");
}

export type Theme = "light" | "dark" | "system";

// 動画の再生速度として選べる値（documents/spec/screens/video-screen.md）。
export type PlaybackRate = 0.75 | 1 | 1.25 | 1.5 | 2;

// settings.json の形（documents/spec/screens/settings-screen.md「settings.json」）。
export type Settings = {
  schema_version: number;
  theme: Theme;
  // 12〜24（px）。
  editor_font_size: number;
  video: {
    // 0〜1。
    volume: number;
    muted: boolean;
    playback_rate: PlaybackRate;
    captions: boolean;
  };
  // opus / sonnet / haiku のエイリアスか、モデル ID。
  models: { chat: string; background: string };
  // null は自動検出。
  tool_paths: {
    cargo: string | null;
    claude: string | null;
    clang: string | null;
  };
  first_launch_completed: boolean;
};

// 設定を、バックエンドから受け取る。
export function getSettings(): Promise<Settings> {
  return invoke<Settings>("get_settings");
}

// 変えた後の設定の全体を保存し、保存した設定を受け取る。schema_version はバックエンドが付ける。
export function updateSettings(settings: Settings): Promise<Settings> {
  return invoke<Settings>("update_settings", { settings });
}

// open_in_os で開く対象（documents/spec/architecture/commands/settings.md「open_in_os」）。
// records は records/ ディレクトリ、record は records/ の中の学習記録 1 件、analysis は analysis/analysis.md、
// logs は logs/ ディレクトリ。
export type OpenTarget = "records" | "record" | "analysis" | "logs";

// 決まった対象を、OS の既定アプリで開く。fileName は、target が record のときの学習記録のファイル名
// （list_unreadable_records の file_name）で、ほかの target では null。条件に合わない指定は invalid_argument、
// 開く対象が無いときは not_found、OS が開けなかったときは io_error で拒否される。
export function openInOs(
  target: OpenTarget,
  fileName: string | null = null,
): Promise<null> {
  return invoke<null>("open_in_os", { target, file_name: fileName });
}

// 接続テストの結果（documents/spec/architecture/commands/settings.md「test_claude_connection」）。
export type ConnectionTestResult = {
  ok: boolean;
  // 使ったモデル（質疑応答のモデル）。
  model: string;
  error: AiError | null;
};

// 質疑応答のモデルで短い指示文を実行し、応答が返るかを確かめる。終わるまで最大 120 秒かかる。
// `claude` が見つからないときは、`claude_unavailable` で reject する。
export function testClaudeConnection(): Promise<ConnectionTestResult> {
  return invoke<ConnectionTestResult>("test_claude_connection");
}

// 退避したことを知らせるファイル（documents/spec/architecture/commands/settings.md「take_recovered_files」）。
export type RecoveredFileKind = "settings" | "progress" | "jobs";

export type RecoveredFile = {
  file: RecoveredFileKind;
  // 退避した後のファイル名（例: settings.json.broken-20261216T143205）。
  backup_file_name: string;
};

// take_recovered_files の戻り値。退避した順に並ぶ。無ければ files は空。
export type RecoveredFiles = {
  files: RecoveredFile[];
};

// 読み込めない settings.json・progress.json・jobs.json を退避したことを受け取る。受け取ったものは、バックエンドが
// 忘れるので、同じ退避を 2 度は受け取らない。
export function takeRecoveredFiles(): Promise<RecoveredFiles> {
  return invoke<RecoveredFiles>("take_recovered_files");
}

// ページの CSP の違反の受け取り（securitypolicyviolation）を始めたことを、ログに記録する
// （documents/spec/architecture/commands/settings.md「log_csp_listening」）。起動の後に 1 度呼ぶ。
export function logCspListening(): Promise<null> {
  return invoke<null>("log_csp_listening");
}

// ページで起きた CSP の違反を、ログに記録する（documents/spec/architecture/commands/settings.md
// 「log_csp_violation」）。directive は effectiveDirective、blockedUri は blockedURI。
export function logCspViolation(
  directive: string,
  blockedUri: string,
): Promise<null> {
  return invoke<null>("log_csp_violation", {
    directive,
    blocked_uri: blockedUri,
  });
}

// settings.json・progress.json・jobs.json を退避するたびに、バックエンドが送るイベント。中身は無い（{}）。
export const FILES_RECOVERED = "files_recovered";

// files_recovered の受け取りを始める。受け取りをやめる関数で解決する。
// やめるのに失敗しても（画面を離れる途中など）、何もしない。
export async function listenFilesRecovered(
  handler: () => void,
): Promise<() => void> {
  const unlisten = await listen(FILES_RECOVERED, () => {
    handler();
  });
  return () => {
    // listen の返す関数は、実際には Promise を返す。
    Promise.resolve(unlisten()).catch(() => {});
  };
}
