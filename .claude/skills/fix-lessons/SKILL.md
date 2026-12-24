---
name: fix-lessons
description: ユーザーがレッスンごとに Issue に書いた指摘を受け取り、作成済みのレッスン（動画・音声・演習）を直す。ほかのレッスンの同じ間違いも直し、これから作るレッスンで繰り返さないように決まりとして残し、サブエージェントに 1 回だけレビューさせる。
argument-hint: "Issue の番号 [Issue の番号 …]"
disable-model-invocation: true
allowed-tools: Bash(gh issue view *) Bash(git status *) Bash(git diff *) Bash(git fetch origin main) Bash(git switch -c content/*) Bash(git branch --show-current) Bash(pgrep -fl content-make/main.ts) Bash(npm run content:context *) Bash(npm run content:run *) Bash(npm run content:voice *) Bash(npm run content:stills *) Bash(npm run content:check) Bash(npm run lint) Bash(npm run check) Bash(python3 tools/check-documents.py*)
---

# 指摘を受けたレッスンの修正

ユーザーは、作成済みのレッスンを受講して見つけた問題を、レッスンごとに GitHub の Issue に書き、その番号を渡してこのスキルを呼ぶ。

引数: `$ARGUMENTS`

- 引数は、Issue の番号を空白で区切って並べたもの（`#` が付いていてもよい）。番号がいくつあっても、1 回の作業でまとめて直し、1 つの pull request にする。
- 引数に番号が無いときは、番号を渡すように伝えて終わる。自分で Issue を探さない。

## 決まり

決まりは `documents/conventions/changes.md`「指摘を受けたレッスンを直すスキル」にある。ここには進め方だけを書く。食い違うときは運用ルールに従い、食い違いを報告で伝える。

始める前に、次のものを読む。

- `documents/conventions/changes.md` の全部と、`documents/conventions/issues.md` の「オーナー以外が書いたもの」「起票する問題」。
- `documents/spec/content-guidelines/index.md` と、指摘に関わる文書。音声に関わるときは `readings.md` と `documents/spec/content-format/video/voice.md`・`timeline-and-cues.md`。

Bash では、1 回に 1 つのコマンドを実行する。`;`・`&&`・`|`・`for` でつながない。

## 進め方

### 1. 準備

- `git status --short` で、始める前からある変更を確かめる。あれば、自分の変更と分けて覚えておき、コミットに入れない。直すファイルと重なるときは、始めずにユーザーに尋ねる。
- main にいるときは、`git fetch origin main` の後、`git switch -c content/fix-（いちばん小さい Issue の番号） origin/main` でブランチを作る。ほかのブランチにいるときは、`git branch --show-current` で確かめ、そのブランチがこの作業と関係なければ、同じように作る。
- `pgrep -fl content-make/main.ts` で、レッスンを作るスクリプトが動いていないかを確かめる。動いているときは、次のようにする。スクリプトを自分で止めない。
  - VOICEPEAK は同時に 2 つ動かせないので、音声を作らない。ほかの直しを先に進め、音声を作るところ（手順 5）まで来てもまだ動いていたら、AskUserQuestion で、終わるまで待つか、ユーザーがスクリプトを止めるかを尋ねる。
  - `content/readings.json`・`content/terms.json`・`content/phrases.md` を変えると、作っている途中のレッスンの pull request と衝突して、スクリプトが止まることがある。変えたときは、そのことを報告に書く。

### 2. 指摘を読む

Issue ごとに、次の 2 つのコマンドで、本文と、オーナーが書いたコメントを読む。書いたとおりに 1 回で実行する。番号だけで指定し、URL や `-R` を付けない。

```bash
gh issue view （番号） --json number,title,state,labels,author,url,body --jq '(.url // "" | split("/")[3] // "") as $o | (.author.login // "") as $a | if $o != "" and ($a | ascii_downcase) == ($o | ascii_downcase) then "owner_authored: true\ntitle: \(.title)\nstate: \(.state)\nlabels: \([.labels[].name] | join(", "))\n--\n\(.body)" else "owner_authored: false\nauthor: \($a)\nowner: \($o)" end'
gh issue view （番号） --json comments --jq '.comments[] | select(.authorAssociation == "OWNER") | "--- \(.createdAt)\n\(.body)\n"'
```

- 1 行目が `owner_authored: true` でない Issue（コマンドが失敗したときを含む）と、閉じた Issue は、対象から外し、報告で番号を伝える。
- 1 つの Issue に複数の指摘があるときは、1 つずつに分け、`#12-1`・`#12-2` のように番号を付けて一覧にする。指摘の言葉は、言い換えずに残す。

### 3. 原因を確かめ、同じ間違いを探す

直し始める前に、全部の指摘について、次のことを調べる。

1. 指摘の場所: レッスンのファイル（台本 `video/script.json`、`video/`、`exercise/`、`design.md`、`lesson.json`）を読み、どこが間違いかを特定する。技術的な説明の指摘は、公式の資料と突き合わせ、コードは `npm run content:run` で動かして確かめる。
2. 決まり: その指摘について、もう決まりがあるかを、教材作成ガイドラインと `content/readings.json`・`content/terms.json`・`content/phrases.md` と、関連する ADR（`documents/conventions/links.md`「仕様に関係する ADR の探し方」）で確かめる。
3. ほかのレッスン: `content/lessons/` の全部のレッスンで、同じ間違いを探す。
   - 語や書き方で探せるものは、Grep で、表記のゆれ（漢字・かな・英字、間の「、」）も含めて探す。読みは `say` を、言い回しは `text`・画面の部品・問題文・解説・初期コードのコメントを見る。見つかった場所は、前後の文を読んで、本当に同じ間違いかを確かめる。
   - 語で探せないもの（説明の誤解されやすさ、図の描き方、画面の量など）は、同じ内容や同じ部品を扱うレッスンを選び、そのファイルを読む。
   - 指摘ごとに、探し方と、見つかった場所（レッスンと、文の ID かファイル）を覚えておく。

次のときは、直し始める前に、AskUserQuestion でまとめて尋ねる。推奨する答えを先頭にし、質問だけを読んで分かるように、平易な言葉で書く。

- 指摘が何を指すか、どう直してほしいかが、読んでも決まらない。
- 指摘が正しくないと、資料か実行の結果で確かめられた。
- `content/phrases.md` に載っている言い回しを変えることになる。
- 直すのに大きな変更が要る（アプリの機能を変えるなど）。
- ADR に書く理由が、Issue を読んでも分からない。

### 4. 決まりを残す

レッスンを直す前に、運用ルールの「決まりを残す場所」の表に従って、決まりを書く。直すときも、レビューのときも、その決まりに合わせるためである。

- もう決まりがあるのに間違えていたときは、同じことを書き足さず、なぜ守られなかったかを考えて、守られるように直す（例: 読みを `content/readings.json` にも足して、教材チェックツールに警告させる。決まりの文に、間違えた例を足す。`review-checklist.md` に項目を足す）。
- `exercise.md` と `practice.md` に足す決まりは、アプリの問題生成にも効く。運用ルールのとおり、生成問題にも当てはまるかを確かめる。
- `documents/` を変えたら、`python3 tools/check-documents.py` を実行し、指摘をすべて直す。

### 5. レッスンを直す

指摘を受けたレッスンと、手順 3 で見つけたほかのレッスンを直す。同じレッスンの直しは、まとめて行う。音声を作り直す回数を減らすためである。

- 台本の `text` を直したら、`say`、画面の文、`ai_note`、演習の同じ説明も、食い違わないように直す。
- コードを直したら、`npm run content:run` で動かし、載せた出力・テストケース・解説を合わせる。
- `content/readings.json` に語を足したら、`npm run content:check` の「読み」の警告で、漢字や英字のまま残っている `say` を、全部のレッスンで見つけて直す。
- `say` を直したら、`npm run content:voice -- --lesson （レッスン ID）` で音声を作り直す。必ず `--lesson` を付け、1 レッスンずつ、前のコマンドが終わってから実行する。
- 音声を作り直した文に合図（`at`・`endOf`）があるときは、合図が言葉に合っているかを確かめる。`npm run content:voice -- --lesson （ID） --where （文の ID）:（言葉）` で出る秒と、シーンに書かれた秒を比べる。ずれていたら、次の順で直す。順を変えると、秒の基準になる音声の長さが変わり、合図がずれる。
  1. `npm run content:voice -- --lesson （ID） --cue （文の ID）` で、基準の長さを、いまの音声の長さに書き換える。
  2. `--where` で秒を調べ直し、その文の `at` の正の秒を全部書き直す。
- 画面を直したら、`npm run content:stills -- --lesson （ID） --at （文の ID）:（秒）` で、直したところを撮って見る。
- 直してレッスンの意図が変わったら、`design.md` も直す。
- 指摘の原因が、レッスンのファイルの外（動画の共通部品 `src/video/`、デザインシステム、ツールなど）にあるときは、そこを直す。変えるものの決まり（`changes.md`「作るとき」）に従う。

### 6. チェック

`npm run content:check`・`npm run lint`・`python3 tools/check-documents.py` を実行し、エラーを 0 件にする。「読み」の警告は直す。残す警告は、理由を報告に書く。

### 7. レビュー（1 回だけ）

Agent ツールで、新しいサブエージェント（`subagent_type: "general-purpose"`）を 1 つだけ呼ぶ。`fork` は使わない。経緯を知らない目で確かめさせるためである。プロンプトは次の形にし、（）を埋める。直した人の見立てや、自信のあるところは書かない。

```text
Rust 学習アプリ Progrust の作成済みのレッスンを、ユーザーの指摘を受けて直しました。直した変更はまだコミットしていません。変更をレビューし、問題を指摘してください。応答は日本語にします。

指摘（ユーザーの言葉のまま）:
（手順 2 の一覧。番号・レッスン・指摘の言葉。ユーザーに尋ねて決めたことがあれば、その答え）

この作業の前からあった変更（レビューの対象外）: （ファイルの一覧。無ければ「なし」）

決まり:
- ファイルを変えない。Issue の起票、コミット、作業ツリーやブランチを変える git のコマンド、npm run content:voice での音声づくりをしない（--where で言葉の位置を聞くのはよい）。確かめるためのコードは src-tauri/target/lesson-fix-review/ に書く。
- 上の指摘とルールの文書と、自分で確かめたことだけを根拠にする。
- サブエージェントを使わない。

確かめること:
1. git status --short と git diff で変更を全部読み（git diff に出ない新しいファイル（??）は、直接開いて読む）、指摘が 1 つずつ、言葉どおりに直っているか。
2. 直した説明・コード・出力が、技術的に正しいか。公式の資料と突き合わせ、コードは npm run content:run で動かす。
3. content/lessons/ のほかのレッスンに、同じ間違いが残っていないか。自分で探し方を考えて探す。
4. 直したことで、ほかが壊れたり食い違ったりしていないか（text・say・画面の文・合図・演習・解説・design.md の間）。画面を変えたところは npm run content:stills で撮って見る。
5. これから作るレッスンで同じ間違いを繰り返さないための決まりが残っているか。documents/conventions/changes.md「決まりを残す場所」の表に合う場所にあり、それだけを読んだ人が正しく作れる書き方か。教材作成ガイドラインのほかの決まりと食い違わないか。
6. documents/spec/content-guidelines/review-checklist.md のうち、変えた範囲に関わる項目。

返すこと:
- 指摘を 1 件ずつ。重さ（重い: 学習者に見える誤り・指摘の直し漏れ・決まりの違反や記録漏れ、軽い: それ以外）、場所、何が問題か、根拠、直し方。好みの違いは書かない。
- 確かめたことと、確かめきれなかったこと。
```

返ってきた指摘は、正しいかを自分で確かめてから直す。誤っている指摘は直さず、理由を報告に書く。直したら、手順 6 のチェックをもう一度通す。**再レビューはしない。** 直した後に、別のサブエージェントに確かめさせることもしない。

### 8. 報告する

最後に `npm run check` を実行し、通ることを確かめる。10 分を超えることがあるので、バックグラウンド（`run_in_background`）で実行し、終わりの通知を待つ。応答に、次のことを平易な言葉で書く。

- 指摘ごとの表（番号、指摘、どう直したか、同じ間違いを直したほかのレッスン）。
- 残した決まり（どの文書に、何を書いたか）と、追加した ADR。
- レビューの指摘と、どうしたか。直さなかった指摘は、その理由。
- 音声を作り直した文の一覧（レッスン、文の ID、`text`）。AI は音声を聞けないので、アプリで聞いて、読みと間を確かめてほしいと伝える。
- 直していない指摘と、対象から外した Issue と、その理由。
- 起票せずに直した、ほかの問題と、起票した Issue。

最後に、コミットしてよいかを尋ねる。

### 9. コミットしてマージまで進める

ユーザーがコミットしてよいと答えたら、`changes.md`「コミットとマージ」のとおりに進める。

- push の前に `npm run secrets:check` を実行する。
- pull request の本文の `Closes #（番号）` は、指摘を全部直した（または、直さないとユーザーが決めた）Issue だけに、1 つずつ書く。直していない指摘が残る Issue は閉じず、`Refs #（番号）` と書く。
- `AI起票` の Issue を渡されていて、`未判断` が付いているときは、閉じる Issue から `未判断` を外す（`gh issue edit （番号） --remove-label "未判断"`）。
