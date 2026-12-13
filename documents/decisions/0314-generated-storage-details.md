---
type: Decision
title: "ADR 0314"
description: "生成問題の meta.json に schema_version を持たせ、読み込めない meta.json の生成問題は無いものとして扱い、同じ秒の generation_id には -2 などを付け、lesson.json は chapter・tags・estimated_minutes を持たず、起動時にジョブの無い生成中の問題を失敗にし、生成中でない問題の generate ジョブは claude を呼ばずに終える"
---

- 日付: 2026-12-13
- 関連仕様: [生成問題の保存](../spec/exercise-generation/storage.md)、[データの保存場所](../spec/architecture/data-locations.md)「書き込みの規則」、[レッスン定義の形式（lesson.json）](../spec/content-format/lesson-json.md)
- 置き換え: なし

## 背景

M7 の実装計画を作るときに、生成問題の保存について、次のことが決まっていなかった。

- [データの互換性](../spec/non-functional/data-compatibility.md) は「アプリが管理するファイルはすべて `schema_version` を持つ」とするが、`meta.json` の形式には `schema_version` が無く、非機能要件の未決事項になっていた。読み込めない `meta.json` の扱いも無かった。
- `generation_id` は依頼した日時（秒まで）なので、同じ秒に 2 つ依頼すると重なる。
- `lesson.json` の `chapter` は「`chapters.json` と一致すること」とされ、生成問題には当てはまる章が無い。`estimated_minutes` も、生成問題には決める元が無い。
- `meta.json` を作ってから generate ジョブを登録するまでの間にアプリが止まったときや、`jobs.json` を読み込めずに作り直したときに、ジョブの無い「生成中」の問題が残る。

Claude が決めた。

## 決定

- `meta.json` に `schema_version`（いまは 1）を持たせる（[生成問題の保存](../spec/exercise-generation/storage.md)）。
  - 理由: データの互換性の決まりにそろえる。後で形式を変えるときに、古いファイルを見分けられる。
- 読み込めない `meta.json`（条件は `settings.json` などと同じ）の生成問題は、無いものとして扱い、退避も作り直しもしない（[データの保存場所](../spec/architecture/data-locations.md)「書き込みの規則」）。
  - 理由: `meta.json` には、作り直すときの初期状態が無い。退避すると、ディレクトリに `lesson.json` などだけが残り、かえって分かりにくい。生成問題は学習者が手で編集するものではないので、壊れるのはまれである。下書き・試行ログは退避する（[ADR 0207](0207-schema-version-for-drafts-and-attempt-logs.md)）が、退避しなくても、壊れた `meta.json` はその場に残るので、中身は失われず、手で直せる。
- 同じ秒の `generation_id` の生成問題が既にあるときは、`-2`、`-3`…を付ける（[生成問題の保存](../spec/exercise-generation/storage.md)）。
  - 理由: `.broken-{日時}` や分析ファイルの旧版の名前と同じ付け方にする。次の秒まで待つ案より単純で、依頼した日時を変えない。
- 生成問題の `lesson.json` は、`chapter`・`tags`・`estimated_minutes` を持たず、`id` を `gen-{generation_id}` にする（[レッスン定義の形式（lesson.json）](../spec/content-format/lesson-json.md)、[生成問題の保存](../spec/exercise-generation/storage.md)）。
  - 理由: 当てはまる値が無い項目に、作った値を入れない。生成問題の演習画面は章カラーを使わず墨色で表示し、所要時間も表示しない。
- `meta.json` の `status` は、generate ジョブが終わるまで（再実行を待つ間を含む）`generating` にし、ジョブが `done` になるときに `ready`、`failed` になるときに `failed` にする。起動時に、`generating` なのに generate ジョブが `jobs.json` に無い生成問題は、`failed`（「生成が中断されました」）にする（[生成問題の保存](../spec/exercise-generation/storage.md)）。
  - 理由: ジョブが無い問題は、もう生成されない。「生成中」のまま残ると、学習者は待ち続けることになる。失敗にすれば、「再生成」で作り直せる。
- generate ジョブは、実行を始めるときに `meta.json` を読み、`generating` でなければ `claude` を呼ばない。`ready` ならジョブを `done` にし、`failed`・無い・読み込めないときは、再実行せずに `failed` にする（[生成問題の保存](../spec/exercise-generation/storage.md)）。
  - 理由: 生成問題を保存した後、ジョブを `done` にする前にアプリが止まると、次の起動でジョブが `pending` に戻り、もう一度生成して、保存した問題を書き換えてしまう（学習記録の記録ジョブでの同じ問題は ADR 0303 で扱った）。`meta.json` が無い・読めないジョブは、何度再実行しても保存先が無い。

## 検討した他の案

- 案: 読み込めない `meta.json` を `.broken-{日時}` で退避する
  - 採用しなかった理由: 作り直す初期状態が無く、退避した後の生成問題のディレクトリの扱いが決まらない
- 案: 同じ秒の依頼は、次の秒まで待ってから ID を決める
  - 採用しなかった理由: 依頼した日時とずれる。待つ処理が要る
- 案: 生成問題の `lesson.json` の `chapter` に、選んだ要素の章を入れる
  - 採用しなかった理由: 要素は複数の章にまたがることがあり、選ばないこともある。章の色や番号を出す画面が、誤った章を表示する

## 影響

- `meta.json` を読む処理は、`schema_version` を確かめる。
- `lesson.json` を読む画面と処理は、`chapter` が無いことに備える。
