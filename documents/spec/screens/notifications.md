---
type: Specification
title: "画面の通知（トースト）"
description: "画面右下のトーストで通知する出来事（問題生成の完了・失敗、ジョブの失敗。generate ジョブの失敗は問題生成の失敗として 1 つだけ通知すること。読み込めない `settings.json`・`progress.json`・`jobs.json`・下書きを退避したこと）とその文、通知しない出来事（試行ログの退避を含む）を定める。"
---

- 画面右下にトーストで通知する。通知するのは、問題生成の完了・失敗（[生成問題一覧と生成問題の演習](../exercise-generation/list-and-exercise.md)）、ジョブの失敗（再実行しても失敗して `failed` になったとき。[ジョブキュー（jobs.json）](../claude-integration/job-queue.md)「リトライ」）。generate ジョブの失敗は、問題生成の失敗として 1 つだけ通知する。
- 学習記録・分析のジョブの成功は通知しない（ヘッダーのジョブ数の表示のみ）。
- 読み込めないファイルを退避したとき（[データの保存場所](../architecture/data-locations.md)「書き込みの規則」）は、次の文で知らせる。`{退避先}` は、退避した後のファイル名（例: `settings.json.broken-20261216T143205`）である。

| 退避したファイル | 知らせる時 | 文 |
|---|---|---|
| `settings.json` | 退避した後（起動の直後を含む） | 設定を読み込めなかったため、初期設定に戻しました。元のファイルは {退避先} として残しています |
| `progress.json` | 同上 | 進捗を読み込めなかったため、すべてのレッスンを未着手に戻しました。元のファイルは {退避先} として残しています |
| `jobs.json` | 同上 | ジョブの一覧を読み込めなかったため、空にしました。元のファイルは {退避先} として残しています |
| 下書き（`drafts/*.json`） | そのレッスンを開いたとき | 下書きを読み込めなかったため、初期コードで開きました。元のファイルは {退避先} として残しています |

- 試行ログ（`attempts/*.json`）を退避したときは、知らせない（[試行ログ（attempts/*.json）](../learning-record-and-analysis/attempt-log.md)「読み込めない試行ログ」）。
- `settings.json`・`progress.json`・`jobs.json` の退避は、バックエンドが覚えておき、フロントエンドがコマンド `take_recovered_files` で受け取る（[設定のコマンド](../architecture/commands/settings.md)）。下書きの退避は、`open_lesson` の戻り値で受け取る（[進捗のコマンド](../architecture/commands/progress.md)）。
