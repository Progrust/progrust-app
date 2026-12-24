---
type: Decision
title: "ADR 0374"
description: "C のレッスンも学習記録と分析の対象にし、要素は持たせずに躓きを学習記録の本文に書く。対象にする前に終えた C の試行セッションの記録ジョブは、起動のときに 1 度だけ補う。演習問題生成の対象にはしない"
---

- 日付: 2026-12-25
- 関連仕様: [学習記録・分析の全体フロー](../spec/learning-record-and-analysis/flow.md)、[学習記録・分析の目的とスコープ](../spec/learning-record-and-analysis/scope.md)、[試行ログ（attempts/*.json）](../spec/learning-record-and-analysis/attempt-log.md)、[学習記録ファイル（records/*.md）](../spec/learning-record-and-analysis/record-file.md)、[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)、[学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)、[トップページ（ダッシュボード）](../spec/screens/top-page.md)、[データの保存場所](../spec/architecture/data-locations.md)、[進捗のコマンド](../spec/architecture/commands/progress.md)、[レッスンの完了](../spec/lesson-flow/completion.md)、[指示文（プロンプト）の置き場所と書き方](../spec/claude-integration/prompts.md)
- 置き換え: なし

## 背景

[ADR 0265](0265-c-lessons-without-elements-records-and-generation.md) は、C のレッスンに要素を持たせず、学習記録・分析・演習問題生成の対象にしないと決めた。C の章はカリキュラムの最初にあるので、学び始めの学習者には、C の章を終えるまで、学習記録も分析も何もできない。

C の章を実際に学んだユーザーは、次のように求めた。「C言語編でも学習記録は行われるようにしたい。全く記録されないのはモチベーションが続かない。問題生成はできなくてよい。記録だけ。」記録をどこまで作るかと、過去の分の扱いを尋ねたところ、ユーザーは、AI による学習記録と分析まで作ることと、過去の分も作ることを選んだ。

一方で、学習記録の `stumbles`・`smooth_elements` と、分析の習熟レベルは、要素マスタの Rust の要素 ID で書く作りになっている。また、[ADR 0291](0291-register-record-job-before-ended-at-without-backfill.md) は、`ended_at` が既にある試行セッションには、後から記録ジョブを登録しないと決めている。

## 決定

- C のレッスンの試行セッションも、Rust のレッスンと同じく、終えるときに記録ジョブを登録し、学習記録と分析を作る（[学習記録・分析の全体フロー](../spec/learning-record-and-analysis/flow.md)）。[ADR 0265](0265-c-lessons-without-elements-records-and-generation.md) の「C のレッスンは、学習記録・分析・演習問題生成の対象にしない」のうち学習記録・分析の部分と、「試行セッションが終わっても、記録ジョブは登録しない」を、この点で変える。
  - 理由: 上の「背景」のユーザーの発言のとおり。
- C のレッスンに要素を持たせないことと、演習問題生成の対象にしないことは、[ADR 0265](0265-c-lessons-without-elements-records-and-generation.md) のまま変えない。問題生成をできなくてよいのは、ユーザーの発言のとおりである。
- 対象にする前に終えた C の試行セッションの記録ジョブを補う（[試行ログ（attempts/*.json）](../spec/learning-record-and-analysis/attempt-log.md)「C のレッスンの過去の試行セッション」）。[ADR 0291](0291-register-record-job-before-ended-at-without-backfill.md) の「`ended_at` が既にあるセッションには、学習記録が無くても、後から登録しない」を、C のレッスンのこの 1 度だけ、変える。Rust のレッスンには、いままでどおり補わない。
  - 理由: ユーザーが、過去の分も作ることを選んだ。
- 次の細部は Claude が決めた。
  - 補うのは 1 度だけとし、済んだ印のファイルを、`jobs.json` とは別に置く。理由: [ADR 0291](0291-register-record-job-before-ended-at-without-backfill.md) でさかのぼらない理由にした「手で消した学習記録が作り直される」ことを避けられる。対象にした後のセッションは、終えるときに必ず記録ジョブを登録するので、1 度補えば足りる。`jobs.json` に印を置くと、リセットや、読み込めずに作り直したときに印が消える。
  - C のレッスンの学習記録では、`stumbles`・`smooth_elements` を常に空にし、躓きは本文に書かせる。AI が値を書いたときは、失敗にせず、アプリが空にする（[学習記録ファイル（records/*.md）](../spec/learning-record-and-analysis/record-file.md)「C のレッスンの学習記録」）。理由: 学習記録の形式を変えずに済み、いまある学習記録と集計に影響しない。C の躓きを Rust の要素に付けると、Rust の習熟レベルが、Rust の演習をしないうちに決まってしまう。使わない値のために出力を失敗にすると、AI を呼び直す分だけ利用量が増える。
  - 分析では、C のレッスンの内容を総評に書かせ、演習問題生成に渡すセクションには書かせない。Rust の演習の学習記録が 1 件も無いときは、`focus_recommendation` と `recommended_difficulty` を、AI の値を使わずにアプリが決める（[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)「C のレッスンの学習記録の扱い」）。理由: 分析ファイルは演習問題生成の入力にもなるので、分けないと、C の内容が Rust の問題生成に混ざる。
  - 指示文は、質疑応答と同じく、言語で分けずに同じファイルに C のレッスンの指示を足す（[指示文（プロンプト）の置き場所と書き方](../spec/claude-integration/prompts.md)）。
  - 学習記録がまだないときのトップページの文言を、「演習に正解すると、ここに分析が表示されます」に戻す（[トップページ（ダッシュボード）](../spec/screens/top-page.md)）。[ADR 0265](0265-c-lessons-without-elements-records-and-generation.md) の「Rust の演習に正解すると、ここに分析が表示されます」に変えた決定を変え、[ADR 0119](0119-video-only-lessons-for-background-knowledge.md) の文言に戻す。理由: C の演習に正解しても、学習記録と分析ができるようになった。

## 検討した他の案

- 案: C の要素を要素マスタに入れ、C でも要素ごとの躓きと習熟レベルを記録する
  - 採用しなかった理由: 要素 ID は公開したら消せず（[ADR 0006](0006-element-ids-are-permanent.md)）、問題生成の設定画面などから C の要素を除く作りが要る。ユーザーが求めたのは記録だけで、問題生成はできなくてよい
- 案: 起動のたびに、学習記録も記録ジョブも無い C の試行セッションを探して登録する
  - 採用しなかった理由: 手で消した学習記録が、次の起動で作り直される。起動のたびに C のすべての試行ログを読む
- 案: C のレッスンでは、AI に学習記録だけを作らせ、分析は更新しない
  - 採用しなかった理由: ユーザーが、分析まで作ることを選んだ。学習記録だけでは、トップページに何も出ない

## 影響

- C のレッスンに正解するたびに、AI を 2 回（記録と分析）呼ぶ。過去の分を補う最初の起動の後は、補ったセッションの数の 2 倍の回数を、続けて呼ぶ。
- C の章だけを学んでいる間は、トップページに総評と学習ペースは出るが、「気をつけたい要素」には何も出ない。
- 補い終えた後に `jobs.json` を読み込めずに作り直したときに、待っていた記録ジョブが無くなることは、[ADR 0291](0291-register-record-job-before-ended-at-without-backfill.md) の「影響」のとおり、C のレッスンでも変わらない。
- 教材に無いレッスンと、削除した生成問題の試行セッションに記録ジョブを登録しないこと（[ADR 0304](0304-no-record-job-for-sessions-of-removed-lessons.md)、[ADR 0313](0313-block-deleting-generated-until-recorded.md)）は変えない。
