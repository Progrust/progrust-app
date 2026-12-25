---
type: Specification
title: "教材チェックツール"
description: "`tools/` の教材チェックツールで検証するチェック項目（エラーとして扱うもの。C の章・C のレッスンの検査と、訳語の表の形式の検査を含む）と、「模範解答」「初期コード」をアプリと同じ判定処理（バックエンドの判定のコマンドラインのプログラム。C のレッスンは C の判定処理）で判定する方法、macOS でないときに C のレッスンを判定しないこと、判定のプログラムがレッスンの言語を決める方法と `clang` を探す順、準備中のレッスンの扱い、前に通ったときから変わっていないレッスンの判定と描画を省くための検査の記録（省く条件、記録する時、置き場所、すべて検査し直す `--all`）、警告として扱う項目（動画の長さ、文の長さ、読み、判定しなかった C のレッスン）を定める。"
---

`tools/` に教材チェックツールを用意し、教材を追加・変更したときと、動画の共通部品か動画のデザインシステムを変えたときに実行する（[テストの方針](../non-functional/testing.md)「実行するとき」）。CI では実行しない。実行するコマンドは `npm run content:check`（[開発環境と依存の版](../architecture/development-environment.md)「開発で使うコマンド」）とする。動画のコードの型は、このツールでは検査せず、`npm run lint` の型検査で検査する（[開発環境と依存の版](../architecture/development-environment.md)「lint と整形」）。検査の全体には、時間の上限を設けない。

| チェック項目 | 内容 |
|---|---|
| カリキュラム | `chapters.json` の章の並び（C の章を含む）、各章の ID・タイトル・説明、レッスンの並びと、章末復習レッスン以外の各レッスンの `lesson.json` の `title` が [章とレッスンの一覧](../curriculum/chapters/index.md) と一致する。`chapters.json` の章の `language` が、同じ一覧の章 ID が表す言語（`c{NN}` なら C、`ch{NN}` なら Rust）と一致し、C の章がすべて Rust の章より前にある。`lesson.json` の `kind` が `video_only` のレッスンが、同じ一覧で動画のみのレッスンと定めたレッスンと一致する。`kind` が `lesson` の各 Rust のレッスンの `lesson.json` の `primary_elements` が、同じ一覧の「主要素」と一致する（C のレッスンは要素を持たないので照合しない） |
| 構成 | `chapters.json` の全レッスンのディレクトリと必要なファイルが存在する。章末復習レッスン以外は、`video/` に `script.json`・`index.tsx`・`durations.json` と、すべての文の音声ファイルがある。動画のみのレッスンには `exercise/` がない。C のレッスンの演習は `starter/main.c`・`solution/main.c`・`cases.json` だけを持ち、`judge_tests.rs` と、`starter/`・`solution/` の `main.c` 以外のファイル（`src/`・`Cargo.toml` など）を持たない |
| 定義 | `lesson.json` が [レッスン定義の形式（lesson.json）](../content-format/lesson-json.md) の形式に合っている。C のレッスンの `lesson.json` が、同じ文書「C のレッスン」の決まり（`primary_elements`・`secondary_elements` が空、`exercise` が `layout` は `single`・`judge.mode` は `stdout`・`judge.target` は `main.c` など）に合っている。要素 ID が要素マスタに存在する |
| 既習要素 | Rust のレッスンの `secondary_elements` の各要素が、そのレッスンにとって既習の要素である |
| 要素マスタ | `deprecated` でない要素は、いずれかの Rust のレッスンの `primary_elements` に含まれている |
| 要素と一覧 | 要素マスタの `id` が [要素の分け方と要素 ID の付け方](elements.md)「要素 ID」の形式に合い、重複がない。[章とレッスンの一覧](../curriculum/chapters/index.md) の「主要素」の要素 ID が、すべて要素マスタにあり、`deprecated` でない。`deprecated` でない要素は、一覧のいずれかのレッスンの「主要素」にあり、`chapter` が、一覧の学習順で最初にその要素を「主要素」とするレッスンの章と一致する |
| 章末復習の主要素 | Rust の章の章末復習レッスンの `primary_elements` の各要素が、[章とレッスンの一覧](../curriculum/chapters/index.md) で、その章のレッスンの「主要素」になっている |
| 訳語の表 | `content/terms.json` が [訳語の表の形式（terms.json）](../content-format/terms-json.md) の形式に合い、`term` に重複がない |
| 台本 | `script.json` が [動画の台本（script.json）](../content-format/video/script-json.md) の形式に合っている（ID の重複がないこと、文の並び、`say` が 140 字以下であることを含む）。`code_blocks` が [動画でのコードの表示](../content-format/video/code-display.md) の行番号と Diff の決まりに合っている。`index.tsx` のシーンが台本の `scenes` と一致する |
| 音声 | すべての文に音声ファイルがあり、`durations.json` の `say`・`voice` が、台本の `say`・`content/voice.json` と同じである。台本にない文の音声ファイルと記録がない |
| lint | 動画のコードが [動画のコードの禁止事項](../content-format/video/prohibited-code.md) に違反していない |
| 描画 | すべてのシーンをエラーなく描画できる。シーンごとに、最初のフレーム、各文の開始位置のフレーム、最後のフレームを描画する。台本にない文やほかのシーンの文を指す合図（[動画のタイムラインと合図](../content-format/video/timeline-and-cues.md)）と、制約に違反する `CodeBlock` の指定（[動画でのコードの表示](../content-format/video/code-display.md)）は、ここでエラーになる。描画時の例外と、ブラウザの console に出たエラーを、エラーにする（console の警告はエラーにしない）。見つかるのは、描画したフレームで実行された処理のエラーだけである |
| 表紙 | 最初のシーンが `LessonTitle` を 1 つ表示する（[動画のシーンの書き方](../content-format/video/scenes.md)）。最初のシーンの、「描画」で描画したフレームごとに、表示している `LessonTitle` を数える。どのフレームでも表示していないときと、2 つ以上表示しているフレームがあるときに、エラーになる |
| 問題文・解説 | [演習のファイル形式](../content-format/exercise.md)「問題文（problem.md）」・[演習のファイル形式](../content-format/exercise.md)「解説（explanation.md）」 の必須見出しがある（C の演習も同じ） |
| 模範解答 | 模範解答が判定ですべてのテストケースに通る（[コード実行・判定](../exercise-runner/index.md) の判定処理を使う。C のレッスンは、メモリの検査でも誤りが無いこと） |
| 初期コード | 初期コードが判定で正解にならない |
| テストケース | Rust の演習は [演習の作成ルール](exercise.md)「テストケース」に、C の演習は [C の章の教材の作成ルール](c-lessons.md) に定めた件数以上ある。`test` 方式では `case_labels` のキーが `judge_tests.rs` のテスト関数名と一致する |
| クレート | Rust のレッスンの `dependencies` が許可クレートの一覧にある |

