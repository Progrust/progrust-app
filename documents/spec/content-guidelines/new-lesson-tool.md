---
type: Specification
title: "教材のレッスンのひな形を作るツール"
description: "`npm run content:new` で、レッスンのディレクトリと `lesson.json`・`design.md` のひな形を一覧から作るツールの引数（`--lesson`・`--content`・`--curriculum`）、`lesson.json` に書く欄と書かない欄、設計メモのひな形、すでにあるディレクトリと一覧にない ID のエラー、教材チェックツールに含めないことを定める。"
---

`tools/content-new/` に、レッスンのディレクトリと `lesson.json`・`design.md` のひな形を作るツールを用意する。教材を作る AI エージェントと作者が、一覧から機械的に決まる欄を手で写さずに、レッスンを作り始めるために使う。実行するコマンドは `npm run content:new` とする。

- 教材チェックツール（[教材チェックツール](check-tool.md)）には含めない。CI では実行せず、教材の合否も決めない。
- 作るのは、レッスンのディレクトリと、その直下の `lesson.json`・`design.md` だけとする。動画・演習・音声のファイルは作らない。

## 引数

| 引数 | 内容 |
|---|---|
| `--lesson <レッスン ID>` | 作るレッスン。必ず指定する。1 つだけ指定できる |
| `--content <ディレクトリ>` | 教材のディレクトリ。既定は `content/` |
| `--curriculum <ディレクトリ>` | 章とレッスンの一覧のディレクトリ。既定は `documents/spec/curriculum/chapters/` |

- 作ったファイルの絶対パスを、`lesson.json`、`design.md` の順に 1 行ずつ標準出力に出す。
- 引数が誤っているときは、何も作らずにエラーにする。

## エラー

次のときは、何も作らず（ディレクトリも作らず）、標準エラー出力にエラーを出し、終了コードを 1 にする。

- レッスン ID が、`chapters.json` にない。
- レッスン ID が、章とレッスンの一覧にない。
- レッスンのディレクトリ（`content/lessons/{レッスン ID}/`）が、すでにある。中身は問わず、何も書かない（上書きしない）。

## lesson.json

一覧から決まる欄だけを書く。書く欄は、次のとおりとする。値の意味は [レッスン定義の形式（lesson.json）](../content-format/lesson-json.md) に従う。

| 欄 | 値 |
|---|---|
| `id`・`chapter` | レッスン ID と、一覧で属する章の ID |
| `kind` | 一覧の「動画のみのレッスン」の印があれば `video_only`、レッスン ID が `-review` で終われば `chapter_review`、ほかは `lesson` |
| `title` | 一覧のタイトル。章末復習レッスンには書かない（一覧では定めないため。[章とレッスンの一覧の読み方](../curriculum/chapters/how-to-read.md)） |
| `primary_elements` | Rust の `lesson`: 一覧の「主要素」を、一覧の順に書く。C のレッスン・動画のみのレッスン: 空の配列。Rust の章末復習レッスンには書かない（章のレッスンの主要素から選ぶため） |
| `secondary_elements` | C のレッスン・Rust の動画のみのレッスン: 空の配列。Rust の `lesson`・章末復習レッスンには書かない |
| `exercise` | C のレッスン（`video_only` を除く）: [レッスン定義の形式（lesson.json）](../content-format/lesson-json.md)「C のレッスン」の決まった値。Rust のレッスンには書かない |

- `summary`・`tags`・`estimated_minutes`、Rust の `exercise` など、人や AI が決める欄は、仮の値を入れず、書かない。書き忘れは、教材チェックツールの「定義」がエラーにする。
- JSON は、字下げを 2 つの空白にし、末尾に改行を付ける。

## design.md

設計メモ（[レッスンの設計メモ](design-notes.md)）のひな形を作る。1 行目は「# {レッスン ID} {タイトル}の設計メモ」（章末復習レッスンのタイトルは「章末復習」）とし、続けて、「書くこと」の項目を見出し（`##`）にして並べる。本文は空にする。

1. このレッスンのねらい
2. あえて扱わなかったことと、その理由（どのレッスンに回したか）
3. 例や図を選んだ理由
4. 演習との関係（動画で見せないもの）
5. 説明の根拠にした資料
