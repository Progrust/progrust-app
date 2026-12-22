---
type: Decision
title: "ADR 0361"
description: "CI の短い時間で終わる Vitest のテストのジョブ `test` を、Vitest の `--shard` で `test (1)` と `test (2)` の 2 つに分け、どちらもマージの条件にする"
---

- 日付: 2026-12-22
- 関連仕様: [テストの方針](../spec/non-functional/testing.md)「CI」、[リポジトリ構成](../spec/architecture/repository.md)「GitHub の設定」
- 置き換え: なし

## 背景

[ADR 0360](0360-run-only-quick-checks-in-ci.md) で、CI を `secrets`・`check`・`test` の 3 つのジョブに絞った。最初の CI（2026-12-22）では、`secrets` が 9 秒、`check` が 53 秒、`test` が 80 秒で、全体は 88 秒だった。`test` のうち 57 秒が Vitest で、残りは準備だった。

ユーザーの目安は 1 分以内である。Claude は、ADR 0360 の案を示したときに、1 分を超えたらテストをさらに 2 つに分けると伝え、ユーザーはその案で進めると決めた。分け方は、Claude の技術的な判断である。

## 決定

- `test` のジョブを、Vitest の `--shard` で `test (1)` と `test (2)` の 2 つに分ける（[テストの方針](../spec/non-functional/testing.md)「CI」）。実行するテストは変えない。
  - 理由: テストを減らさずに、待ち時間を短くできる。`--shard` は、ファイルが増えても、自動で半分ずつに分ける。
- マージの条件を、`test` から `test (1)` と `test (2)` に変える（[リポジトリ構成](../spec/architecture/repository.md)「GitHub の設定」）。
- [ADR 0360](0360-run-only-quick-checks-in-ci.md) の「CI を、`secrets`・`check`・`test` の 3 つのジョブに分け、3 つとも、マージの条件にする」を、上のとおりに変える。

## 検討した他の案

- 案: 画面のテストと、開発用ツールのテストに分ける
  - 採用しなかった理由: 画面のテストのほうがファイルが多く、時間が偏る
- 案: 2 つの結果をまとめるジョブ `test` を足し、マージの条件を変えない
  - 採用しなかった理由: まとめるジョブの起動の分だけ、待ち時間が延びる
- 案: テストを減らす
  - 採用しなかった理由: 分けるだけで、1 分ほどに収まる見込みである

## 影響

- 分ける数を変えるときは、マージの条件のジョブの名前も直す必要がある。
