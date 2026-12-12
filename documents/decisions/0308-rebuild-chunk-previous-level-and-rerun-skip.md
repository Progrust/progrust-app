---
type: Decision
title: "ADR 0308"
description: "分析の再構築で、まとまりごとの集計結果の previous_level を作業用の分析ファイルの level にし、保存した後に止まった rebuild ジョブの再実行では、analysis.md の last_job_id が同じなら claude -p を呼ばず analysis/ も変えずに成功として終える"
---

- 日付: 2026-12-13
- 関連仕様: [学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「分析の再構築（rebuild）」、[分析ファイル（analysis/analysis.md）](../spec/learning-record-and-analysis/analysis-file.md)「frontmatter」
- 置き換え: なし

## 背景

分析の再構築を実装するにあたり、仕様に書かれていない点が 2 つあった。

- まとまりごとの分析セッションの入力 5（集計結果）には、要素ごとの `previous_level` と、それで決まる `regressed` が入る。[ADR 0294](0294-rebuild-analysis-in-working-copy-and-restart-on-failure.md) は、最後に保存する分析ファイルの `previous_level` を、再構築する前の `analysis.md` の `level` と決めたが、途中のまとまりの集計結果の `previous_level` は決めていなかった。
- `rebuild` ジョブも、分析ファイルを保存した後、ジョブを `done` にする前にアプリが止まると、次の起動で `pending` に戻り、もう一度実行される（[ジョブキュー（jobs.json）](../spec/claude-integration/job-queue.md)「起動時」）。そのまま作り直すと、1 回目に保存した分析ファイルが「再構築する前の `analysis.md`」になり、`previous_level` が再構築した後の `level` になって、定着度の低下（`regressed`）を見落とす。全記録の分 `claude -p` を呼び直し、`history/` の退避も 1 回分多くなる。分析ジョブの同じ場面は、[ADR 0307](0307-analysis-job-rerun-skips-saved-analysis.md) で決めていた。

どちらも Claude が決めた。

## 決定

- まとまりごとの集計結果の `previous_level` は、作業用の分析ファイルの `level` とする（最初のまとまりでは、どの要素も `null`）。最後に保存する分析ファイルの `previous_level` は、これまでどおり再構築する前の `analysis.md` の `level` とする（[学習記録・分析の AI ジョブ](../spec/learning-record-and-analysis/ai-jobs.md)「分析の再構築（rebuild）」）。
  - 理由: 再構築のまとまりごとの分析セッションは、入力 3 の「現在の分析ファイル」を作業用の分析ファイルに置き換えたものである。分析セッションの `previous_level` は「更新前の分析ファイル」の `level` なので、それに当たる作業用の分析ファイルの `level` を使うと、AI が見る現在の分析ファイルと集計結果が食い違わない。
- `rebuild` ジョブを実行するときに、現在の `analysis.md` を解析でき、その `last_job_id` が実行中のジョブの `job_id` と同じなら、`claude -p` を呼ばず、`analysis/` も変えずに、ジョブを成功として終える。
  - 理由: [ADR 0307](0307-analysis-job-rerun-skips-saved-analysis.md) と同じく、保存を 1 回で済ませるので、`previous_level` の上書き、余分な呼び出し、`history/` の余分な退避が起きない。保存する分析ファイルには、もともと `last_job_id` を書いている。

## 検討した他の案

- 案: まとまりごとの集計結果の `previous_level` にも、再構築する前の `analysis.md` の `level` を使う
  - 採用しなかった理由: 再構築する前の `analysis.md` は、AI に渡さない（最初のまとまりの入力 3 はテンプレート）。渡さない分析ファイルの値が集計結果にだけ入ると、AI が見る現在の分析ファイルと集計結果が食い違う。壊れた `analysis.md` を作り直すための再構築で、途中の分析を前の分析に寄せる理由も無い
- 案: `rebuild` ジョブは、保存した後に止まって再実行されても、もう一度作り直す
  - 採用しなかった理由: 上の「背景」のとおり、`previous_level` が再構築した後の値になり、定着度の低下を見落とす

## 影響

- 途中のまとまりの集計結果の `regressed` は、前のまとまりの分析からの低下を表す。保存する分析ファイルの `regressed` は、再構築する前の分析からの低下を表す。
- 分析ファイルを手で編集して `last_job_id` を消すか、解析できなくすると、保存した後に止まった再構築の再実行は、作り直す。
