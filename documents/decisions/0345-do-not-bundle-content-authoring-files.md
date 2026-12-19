---
type: Decision
title: "ADR 0345"
description: "教材を作るためだけのファイル（定型のセリフの `content/phrases.md` と、レッスンの設計メモの `content/lessons/{lesson_id}/design.md`）を、アプリに同梱しない"
---

- 日付: 2026-12-19
- 関連仕様: [データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」、[教材のディレクトリ構成](../spec/content-format/directory-structure.md)
- 置き換え: なし

## 背景

[ADR 0343](0343-keep-shared-narration-phrases-in-content.md) で定型のセリフを `content/phrases.md` に、[ADR 0344](0344-keep-lesson-design-notes.md) でレッスンの設計メモを `content/lessons/{lesson_id}/design.md` に置くことにした。どちらも、教材を作る AI とユーザーが読むためのファイルで、アプリは読まない。

ビルドスクリプトは、リポジトリの `content/` から、同梱するファイルを選んで写す（[ADR 0187](0187-stage-bundled-content-in-build-script.md)）。選ぶ規則のままでは、この 2 つのファイルも同梱される。

同梱しないことと、下の「決定」の理由は、Claude が案を出し、ユーザーが承認した。

この変更には、ビルドスクリプトの部品（`src-tauri/build/bundled_content.rs`）とそのテストの変更が要る。[実装計画とタスクの Issue](../conventions/implementation-plan.md)「対象」は、アプリ本体と開発用ツールの変更を、実装計画のタスクで進めると定めている。しかし、ユーザーは、この決まりについて「実装のときの話で、実装はもう終わりました。なのでこのルールはもう無効です。あとで消しとくので」と述べ、実装のときの決まりと仕組みを整理する Issue（#478）を起票させた。そのため、この変更は、実装計画のタスクにせず、定型のセリフと設計メモを決めた作業の中で直接行った。運用ルールの文書そのものは、この ADR では変えない。変えるのは #478 で扱う。

## 決定

- 定型のセリフ（`content/phrases.md`）と、レッスンの設計メモ（`content/lessons/{lesson_id}/design.md`）は、アプリに同梱しない（[データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」、[教材のディレクトリ構成](../spec/content-format/directory-structure.md)）。
  - 理由: アプリが使わない、教材を作るためだけのファイルだから。
- 同梱しないのは、この 2 つの場所のファイルに限る。レッスンの演習の `problem.md`・`explanation.md` のような、ほかの `.md` のファイルは、これまでどおり同梱する。

## 検討した他の案

- 案: 同梱する規則を変えず、2 つのファイルも同梱する（この案と理由は、Claude がこの ADR を書くときに足した）
  - 採用しなかった理由: アプリが使わないファイルを、アプリに入れることになる
- 置き場所を変えて同梱の規則を変えずに済ませる案（`video/` の下や、リポジトリの直下の新しいディレクトリ）は、[ADR 0344](0344-keep-lesson-design-notes.md) で検討した

## 影響

- ビルドスクリプトの部品の、同梱するかどうかを決める規則（`is_bundled`）に 2 つのファイルを足し、テストで、同梱しないことを確かめる。
- `content/` に、教材を作るためだけのファイルをほかにも置くときは、同梱するかどうかを決め、同梱しないなら同じように規則とテストを直す。
