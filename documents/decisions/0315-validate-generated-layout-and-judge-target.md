---
type: Decision
title: "ADR 0315"
description: "生成問題の出力の検証で、layout・judge・readonly_files が lesson.json の決まりに合うこと（judge.target が src/main.rs か src/lib.rs であることを含む）を確かめる"
---

- 日付: 2026-12-13
- 関連仕様: [演習問題生成の出力と検証](../spec/exercise-generation/output-and-validation.md)「検証」
- 置き換え: なし

## 背景

レッスン定義の形式は、`exercise.judge.target` を `src/main.rs` か `src/lib.rs` に限り、`stdout` 方式では `src/main.rs` に固定している（[レッスン定義の形式（lesson.json）](../spec/content-format/lesson-json.md)）。隠しテストを読み込む `#[path]` の値は、この限定を前提にしている。しかし、生成問題の出力の検証には、`judge.target` がこの 2 つのどちらかであることを確かめる項目が無かった（Issue #38）。同じく、`layout` が `single` なのに複数のファイルがある出力や、`single` なのに `readonly_files` がある出力も、検証で見つからなかった。

Issue #38 は、「生成問題の検証を実装するとき」に対応すると決めて保留にしていた。M7 の実装計画を作るときに、そのときが来た。

Claude が決めた。

## 決定

- 検証の 4 に、`layout`・`judge`・`readonly_files` が [レッスン定義の形式（lesson.json）](../spec/content-format/lesson-json.md) の決まりに合うことを加える（[演習問題生成の出力と検証](../spec/exercise-generation/output-and-validation.md)「検証」）。外れたときは、ほかの検証の失敗と同じく、AI に修正を依頼する。
  - 理由: 外れた出力は、判定のビルドで `#[path]` を解決できずに失敗するか、学習者に見せるファイルの数が `layout` と食い違う。判定のビルドより前に、理由の分かる形で見つけるほうが、修正の依頼に渡す検証の結果も分かりやすい。

## 検討した他の案

- 案: 検証の 7・8（判定のビルド）で失敗するのに任せる
  - 採用しなかった理由: ビルドの失敗の出力からは、原因が `judge.target` だと分かりにくく、修正の依頼が通りにくい。`readonly_files` の食い違いは、ビルドでは見つからない

## 影響

- 検証の項目が増えるので、修正の依頼が増えることがある。検証の条件は AI に渡す入力に含まれるので（[演習問題生成で AI に渡す入力](../spec/exercise-generation/ai-input.md)）、AI には生成のときから伝わる。