「問題文・解説」「模範解答」「初期コード」「テストケース」「クレート」は、動画のみのレッスンでは検査しない。「既習要素」「要素マスタ」「要素と一覧」「章末復習の主要素」は、Rust のレッスンについてだけ検査し、C のレッスンでは行わない。「クレート」は、C のレッスンでは行わない。

「模範解答」「初期コード」は、アプリと同じ判定処理（[コード実行・判定](../exercise-runner/index.md)）で判定する。判定処理は、バックエンド（`src-tauri/`）のクレートに置いた、判定だけを行うコマンドラインのプログラムとして動かす。C のレッスンの「模範解答」「初期コード」も、同じプログラムが、C の判定処理（[C のコードの提出（submit）](../exercise-runner/c-submit.md)）で判定する。

- プログラムの名前は `progrust-judge`（`src-tauri/src/bin/progrust-judge.rs`）とする。Cargo の feature `content-check` を付けたときだけビルドし、アプリの `.app` には入れない。
- 教材チェックツールは、このプログラムを、はじめて判定するときに `cargo build --manifest-path src-tauri/Cargo.toml --locked --features content-check --bin progrust-judge` で 1 回だけビルドし、できた実行ファイルを、自分だけの一時ディレクトリに写す。判定のたびに、写したものを `--lesson {レッスンのディレクトリ} --files {solution か starter}` を付けて起動し、判定結果を JSON で標準出力から受け取る。すべての判定が終わったら、写したものを消す。`src-tauri/target/` の実行ファイルは、ほかの `cargo` が置き直すことがあるので、直接は起動しない。演習のあるレッスンごとに、模範解答、初期コードの順に、1 つずつ判定する。
- C のレッスンの判定の作業領域は、Rust の判定の作業領域とは別のディレクトリにする（[C の演習の作業領域とビルド](../exercise-runner/c-project-assembly.md)）。C のレッスンの判定には、`clang` が使える macOS が要る。メモリリークの検査（[C のコードの提出（submit）](../exercise-runner/c-submit.md)「メモリリークの検査」）は、macOS でだけ行える。
- 教材チェックツールは、macOS でないときは、C のレッスンの「模範解答」「初期コード」の判定を行わず、`progrust-judge` も起動しない。行わなかったレッスンは、警告の「C の判定」に出す。macOS で `clang` が見つからないときは、判定を行わずに、その検査のエラーにする。
- `progrust-judge` は、レッスンの言語を、`--lesson` のディレクトリの 2 つ上を教材のディレクトリとして、その `chapters.json` の、レッスンが属する章の `language` から決める（[章とレッスンの並びの形式（chapters.json）](../content-format/chapters-json.md)）。
- `progrust-judge` は、C のレッスンを判定するときだけ、`clang` を探す。探す順は、アプリの検出（[C のツール（clang）への依存](../architecture/c-toolchain.md)「検出」）から、設定で指定したパスを除いたもの（`PATH` の各ディレクトリ → `/usr/bin`）とする。アプリの設定（`settings.json`）は読まない。
- 判定の作業領域は、アプリの学習者データ（`{app_data_dir}`）ではなく、`src-tauri/target/` の下の教材チェックツール専用のディレクトリ（`src-tauri/target/content-check/`）にする。ビルド先の分け方（`target/`・`target-std/`）は、アプリの作業領域（[許可クレートと作業領域](../exercise-runner/crates-and-workspace.md)「作業領域」）と同じにする。
- 同じ判定の作業領域で、判定を同時に 2 つ動かさない。`progrust-judge` は、作業領域の直下の `content-check.lock` のロックを取ってから判定し、ほかが持っているときは、標準エラー出力にその旨を書き、外れるまで待つ。作業領域を作れないときは、ロックを取らずに判定に進み、その検査のエラーにする。
- 判定は、学習者の提出（[コードの提出（submit）](../exercise-runner/submit.md)）と同じ手順・制限値で行う。判定結果の `status` が `passed` なら「模範解答」は通り、「初期コード」はエラーになる。
- C のレッスンの判定結果の JSON は、同じ形に加えて、`memory_error` のテストケースの `detail`（`kind`・`location`・`report`）を含む。「模範解答」のエラーには、`memory_error` のテストケースの `kind` と `location` を入れる。
- 判定結果の JSON は、提出の判定結果（[コードの提出（submit）](../exercise-runner/submit.md)「判定結果」）の `status`・`passed`・`total`・`cases` に、ビルドの出力（ANSI エスケープを除いたもの）の `build_output` を足したものとする。「模範解答」のエラーには、判定結果の要約（`status`、通過数、失敗したテストケース、最初に失敗したテストケースの `detail`）と、`compile_error` ではビルドの出力の先頭を入れる。
- プログラムをビルドできなかったときと、プログラムが判定結果を返さなかったとき（0 以外の終了コードで終わった、JSON を読めない、など）は、その検査（「模範解答」か「初期コード」）のエラーにする。
- 許可クレートを使う演習（`lesson.json` の `exercise.dependencies` が空でない演習）を判定するときは、`progrust-judge` が、判定の前に、判定の作業領域で初回準備（[許可クレートと作業領域](../exercise-runner/crates-and-workspace.md)「初回準備」）の「実行する条件」を判定し、当てはまれば同じ手順で初回準備をする。初回準備にはネットワークが要る。判定の作業領域の初回準備では、手順の 4（`target-validate/` の複製）を行わない。教材チェックツールは生成問題の検証をしないからである。初回準備が失敗したときは、判定結果を返さずに 0 以外の終了コードで終わり、その検査のエラーになる。判定のビルドは、アプリと同じく `--offline` で行う。
- 判定のビルドが、初回準備のやり直しが要る失敗（[許可クレートと作業領域](../exercise-runner/crates-and-workspace.md)「初回準備のやり直しが要る失敗」）になったときは、`progrust-judge` は、判定の作業領域の `prepared.json` の `status` を `failed` にし、初回準備をやり直してから、1 回だけ判定し直す。やり直した初回準備が失敗したときと、また同じ失敗になったときは、判定結果を返さずに 0 以外の終了コードで終わり、その検査のエラーになる。

