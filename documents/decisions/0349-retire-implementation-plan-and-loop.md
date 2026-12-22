---
type: Decision
title: "ADR 0349"
description: "アプリの実装を終えたので、実装計画・タスクの実装・レビュー・実装のループの運用ルールと、それを動かすスクリプト・スキル・権限のファイルを消し、これからの変更はユーザーのいる会話で進めて、その決まりを運用ルール「変更の進め方」に置く（ADR 0362 でレッスンを作るスクリプトを例外にした）"
---

- 日付: 2026-12-20
- 関連仕様: [変更の進め方](../conventions/changes.md)、[Issue の起票](../conventions/issues.md)「ラベル」「起票した後」「未判断の Issue の仕分け」、[frontmatter の書き方](../conventions/frontmatter.md)「type の語彙」、[ドキュメントの置き場所と構成](../conventions/bundle-structure.md)、[参照とリンクの書き方](../conventions/links.md)「移動・改名・削除」、[ADR の運用ルール](../conventions/decision-records.md)「変更」、[リポジトリ構成](../spec/architecture/repository.md)、[開発環境と依存の版](../spec/architecture/development-environment.md)「秘密の情報の検査」「エージェントのスキル」、[テストの方針](../spec/non-functional/testing.md)「実行するとき」「CI」
- 置き換え: [ADR 0160](0160-plan-implementation-as-task-issues-on-github.md)

## 背景

[ADR 0160](0160-plan-implementation-as-task-issues-on-github.md) で、アプリの実装を、実装計画のタスク（1 タスク 1 Issue 1 pull request）に分けて進めることにした。[ADR 0161](0161-run-implementation-loop-locally-and-park-human-work.md) からは、タスクを人の確認を待たずに続けて進める実装のループを作った。決まりは 4 つの運用ルール（実装計画とタスクの Issue、タスクの実装、実装のレビュー、実装のループ）に、仕組みは、スクリプト `tools/implement-loop.py` とそのテスト、スキル `plan-implementation`・`implement-task`・`review-task`、ループの権限のファイル 3 つ（`.claude/loop-settings.json`・`.claude/loop-review-settings.json`・`.claude/loop-triage-settings.json`）にあった。

2026-12-20 の時点で、実装計画のマイルストーン（`M0 土台` から `M8 レッスン検索と仕上げ` まで）はすべて閉じ、開いているタスクの Issue は無かった。

ユーザーは、Issue #478 で、アプリの実装が終わったので、実装のときのための運用ルールはもう無効だとし、実装後の運用に合わせて、ルールと仕組みを整理するよう頼んだ。Claude が、消すか残すかと、これからのアプリの修正の進め方を尋ねると、ユーザーは次のものを選んだ。

- ループと実装計画の仕組みは、すべて消す。
- これからのアプリの修正（不具合の修正や改善）は、会話で直接直す。スキル `implement-task`・`review-task` とその運用ルールは消し、これからも要る決まりは、新しい運用ルール 1 つに移す。
- リポジトリの外のものは、ループの作業ツリー、手元の `task/*` のブランチ、ループの記録を消す。GitHub のラベルは残す。

## 決定

- 4 つの運用ルール（実装計画とタスクの Issue、タスクの実装、実装のレビュー、実装のループ）と、上の「背景」のスクリプト・テスト・スキル・権限のファイルを消す。
  - 理由: 上の「背景」のとおり、ユーザーが選んだ。git の履歴に残るので、要るときは取り出せる。
- これからの変更は、ユーザーのいる会話で進める。決まりは [変更の進め方](../conventions/changes.md) に置く。消した運用ルールのうち、これからも要るもの（始める前に仕様と ADR を読むこと、仕様どおりに作ること、自動テストを書くこと、チェックを通すためにテストや仕様を弱めないこと、仕様を変える必要が出たときの扱い、見つけた問題の扱い）を、ユーザーのいる会話に合わせて移す。
  - 理由: 上の「背景」のとおり、ユーザーが選んだ。
  - 次の細部は、Claude が技術的な判断で決めた。
    - 終える前に実行するチェックは、ループの「機械のチェック」の一覧を移さず、[テストの方針](../spec/non-functional/testing.md)「実行するとき」を参照する。理由: 同じ一覧が 2 か所にあると、片方だけを直す誤りが起きる。「実行するとき」には、変更の種類ごとに実行するものが、すでに書かれている。
    - 仕様を変える必要が出て、ユーザーの判断が要るときは、Issue に起票して判断待ちにする代わりに、その会話でユーザーに尋ねる。理由: ユーザーのいる会話なので、待たずに尋ねられる。
