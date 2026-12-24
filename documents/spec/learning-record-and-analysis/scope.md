---
type: Specification
title: "学習記録・分析の目的とスコープ"
description: "学習記録・分析の仕様が扱う範囲（対象は C と Rust のレッスンの演習と生成問題で、C のレッスンは要素ごとの習熟レベルと問題生成には使わないこと）と、`claude -p` の呼び出し方とジョブキュー、データの使い道の参照先を定める。"
---

Claude Code 連携機能のうち「学習記録」「分析」に関する仕様を定める。
学習記録と分析の対象は、演習のあるレッスン（C と Rust）と生成問題とする。C のレッスンは要素を持たないので、学習記録の本文と、分析の総評・学習ペースには入るが、要素ごとの習熟レベルと、演習問題生成への推奨には入らない（[学習記録ファイル（records/*.md）](record-file.md)「C のレッスンの学習記録」、[分析ファイル（analysis/analysis.md）](analysis-file.md)「C のレッスンの学習記録の扱い」）。
`claude -p` の呼び出し方とジョブキューは [Claude Code 連携](../claude-integration/index.md) に、本仕様のデータを画面や問題生成でどう使うかは [画面仕様](../screens/index.md)・[演習問題生成](../exercise-generation/index.md) に定める。
