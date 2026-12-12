---
type: Decision
title: "ADR 0309"
description: "リセットで `jobs.json` からジョブが消えたときは `job_updated` を送らず、画面はリセットのコマンドが戻ったあとに `list_jobs` を呼び直してジョブの一覧を作り直す"
---

- 日付: 2026-12-13
- 関連仕様: [ジョブのコマンドとイベント](../spec/architecture/commands/jobs.md)「イベント」、[ジョブキュー（jobs.json）](../spec/claude-integration/job-queue.md)「UI」、[学習記録・分析のコマンド](../spec/architecture/commands/learning-record.md)「reset_all」「reset_analysis」
- 置き換え: なし

## 背景

`job_updated` は、ジョブを登録したときと、ジョブの状態が変わるたびに送る（[ジョブのコマンドとイベント](../spec/architecture/commands/jobs.md)「イベント」）。ヘッダーのジョブの一覧と設定画面の「失敗したジョブ」は、この通知だけで一覧を保つ。

[ADR 0295](0295-stop-running-jobs-on-reset.md) で、「学習履歴をすべてリセット」は実行中のジョブを止めて `jobs.json` を消すと決めた。捨てたジョブの `job_updated` は送らないので、画面は、リセットの後も消えたジョブを表示しつづけるおそれがあった。仕様には、ジョブが消えたときに画面へ知らせる決まりが無かった。

Claude が決めた。

## 決定

- `jobs.json` からジョブが消えたとき（`reset_all`、`reset_analysis` で `pending` に戻るもの以外）は、`job_updated` を送らない。消えたことを表す新しいイベントも足さない。
- 画面は、リセットのコマンド（`reset_all`・`reset_analysis`）が成功して戻ったあとに、`list_jobs` を呼び直して、ジョブの一覧を作り直す。
  - 理由: リセットは学習者の操作で起き、画面はコマンドの戻りを待っている。戻りを受けた時点で呼び直せば、一覧は正しくなる。`job_updated` は「ジョブの状態が変わったとき」の通知のままにでき、イベントの数も増えない。
- 操作感は変わらない。リセットの後に消えたジョブが画面に残らない、という正しい動きにするだけである。

## 検討した他の案

- 案: 消したジョブごとに `job_updated` を送る
  - 採用しなかった理由: 消えたことを表す状態が無く、ジョブの形（`job_updated` の `job`）も変えることになる。
- 案: ジョブが消えたことを知らせる専用のイベントを足す
  - 採用しなかった理由: イベントが増えるだけで、画面はリセットのコマンドの戻りを待っているので、得るものが少ない。

## 影響

- 画面は、リセットのあとに `list_jobs` を 1 回余分に呼ぶ。
- リセットのあとに、画面が `list_jobs` を呼び忘れると、消えたジョブが残る。画面を作るときは、この呼び直しを含める（[ジョブのコマンドとイベント](../spec/architecture/commands/jobs.md)「イベント」）。
- 実行の仕組みは、捨てたジョブの `job_updated` を送らないままにする（[ADR 0295](0295-stop-running-jobs-on-reset.md) の動きを変えない）。
