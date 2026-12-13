---
type: Decision
title: "ADR 0313"
description: "生成問題の試行セッションの記録ジョブが終わるまで、その生成問題を削除できないようにし、削除するときはその問題の failed の記録ジョブも消し、削除した生成問題の試行セッションには記録ジョブを登録しない"
---

- 日付: 2026-12-13
- 関連仕様: [生成問題一覧と生成問題の演習](../spec/exercise-generation/list-and-exercise.md)、[ジョブキュー（jobs.json）](../spec/claude-integration/job-queue.md)「保持」、[問題生成のコマンド](../spec/architecture/commands/generation.md)「list_generated」、[問題生成のコマンド](../spec/architecture/commands/generation.md)「delete_generated」、[試行ログ（attempts/*.json）](../spec/learning-record-and-analysis/attempt-log.md)「試行セッションのライフサイクル」
- 置き換え: なし

## 背景

学習記録は、試行セッションを終えた後に、記録ジョブがバックグラウンドで作る。記録ジョブは、問題文・模範解答・テストケースを、生成問題のファイルから読む（[学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「記録セッション」）。生成問題を解いて一覧に戻った直後に削除すると、記録ジョブが入力を作れず、その回の学習が記録されない。受け入れ条件には「生成問題を削除しても、その問題の学習記録と分析への反映は残る」がある。

Claude は、記録ができるまで削除できない案を推奨した。作りが単純で、記録も失われないからである。ユーザーは推奨を選んだ。

## 決定

- その生成問題の試行セッションの記録ジョブが `pending` か `running` の間は、削除できない。一覧では「削除」を無効にし、「学習記録を作っています」と表示する（[生成問題一覧と生成問題の演習](../spec/exercise-generation/list-and-exercise.md)）。`delete_generated` は `invalid_state` を返す。
- 以下は Claude が決めた。
  - `list_generated` の各項目に `recording` を足し、画面は `job_updated` を受けたときに呼び直す（[問題生成のコマンド](../spec/architecture/commands/generation.md)「list_generated」）。
    - 理由: 画面が `jobs.json` の記録ジョブと生成問題の対応を自分で調べなくて済む。
  - 記録ジョブが `failed` になったときは、削除できる。削除するときは、その `failed` の記録ジョブも `jobs.json` から消す（[ジョブキュー（jobs.json）](../spec/claude-integration/job-queue.md)「保持」）。これは、ADR 0290 の「`failed` のジョブは、手動で再実行するか、学習履歴をすべてリセットするまで残す」を、削除した生成問題の記録ジョブについて変える。
    - 理由: `failed` のジョブは手動で再実行するまで動かないので、待ち続けると削除できなくなる。削除した後は、記録ジョブが入力を作れず、再実行しても失敗するだけである。ADR 0290 が `failed` の記録ジョブを残す理由（学習記録が作られないことが残らない）は、試行ログが残るので、この場合には当たらない。
  - 削除した生成問題の試行セッション（正解したが終えていないもの）は、教材に無いレッスンと同じく、終えるときに記録ジョブを登録しない（[試行ログ（attempts/*.json）](../spec/learning-record-and-analysis/attempt-log.md)「試行セッションのライフサイクル」）。
    - 理由: [ADR 0304](0304-no-record-job-for-sessions-of-removed-lessons.md) と同じく、登録しても入力を作れずに失敗し続ける。

## 検討した他の案

- 案: すぐ削除でき、記録に要る問題の内容を、記録ができるまで裏に残す
  - 採用しなかった理由: 削除したはずのファイルを残す仕組みと、残したものを後で消す仕組みが要り、作りが複雑になる。ユーザーは選ばなかった
- 案: すぐ削除でき、その回は記録しない
  - 採用しなかった理由: 受け入れ条件から外れる。ユーザーは選ばなかった

## 影響

- 解いた直後は、数分ほど削除できないことがある。
