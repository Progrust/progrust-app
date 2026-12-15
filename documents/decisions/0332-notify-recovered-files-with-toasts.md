---
type: Decision
title: "ADR 0332"
description: "読み込めない settings.json・progress.json・jobs.json・下書きを退避したことをトーストで知らせ、試行ログの退避はログにだけ記録する。知らせる道として take_recovered_files・files_recovered と open_lesson の recovered_draft_file_name を作る"
---

- 日付: 2026-12-16
- 関連仕様: [画面の通知（トースト）](../spec/screens/notifications.md)、[データの保存場所](../spec/architecture/data-locations.md)「書き込みの規則」、[演習コードの下書き](../spec/lesson-flow/drafts.md)、[試行ログ（attempts/*.json）](../spec/learning-record-and-analysis/attempt-log.md)「読み込めない試行ログ」、[設定のコマンド](../spec/architecture/commands/settings.md)「take_recovered_files」、[進捗のコマンド](../spec/architecture/commands/progress.md)「open_lesson」、[フロントエンドとバックエンドの役割分担](../spec/architecture/responsibilities.md)
- 置き換え: なし

## 背景

読み込めない `settings.json`・`progress.json`・`jobs.json` は、`.broken-{日時}` を付けて退避し、初期状態で作り直したうえで、ユーザーに通知すると、仕様に定めていた（退避の名前と、読み込めない場合の条件は [ADR 0185](0185-name-temp-and-broken-files-and-define-unreadable.md) で決めた）。下書きと試行ログも、読み込めないときは退避する（[ADR 0207](0207-schema-version-for-drafts-and-attempt-logs.md)）。通知の出し方と文言、下書き・試行ログを退避したときに通知するかどうかと、通知を運ぶコマンド・イベントが、アーキテクチャの未決事項に残っていた。M8（データの互換性を含む）の実装計画で、決める必要があった。

## 決定

- `settings.json`・`progress.json`・`jobs.json` を退避したときは、退避した後に、トーストで知らせる。下書きを退避したときは、そのレッスンを開いたときに、トーストで知らせる。試行ログを退避したときは、画面には知らせず、ログにだけ記録する（[画面の通知（トースト）](../spec/screens/notifications.md)）。
  - この範囲は、ユーザーが選んだ。Claude は、次の理由を添えて推奨の案として示し、ユーザーはそれを選んだ。
  - 理由: 設定・進捗・ジョブの一覧が初期状態に戻ったことと、下書きが初期コードに戻ったことは、学習者が画面で気づくべきことである。試行ログは学習者が直接見ないので、知らされても、何をすればよいかが分かりにくい。
- 文言と、退避した後のファイル名を文に入れることは、Claude が決めた（[画面の通知（トースト）](../spec/screens/notifications.md)）。
  - 理由: 元のファイルが残っていることを知らせれば、学習者は、手で直して戻すかどうかを選べる。
- 知らせる道は、Claude が決めた。
  - `settings.json`・`progress.json`・`jobs.json` の退避は、バックエンドが覚えておき、フロントエンドがコマンド `take_recovered_files` で受け取る。バックエンドは、退避するたびにイベント `files_recovered` を送り、フロントエンドはそれを受けて `take_recovered_files` を呼ぶ（[設定のコマンド](../spec/architecture/commands/settings.md)「take_recovered_files」）。
    - 理由: 起動の直後の退避は、フロントエンドがイベントの受け取りを始める前に起きうる。イベントだけで運ぶと、知らせが失われる。イベントに中身を入れず、受け取りをコマンドの 1 つの道にすると、起動の直後の呼び出しとイベントの後の呼び出しで、同じ退避を 2 度知らせない。
  - 下書きの退避は、`open_lesson` の戻り値の `recovered_draft_file_name` で受け取る（[進捗のコマンド](../spec/architecture/commands/progress.md)「open_lesson」）。
    - 理由: 下書きは `open_lesson` の中で読むので、その戻り値で返せば、そのレッスンを開いた画面で知らせられる。

## 検討した他の案

- 案: `settings.json`・`progress.json`・`jobs.json` だけをトーストで知らせ、下書きと試行ログはログにだけ記録する
  - 採用しなかった理由: ユーザーが選ばなかった。下書きが初期コードに戻っても、画面では知らされない
- 案: 試行ログを含め、すべてトーストで知らせる
  - 採用しなかった理由: ユーザーが選ばなかった。試行ログは学習者が直接見ないので、知らされても何をすればよいかが分かりにくい
- 案: 退避した中身をイベント `files_recovered` で運ぶ
  - 採用しなかった理由: 起動の直後に、受け取りを始める前のイベントが失われる。起動の直後の取得と合わせると、同じ退避を 2 度受け取りうる

## 影響

- `settings.json` を退避したときは、初回起動画面（`first_launch_completed` が `false` に戻るため）の上にも、トーストが出る。
- 学習記録・分析ファイルの読み込めないものは、これまでどおり設定画面の「読み込めない学習記録」とトップページで扱い、この判断の対象にしない。
