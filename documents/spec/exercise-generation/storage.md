---
type: Specification
title: "生成問題の保存"
description: "`generation_id` の決め方（同じ秒に重なったときを含む）、`generated/{generation_id}/` に保存するファイルの構成と `lesson.json` の項目、`meta.json` のフィールド（`schema_version` を含む）と `status` の値と移り変わり（ジョブが `failed` になったときの `error` と、`jobs.json` より先に書くこと）、generate ジョブを始めるときに生成中でない問題の扱い、起動時にジョブの無い生成中の問題の扱い（起動した後に依頼した問題を除くこと）、読み込めない `meta.json` の扱いと、ファイルとして読めない生成問題の扱い（生成問題一覧から外し、ほかの生成問題を扱うこと）を定める。"
---

`generation_id` は生成を依頼した日時（現地時刻）`YYYYMMDDTHHMMSS` とする。同じ秒の `generation_id` の生成問題が既にある（`generated/` に同じ名前のディレクトリがある）ときは、後ろに `-2`、`-3`…を付けて、まだ無い ID にする（例: `20261031T140000-2`）。レッスン ID として扱うときは `gen-{generation_id}` とする。

```
generated/{generation_id}/
├── meta.json
├── lesson.json        # spec/content-format/lesson-json.md の形式（kind は generated）。ready になるときに書く
└── exercise/          # spec/content-format/exercise.md の形式。ready になるときに書く
```

- `lesson.json` と `exercise/` は、生成した問題が検証に通ったときに、AI の出力（[演習問題生成の出力と検証](output-and-validation.md)「出力形式」）から書く。`lesson.json` の `id` は `gen-{generation_id}`、`kind` は `generated` にし、`title`・`summary`・`primary_elements`・`secondary_elements` と `exercise` の各項目（`layout`・`judge`・`dependencies`・`readonly_files`・`case_labels`）は出力の同名の項目にする。`chapter`・`tags`・`estimated_minutes` は書かない（[レッスン定義の形式（lesson.json）](../content-format/lesson-json.md)）。

`meta.json`:

```json
{
  "schema_version": 1,
  "generation_id": "20261031T140000",
  "status": "ready",
  "settings": {
    "focus_weak": true,
    "elements": ["ownership.move"],
    "difficulty": 2,
    "message": ""
  },
  "created_at": "2026-10-31T14:00:00+09:00",
  "ready_at": "2026-10-31T14:02:10+09:00",
  "title": "在庫リストの集計",
  "summary": "所有権を意識しながらベクタを集計する",
  "error": null,
  "completion_count": 0,
  "last_completed_at": null,
  "last_passed_session_id": null
}
```

| フィールド | 説明 |
|---|---|
| `schema_version` | ファイルの形式のバージョン（[データの保存場所](../architecture/data-locations.md)「書き込みの規則」） |
| `status` | `generating` / `ready` / `failed`。`generating` は、generate ジョブが終わるまで（ジョブが再実行を待つ間を含む）。ジョブが `done` になるときに `ready`、`failed` になるときに `failed` にする。`failed` にするのは `generating` のときだけで、`ready`・`failed` の生成問題は、ジョブが `failed` になっても変えない |
| `error` | `failed` のときの理由（検証で失敗した項目など）。それ以外は `null`。ジョブが `failed` になったときは、ジョブの `last_error` の `detail` を書き、`detail` が無ければ、`category` の表示の文（[AI 呼び出しのエラーの分類と表示](../claude-integration/errors.md)「分類」。出力不正は「生成した問題が検証に通りませんでした」）を書く |
| `completion_count` 〜 `last_passed_session_id` | [進捗（progress.json）](../lesson-flow/progress.md) の同名の項目と同じ意味 |

- generate ジョブが `failed` になるときは、`jobs.json` にジョブの `failed` を書く前に、`meta.json` を `failed` にする。`meta.json` をファイルとして読めない（読み込みの権限が無いなど）ときは、`meta.json` を変えずに、ジョブを `failed` にする。
- generate ジョブは、実行を始めるときに `meta.json` を読む。`status` が `generating` でなければ、`claude` を呼ばずに終える。`ready`（保存した後、ジョブを `done` にする前にアプリが止まったとき）ならジョブを `done` にし、`failed` か、`meta.json` が無いか読み込めないときは、再実行せずにジョブを `failed` にする。`meta.json` をファイルとして読めない（読み込みの権限が無いなど）ときは、ジョブの通常のリトライに従う。
- 起動時に、`status` が `generating` で、`jobs.json` にその `generation_id` の generate ジョブ（状態を問わない）が無い生成問題は、`status` を `failed`、`error` を「生成が中断されました」にする。起動時の `jobs.json` の整え（[ジョブキュー（jobs.json）](../claude-integration/job-queue.md)「起動時」）の後に行い、対象は、整えを始めた時刻の秒より前に依頼した（`created_at` の）生成問題だけとする。
- 学習履歴をすべてリセットしたときの扱いは [設定画面と settings.json](../screens/settings-screen.md)「設定項目」にある。
- `meta.json` を読み込めない生成問題（読み込めない場合の条件は [データの保存場所](../architecture/data-locations.md)「書き込みの規則」と同じ）は、無いものとして扱う。生成問題一覧に出さず、レッスン ID で開こうとしたときは、無い生成問題と同じにする。ファイルの退避も、作り直しもしない。
- `meta.json` か `lesson.json` をファイルとして読めない（読み込みの権限が無い、その場所にディレクトリがあるなど）生成問題は、生成問題一覧に出さず、ほかの生成問題を出す。起動時の整え（上）と、学習履歴のリセットと、問題生成の入力の直近の生成問題（[演習問題生成で AI に渡す入力](ai-input.md)）でも、その生成問題を飛ばして、ほかの生成問題を扱う。学習履歴のリセットは、ほかの生成問題を書き換えてから、失敗として扱う。レッスン ID で開こうとしたときは、ファイルの読み込みの失敗として扱う（[データの保存場所](../architecture/data-locations.md)「書き込みの規則」）。
