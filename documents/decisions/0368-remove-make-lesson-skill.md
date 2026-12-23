---
type: Decision
title: "ADR 0368"
description: "スキル `make-lesson` と、そのサブエージェントの定義と、運用ルール「教材の作り方」を消し、レッスンは `npm run content:make` で作る"
---

- 日付: 2026-12-23
- 関連仕様: [変更の進め方](../conventions/changes.md)「レッスンを作るスクリプト」、[リポジトリ構成](../spec/architecture/repository.md)「git に入れないもの」、[frontmatter の書き方](../conventions/frontmatter.md)「type の語彙」
- 置き換え: [ADR 0356](0356-make-lessons-with-role-subagents.md)

## 背景

[ADR 0356](0356-make-lessons-with-role-subagents.md) で、レッスンを、スキル `make-lesson` と役割ごとのサブエージェントで作ることにした。このスキルで 1 つのレッスンを作ると、時間とトークンがかかりすぎた（Issue #488。c01-01 で、3 時間 44 分、約 1 億 3,250 万トークン）。その対応で、レッスンを作るスクリプト `npm run content:make` を足し、c01-02 からのレッスンの作成に使ってきた。スキルとその決まりの片付けは、スクリプトの仕組みが固まってから行うことにして、残していた。

ユーザーは、スキル `make-lesson` を使わないことにしたので消すよう頼んだ。Claude が理由を尋ねると、ユーザーは「content:make に置き換えた」を選んだ。その選択肢には、スキルは 1 レッスンに時間とトークンがかかりすぎた（Issue #488）ため、レッスンは `npm run content:make` で作ることにした、と書いてあった。

## 決定

- スキル `make-lesson` を消し、レッスンは `npm run content:make` で作る（[変更の進め方](../conventions/changes.md)「レッスンを作るスクリプト」）。ユーザーが決めた。
  - 理由: 上の「背景」のとおり。
- スキルだけが使っていた、サブエージェントの定義 5 つ（`.claude/agents/lesson-*.md`）と、運用ルール「教材の作り方」も消す。ユーザーが、Claude の示した案から選んだ。
- スクリプトの役割の指示（`tools/content-make/roles/`）から、前の仕組みの決まりを使わないという文を除く。Claude が決めた。
  - 理由: 指していたファイルが無くなり、取り違えるおそれが無くなった。
- レッスンの前提を出すツールの `--next`（[ADR 0354](0354-print-lesson-context-with-separate-command.md)）は残す。Claude が決めた。
  - 理由: スキルが無くても、次に作るレッスンを調べるのに使える。

## 検討した他の案

- 案: スキルだけを消し、サブエージェントの定義と「教材の作り方」の片付けは、後で行う
  - 採用しなかった理由: ユーザーが、まとめて消すほうを選んだ。残すと、無いスキルを前提にした決まりが残る。

## 影響

- レッスンを、ユーザーのいる会話で、役割ごとのサブエージェントに分けて作る手順は無くなる。消したファイルは git の履歴に残るので、要るときは取り出せる。
- 受講の後に見つかった問題の直し方は、「教材の作り方」に書いていた。これからは、[変更の進め方](../conventions/changes.md) と [教材作成ガイドライン](../spec/content-guidelines/index.md) に従って、ユーザーのいる会話で直す。
