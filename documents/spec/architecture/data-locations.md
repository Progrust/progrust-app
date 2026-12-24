---
type: Specification
title: "データの保存場所"
description: "学習者データ（`{app_data_dir}`）とアプリ同梱データ（`{app_resources}`）のディレクトリ構成と、ファイルの書き込みの規則を定める。"
---

## 学習者データ（`{app_data_dir}`）

`{app_data_dir}` は Tauri の `app_data_dir()` とする。

```
{app_data_dir}/
├── settings.json                   # 設定（spec/screens/settings-screen.md）
├── progress.json                   # レッスンの進捗（spec/lesson-flow/progress.md）
├── drafts/                         # 下書き（spec/lesson-flow/drafts.md）
│   └── {lesson_id}.json
├── attempts/                       # 試行ログ（spec/learning-record-and-analysis/attempt-log.md）
│   └── {session_id}.json
├── records/                        # 学習記録（spec/learning-record-and-analysis/record-file.md）
│   └── {record_id}.md
├── analysis/                       # 分析ファイル（spec/learning-record-and-analysis/analysis-file.md）
│   ├── analysis.md
│   └── history/
│       └── analysis_{YYYYMMDDTHHMMSS}.md
├── generated/                      # 生成問題（spec/exercise-generation/storage.md）
│   └── {generation_id}/
├── jobs.json                       # AI ジョブキュー（spec/claude-integration/job-queue.md）
├── c-record-backfill.json          # C のレッスンの過去の記録ジョブを補い終えた印（spec/learning-record-and-analysis/attempt-log.md）
├── workspace/                      # ビルド・実行用の作業領域（spec/exercise-runner/crates-and-workspace.md）
└── logs/                           # アプリのログ（spec/non-functional/logging.md）
```

## アプリ同梱データ（`{app_resources}`）

読み取り専用。リポジトリ上の原本をビルド時にリソースとして同梱する。

- `content/` は、ビルドスクリプト（`src-tauri/build.rs`）が、リポジトリの `content/` から同梱するファイルだけを `src-tauri/gen/bundled/content/` に写し、Tauri がそれを `{app_resources}/content/` に入れる。写すときに、`.` で始まる名前のファイルとディレクトリ（`.DS_Store` など）も除く。
  - 教材を作るためだけのファイルは同梱しない。定型のセリフ（`content/phrases.md`。[定型のセリフ](../content-guidelines/phrases.md)）と、レッスンの設計メモ（`content/lessons/{lesson_id}/design.md`。[レッスンの設計メモ](../content-guidelines/design-notes.md)）である。
- `runner/` は、ビルドスクリプトが、リポジトリの `runner/` の `allowed-crates.toml` と `Cargo.lock` だけを `src-tauri/gen/bundled/runner/` に写し、Tauri がそれを `{app_resources}/runner/` に入れる。
- `prompts/` は、ビルドスクリプトが、リポジトリの `prompts/` の直下の `.md` のファイルだけを `src-tauri/gen/bundled/prompts/` に写し、Tauri がそれを `{app_resources}/prompts/` に入れる。
- `templates/` は、ビルドスクリプトが、リポジトリの `documents/spec/learning-record-and-analysis/templates/` の `record.md.tmpl` と `analysis.md.tmpl` だけを、`.tmpl` を取った名前で `src-tauri/gen/bundled/templates/` に写し、Tauri がそれを `{app_resources}/templates/` に入れる。
- `generation-rules/` は、ビルドスクリプトが、リポジトリの `documents/spec/` の 3 つの文書（`content-guidelines/exercise.md`、`content-guidelines/practice.md`、`curriculum/exercise-constraints.md`）だけを `src-tauri/gen/bundled/generation-rules/` に写し、Tauri がそれを `{app_resources}/generation-rules/` に入れる。問題生成の入力に使う（[演習問題生成で AI に渡す入力](../exercise-generation/ai-input.md)）。
- 開発時の起動（`npm run dev`）でも、同じものを読む。Tauri のビルドが、同梱するファイルを実行ファイルの隣に写し、そこが `{app_resources}` になる。
  - ビルドスクリプトは、Tauri のビルドが写す前に、前のビルドで実行ファイルの隣に写したもの（`content/`・`runner/`・`prompts/`・`templates/`・`generation-rules/`）を消す。リポジトリから消したファイル（消したレッスンなど）は、次のビルドで実行ファイルの隣からも消える。

