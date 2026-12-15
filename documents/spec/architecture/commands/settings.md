---
type: Specification
title: "設定のコマンド"
description: "設定のコマンド `get_settings`・`update_settings`（`settings.json` の全体）、`open_in_os`（開く対象 `records`・`record`（読み込めない学習記録の 1 件）・`analysis`・`logs`）、`test_claude_connection`（接続テストの結果）、`get_app_version`、`take_recovered_files`（読み込めないファイルを退避したことの受け取り）、`log_csp_listening`・`log_csp_violation`（CSP の違反の受け取りを始めたことと、違反の記録）の引数と戻り値と、イベント `files_recovered` の内容を定める。"
---

設定の項目と動作は [設定画面と settings.json](../../screens/settings-screen.md) と [Claude Code 連携](../../claude-integration/index.md) に従う。共通の決まりは [コマンドとイベントの共通の決まり](conventions.md) に従う。

## get_settings

- 引数: なし。
- 戻り値: 設定（[設定画面と settings.json](../../screens/settings-screen.md)「settings.json」の形）。

## update_settings

設定画面で設定を変えたとき、動画画面で音量・ミュート・再生速度・字幕を変えたとき（[動画画面](../../screens/video-screen.md)）、初回起動画面で「始める」を押したとき（`first_launch_completed`。[初回起動画面](../../screens/first-launch.md)）に呼ぶ。

- 引数:

| 項目 | 型 | 内容 |
|---|---|---|
| `settings` | [設定画面と settings.json](../../screens/settings-screen.md)「settings.json」の形 | 変えた後の設定の全体。`schema_version` はバックエンドが付けるので、渡した値は使わない |

- 戻り値: 保存した後の設定（`get_settings` と同じ形）。
- `tool_paths` を変えても、ツールの検出はし直さない。検出し直すときは `redetect_tools`（[環境のコマンドとイベント](environment.md)）を呼ぶ。
- エラー: 値が [設定画面と settings.json](../../screens/settings-screen.md) の条件（`theme` の値、`editor_font_size` の範囲、`video.volume`・`video.playback_rate` の値など）を満たさないときは `invalid_argument`。

## open_in_os

ファイルやディレクトリを OS の既定アプリで開く。開けるのは、次の対象だけとする。任意のパスは受け付けない。

- 引数:

| 項目 | 型 | 内容 |
|---|---|---|
| `target` | `"records" \| "record" \| "analysis" \| "logs"` | 開く対象 |
| `file_name` | `string \| null` | `target` が `record` のときの、`records/` の中の学習記録のファイル名（`list_unreadable_records` の `file_name`）。ほかの `target` では `null` |

| `target` | 開くもの | 使う所 |
|---|---|---|
| `records` | `records/` ディレクトリ | 設定画面の「学習記録をエディタで開く」 |
| `record` | `records/{file_name}` | 設定画面の「読み込めない学習記録」の、記録ごとのボタン |
| `analysis` | `analysis/analysis.md` | 設定画面の「分析ファイルをエディタで開く」 |
| `logs` | `logs/` ディレクトリ | 設定画面の「ログのフォルダを開く」（[アプリのログ](../../non-functional/logging.md)） |

- パスは [データの保存場所](../data-locations.md)「学習者データ（`{app_data_dir}`）」による。
- 戻り値: `null`。
- `file_name` は、`records/` の直下にある、`.md` で終わるファイルの名前と一致するものだけを受け付ける。パスの区切り（`/`）を含む名前、`.` で始まる名前は受け付けない。
- エラー: `target` が `record` で `file_name` が上の条件に合わないとき、`target` が `record` でないのに `file_name` が `null` でないときは `invalid_argument`。開く対象が無いときは `not_found`。OS が開けなかったときは `io_error`。
- 外部の URL（導入手順など）は、このコマンドではなく、フロントエンドから OS の既定ブラウザで開く（[Tauri の権限](../tauri-permissions.md)）。

## test_claude_connection

設定画面の「接続テスト」で呼ぶ（[claude が使えない場合の動作](../../claude-integration/unavailable.md)）。

- 引数: なし。
- 戻り値:

| 項目 | 型 | 内容 |
|---|---|---|
| `ok` | `boolean` | 応答が返ったら `true` |
| `model` | `string` | 使ったモデル（質疑応答のモデル。[AI モデルの選択](../../claude-integration/model-selection.md)） |
| `error` | [コマンドとイベントの共通の決まり](conventions.md)「AI 呼び出しのエラー」の形 `\| null` | `ok` が `false` のときのエラー。`true` のときは `null` |

- 呼び出しが終わってから返す。
- エラー: `claude` が見つからないときは `claude_unavailable`。

## get_app_version

設定画面の「バージョン情報」で呼ぶ。フロントエンドには Tauri のアプリ情報の API を許可しないので（[Tauri の権限](../tauri-permissions.md)）、バックエンドから受け取る。

- 引数: なし。
- 戻り値: `{ version: string }`。アプリのバージョン（例: `0.1.0`）。

## take_recovered_files

読み込めない `settings.json`・`progress.json`・`jobs.json` を退避したこと（[データの保存場所](../data-locations.md)「書き込みの規則」）を受け取る。画面は、受け取ったものをトーストで知らせる（[画面の通知（トースト）](../../screens/notifications.md)）。

- バックエンドは、アプリを起動してから退避したものを、このコマンドで渡すまで覚えておく。渡したものは忘れる。同じものを 2 度は渡さない。
- フロントエンドは、イベント `files_recovered` の受け取りを始めてから、起動の直後に 1 度このコマンドを呼ぶ。その後は、`files_recovered` を受け取るたびに呼ぶ。
- 引数: なし。
- 戻り値: `{ files: { file: "settings" | "progress" | "jobs", backup_file_name: string }[] }`。退避した順に並べる。`backup_file_name` は、退避した後のファイル名（例: `settings.json.broken-20261216T143205`）。無ければ `files` を空にする。

**イベント `files_recovered`**

- 内容: `{}`。
- `settings.json`・`progress.json`・`jobs.json` を退避するたびに送る。退避したものは、このイベントでは渡さず、`take_recovered_files` で渡す。

## log_csp_listening

フロントエンドが、ページの CSP の違反の受け取り（`securitypolicyviolation`）を始めたことを、ログに記録する（[アプリのログ](../../non-functional/logging.md)「CSP の違反」）。起動の後に 1 度呼ぶ。

- 引数: なし。
- 戻り値: `null`。アプリを起動している間の 2 度目からは記録しない。ログに書けなかったときも、エラーにしない。

## log_csp_violation

ページで起きた CSP の違反を、ログに記録する（[アプリのログ](../../non-functional/logging.md)「CSP の違反」）。フロントエンドは、`securitypolicyviolation` を受けるたびに呼ぶ。

- 引数:

| 項目 | 型 | 内容 |
|---|---|---|
| `directive` | `string` | 違反した指令（`SecurityPolicyViolationEvent` の `effectiveDirective`） |
| `blocked_uri` | `string` | 拒否された読み込み先（`SecurityPolicyViolationEvent` の `blockedURI`） |

- 戻り値: `null`。ログに書けなかったときも、エラーにしない。
