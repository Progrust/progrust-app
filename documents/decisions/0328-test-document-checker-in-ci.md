---
type: Decision
title: "ADR 0328"
description: "ドキュメントの検査のスクリプトに、一時ディレクトリの小さなバンドルを検査する unittest のテストを置き、スクリプトを変えたときと CI で実行し、テストのファイルを実装のループが変えないパスにする"
---

- 日付: 2026-12-15
- 関連仕様: [ドキュメントの検査](../conventions/checks.md)「テスト」、[テストの方針](../spec/non-functional/testing.md)、[実装のループ](../conventions/implementation-loop.md)「保護するパス」
- 置き換え: なし

## 背景

ドキュメントの検査のスクリプト（`tools/check-documents.py`。[ADR 0085](0085-check-documents-with-own-checker.md)）には、自動のテストが無かった。規則を足したり直したりしたときは、試しの文書の束を手で作って確かめるしかなかった。2026-12-15 に規則 `spec-to-decision` を足したときも、そうした（[ADR 0326](0326-check-spec-to-decision-references.md) の「影響」）。リポジトリの `documents/` に違反が無い規則は、スクリプトを実行しても指摘が 0 件で、規則が効いているかの確かめにならない。Issue #451 は、これを問題として挙げた。

2026-12-15、ユーザーが、保留以外の AI起票の Issue をすべて対応するように頼み、Claude が Issue #451 を直した。この判断は、アプリの操作感に関わらない技術的な判断で、`CLAUDE.md` はそのような判断を Claude に任せている。以下の決定と理由は、Claude の判断である。

## 決定

- テストを `tools/tests/test_check_documents.py` に、Python の `unittest` で置く。テストは、一時ディレクトリに小さな OKF のバンドルを作り、スクリプトを別のプロセスで実行して、指摘の規則名と場所を確かめる（[ドキュメントの検査](../conventions/checks.md)「テスト」）。
  - 理由: スクリプトは標準ライブラリだけで動く Python で、秘密の情報の検査のテスト（`tools/tests/test_check_secrets.py`）と同じ形にそろえられる。出力（`パス:行: 規則名: 説明`）と終了コードは、運用ルールで決めた形なので、それを確かめれば、作りを変えてもテストを書き直さずに済む。
- `tools/check-documents.py` を変えたときと、CI の check のジョブで実行する（[テストの方針](../spec/non-functional/testing.md)「実行するとき」「CI」）。`npm run check` には入れない。
  - 理由: スクリプトを変えないかぎり結果は変わらないので、コミットのたびに実行する必要は無い。CI で実行すれば、実行し忘れても見つかる。
- テストのファイルを、実装のループが変えないパスに加える（[実装のループ](../conventions/implementation-loop.md)「保護するパス」）。
  - 理由: ループは、確かめるための道具を変えない。スクリプトそのものは保護するパスにあり、そのテストを変えられると、検査を弱めた変更を見逃しうる。秘密の情報の検査のテストも、同じ理由で保護するパスにある。

## 検討した他の案

- 案: `npm run check` に入れて、コミットのたびに実行する
  - 採用しなかった理由: 決定の 2 つ目の理由のとおり。テストは 1 秒かからないが、関係の無い変更のたびに実行する意味が無い。
- 案: スクリプトの関数を import して、関数ごとに確かめる
  - 採用しなかった理由: ファイル名にハイフンがあり、import に手間がかかる。確かめたいのは、運用ルールで決めた出力の形と規則名である。

## 影響

- 規則を足したり変えたりしたときは、テストも足す。
- テストは、規則のすべてを網羅してはいない。足した規則と、よく使う規則（リンク、パス、frontmatter、`index.md`、本文の書き方）を確かめる。
- 実装のループのスクリプト（`tools/implement-loop.py`）の保護するパスの一覧とそのテスト、ループが呼ぶ `claude` の権限の設定（`.claude/loop-settings.json`・`.claude/loop-triage-settings.json`・`.claude/loop-review-settings.json`）の編集の禁止も、同じ変更で直した。