```
{app_resources}/
├── content/                        # 教材（原本: リポジトリの content/。動画のコードと、動画が読み込む画像と、定型のセリフ（phrases.md）と、レッスンの設計メモ（lessons/{lesson_id}/design.md）を除く。動画の音声は含める（spec/architecture/responsibilities.md）。形式は spec/content-format/index.md）
├── templates/                      # 学習記録・分析のテンプレート（原本: リポジトリの documents/spec/learning-record-and-analysis/templates/ の record.md.tmpl と analysis.md.tmpl。同梱するときに .tmpl を取る）
│   ├── record.md
│   └── analysis.md
├── prompts/                        # AI への指示文（原本: リポジトリの prompts/。spec/claude-integration/prompts.md）
├── generation-rules/               # 問題生成の入力に使う文書（原本: リポジトリの documents/spec/ の 3 つの文書。spec/exercise-generation/ai-input.md）
│   ├── exercise.md                 #   原本: documents/spec/content-guidelines/exercise.md
│   ├── practice.md                 #   原本: documents/spec/content-guidelines/practice.md
│   └── exercise-constraints.md     #   原本: documents/spec/curriculum/exercise-constraints.md
└── runner/                         # 許可クレートの定義（原本: リポジトリの runner/。spec/exercise-runner/crates-and-workspace.md）
    ├── allowed-crates.toml
    └── Cargo.lock
```

## 書き込みの規則

- JSON・Markdown ファイルの書き込みは、一時ファイルに書いてからリネームする。
  - 一時ファイルは、書き込むファイルと同じディレクトリに、`.{ファイル名}.{プロセス ID}.tmp` の名前で置く。
- 同じファイルへの書き込みはバックエンド内で直列化する。
- アプリが管理する JSON ファイル（`settings.json`・`progress.json`・`jobs.json`）は `schema_version` を持つ。読み込めない場合は `.broken-{日時}` を付けてファイルを退避し、初期状態で作り直したうえで、トーストでユーザーに知らせる（[画面の通知（トースト）](../screens/notifications.md)）。退避したことは、ログにも記録する（[アプリのログ](../non-functional/logging.md)）。
  - 読み込めない場合とは、JSON として読めない（UTF-8 でない場合を含む）、そのファイルの形に合わない、`schema_version` が無い、`schema_version` がアプリの読める版（いまの版と、[データの互換性](../non-functional/data-compatibility.md) で変換する古い版）でない、のどれかである。
  - ファイルの読み込みそのものに失敗した場合（権限が無いなど）は、退避せず、失敗として扱う（コマンドのエラーは `io_error`。[コマンドとイベントの共通の決まり](commands/conventions.md)「エラー」）。
  - ファイルが無い場合は、初期状態として扱う。退避も通知もせず、ファイルは次に書き込むときに作る。
  - `{日時}` は、退避したときの現地時刻の `YYYYMMDDTHHMMSS` である（例: `progress.json.broken-20261123T142500`）。同じ名前のファイルが既にある場合は、後ろに `-2`、`-3`…を付けて、既にあるファイルを上書きしない。
- 分析ファイルの旧版（`analysis/history/analysis_{YYYYMMDDTHHMMSS}.md`）は、現在の `analysis.md` の中身をそのまま（解析できないものも）写して作り、`analysis.md` はその後に、一時ファイルからのリネームで書き換える。
  - `{YYYYMMDDTHHMMSS}` は、退避したときの現地時刻である。同じ名前のファイルが既にある場合は、`.md` の前に `-2`、`-3`…を付けて（例: `analysis_20261123T142500-2.md`）、既にあるファイルを上書きしない。
  - 直近の 20 件を残すとき（[学習記録・分析の AI ジョブ](../learning-record-and-analysis/ai-jobs.md)「分析セッション」）は、名前の日時と、付けた番号（付けていないものは 1）で新しさを比べる。名前がこの形に合わないファイルは、数えず、消さない。
- 生成問題の `meta.json`（`generated/{generation_id}/meta.json`）も `schema_version` を持つ。読み込めない場合（上と同じ条件）は、退避も作り直しもせず、その生成問題を無いものとして扱う（[生成問題の保存](../exercise-generation/storage.md)）。
- 下書き（`drafts/*.json`）と試行ログ（`attempts/*.json`）と `c-record-backfill.json` も `schema_version` を持つ。読み込めない場合（上と同じ条件）は、同じく `.broken-{日時}` を付けて退避する。ただし、作り直さずに、そのファイルが無いものとして扱う（[演習コードの下書き](../lesson-flow/drafts.md)、[試行ログ（attempts/*.json）](../learning-record-and-analysis/attempt-log.md)「読み込めない試行ログ」「C のレッスンの過去の試行セッション」）。下書きを退避したときはトーストで知らせ、試行ログと `c-record-backfill.json` を退避したときはログにだけ記録する。