- type `Convention` の範囲を、実装の進め方の決まりから、変更の進め方の決まりに変える（[frontmatter の書き方](../conventions/frontmatter.md)「type の語彙」、[ドキュメントの置き場所と構成](../conventions/bundle-structure.md)）。[ADR 0160](0160-plan-implementation-as-task-issues-on-github.md) の判断の全体を、この ADR で置き換える。ADR 0160 が [ADR 0080](0080-use-minimal-okf-frontmatter.md) と [ADR 0088](0088-agents-file-found-problems-as-issues.md) の `Convention` の範囲に含めた「実装の進め方の決まり」を、「変更の進め方の決まり」に変える。
  - 理由: Claude が決めた。変更の進め方も、AI エージェントの作業の決まりで、プロダクトの仕様ではない。ADR 0160 が実装の進め方を `conventions/` に置いた理由が、そのまま当てはまる。
- [Issue の起票](../conventions/issues.md) とスキル `triage-issues` から、実装のループの仕分けと、`実装タスク` の付いた Issue を仕分けの対象から外す決まりを除く。
  - 理由: ループが無くなり、`実装タスク` の付いた開いた Issue も無い。
- ラベル `実装タスク`・`難易度:小`・`難易度:中`・`難易度:大`・`ループ対象外`・`行き詰まり`・`人の確認待ち` は、GitHub に残し、付けないことを [Issue の起票](../conventions/issues.md)「ラベル」に書く。
  - 理由: ユーザーが、残すほうを選んだ。消すと、閉じた Issue からもラベルが外れる。
- 仕様（[リポジトリ構成](../spec/architecture/repository.md)、[開発環境と依存の版](../spec/architecture/development-environment.md)、[テストの方針](../spec/non-functional/testing.md)）から、ループに触れた記述を除く。Interaction limits の期限を、ループのマイルストーンの区切りで確かめる決まりも、区切りが無くなるので除く。
  - 理由: 仕様には、現時点の事実を書く。
- ADR がリンクする文書を消したときの直し方を、[ADR の運用ルール](../conventions/decision-records.md)「変更」と [参照とリンクの書き方](../conventions/links.md)「移動・改名・削除」に足す。消した運用ルールへの ADR のリンクは、そのとおりに直す。
  - 理由: Claude が決めた。ADR は判断の記録なので、本文の文は残したい。一方で、ドキュメントの検査は、リンク先の無いリンクを指摘する。リンクだけを外し、消したことを書き添えれば、文はそのまま読め、検査も通る。
