---
type: Decision
title: "ADR 0307"
description: "分析ジョブの再実行で、分析ファイルの last_job_id が実行中のジョブの job_id と同じなら claude -p を呼ばず analysis/ も変えずに成功として終え、保存するときに last_job_id を書く"
---

- 日付: 2026-12-13
- 関連仕様: [学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「分析セッション」、[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)「frontmatter」
- 置き換え: なし

## 背景

分析ジョブは、`analysis/analysis.md` を保存した後に、ジョブを `done` にする。その間にアプリが止まると、次の起動でジョブが `pending` に戻り（[ジョブキュー（jobs.json）](../spec/claude-integration/job-queue.md)「起動時」）、同じジョブがもう一度実行される。

そのまま再実行すると、1 回目に保存した `analysis.md` が「更新前の分析ファイル」になる。各要素の `previous_level` が 1 回目の `level` になり、定着度の低下（`regressed`）を見落とす。本文の「更新履歴」に同じ学習記録の分析が重なり、`history/` の退避も 1 回分多くなる。記録ジョブについては、ADR 0303 で同じ場面の扱いを決めた。

## 決定

- 分析ファイルのアプリ管理フィールドに `last_job_id`（保存したジョブの `job_id`）を足す。分析ジョブと `rebuild` ジョブが、保存するときに書く。
  - 理由: Claude が決めた。再実行されたジョブは同じ `job_id` を持つので、分析ファイルだけを見て、そのジョブが保存を終えたかどうかを見分けられる。
- 分析ジョブを実行するときに、現在の `analysis.md` を解析でき、`last_job_id` が実行中のジョブの `job_id` と同じなら、`claude -p` を呼ばず、`analysis/` も変えずに、ジョブを成功として終える。
  - 理由: Claude が決めた。保存を 1 回で済ませるので、`previous_level` の上書き、「更新履歴」の重なり、`history/` の余分な退避が起きない。
- `last_job_id` が無い分析ファイル（この項目を足す前のもの）は `null` として読み、これまでどおり分析する。

## 検討した他の案

- 案: 本文の「更新履歴」に、実行中のジョブの学習記録の ID があるかで見分ける
  - 採用しなかった理由: 本文は AI が書き、手動編集もできるので、ID の有無が信頼できない
- 案: `last_record_id` が、実行中のジョブの `record_id` と同じかで見分ける
  - 採用しなかった理由: `last_record_id` は `completed_at` が最も新しい記録の ID である。古い記録の分析ジョブが、新しい記録の後に実行されると、分析していないのに分析済みと見なす。再構築の後でも誤る

## 影響

- 分析ファイルを手で編集して `last_job_id` を消すか、解析できなくすると、再実行は分析し直す。
- 同じ `job_id` のジョブを手動で再実行しても、分析ファイルが変わっていなければ何もしない。
