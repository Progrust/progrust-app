---
type: Decision
title: "ADR 0357"
description: "ビルドスクリプトが、Tauri のビルドの処理の前に、前のビルドで実行ファイルの隣に写した同梱データ（content/・runner/・prompts/・templates/・generation-rules/）を消し、リポジトリから消したファイルが開発時の起動のアプリに残らないようにする"
---

- 日付: 2026-12-20
- 関連仕様: [データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」
- 置き換え: なし

## 背景

開発時の起動（`npm run dev`）では、Tauri のビルドの処理（`tauri_build::build()`）が、写したディレクトリ（`src-tauri/gen/bundled/` の下）を実行ファイルの隣（`src-tauri/target/debug/` など）に写し、そこが `{app_resources}` になる（[ADR 0187](0187-stage-bundled-content-in-build-script.md)）。[ADR 0187](0187-stage-bundled-content-in-build-script.md) は、その「影響」で、実行ファイルの隣に写したファイルは `content/` から消しても消えないことを受け入れていた。

[ADR 0340](0340-remove-sample-lessons-before-making-content.md) で `content/lessons/` の 6 つの見本のレッスンを消した後も、`src-tauri/target/debug/content/lessons/` と `src-tauri/target/release/content/lessons/` に見本のレッスンが残り、2026-12-20 にビルドし直した開発時の起動のアプリに、見本のレッスンが表示された。ユーザーが、本番のレッスンを作るにあたって、残っている見本のレッスンをすべて消すように頼み、Claude が調べて分かった。

Claude は、tauri-build 2.7.6 の `copy_resources`（`src/lib.rs`）を読み、写したディレクトリのファイルを 1 つずつ上書きして写すだけで、写す先にある、写す元に無いファイルを消さないことを確かめた。これから本番のレッスンを作り、ID を変えたり消したりすると、同じことが起きる。

この判断は、Claude が技術的な判断として決めた。以下の理由は Claude が書いた。

## 決定

- ビルドスクリプト（`src-tauri/build.rs`）は、`tauri_build::build()` を呼ぶ前に、前のビルドで実行ファイルの隣に写したもの（`bundle.resources` の写す先の 5 つのディレクトリ）を消す（[データの保存場所](../spec/architecture/data-locations.md)「アプリ同梱データ（`{app_resources}`）」）。`tauri_build::build()` が、写したディレクトリから写し直す。
  - 理由: 「背景」のとおり、Tauri のビルドの処理は消さない。消してから写し直せば、実行ファイルの隣の中身が、写したディレクトリの中身と必ず同じになる。
- 実行ファイルを置くディレクトリは、ビルドスクリプトの `OUT_DIR` を上にたどり、`build` という名前のディレクトリの親とする。
  - 理由: tauri-build も同じ求め方で写す先を決めている（`target_dir_from_out_dir`）。同じ求め方なら、Tauri が写す先と、消す先が食い違わない。
- 消すのは、ビルドスクリプトが実行し直されるとき（写す元のファイルが変わったときなど）だけである。
  - 理由: ビルドスクリプトが実行されないときは、`tauri_build::build()` も写さないので、消すと写し直されずに無くなる。

## 検討した他の案

- 案: 実行ファイルの隣の中身を、写したディレクトリと比べ、写したディレクトリに無いファイルだけを消す
  - 採用しなかった理由: 消してから写し直すのと結果は同じで、比べる処理のぶん複雑になる。同梱データは小さく、写し直しにかかる時間は問題にならない
- 案: 古いものが残ったときに、手で `src-tauri/target/` の該当するディレクトリを消すか、`cargo clean` する
  - 採用しなかった理由: 残っていることに気づきにくい。今回も、見本を消した翌日のビルドで、見本が表示されて分かった

## 影響

- リポジトリから消したファイル（消したレッスンなど）は、次のビルドで実行ファイルの隣からも消える。[ADR 0187](0187-stage-bundled-content-in-build-script.md) の「影響」の、実行ファイルの隣に写したファイルは消えないという点は、当てはまらなくなる。
- ビルドスクリプトが実行し直されるたびに、同梱データを丸ごと写し直す。
- 本番ビルド（`npm run build`）の `.app` には、もともと写したディレクトリの中身が入る。この判断は、`src-tauri/target/release/` の実行ファイルの隣に写すものにも同じように働く。
