---
type: Decision
title: "ADR 0285"
description: "progrust-judge は、レッスンの言語を教材のディレクトリの chapters.json の章の language から決め、C のレッスンを判定するときだけ、アプリの検出から設定で指定したパスを除いた順（PATH → /usr/bin）で clang を探し、アプリの設定は読まない"
---

- 日付: 2026-11-29
- 関連仕様: [教材チェックツール](../spec/content-guidelines/check-tool.md)
- 置き換え: なし

## 背景

教材チェックツールの「模範解答」「初期コード」で、C のレッスンも `progrust-judge` が C の判定処理で判定すると決めていた（[教材チェックツール](../spec/content-guidelines/check-tool.md)、[ADR 0276](0276-skip-c-judging-outside-macos.md)）。実装計画 M5 のタスク（#310）で、これを作るときに、次の 2 つを決める必要があった。

- `progrust-judge` は、レッスンのディレクトリ（`--lesson`）と判定するファイル（`--files`）だけを受け取る。どこから、そのレッスンが C のレッスンだと知るか。
- C の判定に使う `clang` を、どこから探すか。アプリは、設定で指定したパス → `PATH` → `/usr/bin` の順に探す（[C のツール（clang）への依存](../spec/architecture/c-toolchain.md)「検出」）。設定で指定したパスは、学習者データ（`settings.json`）にある。

## 決定

以下は、どれも Claude が決めた。

- レッスンの言語は、`--lesson` のディレクトリの 2 つ上を教材のディレクトリとして、その `chapters.json` の、レッスンが属する章の `language` から、アプリと同じ部品で決める（[教材チェックツール](../spec/content-guidelines/check-tool.md)）。
  - 理由: レッスンの言語は、属する章の言語と定めている（[章とレッスンの並びの形式（chapters.json）](../spec/content-format/chapters-json.md)）。アプリの実行・提出も、同じように決める。教材チェックツールは、いつも `content/lessons/{lesson_id}/` を渡すので、2 つ上が教材のディレクトリになる。
- `clang` は、C のレッスンを判定するときだけ、アプリの検出と同じ部品で、設定で指定したパスを除いた順（`PATH` の各ディレクトリ → `/usr/bin`）に探す。アプリの設定は読まない（同上）。
  - 理由: [ADR 0208](0208-content-check-runs-judge-via-backend-cli.md) のとおり、教材チェックツールは開発者の学習者データを読み書きしない。作者の Mac では、`/usr/bin/clang` が使える（[ADR 0271](0271-do-not-detect-clang-without-command-line-tools.md)）。Rust のレッスンだけを判定するときに、`clang --version` を起動しない。

## 検討した他の案

- 案: レッスンの言語を、`lesson.json` の `chapter` の章 ID の形（`c{NN}` なら C）から決める
  - 採用しなかった理由: 章 ID の形と `language` の一致は教材チェックツールの「カリキュラム」が確かめるが、レッスンの言語を定めているのは `language` である。アプリと別の決め方にすると、食い違ったときに、アプリと判定の言語が変わりうる
- 案: `progrust-judge` に、レッスンの言語を渡す引数を足す
  - 採用しなかった理由: 起動のコマンドを変える必要があり、教材チェックツールが渡す言語と、教材の `chapters.json` の言語が食い違いうる
- 案: アプリの設定の `tool_paths.clang` も読む
  - 採用しなかった理由: 上の「決定」の理由のとおり、学習者データを読まない
- 案: `clang` のパスを渡す環境変数を足す
  - 採用しなかった理由: いまは、作者の Mac の `PATH` か `/usr/bin` で見つかる。要るようになったときに足せばよい

## 影響

- `progrust-judge` に渡すレッスンのディレクトリは、`{教材のディレクトリ}/lessons/{lesson_id}/` の形で、教材のディレクトリに `chapters.json` がある必要がある。テストでも、レッスンと一緒に `chapters.json` を作る。
- 設定で `clang` のパスを指定しないと見つからない環境では、教材チェックツールの C のレッスンの判定がエラーになる。
- 教材チェックツール（`tools/`）の側は、macOS でないときに判定しない C のレッスンを、これまでどおり章 ID の形で見分ける。章 ID の形と `language` が食い違う教材は「カリキュラム」がエラーにするので、2 つの見分け方は、エラーの無い教材では一致する。
