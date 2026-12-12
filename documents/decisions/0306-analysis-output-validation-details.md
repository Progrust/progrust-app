---
type: Decision
title: "ADR 0306"
description: "分析セッションの出力の検証で、elements が無いときと要素の値が読めないときは出力しなかった要素として base_level にし、elements が別の形のときは出力不正にし、理由の無い level の変更は制約の違反とし、focus_recommendation は文字列でないものと重なりを除いて最大 5 件にし、recommended_difficulty は整数に丸めてから 1〜5 に収め、focus_recommendation が配列でないときと recommended_difficulty が数でないときは出力不正にする"
---

- 日付: 2026-12-13
- 関連仕様: [学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「分析セッション」、[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)「AI によるレベル調整」
- 置き換え: なし

## 背景

分析セッションの出力の検証（[学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「分析セッション」）は、AI の出力を、失敗にするもの（frontmatter を解析できない、必須セクションが無い）と、アプリが補正するもの（出力しなかった要素、範囲外の `level`、要素マスタに無い `focus_recommendation`、範囲外の `recommended_difficulty`）に分けている。M6 で分析ジョブを作るにあたり、次のことが決まっていなかった。

- `elements` そのものが無いとき、要素の値や `level` の型が違うときに、失敗にするか補正するか。
- `level` を変えたのに `level_reason` が空のときに、違反とするか。
- `focus_recommendation` と `recommended_difficulty` が無いとき、型が違うとき、`focus_recommendation` が 5 件を超えるときと重なるとき、`recommended_difficulty` が整数でないとき。

Claude が技術的な判断で決めた。

## 決定

- `elements` が無いときと `null` のとき、要素の値が項目の組でないとき、`level` が整数でないときは、その要素を出力しなかったとして、`level` を `base_level` にする。`elements` が、無いのでも `null` でもなく、要素 ID ごとの項目の組でもない値（配列、文字列など）のときは、出力不正にする。
  - 理由: `level` は `base_level` から ±1 だけ調整する値で、出力しなかった要素は `base_level` にする（[ADR 0108](0108-analysis-outputs-only-ai-fields.md)）。要素の値が読めないことは、調整を読み取れないことと同じで、`base_level` にすれば数値は正しい。失敗にすると、本文は正しく書けていても、リトライでまた AI を呼ぶことになる。一方、`elements` そのものが別の形のときは、出力の形が指示文に従っておらず、本文も信用しにくいので、リトライで作り直す。
- `level` を `base_level` と違う値にしたのに `level_reason` が空のときは、「AI によるレベル調整」の制約の違反として、`base_level` にする。`level` が `base_level` と同じときは、`level_reason` を空にする。
  - 理由: 制約は、変えたときに理由を必須で書くことを含む（[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)「AI によるレベル調整」）。理由の無い変更を残すと、学習者が、レベルが変わったわけを知れない。テンプレートも、変えないときは空にすると定めている。
- `focus_recommendation` は、要素マスタに無いものに加えて、文字列でないものと重なったものを除き、最大 5 件にする。廃止した要素 ID は、要素マスタにある値とする。
  - 理由: 分析ファイルの `focus_recommendation` は最大 5 件と定めている。廃止した要素 ID の扱いは、学習記録と同じにした（[ADR 0301](0301-records-with-unknown-element-ids-are-unreadable.md)）。
- `recommended_difficulty` は、整数でなければ整数に丸めてから、1〜5 に収める。
  - 理由: 範囲外を丸めるのと同じく、AI の意図に近い値で使える。
- `focus_recommendation` が無いか配列でないとき、`recommended_difficulty` が無いか数でないときは、出力不正にする。
  - 理由: どちらも、補正の元になる値が無く、アプリが作れば AI の判断の無い値になる。指示文に従っていない出力なので、本文も信用しにくい。リトライで作り直すほうがよい。

## 検討した他の案

- 案: 要素の値や `level` の型が違うときも、出力不正にする
  - 採用しなかった理由: `base_level` にすれば正しい値で保存でき、本文まで捨ててリトライする理由が無い
- 案: `elements` そのものが別の形のときも、どの要素も出力しなかったとして保存する
  - 採用しなかった理由: 出力の形が指示文に従っていない。本文も信用しにくい
- 案: `focus_recommendation` が無いときは空の配列、`recommended_difficulty` が無いときは現在の分析ファイルの値にする
  - 採用しなかった理由: 指示文に従っていない出力を、AI の判断の無い値で埋めて保存することになる
- 案: 理由の無い `level` の変更を、そのまま残す
  - 採用しなかった理由: 「AI によるレベル調整」の、理由を必須で書く制約を守れない

## 影響

- AI が要素の一部の書き方を誤っても、分析ファイルは保存され、その要素は `base_level` になる。
- AI が `focus_recommendation` か `recommended_difficulty` を書き忘れると、分析ジョブは出力不正で失敗し、リトライする。
