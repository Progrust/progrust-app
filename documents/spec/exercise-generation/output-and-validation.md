---
type: Specification
title: "演習問題生成の出力と検証"
description: "AI に出力させる JSON の形式、出力の検証項目、検証の段階の順、検証に失敗したときの修正依頼（最大 2 回）と `failed` の扱い、`cargo` が見つからないときの扱い、検証のビルドが初回準備のやり直しが要る失敗になったときの扱いを定める。"
---

## 出力形式

JSON オブジェクト 1 つを出力させる（コードフェンスで囲まれていた場合はアプリが除去する）。

```json
{
  "title": "在庫リストの集計",
  "summary": "所有権を意識しながらベクタを集計する",
  "primary_elements": ["ownership.move"],
  "secondary_elements": ["vec.basic"],
  "layout": "single",
  "judge": { "mode": "stdout", "target": "src/main.rs" },
  "dependencies": [],
  "readonly_files": [],
  "case_labels": {},
  "problem_md": "## 問題\n...",
  "explanation_md": "## 考え方\n...",
  "starter_files": { "src/main.rs": "..." },
  "solution_files": { "src/main.rs": "..." },
  "cases": [ { "name": "...", "stdin": "...", "expected_stdout": "..." } ],
  "judge_tests_rs": null
}
```

各フィールドの意味は [レッスン定義の形式（lesson.json）](../content-format/lesson-json.md)・[演習のファイル形式](../content-format/exercise.md) の同名の項目と同じ。`cases` は `stdout` 方式、`judge_tests_rs` は `test` 方式で使う。

- 必須フィールドは、上のすべてのフィールドと、`judge` の `mode`・`target` である。ただし、`cases` は `stdout` 方式でだけ、`judge_tests_rs` は `test` 方式でだけ必須とし、使わない方式では、無くても `null` でもよい。値が `null` の必須フィールドは、無いものとして扱う。
- `judge` には、`test` 方式のときだけ、`min_learner_tests` を書いてもよい。`stdout` 方式の `min_learner_tests` は使わない。
- 上に無いフィールドは無視する。
- 必須フィールドが無いときは、無いフィールドをすべて、検証の結果に挙げる。

## 検証

1. JSON として解析でき、必須フィールドがそろっている。
2. 要素 ID が要素マスタに存在し、`primary_elements` が 1〜2 件で（[レッスン定義の形式（lesson.json）](../content-format/lesson-json.md)）、選択した要素がすべて `primary_elements` か `secondary_elements` に含まれている。
3. `dependencies` が許可クレートの一覧にある。
4. ファイルパスが [実行・提出時のプロジェクトの組み立て](../exercise-runner/project-assembly.md) の条件を満たし、`src/main.rs` がある。`layout`・`judge`・`readonly_files` が [レッスン定義の形式（lesson.json）](../content-format/lesson-json.md) の決まりに合う（`layout` が `single` のときは、初期コードと模範解答のファイルが `src/main.rs` だけで、`readonly_files` が空。`multi` のときは、`readonly_files` のパスが初期コードのファイルにある。`judge.target` は、`test` 方式では `src/main.rs` か `src/lib.rs` で、そのファイルがあり、`stdout` 方式では `src/main.rs`）。
5. 問題文・解説に必須の見出し（[演習のファイル形式](../content-format/exercise.md)「問題文（problem.md）」・[演習のファイル形式](../content-format/exercise.md)「解説（explanation.md）」）がある。
6. テストケースが 3 件以上ある。
7. 模範解答が判定ですべてのテストケースに通る。
8. 初期コードが判定で正解にならず、`compile_error` にもならない（`test` 方式では、隠しテストと合わせてビルドが通る）。
9. `layout` が `multi` のとき、学習者が ch10-04（モジュールをファイルに分ける）を完了している。

