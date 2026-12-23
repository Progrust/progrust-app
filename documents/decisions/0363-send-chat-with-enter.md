---
type: Decision
title: "ADR 0363"
description: "質疑応答の入力欄は、Enter で送信し、Ctrl+Enter で改行する。Cmd+Enter での送信と、Shift+Enter・Option+Enter での改行も使えるようにする"
---

- 日付: 2026-12-23
- 関連仕様: [質疑応答の画面](../spec/qa-chat/screen.md)、[演習画面](../spec/screens/exercise-screen.md)「キーボードショートカット」
- 置き換え: なし

## 背景

質疑応答の入力欄は、Enter で改行し、Cmd+Enter で送信していた。ユーザーは、Enter で送信し、Ctrl+Enter で改行できるようにしたいと求めた。理由は、普段使うほかのチャットと操作をそろえたいからである。

## 決定

- Enter で送信し、Ctrl+Enter で改行する（[質疑応答の画面](../spec/qa-chat/screen.md)）。
  - 理由: ユーザーが求めた。ほかのチャットと同じ操作にする。
- Cmd+Enter でも、これまでどおり送信する。
  - 理由: Claude の判断。これまでの操作をそのまま使える。演習画面のショートカット（Cmd+Enter での実行）は、入力欄にフォーカスがあるときは効かないので、重ならない。
- Shift+Enter と Option+Enter では、送信せずに改行する。
  - 理由: Claude の判断。入力欄の既定の動作が改行であり、改行のつもりで押したときに、書きかけの質問を送らないようにする。
- 日本語の変換中の Enter では送信しない。
  - 理由: Claude の判断。Enter だけで送信すると、変換を確定するたびに書きかけの質問が送られてしまう。

## 検討した他の案

- 案: Enter で改行し、Cmd+Enter で送信するままにする
  - 採用しなかった理由: ほかのチャットと操作が違う
- 案: Cmd+Enter での送信をやめる
  - 採用しなかった理由: やめる利点がなく、これまでの操作が効かなくなる

## 影響

- 複数行の質問を書くときは、改行に Ctrl+Enter（または Shift+Enter・Option+Enter）が要る。
- Ctrl+Enter では入力欄が自分で改行を入れないので、アプリがカーソルの位置に改行を入れる。
