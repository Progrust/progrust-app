---
type: Specification
title: "画面の通知（トースト）"
description: "画面右下のトーストで通知する出来事（問題生成の完了・失敗、ジョブの失敗。generate ジョブの失敗は問題生成の失敗として 1 つだけ通知すること）と、通知しない出来事を定める。"
---

- 画面右下にトーストで通知する。通知するのは、問題生成の完了・失敗（[生成問題一覧と生成問題の演習](../exercise-generation/list-and-exercise.md)）、ジョブの失敗（再実行しても失敗して `failed` になったとき。[ジョブキュー（jobs.json）](../claude-integration/job-queue.md)「リトライ」）。generate ジョブの失敗は、問題生成の失敗として 1 つだけ通知する。
- 学習記録・分析のジョブの成功は通知しない（ヘッダーのジョブ数の表示のみ）。
