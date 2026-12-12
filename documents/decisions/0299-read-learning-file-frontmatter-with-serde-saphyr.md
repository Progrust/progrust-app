---
type: Decision
title: "ADR 0299"
description: "学習記録・分析ファイルの frontmatter（YAML）を、serde-saphyr の読む機能だけで読み、書き出しは YAML の crate に頼らずにアプリが決まった書き方で組み立てる"
---

- 日付: 2026-12-12
- 関連仕様: [学習記録・分析の設計方針](../spec/learning-record-and-analysis/design-principles.md)「ファイル形式」、[学習記録・分析ファイルの手動編集への対応](../spec/learning-record-and-analysis/manual-edit.md)、[学習記録ファイル（records/*.md）](../spec/learning-record-and-analysis/record-file.md)
- 置き換え: なし

## 背景

学習記録・分析ファイルは Markdown + YAML frontmatter で保存する（[ADR 0027](0027-markdown-with-frontmatter.md)）。M6 で、学習記録の frontmatter を読む部品を作るにあたり、YAML を読む crate を選ぶ必要があった。実装計画のタスクは、保守が続いているものを選び、保守が終わっている `serde_yaml` は使わないとしていた。

frontmatter を解析できない記録は、設定画面に理由つきで出す（[学習記録・分析ファイルの手動編集への対応](../spec/learning-record-and-analysis/manual-edit.md)）。学習者が直せるように、理由には、分かるときは行番号を含めたい。

M6 の実装で、Claude が技術的な判断で決めた。

## 決定

- YAML を読む crate に `serde-saphyr` を使う。読む機能（feature `deserialize`）だけを入れる。
  - 理由: 2026-12 の時点で、数週間おきに新しい版が出ている（3.0.0 は 2026-12-06）。Rust だけで書かれていて、C のライブラリを使わない。読めなかったときの位置（行と列）をエラーから取り出せるので、理由に行番号を入れられる。
- 学習記録を書き出すときは、YAML の crate の自動の整形に頼らず、アプリが、テンプレートと同じ項目の順に、決まった書き方で組み立てる。文字列の値は、決まった値から選ぶ `outcome`・`severity` を除いて、二重引用符で囲む。
  - 理由: 項目の順とコメントの行をテンプレートとそろえられ、学習者が手で開いたときに読みやすい。`title` や `pattern` に `:`、`#`、`true` のような値が入っても、読み直すと同じ値になる。
- 読めなかったときの理由には、crate のエラーの文（英語）を入れず、日本語の文と行番号だけを書く。
  - 理由: 理由は設定画面で学習者が読む。

## 検討した他の案

- 案: `serde_yaml` を使う
  - 採用しなかった理由: 保守が終わっている（crates.io の最新版が `0.9.34+deprecated`）
- 案: `serde_yaml_ng` を使う
  - 採用しなかった理由: crates.io の最新版 0.10.0 から、2026-12 の時点で 2 年以上新しい版が出ていない（crates.io の更新日が 2024-05-26）。YAML の解析を `unsafe-libyaml` に任せている

## 影響

- `serde-saphyr` は版を上げる頻度が高い。版を上げるときは、学習記録の解析のテストで、読み方が変わっていないことを確かめる。
- YAML の構文の誤りは、見つけた行を理由に書く。閉じていない括弧や引用符のように、後の行で見つかる誤りは、誤りを書いた行ではなく、見つかった行が出る。