「描画」「表紙」は、レッスンを 2 本まで、フレームを 4 枚まで（CPU のコアが 8 個より少ないときは、その半分まで）、並べて描画する。結果は、`chapters.json` のレッスンの順に出す。

準備中のレッスン（[章とレッスンの並びの形式（chapters.json）](../content-format/chapters-json.md)「準備中のレッスン」）は、次のように扱う。

- 「カリキュラム」のうち、`chapters.json` と [章とレッスンの一覧](../curriculum/chapters/index.md) の照合は、準備中のレッスンも対象にする。`lesson.json` の `title`・`kind`・`primary_elements` の照合と、ほかの項目は、準備中のレッスンを検査しない。
- 「要素マスタ」は、準備中のレッスンが 1 つでもある間は検査しない。
- 「要素と一覧」は、`lesson.json` を使わないので、準備中のレッスンがあっても検査する。

## 検査の記録

時間のかかる「模範解答」「初期コード」（判定）と「描画」「表紙」（描画）は、レッスンごとに、エラーなく通ったことを記録し、結果を決めるものが前に通ったときから何も変わっていないレッスンでは省く。ほかの項目は、毎回すべてのレッスンで検査する。

- 結果を決めるものは、次のとおりとする。どれか 1 つでも変わったら、検査し直す。

  | 検査 | 結果を決めるもの |
  |---|---|
  | 判定 | そのレッスンの `lesson.json` と `exercise/` のすべてのファイル、レッスンの属する章、バックエンドのソース（`src-tauri/` の `src/`・`Cargo.toml`・`Cargo.lock`・`build.rs`）、`runner/`、`rustc` と `clang` の版、OS の版、判定の検査のプログラム |
  | 描画 | 動画のコードをまとめるとき（バンドル）に読んだすべてのファイル（レッスンの動画のコード、`src/video/` などの共通部品、デザインシステムの CSS）、探したが無かったファイル（後からできると、読むファイルが変わりうる）、動画に渡す値（台本、音声の長さ、合図の参照、`lesson.json`、`chapters.json`）、`tsconfig.json`、入っている npm の依存の版、Node.js の版、描画の検査のプログラム |

  - 描画で読んだファイルは、人が一覧を書かずに、バンドラー（webpack）が記録したものを使う。`tsconfig.json` は、バンドラーが読むのに記録しないので、別に加える。検査のプログラムは、入口のファイルから import をたどって届くファイルとする。
  - 変わったかどうかは、ファイルの中身のハッシュで決める。更新の日時では決めない。
