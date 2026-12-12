---
type: Decision
title: "ADR 0301"
description: "学習記録の要素 ID の項目（elements.primary・elements.secondary・stumbles[].element・smooth_elements）に要素マスタに無い値がある記録を、解析できない記録とし、廃止した要素 ID は要素マスタにある値として通す"
---

- 日付: 2026-12-12
- 関連仕様: [学習記録・分析ファイルの手動編集への対応](../spec/learning-record-and-analysis/manual-edit.md)、[学習記録ファイル（records/*.md）](../spec/learning-record-and-analysis/record-file.md)「frontmatter」、[学習記録・分析のコマンド](../spec/architecture/commands/learning-record.md)「list_unreadable_records」
- 置き換え: なし

## 背景

アプリが集計と表示に使う項目の型や値が定めたものと違う学習記録は、解析できない記録とし、集計から除いて設定画面に出す（[ADR 0297](0297-define-unreadable-learning-files-and-empty-analysis.md)）。学習記録の `stumbles[].element` は「要素マスタに存在するもの」と定めている（[学習記録ファイル（records/*.md）](../spec/learning-record-and-analysis/record-file.md)「frontmatter」）。一方、要素マスタとの照合は、記録セッションの AI の出力の検証の項目としてだけ書かれていて、手で編集した記録を読むときに照合するかは書かれていなかった。

M6 の実装で、Claude が技術的な判断で決めた。

## 決定

- 学習記録の要素 ID の項目（`elements.primary`・`elements.secondary`・`stumbles[].element`・`smooth_elements`）に、要素マスタに無い値がある記録は、解析できない記録とする（[学習記録・分析ファイルの手動編集への対応](../spec/learning-record-and-analysis/manual-edit.md)）。廃止した要素 ID（`deprecated`）は、要素マスタにある値として通す。
  - 理由: 手で書き間違えた要素 ID（`ownership.mvoe` など）が集計に入ると、どの要素にも結びつかない躓きや練習回数になり、学習者が気付かないまま分析が誤る。ADR 0297 が、欠けた項目を補わずに除外するとした理由と同じである。要素 ID は消さない決まりなので（[ADR 0006](0006-element-ids-are-permanent.md)）、アプリが書いた記録が、教材の更新で解析できなくなることは無い。

## 検討した他の案

- 案: 要素マスタとの照合は AI の出力の検証だけで行い、ファイルを読むときは照合しない
  - 採用しなかった理由: 手で編集した記録の書き間違いが、集計に入る
- 案: 要素マスタに無い要素 ID だけを捨てて、記録は集計に入れる
  - 採用しなかった理由: 補った値が集計に入る案と同じく、学習者が気付かない

## 影響

- 学習記録を読むには、要素マスタ（`elements.json`）が要る。要素マスタを読めないときは、`list_unreadable_records` が失敗する（[学習記録・分析のコマンド](../spec/architecture/commands/learning-record.md)「list_unreadable_records」）。