- ループと実装計画だけを対象にした次の ADR は、判断の対象が無くなったので、廃止にする。[ADR 0161](0161-run-implementation-loop-locally-and-park-human-work.md)、[ADR 0162](0162-pick-model-by-difficulty-and-review-in-separate-session.md)、[ADR 0163](0163-loop-merges-pull-requests-by-itself.md)、[ADR 0164](0164-loop-triages-issues-between-tasks.md)、[ADR 0165](0165-implementation-plan-excludes-content.md)、[ADR 0183](0183-stop-loop-when-blocked-by-permission-denials.md)、[ADR 0184](0184-allow-loop-to-delete-files-with-git-clean.md)、[ADR 0189](0189-run-loop-claude-with-bypass-permissions.md)、[ADR 0193](0193-loop-does-not-retriage-issues-left-for-user.md)、[ADR 0194](0194-retry-loop-triage-once-after-permission-denials.md)、[ADR 0195](0195-loop-checks-node-and-npm-series-before-start.md)、[ADR 0229](0229-escalate-report-when-loop-claude-fails-structured-output.md)、[ADR 0243](0243-rerun-ci-with-empty-commit-when-fix-changes-nothing.md)、[ADR 0251](0251-stop-loop-when-ci-job-was-not-started.md)、[ADR 0252](0252-retry-pr-checks-on-transient-github-failures.md)、[ADR 0286](0286-deny-timer-tools-in-loop.md)、[ADR 0325](0325-clear-loop-build-output-and-check-disk-space.md)。
- 判断の一部だけがループか実装計画を対象にした次の ADR は、採用のままにし、`description` の末尾に注記を足す。`Convention` の範囲を決めた [ADR 0080](0080-use-minimal-okf-frontmatter.md) と [ADR 0088](0088-agents-file-found-problems-as-issues.md) にも、上のとおり注記を足す。
  - [ADR 0247](0247-read-only-owner-written-issues-comments-and-pull-requests.md): 「決定」のうち、ループのスクリプトとループが扱う pull request についての文、タスクの「前提」の行についての文、`--dry-run` と `--status` についての文、スキル `plan-implementation` などループのスキルについての文は、対象が無くなったので、従うものではなくなる。オーナーが書いたものだけを読む決まりは、AI エージェントとスキル `triage-issues` に残る。
  - [ADR 0249](0249-scan-secrets-with-pinned-gitleaks-before-push-and-in-ci.md): 「決定」のうち、実装のループで、origin の main の道具と SHA で、すべての push の直前に確かめ、失敗したら止まる、という文は、対象が無くなったので、従うものではなくなる。push の前に `npm run secrets:check` を実行すること（[テストの方針](../spec/non-functional/testing.md)「実行するとき」）と CI の検査は残る。`tools/check-secrets.py` の、ループのために作ったオプション（`--base`・`--repo`・`--check-version`）は、消さずに残す。理由: Claude が決めた。スクリプトとそのテストを変えると、秘密の情報の検査を弱めるおそれがあり、残しても害が無い。
  - [ADR 0250](0250-keep-remotion-skill-out-of-git-and-restore-from-lock.md): 「決定」の、実装のループの作業ツリーには Remotion のスキルを用意しない、という文は、作業ツリーが無くなったので、従うものではなくなる。
  - [ADR 0328](0328-test-document-checker-in-ci.md): 「決定」の、テストのファイルを実装のループが変えないパス（保護するパス）にする、という文は、保護するパスが無くなったので、従うものではなくなる。テストをスクリプトを変えたときと CI で実行することは残る。
  - [ADR 0340](0340-remove-sample-lessons-before-making-content.md): 「決定」の、これからは見本の教材を実装計画のタスクで作らない、という文は、実装計画が無くなったので、従うものではなくなる。見本の教材を消したことは変わらない。

## 検討した他の案

- 案: 運用ルールと仕組みを残し、「いまは使わない」と書き添える
  - 採用しなかった理由: ユーザーが、消すほうを選んだ。残すと、AI エージェントが読んで、無効になった決まりに従うおそれがある。
- 案: スキル `implement-task`・`review-task` を、ループとタスクの Issue に関わる部分だけ除いて残し、Issue ごとに実装とレビューを分けて進める
  - 採用しなかった理由: ユーザーが、会話で直接直すほうを選んだ。
- 案: 消した運用ルールへの ADR のリンクを、新しい運用ルール [変更の進め方](../conventions/changes.md) へのリンクに付け替える
  - 採用しなかった理由: 新しい運用ルールは、ループや実装計画の決まりを定めていない。付け替えると、その ADR の判断が新しい運用ルールの内容を決めているように読める。

## 影響

- 変更は、ユーザーのいる会話でだけ進む。人の判断や確認をラベルと前提で脇に置く仕組み（行き詰まり・判断待ち・人の確認待ち）と、別の会話の AI エージェントがレビューする仕組みは無くなる。
- Interaction limits の期限を確かめる決まったきっかけが無くなる。期限が来る前に設定し直すことは、[リポジトリ構成](../spec/architecture/repository.md)「GitHub の設定」に残る。
- 廃止した ADR の「関連仕様」には、リンクの無い文書の名前だけが残る。その ADR は、関連仕様の行のパスの検索では見つからない。