- 2 の要素マスタには、廃止した要素 ID（`deprecated`）も含める。
- 4 の `test` 方式の `judge.target` のファイルは、初期コードと模範解答の両方にあること。
- 5 の問題文の `## 入力` は、`stdout` 方式で、標準入力が空でないテストケースがあるときだけ必須とする。`## 制約` は必須でない。
- 6 のテストケースは、`stdout` 方式では `cases` の件数、`test` 方式では `judge_tests_rs` の `#[test]` の関数の数とする。`#[test]` の後に、ほかの属性と行コメントを挟んで、`fn` か `pub fn` と関数名が続くものを 1 件と数える。`min_learner_tests` の学習者のテストは数えない。
- 2〜6 と 9 は、最初に外れた条件で止めず、外れた条件をすべて検証の結果に挙げる。
- 1 で外れたときは 2〜9 を、2〜6 か 9 で外れたときは 7・8 を行わず、それまでに外れた項目を検証の結果にする。

7・8 の判定は [コード実行・判定](../exercise-runner/index.md) の Rust の演習の判定処理を使い、`workspace/validate/` で行う（[実行・提出時のプロジェクトの組み立て](../exercise-runner/project-assembly.md)「生成問題の検証（validate/）」）。

- 7 で模範解答が通らなくても、8 の初期コードを判定し、7・8 の外れた項目をどちらも検証の結果に挙げる。検証の結果には、模範解答のビルドの出力（コンパイルエラー）と通らなかったテストケース（入力・期待する出力・実際の出力、panic メッセージなど）、初期コードが正解になったこと、初期コードのビルドの出力を入れる。

## 検証に失敗した場合

- 修正を依頼する。修正は最大 2 回とする。修正の依頼では、次を AI に渡し、修正版を出力形式どおりに出力させる。
  1. 修正の依頼の指示文（`prompts/generate-fix.md`）
  2. 最初の生成で渡した入力（[演習問題生成で AI に渡す入力](ai-input.md)）
  3. 前回の出力
  4. 検証の結果（失敗した項目と内容。コンパイルエラー、失敗したテストケースなど）
- 修正しても検証に通らない場合は、ジョブを `failed` とする（リトライはしない）。ジョブの `last_error` の `detail`（[ジョブキュー（jobs.json）](../claude-integration/job-queue.md)）は、1 行目を「修正を 2 回依頼しても、生成した問題が検証に通りませんでした。」とし、2 行目から最後の検証の結果を書く。アプリのログには 1 行目だけを書く（[アプリのログ](../non-functional/logging.md)「記録する内容」）。
- `claude` の呼び出し自体が失敗した場合（タイムアウトなど）は、通常のジョブのリトライ（[ジョブキュー（jobs.json）](../claude-integration/job-queue.md)）に従う。
- `cargo` が見つからないときは、生成を受け付けない（[問題生成のコマンド](../architecture/commands/generation.md)「request_generation」）。受け付けた後に `cargo` が見つからなくなった場合（設定で別のパスを指定して再検出したときなど）は、7・8 の判定ができないので、`claude` を呼ばずにジョブを失敗とし、通常のジョブのリトライに従う。

## 初回準備のやり直しが要る失敗になった場合

検証の 7・8 のビルドが、[許可クレートと作業領域](../exercise-runner/crates-and-workspace.md)「初回準備のやり直しが要る失敗」に当てはまった場合は、次のようにする。

- 検証の失敗としない。AI に修正を依頼せず、修正の回数（最大 2 回）にも数えない。
- 初回準備が終わるのを待ち、同じ出力について、検証を 1 からやり直す。待つ間、ジョブは `running` のままにする。初回準備が失敗したときは、成功するまで待つ。
- やり直した検証のビルドが、もう一度同じ失敗に当てはまったときは、ジョブを `failed` とする（リトライはしない）。
  - 「もう一度」は、1 つの出力の検証ごとに数える。修正の依頼で得た出力は、改めて数える。
  - 許可クレートを使う問題で、初回準備が済んでいないために判定を始めず、初回準備を待った（[許可クレートと作業領域](../exercise-runner/crates-and-workspace.md)「準備中・失敗時の動作」）後の検証は、やり直した検証として数えない。
