---
type: Decision
title: "ADR 0286"
description: "実装のループが呼ぶ claude に、時刻を決めて後から会話を動かすツール（ScheduleWakeup・CronCreate・CronDelete・RemoteTrigger）を、権限の設定でツールの名前で禁止する"
---

- 日付: 2026-11-29
- 関連仕様: [実装のループ](../conventions/implementation-loop.md)「権限」
- 置き換え: なし

## 背景

実装のループが #361 を実装したとき、実装する側の `claude` は、裏で動かした `npm run check` の終わりを待つために、`ScheduleWakeup`（決めた時間の後に、会話をもう一度動かすツール）を 4 分後に予約した。その後、チェックの終わりを別の方法で確かめ、決まった形の結果（`status: done`）を返した。

`claude -p` は、予約が残っているあいだ終わらずに待ち、予約の時刻に会話をもう一度動かした。その 2 回目の応答は、予約を止めたと書いただけで、決まった形の結果を含まなかった。`--output-format json` が出すのは最後の結果だけなので、スクリプトは 1 回目の結果を受け取れず、仕組みの失敗として止まった。作業そのものは終わっていた。

ループの `claude` は、1 回の呼び出しの中で作業を終え、結果を返せば足りる。後から会話を動かす必要はない。ループの `claude` は権限のモード `bypassPermissions` で動き、`deny` に書いた操作だけが拒否される（[ADR 0189](0189-run-loop-claude-with-bypass-permissions.md)）。これまでの `deny` は、ファイルの書き換えと Bash のコマンドだけだった。

## 決定

- ループの 3 つの権限のファイル（`.claude/loop-settings.json`、`.claude/loop-review-settings.json`、`.claude/loop-triage-settings.json`）の `deny` に、`ScheduleWakeup`、`CronCreate`、`CronDelete`、`RemoteTrigger` をツールの名前で足す。Claude が決めた。理由: 結果を返した後に会話が動くと、最後の結果が決まった形でなくなり、ループが止まる。予約が残るあいだ `claude -p` が終わらず、待つ時間も無駄になる。ループの `claude` には、これらのツールを使う場面が無い。
- 決まりは [実装のループ](../conventions/implementation-loop.md)「権限」の共通の操作に書く。

## 検討した他の案

- 案: スクリプトが、`claude` の出力のすべての結果を受け取り、決まった形の結果を含むものを使う。
  - 採用しなかった理由: いまの出力の形（`--output-format json`）は最後の結果しか出さないので、出力の形とテストを変える大きな変更になる。今回の原因は、予約のツールに限られる。裏で動かしたコマンドの終わりの知らせで会話が後から動いたときも、これまでは決まった形の結果をもう一度返していた（task305 の実装の記録）。
- 案: スキル `implement-task` に、予約のツールを使わないと書く。
  - 採用しなかった理由: 書いても、モデルが従わないことがある。権限の設定なら、確実に止まる。

## 影響

- ループの `claude` が予約のツールを使おうとすると、拒否される。拒否は「権限で拒否された操作」として記録に残る。進められないと答えない限り、ループは止まらない（[ADR 0183](0183-stop-loop-when-blocked-by-permission-denials.md)）。
- 裏で動かしたコマンドを待つときは、`Monitor` か、コマンドの出力のファイルを読むことで待つ。