- 記録するのは、その検査のエラーが 0 件だったレッスンだけにする。エラーのあるレッスンと、macOS でないために判定しなかった C のレッスンは、記録せず、毎回検査する。
- 検査の間に、読んだファイルか演習のファイルが変わったレッスンは、記録しない。
- 記録は、1 つのレッスンの検査が終わるたびに書く。途中で止めたときは、次の実行で、残りのレッスンから続ける。
- 記録は `src-tauri/target/content-check-results/` に置き、git に入れない。消してよい。記録が無いとき・読めないときは、検査し直す。中のパスは、リポジトリのルートからの相対パスにする。別の作業ツリーに写しても使えるようにするためである。
- `npm run content:check -- --all` は、記録があっても、すべてのレッスンを検査し直す。
- `--content` で別の教材のディレクトリを指したときは、記録を使わない。
- 省いたレッスンの数と、検査の進みを、標準エラー出力に出す。

## 警告

次の項目は警告とする。警告は結果に表示し、エラーにしない（終了コードを 0 以外にしない）。

| 警告の項目 | 内容 |
|---|---|
| 動画の長さ | 動画の長さ（[動画のタイムラインと合図](../content-format/video/timeline-and-cues.md)）が 1〜5 分の範囲にない |
| 文の長さ | `text` が 60 字を超える文がある |
| 読み | `say` に、読みの対応表（`content/readings.json`）の語がそのまま残っている |
| C の判定 | macOS でないので、C のレッスンの「模範解答」「初期コード」を判定しなかった。判定しなかったレッスンの ID を出す |
