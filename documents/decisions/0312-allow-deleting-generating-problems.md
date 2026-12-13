---
type: Decision
title: "ADR 0312"
description: "生成中の問題も生成問題一覧から削除でき、削除すると generate ジョブを止めて消す"
---

- 日付: 2026-12-13
- 関連仕様: [生成問題一覧と生成問題の演習](../spec/exercise-generation/list-and-exercise.md)、[問題生成の画面（生成問題一覧、生成設定画面）](../spec/screens/generation-screens.md)「生成問題一覧」、[問題生成のコマンド](../spec/architecture/commands/generation.md)「delete_generated」、[ジョブのコマンドとイベント](../spec/architecture/commands/jobs.md)「イベント」
- 置き換え: なし

## 背景

生成中の問題を生成問題一覧から削除できるようにするかは、未決事項だった（M7 の実装計画を作るときに決めた）。画面デザインの生成問題一覧では、生成中の問題に削除ボタンが無かった。

Claude は、生成中は削除できない案（画面デザインのとおり）を推奨したが、ユーザーは、生成中でも削除でき、生成を止める案を選んだ。ユーザーが示した理由は「生成にはトークンを消費するので、途中でも切れるようにしたい」である。

## 決定

- 生成中の問題も削除できる。削除すると、その問題の generate ジョブが実行中なら止め、出力を保存せずに `jobs.json` から消してから、ファイルを消す（[生成問題一覧と生成問題の演習](../spec/exercise-generation/list-and-exercise.md)、[問題生成のコマンド](../spec/architecture/commands/generation.md)「delete_generated」）。
  - 理由: ユーザーが示した理由のとおり。生成は 1 回で `claude` を最大 3 回呼ぶので、要らなくなった生成を途中で止められると、使うトークンを減らせる。
- 以下は Claude が決めた。
  - `claude` のプロセスは、リセットで止めるとき（[ADR 0295](0295-stop-running-jobs-on-reset.md)）と同じ止め方で止める。検証のビルドの途中なら、そのビルドも止める。
    - 理由: 止まる前にファイルを消すと、止めたジョブが、消した後に書き込むおそれが残る。
  - 消した generate ジョブについては `job_updated` を送らず、画面は `delete_generated` が戻った後に `list_jobs` を呼び直す（[ジョブのコマンドとイベント](../spec/architecture/commands/jobs.md)「イベント」）。
    - 理由: リセットでジョブが消えたときと同じ扱いにする（[ADR 0309](0309-refresh-job-list-after-reset.md)）。
  - 画面デザインの生成問題一覧の、生成中の問題にも削除ボタンを置き、確認ダイアログで、生成を止めて削除することを伝える（[問題生成の画面（生成問題一覧、生成設定画面）](../spec/screens/generation-screens.md)「生成問題一覧」）。

## 検討した他の案

- 案: 生成中は削除できない（画面デザインのとおり）
  - 採用しなかった理由: 要らなくなった生成も、終わるまでトークンを使い続ける。ユーザーは選ばなかった

## 影響

- `delete_generated` は、実行中のジョブを止めるので、止まるのを待つ間、戻りが遅れることがある。
- 画面デザインの生成問題一覧を直す必要がある。
