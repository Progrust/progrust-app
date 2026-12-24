---
type: Specification
title: "ジョブキュー（jobs.json）"
description: "`jobs.json` の項目、ジョブの種類・状態・登録（同じ試行セッションの記録ジョブを重ねて登録しないこと）・実行順・依存・リトライ（最初の実行の後に最大 3 回、間隔 30 秒・2 分・10 分、待つ間はほかのジョブを実行すること、`next_attempt_at`）・手動の再実行（`generate` を対象にしないこと）・起動時の扱い・保持期間（`failed` のジョブを残すことと、生成問題を削除したときに `generate` のジョブとその問題の `failed` の記録ジョブを消すこと）、UI への通知を定める。"
---

```json
{
  "schema_version": 1,
  "jobs": [
    {
      "job_id": "job_20261031T133100_001",
      "type": "record",
      "session_id": "20261031T130200_ch04-04",
      "record_id": null,
      "generation_id": null,
      "status": "pending",
      "attempts": 0,
      "next_attempt_at": null,
      "last_error": null,
      "created_at": "...",
      "updated_at": "..."
    }
  ]
}
```

| 項目 | 仕様 |
|---|---|
| `schema_version` | ファイルの形式のバージョン（[データの保存場所](../architecture/data-locations.md)「書き込みの規則」） |
| `jobs` | ジョブの配列。以下は、ジョブごとの項目と決まり |
| `job_id` | `job_{登録した日時 YYYYMMDDTHHMMSS}_{連番 3 桁}`。連番は、同じ秒に登録したジョブを 001 から数える |
| `type` | `record` / `analysis` / `rebuild` / `generate` |
| 対象 | `record` は `session_id`、`analysis` は `record_id`、`generate` は `generation_id` を持つ |
| `status` | `pending` / `running` / `done` / `failed` |
| 登録 | `record` は、同じ `session_id` の `record` のジョブが `jobs.json` に既にあるとき（状態を問わない）は登録しない。登録する時は [試行ログ（attempts/*.json）](../learning-record-and-analysis/attempt-log.md)「試行セッションのライフサイクル」に定める |
| 実行順 | 1 件ずつ直列に実行する。`pending` のジョブのうち、`next_attempt_at` が `null` か、その時刻を過ぎたものから、優先度（`generate` > `record` > `analysis` > `rebuild`）の高いもの、同じ優先度では登録の古いものを選ぶ |
| 依存 | `analysis` は対応する `record` が `done` になってから登録する |
| リトライ | 失敗したら、最大 3 回まで再実行する（最初の実行と合わせて 4 回）。失敗のたびに `attempts` を 1 増やし、`pending` に戻して、`next_attempt_at` に次に実行してよい時刻（失敗してから、1 回目の再実行は 30 秒後、2 回目は 2 分後、3 回目は 10 分後）を書く。待つ間は、ほかのジョブを実行する。3 回目の再実行も失敗したら `failed` にする |
| `next_attempt_at` | 再実行を待っているジョブの、次に実行してよい時刻。待っていないときは `null` |
| `last_error` | 最後に失敗したときのエラー。失敗していなければ `null`。形は [コマンドとイベントの共通の決まり](../architecture/commands/conventions.md)「AI 呼び出しのエラー」と同じで、`category` に出力不正を表す `invalid_output` も使う。`invalid_output` の `detail` には、検証に通らなかった理由を入れる。`claude` を起動できなかったなど、AI の応答によらない失敗は `other` にする |
| 手動の再実行 | `failed` のジョブを `pending` に戻し、`attempts` を `0`、`next_attempt_at` を `null` にする（[ジョブのコマンドとイベント](../architecture/commands/jobs.md) の `retry_job`）。`generate` のジョブは、手動の再実行の対象にしない。生成の失敗は生成問題一覧で扱う（[生成問題一覧と生成問題の演習](../exercise-generation/list-and-exercise.md)） |
| `claude` 未検出時 | 実行せず `pending` のまま残す。`attempts` は増やさない |
| 起動時 | `running` のまま残っているジョブは `pending` に戻す。`attempts` と `next_attempt_at` は変えない |
| 保持 | `done` のジョブは 7 日後に削除する。`failed` のジョブは、手動で再実行するか、学習履歴をすべてリセットする（[設定画面と settings.json](../screens/settings-screen.md)「設定項目」）まで残す。`generate` のジョブと、`failed` の記録ジョブのうち生成問題の試行セッションのものは、その生成問題を削除したときにも消す（[生成問題一覧と生成問題の演習](../exercise-generation/list-and-exercise.md)） |
| UI | ジョブを登録したときと、状態が変わるたびに `job_updated` イベントを送る。リセットで `jobs.json` からジョブが消えたときは送らず、画面はリセットのコマンドの戻りのあとに `list_jobs` を呼び直す（[ジョブのコマンドとイベント](../architecture/commands/jobs.md)「イベント」）。ヘッダーに実行中のジョブを表示し、`failed` のジョブ（`generate` を除く）は設定画面に一覧表示して手動で再実行できる（[画面仕様](../screens/index.md)） |

- 質疑応答はジョブキューを通さず、ジョブの実行中でも並行して呼び出せる。
