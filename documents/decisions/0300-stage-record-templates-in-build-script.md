---
type: Decision
title: "ADR 0300"
description: "同梱する学習記録・分析のテンプレートを、ビルドスクリプトが documents/spec/learning-record-and-analysis/templates/ の 2 つの .md.tmpl だけを .tmpl を取った名前で src-tauri/gen/bundled/templates/ に写し、Tauri がそれを {app_resources}/templates/ に入れる"
---

- 日付: 2026-12-12
- 関連仕様: [データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」
- 置き換え: なし

## 背景

学習記録・分析のテンプレートは、リポジトリの `documents/spec/learning-record-and-analysis/templates/` に `record.md.tmpl`・`analysis.md.tmpl` として置き、アプリには `.tmpl` を取った名前で同梱する（[ADR 0084](0084-keep-record-templates-as-assets.md)）。同梱の先は `{app_resources}/templates/` と決まっていたが（[データの保存場所](../spec/architecture/data-locations.md)）、どう写すかは決まっていなかった。M6 で、初めてテンプレートを同梱する。

教材・許可クレートの定義・指示文は、ビルドスクリプトが同梱するファイルだけを選んで写し、Tauri はそのディレクトリだけを入れる（[ADR 0187](0187-stage-bundled-content-in-build-script.md)、[ADR 0259](0259-stage-prompts-in-build-script.md)）。

M6 の実装で、Claude が技術的な判断で決めた。

## 決定

- ビルドスクリプトが、`documents/spec/learning-record-and-analysis/templates/` の `record.md.tmpl` と `analysis.md.tmpl` だけを、`.tmpl` を取った名前で `src-tauri/gen/bundled/templates/` に写し、Tauri の `bundle.resources` がそれを `{app_resources}/templates/` に入れる（[データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」）。
  - 理由: 教材・許可クレート・指示文と同じ形にそろえる。Tauri の `bundle.resources` だけでは、写すときにファイルの名前を変えられない。

## 検討した他の案

- 案: `bundle.resources` で、テンプレートのディレクトリをそのまま入れる
  - 採用しなかった理由: 名前から `.tmpl` を取れない。仕様書のディレクトリに別のファイルが増えたときに、同梱に混ざる
- 案: テンプレートを Rust のコードに埋め込む（`include_str!`）
  - 採用しなかった理由: 仕様は、テンプレートをアプリ同梱データ（`{app_resources}/templates/`）のファイルとして置くとしている（[データの保存場所](../spec/architecture/data-locations.md)）

## 影響

- テンプレートを足すときは、ビルドスクリプトの写すファイルの一覧も直す。
