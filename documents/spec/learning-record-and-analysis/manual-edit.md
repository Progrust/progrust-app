---
type: Specification
title: "学習記録・分析ファイルの手動編集への対応"
description: "ユーザーが手で編集した学習記録・分析ファイルを解析できないとする条件と、そのときの集計からの除外と警告、再構築の案内を定める。"
---

- 学習記録・分析ファイルはユーザーが手で編集することを想定する。
- frontmatter を解析できない記録は集計から除外し、設定画面に警告として表示する（[設定画面と settings.json](../screens/settings-screen.md)）。
- 「frontmatter を解析できない」とは、次のどれかに当てはまることである。学習記録・分析ファイルのどちらにも当てはめる。
  - ファイルが UTF-8 でない、`---` の行で始まる frontmatter が無い、frontmatter を YAML として読めない。
  - `schema_version` が無い、またはアプリの知らない版である（いまの版は `1`。[学習記録・分析ファイルのスキーマのバージョン管理](schema-version.md)）。
  - アプリが集計と表示に使う項目（学習記録では [学習記録ファイル（records/*.md）](record-file.md)「frontmatter」の項目、分析ファイルでは [分析ファイル（analysis/analysis.md）](analysis-file.md)「frontmatter」の項目）が無い、または型や値が定めたものと違う。学習記録の要素 ID の項目（`elements.primary`・`elements.secondary`・`stumbles[].element`・`smooth_elements`）では、要素マスタ（[要素マスタの形式（elements.json）](../content-format/elements-json.md)）に無い値も、定めたものと違う値とする。廃止した要素 ID（`deprecated`）は、要素マスタにある値とする。
- `analysis.md` を解析できない場合は、トップページに「分析ファイルを読み込めません」と表示し、再構築を案内する（[トップページ（ダッシュボード）](../screens/top-page.md)）。
