# Progrust の概要

* [ADR 0060](0060-switch-lessons-from-slides-to-videos.md) - レッスンの教材を、スライドからナレーションつきの動画に切り替える

# アーキテクチャ

* [ADR 0003](0003-react-typescript-frontend.md) - フロントエンドに React と TypeScript を使う
* [ADR 0004](0004-monaco-without-completion.md) - コードエディタに Monaco Editor を使い、補完・LSP 連携は行わない
* [ADR 0016](0016-do-not-install-rust.md) - Rust ツールチェーンを同梱・自動導入せず、導入手順の案内だけを表示する
* [ADR 0017](0017-search-default-tool-locations.md) - 外部ツールを PATH 以外の既定のインストール先からも探す
* [ADR 0084](0084-keep-record-templates-as-assets.md) - 学習記録・分析のテンプレートを、`.md.tmpl` の asset としてバンドルに置く
* [ADR 0111](0111-bundle-monaco-and-set-csp.md) - Monaco Editor を CDN を使わずに同梱し、アプリに CSP を設定して読み込み先を自身と Tauri の IPC に限り（Monaco のため style-src に 'unsafe-inline' を許す）、演習画面のショートカットを Monaco のコマンドとキャプチャの keydown で受ける（ADR 0225 で Monaco に登録する方法を addCommand から addAction に変えた）
* [ADR 0117](0117-raise-min-rustc-only-when-author-decides.md) - rustc の最低バージョンはアプリのリリースに合わせて上げず、作者が決めたときに上げる。バージョンが足りないときは rustup update stable を案内する
* [ADR 0128](0128-serve-narration-from-resources-via-asset-protocol.md) - 動画の音声をフロントエンドのビルドに含めず、アプリ同梱データに置いて、Tauri のアセットプロトコル（asset://）で読む
* [ADR 0147](0147-define-command-and-event-payloads-in-architecture.md) - フロントエンドとバックエンドの間のコマンドとイベントの入力・出力の形を `spec/architecture/commands/` の 1 か所に定め、要求をフロントエンドが作る `request_id` で見分け、エラーを共通の形で返す（ADR 0167 でフロントエンドに許可する権限にイベントの受け取りを加えた）
* [ADR 0148](0148-pin-dependencies-to-verified-versions-and-app-identifier.md) - 依存の版を技術検証で動いた系列にそろえて仕様に書き、細かい版はロックファイルを正とし、パッケージマネージャーを npm に、アプリの識別子を com.progrust.desktop（開発時の起動は com.progrust.desktop.dev）にする
* [ADR 0166](0166-choose-unlisted-deps-that-support-node-series.md) - 表にない依存は、Node.js の系列（25.9 系）を `engines` が含み、表の依存の版と peer 依存が合う版を入れ、そのために Vitest を 4 系、jsdom を 29 系、`@testing-library/jest-dom` を 6 系、`stylelint-config-standard` を 40 系にする
* [ADR 0167](0167-allow-listening-to-backend-events.md) - フロントエンドに許可する Tauri の権限に、バックエンドが送るイベントの受け取り（listen・unlisten）を加え、それ以外の組み込みの API（フロントエンドからのイベントの送信を含む）は許可せず、本アプリのコマンドは権限の一覧に書かずに呼べるままにする
* [ADR 0185](0185-name-temp-and-broken-files-and-define-unreadable.md) - 学習者データの一時ファイルを同じディレクトリの `.{ファイル名}.{プロセス ID}.tmp` にし、退避の `{日時}` を現地時刻の `YYYYMMDDTHHMMSS`（重なるときは `-2`…）にし、読み込めない場合を JSON・形・`schema_version` の誤りに限り、読み込みの失敗とファイルが無い場合は退避しない
* [ADR 0187](0187-stage-bundled-content-in-build-script.md) - 同梱する教材を、ビルドスクリプトがリポジトリの content/ から選んで src-tauri/gen/bundled/content/ に写し、Tauri の bundle.resources はそのディレクトリだけを {app_resources}/content/ に入れる
* [ADR 0199](0199-put-react-in-one-prebundled-chunk-for-dev.md) - 開発時の起動で Vite が前もってまとめる依存（optimizeDeps）の分け方を指定し、react・react-dom・scheduler を 1 つの塊に入れる（ADR 0232 で自動テストの数え方を変えた）
* [ADR 0200](0200-type-check-lesson-video-code-in-lint.md) - TypeScript の型検査（`npm run lint` の `tsc --noEmit -p tsconfig.json`）の対象に、教材の動画のコード（`content/lessons/*/video/` の `.ts`・`.tsx`）を加える
* [ADR 0207](0207-schema-version-for-drafts-and-attempt-logs.md) - 下書き（`drafts/*.json`）と試行ログ（`attempts/*.json`）に `schema_version`（いまは 1）を持たせ、読み込めないときは `.broken-{日時}` を付けて退避し、作り直さずに無いものとして扱う
* [ADR 0209](0209-regenerate-runner-lock-with-npm-script.md) - runner/Cargo.lock は、一時ディレクトリに allcrates/ と同じ形のライブラリを作って cargo generate-lockfile で生成する npm のスクリプト（npm run runner:lock）で作り直し、runner/ の 2 つのファイルは、教材と同じ仕組みで src-tauri/gen/bundled/runner/ に写して同梱する
* [ADR 0210](0210-find-rustc-next-to-cargo-and-use-first-usable-place.md) - cargo と rustc は探索順の場所ごとに同じディレクトリの組で調べ、設定のパスは cargo の実行ファイルの絶対パスとし、使えない場所は飛ばして、rustc --version が成功した最初の場所を、バージョンが足りなくても使う
* [ADR 0211](0211-draft-commands-reject-lessons-without-exercise.md) - 演習の無いレッスン（動画のみのレッスン）に `save_draft`・`reset_draft` を呼んだときは、下書きを書かずに `invalid_argument` を返す
* [ADR 0225](0225-lean-monaco-entry-rust-tokens-and-theme-from-css-variables.md) - Monaco Editor を、既定の入口から全言語の定義・言語機能・LSP を除いた自前の入口で読み込み、Rust の字句の定義に関数・マクロ・型の区分を足して自分で登録し、エディタの配色をデザインシステムの CSS 変数の値から実行時に作り、ショートカットを addCommand ではなく addAction で登録する（ADR 0270 でエディタが色分けする言語の範囲を変えた）
* [ADR 0228](0228-render-content-markdown-with-react-markdown.md) - 教材の Markdown（問題文など）を、react-markdown で HTML の文字列を経ずに React の要素にして表示し、生の HTML は捨て、リンクは文字だけを表示する（ADR 0370 で読む構文の範囲を変えた）
* [ADR 0230](0230-show-monaco-messages-in-japanese.md) - コードエディタの中に出る Monaco Editor の文言（右クリックのメニュー、検索・置換の欄、読み取り専用の知らせなど）を、monaco-editor に同梱された日本語の翻訳で日本語にし、翻訳は Monaco の入口で他の Monaco のモジュールより先に読み込む
* [ADR 0232](0232-scan-only-app-index-html-for-dev-deps.md) - 開発時の起動で Vite が前もってまとめる依存を探す入口（optimizeDeps.entries）を、アプリの index.html だけにし、React の重複を確かめる自動テストを、塊の数ではなく全部の塊の中の React の本体の数で数えるようにする
* [ADR 0233](0233-claude-detection-locations.md) - claude の検出で、npm のグローバルインストール先を npm を起動せずに /opt/homebrew/bin と /usr/local/bin とし、場所ごとの調べ方と使えない場所の飛ばし方を cargo と同じ形にする
* [ADR 0237](0237-show-prepared-at.md) - 環境の状態の初回準備に、準備が終わった日時 prepared_at を足し、設定画面に「準備できています」と日時を表示する
* [ADR 0240](0240-install-guide-urls-and-opener-scope.md) - 導入手順の URL を rustup（https://rustup.rs）と Claude Code（https://code.claude.com/docs/ja/setup）の 2 つに決め、フロントエンドが OS の既定ブラウザで開ける URL をこの 2 つだけに絞る
* [ADR 0248](0248-publish-repository-on-github.md) - GitHub のリポジトリを公開し、LICENSE は置かずに再利用を認めず、外部の人の Issue と pull request は受け付けずに Interaction limits で絞り、秘密の情報を gitleaks で CI と push の前に確かめる（ADR 0360 で CI を走らせるときを変えた）
* [ADR 0249](0249-scan-secrets-with-pinned-gitleaks-before-push-and-in-ci.md) - 秘密の情報の検査を、パッチまで固定した gitleaks で行い、確かめる中身（push していないコミットの中身・差分・ファイルの名前、ステージした変更、作業ツリーの変更）をスクリプトが git で、置き換えの参照と出力の形を変える設定に左右されずに取り出して gitleaks の stdin に渡し、毎回の自己点検で検出できることを確かめ、実装のループでは GitHub の origin の main の道具と SHA で、フックを動かさずに、すべての push の直前に確かめて、失敗したら直しに回さずに push せずに止まり、守るのは誤って書いたときまでとし、CI では公式のリリースを SHA-256 で確かめて別のジョブで履歴全体を確かめる（ADR 0349 で実装のループの中で確かめることを、ADR 0360 でスクリプトのテストを CI で実行することを変えた）
* [ADR 0250](0250-keep-remotion-skill-out-of-git-and-restore-from-lock.md) - Remotion のスキルを、コミットの履歴は書き換えずに、今後のコミットから外して .gitignore し、手元では skills-lock.json から版を固定した skills の CLI で入れ直し、実装のループの作業ツリーには用意しない（ADR 0349 で実装のループの作業ツリーの扱いを変えた）
* [ADR 0253](0253-upgrade-monaco-and-rand-for-dependabot-alerts.md) - Dependabot alerts が報告した依存の脆弱性に対応して、monaco-editor を 0.58 系に上げて間接の依存の dompurify を直った版にし、許可クレートの rand を 0.9.5 に上げる
* [ADR 0259](0259-stage-prompts-in-build-script.md) - 同梱する指示文を、ビルドスクリプトがリポジトリの `prompts/` の直下の `.md` だけ `src-tauri/gen/bundled/prompts/` に写し、Tauri がそれを `{app_resources}/prompts/` に入れる
* [ADR 0271](0271-do-not-detect-clang-without-command-line-tools.md) - Command Line Tools が入っていない Mac で、導入のダイアログを出さずに clang の有無を確かめる手順は用意せず、clang の検出は作者の Mac（Command Line Tools が入っている）で動けばよいとする
* [ADR 0296](0296-open-each-unreadable-record-in-os.md) - 設定画面の「読み込めない学習記録」から、記録を 1 件ずつ OS の既定アプリで開けるように、open_in_os に開く対象 record を足し、records/ の直下にある .md のファイルの名前だけを受け付ける
* [ADR 0300](0300-stage-record-templates-in-build-script.md) - 同梱する学習記録・分析のテンプレートを、ビルドスクリプトが documents/spec/learning-record-and-analysis/templates/ の 2 つの .md.tmpl だけを .tmpl を取った名前で src-tauri/gen/bundled/templates/ に写し、Tauri がそれを {app_resources}/templates/ に入れる
* [ADR 0305](0305-name-and-prune-analysis-history-files.md) - 分析ファイルの旧版は、analysis.md を動かさずに中身を写して history/ に作り、同じ名前があるときは .md の前に -2、-3… を付け、直近 20 件を残すときは名前の日時と番号で新しさを比べ、形に合わない名前のファイルは数えず消さない
* [ADR 0309](0309-refresh-job-list-after-reset.md) - リセットで `jobs.json` からジョブが消えたときは `job_updated` を送らず、画面はリセットのコマンドが戻ったあとに `list_jobs` を呼び直してジョブの一覧を作り直す
* [ADR 0330](0330-upgrade-remotion-to-4-0-550-for-ws-vulnerability.md) - npm audit が報告した間接の依存 ws の脆弱性に対応して、remotion と @remotion/ で始まるパッケージを 4.0.550 に上げ、ws を直った版にする
* [ADR 0336](0336-search-highlights-widen-to-normalized-units.md) - レッスン検索の小文字化を 1 文字ずつにし、正規化で長さが変わる部分の途中で一致したときは強調する範囲をその部分の元の文字全体に広げ、起動時に索引を作れなくても起動を止めずに search_lessons がそのエラーを返す
* [ADR 0345](0345-do-not-bundle-content-authoring-files.md) - 教材を作るためだけのファイル（定型のセリフの `content/phrases.md` と、レッスンの設計メモの `content/lessons/{lesson_id}/design.md`）を、アプリに同梱しない
* [ADR 0357](0357-remove-resources-copied-next-to-executable-before-build.md) - ビルドスクリプトが、Tauri のビルドの処理の前に、前のビルドで実行ファイルの隣に写した同梱データ（content/・runner/・prompts/・templates/・generation-rules/）を消し、リポジトリから消したファイルが開発時の起動のアプリに残らないようにする
* [ADR 0369](0369-keep-panic-unwind-in-release-build.md) - 本番ビルドの設定から `panic = "abort"` を外し、Rust の既定の `unwind` のままにして、取り消された音声の読み込みに答えたときの例外でアプリが落ちないようにする
* [ADR 0370](0370-render-only-gfm-tables-with-remark-gfm.md) - 教材の Markdown と質疑応答の回答などで、remark-gfm を足して GFM の表を表示し、取り消し線・タスクリスト・脚注は読まず、URL とメールアドレスは文字のまま表示する

# 教材データ形式

* [ADR 0006](0006-element-ids-are-permanent.md) - 要素 ID を全データで共通にし、公開後は変更・削除しない
* [ADR 0007](0007-derive-introduced-lesson.md) - 要素の導入レッスンを、要素マスタに持たせず学習順から求める（ADR 0180 で導入レッスンを求める元を章とレッスンの一覧の「主要素」に変えた）
* [ADR 0008](0008-judge-mode-per-lesson.md) - 演習の判定方式を、標準出力の比較と隠しテストからレッスンごとに選ぶ
* [ADR 0048](0048-slide-colors-follow-chapter-color.md) - スライドの主役・補助の色を、開いている章の章カラーに合わせる（ADR 0076 で動画に引き継いだ）
* [ADR 0049](0049-slide-accent-light-chapter-color.md) - スライドの補助の色を、同じ章カラーの淡い段にする（ADR 0076 で動画に引き継いだ）
* [ADR 0050](0050-semantic-colors-fixed-in-slides.md) - スライドでは、意味と色が結びついた要素を章によらない固定の色にする（ADR 0076 で動画に引き継いだ）
* [ADR 0051](0051-slides-outside-chapter-use-chapter-4-color.md) - 章に属さずに表示するスライドの主役の色を、第4章の章カラーにする（ADR 0076 で動画に引き継いだ）
* [ADR 0053](0053-mark-and-wavy-error-in-code.md) - コードの強調とエラーの箇所を、行全体ではなく字句単位で示す（ADR 0076 で動画に引き継いだ）
* [ADR 0054](0054-diff-with-line-prefix-and-fixed-colors.md) - コードの Diff を、行の先頭の記号で書き、章によらない固定の色で示す（ADR 0076 で動画に引き継いだ）
* [ADR 0055](0055-mark-fixed-yellow.md) - マーカー（span.mark）を、章によらない固定の黄にする（ADR 0076 で動画に引き継いだ）
* [ADR 0056](0056-show-line-numbers-in-code-blocks.md) - コードブロックに行番号を表示し、文で行番号を指してよいことにする（ADR 0076 で動画に引き継いだ）
* [ADR 0057](0057-scopes-on-code-and-no-code-in-diagrams.md) - 変数が生きている範囲はコードに重ねた枠で示し、図の中にコードを書かない（ADR 0076 で動画に引き継いだ）
* [ADR 0061](0061-render-videos-with-remotion-player.md) - 動画を、書き出したファイルにせず、アプリの中で Remotion の Player で描画する
* [ADR 0062](0062-write-video-scenes-in-unrestricted-tsx.md) - 動画のシーンを、制限のない React（TSX）で書く
* [ADR 0063](0063-generate-narration-with-voicepeak-and-bundle.md) - ナレーションの音声を教材の作者の環境で VOICEPEAK から作り、圧縮してアプリに同梱する
* [ADR 0064](0064-narrator-natsuki-karin-with-shared-voice-settings.md) - ナレーターを夏色花梨とし、声の設定を 1 か所に持って後から変えられるようにする
* [ADR 0065](0065-separate-text-and-say-in-script.md) - 台本で、もとの文（text）と読ませる文（say）を分ける
* [ADR 0066](0066-trim-comma-pauses-to-0-2-seconds.md) - 「、」の間を、音声を作ったあとに 0.2 秒へ切り詰める
* [ADR 0068](0068-compose-at-1280x720-and-zoom-per-scene.md) - 動画を基準サイズ 1280×720 で組み、場面ごとに内容のある範囲へ寄せて見せる
* [ADR 0076](0076-carry-over-slide-visual-and-writing-decisions.md) - スライドで決めた見た目と書き方の判断を、動画でも引き継ぐ
* [ADR 0092](0092-play-narration-with-html5audio.md) - 文の音声を、AAC の .m4a・1 文 1 ファイルのまま、Remotion の Html5Audio で鳴らす
* [ADR 0093](0093-scope-lesson-css-with-build-time-prefix.md) - レッスン専用の CSS を、ビルド時に全セレクタの前へレッスンの属性セレクタを付けて、そのレッスンの動画の中に閉じ込める
* [ADR 0094](0094-close-lint-bypasses-in-video-code.md) - 動画のコードの lint に、検査をすり抜ける書き方と CSS の @import の禁止を加え、lint が検出する範囲を検証で試した範囲に定める
* [ADR 0096](0096-do-not-use-staticfile-in-video-code.md) - 動画のコードで Remotion の staticFile() を使わず、教材チェックツールの lint でエラーにする
* [ADR 0120](0120-video-only-lessons-have-no-elements-or-attempt-sessions.md) - 動画のみのレッスンには要素を持たせず、試行セッションも作らない
* [ADR 0127](0127-encode-narration-with-ffmpeg-aac-and-measure-with-ffprobe.md) - 文の音声を ffmpeg に組み込みの AAC エンコーダーで .m4a に変換し、durations.json の seconds と cue-reference.json の長さを ffprobe の format の duration で測る
* [ADR 0145](0145-show-unprepared-lessons-as-in-preparation.md) - `chapters.json` には全レッスンを載せたまま、レッスンのディレクトリがまだ無いレッスンを準備中のレッスンとし、レッスン一覧に「準備中」と出して開けないようにする
* [ADR 0158](0158-chapter-review-has-two-to-five-primary-elements.md) - 章末復習レッスンの主要素を、その章のレッスンの主要素から選ぶ 2〜5 件とし、ほかのレッスンは 1〜2 件のままにする
* [ADR 0174](0174-number-chapters-and-lessons-by-position.md) - 画面と動画に出す章とレッスンの番号を `chapters.json` の並び順から決め、章カラーも章の番号で決める（ADR 0264 で章の番号の数え方を変えた）
* [ADR 0176](0176-pass-theme-and-chapter-to-video-by-ancestor-attributes.md) - 再生するときのテーマと章カラーを、動画を描く要素の祖先の `data-theme`・`data-chapter` と CSS 変数の継承で動画に渡し、`useLesson()` の材料になる章とレッスン定義は Player の `inputProps` で渡す
* [ADR 0178](0178-do-not-use-player-built-in-controls.md) - Remotion の Player の組み込みの操作（操作の表示、Space キー、クリック、ダブルクリックでの全画面）を使わず、末尾で先頭に戻さず繰り返さない設定にして、再生の操作をすべてアプリの部品で行う
* [ADR 0180](0180-derive-introducing-lesson-from-curriculum-list.md) - 要素の導入レッスンを、各レッスンの `lesson.json` ではなく、章とレッスンの一覧の「主要素」から求め、準備中のレッスンが導入する要素も決まるようにする
* [ADR 0186](0186-round-cue-offsets-to-whole-frames.md) - 合図の関数 `at`・`endOf` が返す位置を整数のフレーム数にし、指定した秒をフレーム数に四捨五入してから足す
* [ADR 0188](0188-write-rust-highlighter-by-hand.md) - 動画のコードの字句の色分けを、ライブラリを使わず、Rust の字句を分ける自作の走査で行う（ADR 0270 で色付けする言語と出力の範囲を変えた）
* [ADR 0190](0190-ignore-lint-disable-comments-in-video-code.md) - 動画のコードの lint では、コードの中の lint を止めるための指定（eslint-disable・stylelint-disable などのコメント）に従わない
* [ADR 0198](0198-find-comma-pauses-by-matching-silences-to-punctuation.md) - 「、」にあたる無音を、−50dBFS より小さい音が 0.2 秒以上続く無音と、say の文の途中の句読点を前から順に対応づけて見つけ、数が合わない文はエラーにする
* [ADR 0264](0264-number-chapters-per-language-and-c-chapter-ids.md) - C の章の ID を `c{NN}` にし、章の番号と章カラーを同じ言語の章の中での位置で決め、レッスン一覧を「C 言語編」「Rust 編」に区切る
* [ADR 0265](0265-c-lessons-without-elements-records-and-generation.md) - C のレッスンに要素を持たせず、学習記録・分析・演習問題生成の対象にしないが、試行セッションは作って試行ログを残す（ADR 0374 で、C のレッスンも学習記録と分析の対象にし、学習記録がまだないときのトップページの文言を戻した）
* [ADR 0270](0270-highlight-c-code-in-editor-videos-and-chat.md) - エディタ・動画・質疑応答の回答で C のコードも色分けし、動画では clang の診断とメモリの検査の報告も色付けし、字句の区分と色をデザインシステムに足すことは未決事項に残す
* [ADR 0346](0346-do-not-override-video-design-system-components-in-lesson-css.md) - レッスン専用の CSS で、動画のデザインシステムの部品の見た目（色・書体・文字の大きさ・余白・線・角丸・影）を上書きせず、配置だけを変えてよいとし、見た目が足りないときはデザインシステムに部品か種類を足す
* [ADR 0351](0351-word-timing-from-pause-edges-and-reading-length.md) - ナレーションの言葉の位置を、音声を作るときに実測した句読点の無音の端と声の出始め・出終わりの間を、読みの長さ（漢字 1 字 1.75）の割合で按分して求め、`timing.json` に記録し、`at` にそのまま書ける秒に換算して出す
* [ADR 0387](0387-allow-writing-other-chapter-numbers-in-video-code.md) - 動画のコードに章とレッスンの番号や名前を書き写さない決まりを、そのレッスン自身の番号と名前だけに当て、ほかの章やレッスンを指す番号と名前は、動画のコードに書いてよいことにする
* [ADR 0388](0388-lesson-title-takes-enter-progress.md) - 表紙のレッスン名に、デザインシステムが定める現れる動きを付け、`LessonTitle` は自由な `style` ではなく進み具合 `progress` だけを受け取り、作成済みの 19 本の表紙にも同じ動きを付ける

# カリキュラム

* [ADR 0077](0077-curriculum-uses-trpl-as-coverage-guide.md) - カリキュラムを、TRPL を網羅の目安にして独自の章立てで組み立てる（ADR 0131 で個々のレッスンの理由を記録しない範囲を変えた）
* [ADR 0078](0078-curriculum-spec-as-source-of-chapters-json.md) - カリキュラムの唯一の定義を `curriculum.md` とし、`chapters.json` をそのデータ形式とする
* [ADR 0104](0104-teach-flush-after-print.md) - print! で出したプロンプトを入力の前に表示するための flush を、ch09-05 で教える
* [ADR 0118](0118-teach-background-knowledge-hidden-by-gc-languages.md) - ガベージコレクションのある言語では意識しなくてよいが Rust では必要になる周辺知識を既知とせず、TRPL が扱っていないものもカリキュラムで扱う（ADR 0262 でメモリの仕組みの扱い方を、ADR 0268 で ch04-01 の内容と ch05-04 の前提を変えた）
* [ADR 0131](0131-record-reasons-for-later-lesson-changes.md) - カリキュラムを組み立てた後に、個々のレッスンを足す・移す・残すなどの変更をしたときは、その理由を ADR に記録する
* [ADR 0157](0157-define-primary-elements-in-curriculum-list.md) - 各レッスンの主要素を章とレッスンの一覧に定めて唯一の定義とし、`lesson.json` の `primary_elements` をそれに合わせ、副要素はレッスンを作るときに決める
* [ADR 0262](0262-teach-c-chapters-before-rust.md) - カリキュラムの最初に C 言語の章を置き、メモリの仕組みを演習で体験させてから Rust を教え、最初のレッスンを C から学ぶ理由を説明する動画のみのレッスンにする
* [ADR 0263](0263-c-chapters-scope-three-chapters.md) - C の章を、C の基本・ポインタとメモリ・メモリの誤りの 3 章（27 レッスンと章末復習レッスン 3 つ）にし、扱う範囲を、レッスンの数ではなく、メモリを学ぶのに十分かどうかで決める（ADR 0279 で、理由を後で教える書き方の示し方を変えた）
* [ADR 0268](0268-contrast-rust-lessons-with-c-chapters.md) - Rust のレッスンのうち C の章で体験した内容に対応するものを、C と対比して説明する内容に書き直し、ch04-01 を C の章の振り返りと Rust の仕組みの予告のレッスンにする

# 教材作成ガイドライン

* [ADR 0001](0001-learners-solve-on-their-own.md) - 学習者に演習を自力で解かせることを、機能を設計するうえでの原則とする
* [ADR 0002](0002-target-experienced-programmers.md) - 想定する学習者を他のプログラミング言語の経験者とする（ADR 0118 で既知とする概念の範囲を、ADR 0262 で集中して教える内容を変えた）
* [ADR 0058](0058-do-not-explain-errors-by-code-only.md) - エラーをエラーコードだけで説明しない（ADR 0076 で動画に引き継いだ）
* [ADR 0059](0059-plain-style-in-slide-headings.md) - スライドの見出し・箇条書き・図の語句に、常体と体言止めを許す（ADR 0076 で動画に引き継いだ）
* [ADR 0069](0069-video-and-sentence-length-as-guidelines.md) - 動画の長さと 1 文の長さを目安とし、超えてよいことにする
* [ADR 0095](0095-render-check-all-lessons-in-ci.md) - CI で、描画のチェックを毎回すべてのレッスンに行い、描画のチェックで見つかるのは描画したフレームのエラーだけだと仕様に書く（ADR 0145 で準備中のレッスンを描画の対象から外し、ADR 0360 で CI では描画のチェックを行わないように変えた）
* [ADR 0146](0146-one-test-case-allowed-in-ch01-and-ch02.md) - ch01・ch02 のレッスン（章末復習レッスンを含む）の演習は、テストケースを 1 件以上でよいとし、ほかのレッスンは 3 件以上のままにする（ADR 0269 でテストケースを 1 件以上でよいとするレッスンの範囲を変えた）
* [ADR 0156](0156-define-all-elements-before-lessons-one-per-lesson.md) - 要素マスタの要素をレッスンを作る前にすべて決め、1 レッスン 1 要素を基本にして 145 件を定め、要素 ID の分類を Rust の機能のまとまりで付ける
* [ADR 0191](0191-count-lesson-title-on-rendered-frames.md) - 教材チェックツールの検査「表紙」で、最初のシーンの描画したフレームごとに、表示している `LessonTitle` を、`LessonTitle` 自身が知らせる数で数え、どのフレームでも表示していないときと、2 つ以上表示しているフレームがあるときをエラーにする
* [ADR 0192](0192-report-browser-console-errors-in-render-check.md) - 教材チェックツールの描画のチェックで、描画時の例外に加えて、ブラウザの console に出たエラーもエラーにし、console の警告はエラーにしない
* [ADR 0208](0208-content-check-runs-judge-via-backend-cli.md) - 教材チェックツールの「模範解答」「初期コード」の判定を、バックエンドのクレートに置いた判定だけを行うコマンドラインのプログラム（`src-tauri/src/bin/`）を `cargo run` で起動して行い、作業領域を `src-tauri/target/` の下の専用のディレクトリにする（ADR 0372 で起動のしかたを変えた）
* [ADR 0222](0222-build-judge-cli-only-with-content-check-feature.md) - 教材チェックツールが使う判定だけを行うプログラム（`progrust-judge`）を、Cargo の feature `content-check` を付けたときだけビルドしてアプリの `.app` に入れず、判定結果の JSON にビルドの出力を足し、判定できなかったレッスンをエラーにし、許可クレートを使う演習はまだ判定しない（ADR 0242 で許可クレートを使う演習の扱いを、ADR 0372 で起動のしかたを変えた）
* [ADR 0242](0242-content-check-prepares-crates-before-judging.md) - 教材チェックツールは、許可クレートを使う演習の模範解答と初期コードも判定し、判定の前に progrust-judge が判定の作業領域で初回準備をする
* [ADR 0245](0245-content-check-prepares-again-on-lost-crates.md) - 教材チェックツールの判定のビルドが、初回準備のやり直しが要る失敗になったときは、progrust-judge が判定の作業領域の prepared.json の status を failed にし、初回準備をやり直してから 1 回だけ判定し直し、また同じ失敗になったら判定結果を返さずに 0 以外の終了コードで終わる
* [ADR 0269](0269-c-lesson-content-rules.md) - C の章の教材は、説明を短くまとめず、既習の C の内容だけを使い、Rust のコードを c01-01 の動画以外に登場させず、演習の出力を実行のたびに同じになるものにし、模範解答をメモリの検査で誤りが出ないものにし、c01-02〜c01-04 の演習はテストケースを 1 件以上でよいとする
* [ADR 0279](0279-explain-unlearned-code-instead-of-calling-it-magic.md) - 未学習の構文を初期コードに用意するときに「おまじない」と書かず、どんな処理かを簡単に説明して、詳しく学ぶレッスンを番号とタイトルで書く
* [ADR 0280](0280-call-references-shared-and-mutable.md) - `&T` を「共有参照」、`&mut T` を「可変参照」と呼び、「不変」を変数にだけ使い、要素 `borrow.immutable` の ID を変えずに名前を「共有参照」にする
* [ADR 0281](0281-teach-real-world-usage-in-rust-lessons.md) - Rust のレッスンと生成問題で、実務での使われ方と近年のコミュニティの考えを、根拠にする資料を決めて伝え、Rust の演習を実務で出会う題材にし、C の章には当てはめない
* [ADR 0282](0282-narration-understandable-by-audio-alone.md) - 動画を、音声だけで話の筋が分かり、画面の要素にはすべてナレーションで触れて話す順に出し、画面の文を読み上げるだけにせず、コードは何のコードかから話し、画面の上のものを指示語だけで指さないように作る
* [ADR 0283](0283-share-readings-and-terms-tables-across-lessons.md) - コードの読み方と教材の訳語を全レッスン共通の表でそろえ、決まった語の読みを読みの対応表（readings.json）に、組み合わせの読み方を仕様に、訳語を同梱する訳語の表（terms.json）に持つ
* [ADR 0285](0285-content-check-finds-clang-without-app-settings.md) - progrust-judge は、レッスンの言語を教材のディレクトリの chapters.json の章の language から決め、C のレッスンを判定するときだけ、アプリの検出から設定で指定したパスを除いた順（PATH → /usr/bin）で clang を探し、アプリの設定は読まない
* [ADR 0341](0341-put-what-to-do-first-in-problem-statement.md) - 問題文の見出しの順を決め、`## 問題` の最初の段落に、何をすれば正解かが分かる「やること」を 1〜3 文で書き、それと初期コードのコメントだけで何をすればよいかが分かるようにする。見出しの名前は変えない
* [ADR 0342](0342-starter-code-todo-comments-without-hints.md) - 初期コードのコメントには、学習者が「何を」すればよいかを `// TODO:` で始めて書いてよく、「どうやって」（使う構文・関数・手順、コード片、誤りの直し方と直す行の場所、模範解答の一部）は書かない
* [ADR 0343](0343-keep-shared-narration-phrases-in-content.md) - 複数のレッスンで使うセリフ（定型のセリフ）を `content/phrases.md` の Markdown の表で管理して言い回しをそろえ、他のレッスンでも使いそうなセリフを作るたびに、台本の文を書く人が自分で判断して表に足す
* [ADR 0344](0344-keep-lesson-design-notes.md) - レッスンごとに、台本や動画のコード・JSON に入らない意図を短い設計メモ（`content/lessons/{lesson_id}/design.md`）に残してレッスンの完成後も保ち、動画の計画（プラン）は全部は残さない
* [ADR 0347](0347-how-to-choose-lesson-search-tags.md) - レッスンの検索ワード（`tags`）には、主に扱う語・コードに出る名前・英語の呼び名・初めて説明するエラーのコードを、3〜8 語を目安に大事な順に書き、タイトルにある語・多くのレッスンに当てはまる語・予告するだけの語・1 文字の記号・表記の違いだけの語を書かない
* [ADR 0348](0348-use-actual-program-output-in-rust-videos.md) - Rust のレッスンの動画に載せるプログラムの実行結果も、コンパイラの出力と同じく、実際に実行して得た出力を使い、行を省くことだけを認める
* [ADR 0352](0352-save-video-stills-with-separate-command.md) - 教材の動画の静止画を、教材チェックツールに入れず、描画の仕組みを使い回す別のコマンド `npm run content:stills` で保存し、各文の終わり（次の文の開始の 1 つ前）をライトで、各シーンの最後をダークでも撮り、時間を使わずに状態の番号から画面を返す見た目の部品（`video/parts/`）を状態ごとに撮れるようにする（ADR 0359 でシーンの最後の文の終わりとして撮るフレームを、ADR 0385 で描画に使うブラウザを変えた）
* [ADR 0353](0353-run-content-code-with-app-runner.md) - 教材の動画に載せるコンパイラの出力・実行結果・メモリの検査の報告を、想像で書かず、アプリの実行・提出と同じバックエンドの部品でビルド・実行して得る別のコマンド `npm run content:run`（feature `content-check` のときだけビルドするプログラム `progrust-run`）で得られるようにし、作業領域を `src-tauri/target/content-run/` に分ける（ADR 0372 で起動のしかたを変えた）
* [ADR 0354](0354-print-lesson-context-with-separate-command.md) - 教材を作る AI のために、作るレッスンの前提（学習順での位置、使ってよい範囲、後で学ぶこと、前のレッスンの設計メモ、ディレクトリの状態）を、文書から手で組み立てさせず、教材チェックツールに入れない別のコマンド `npm run content:context` で Markdown にして出す
* [ADR 0355](0355-create-lesson-scaffold-with-separate-command.md) - レッスンのディレクトリと `lesson.json`・`design.md` のひな形を、一覧から機械的に決まる欄だけを書いて作る別のコマンド `npm run content:new` を用意し、人や AI が決める欄には仮の値を入れず、ディレクトリがすでにあれば上書きせずにエラーにする
* [ADR 0358](0358-lock-content-check-judge-workspace.md) - 教材チェックツールの判定だけを行うプログラム `progrust-judge` が、判定の作業領域（`src-tauri/target/content-check/`）のロックのファイル `content-check.lock` を取ってから判定し、ほかが持っているときは外れるまで待つようにして、教材チェックツールを並べて実行しても判定の作業領域を取り合わないようにする
* [ADR 0359](0359-take-scene-last-still-before-scene-fade.md) - 教材の動画の静止画を保存するツールが撮る、シーンの最後の文の終わりを、シーンの最後のフレームから、シーンの出入りのフェードが始まる 1 つ前のフレームに変え、各シーンの最後の画像とダークの画像が白紙にならないようにする
* [ADR 0367](0367-read-line-numbers-1-4-7-in-kana.md) - ナレーションの行番号と行の数のうち、VOICEPEAK が読み間違える 1・4・7 を、漢数字でなくかなで `say` に書く（ADR 0371 で 9 もかなで書くことに変えた）
* [ADR 0371](0371-read-kata-alone-and-gata-in-type-names.md) - ナレーションの「型」を、単体では「かた」、「整数型」「int 型」のように型の名前や種類の後ろに付くときは「がた」と読み、「型」と、行番号の 9 と、小数の 7 を、漢字でなくかなで `say` に書く
* [ADR 0372](0372-run-private-copy-of-cargo-built-tools.md) - 教材チェックツールの判定のプログラム `progrust-judge` と、教材のコードを動かすプログラム `progrust-run` を、`cargo run` でなく、`cargo build` でビルドした実行ファイルを自分だけの一時ディレクトリに写して起動し、並べて動かしたときに macOS に SIGKILL で止められないようにする
* [ADR 0384](0384-skip-unchanged-lessons-in-content-check.md) - 教材チェックツールの判定と描画を、バンドラーが記録した読んだファイルなど、結果を決めるものが前に通ったときから何も変わっていないレッスンでは省き、いまの教材の検査を時間の上限のある自動テストから `npm run check` の 1 つの手順に移し、描画を並べて行う
* [ADR 0385](0385-take-video-stills-with-webkit.md) - 教材の動画の静止画を、画面なしの Chrome ではなく、アプリと同じ macOS の WebKit（`WKWebView`）で、アプリと同じ書体と Vite のまとめ方を使って撮り、教材チェックツールの「描画」は Chrome のままにする
* [ADR 0386](0386-read-operators-by-symbol-when-pointing-at-code.md) - ナレーションで、比較と論理の演算子を含むコードの記号を、字句を指すときは記号の読み、働きを説明するときは意味の言い方で読み分け、C の演算子・キャスト・配列・ポインタ型とレッスンの番号の読みを、作成済みの C のレッスンの読みにそろえる
* [ADR 0389](0389-break-callouts-with-br-at-phrases.md) - 動画の callout が 2 行以上になるときは、文節で折り返す CSS（`word-break: auto-phrase`）に頼らず、文節の切れ目に `<br />` を入れる
* [ADR 0396](0396-mark-locked-places-in-starter-code.md) - 初期コードの変えてはいけない場所のすぐ前に、`// 変更不可:` で始まるコメントを書く
* [ADR 0397](0397-do-not-lock-redundant-code.md) - 問題を成立させるためだけに、わざと非効率・冗長な作りにして変更不可にすることを禁じ、そうなる問題は作りを変える

# コード実行・判定

* [ADR 0009](0009-embed-hidden-tests-as-module.md) - 隠しテストを、対象ファイルの末尾に子モジュールとして組み込む
* [ADR 0010](0010-allow-listed-crates.md) - 演習で許可リストの外部クレートを使えるようにする
* [ADR 0011](0011-prepare-crates-on-first-launch.md) - 許可クレートを初回起動時に一括でビルドし、ロックファイルを同梱して全演習で共有する
* [ADR 0012](0012-separate-build-dir-without-crates.md) - ビルド先を、許可クレートを使う演習と使わない演習で分ける
* [ADR 0013](0013-interactive-stdin.md) - 実行時の標準入力を、コンソールから対話的に入力する方式にする
* [ADR 0015](0015-show-failed-case-details.md) - 判定で失敗したテストケースの入力・期待する出力・実際の出力を表示する
* [ADR 0097](0097-share-crate-builds-via-allcrates-library.md) - 全許可クレートに依存する空のライブラリへの path 依存を、初回準備と演習の両方のプロジェクトに足し、許可クレートの組み合わせによらずビルド結果を共有する（ADR 0132 で path 依存するプロジェクトの範囲を変えた）
* [ADR 0098](0098-separate-build-dir-for-validation.md) - 生成問題の検証のビルド先を学習者のものと分け、許可クレートのビルド結果は初回準備の後に APFS のクローンで複製する（ADR 0244 で複製先から消す学習者のビルド結果の置き場所を変えた）
* [ADR 0099](0099-allow-package-cache-wait-during-preparation.md) - 初回準備がクレートをダウンロードしている間に、許可クレートを使わない演習が cargo のパッケージキャッシュのロックで待つことを許し、アプリ専用の CARGO_HOME は使わない
* [ADR 0100](0100-redo-preparation-when-rustc-changes.md) - 初回準備の状態に rustc の版を記録し、起動時に rustc の版が変わっていたら初回準備をやり直す
* [ADR 0101](0101-run-each-hidden-test-in-own-process.md) - test 方式の隠しテストを、テストごとに別のプロセスで実行し、終了コードと結果の行で判定する
* [ADR 0102](0102-stop-learner-process-group-and-batch-output.md) - 学習者のプログラムをプロセスグループごとに止め、実行中の出力を一定時間ごとにまとめて画面に送る
* [ADR 0105](0105-detect-lost-crates-from-offline-build-errors.md) - 演習の --offline のビルドの失敗の文から、許可クレートのソースやビルド結果が失われたことを判定し、初回準備を自動でやり直す。cargo の自動削除への対策として、アプリ専用の CARGO_HOME は使わない（ADR 0137 で E0786 を探す出力を変えた）
* [ADR 0112](0112-run-learner-tests-with-test-button.md) - 演習画面に、学習者が書いたテストを cargo test で動かす「テスト」ボタンをどの演習でも置き、cargo の出力をそのまま表示する（ADR 0266 で「テスト」ボタンを置く演習の範囲を変えた）
* [ADR 0113](0113-judge-learner-tests-by-count-and-pass.md) - 学習者が書いたテストを、演習ごとに指定した件数以上あってすべて通ることで判定し、テストが実装の誤りを見つけられるかまでは判定しない
* [ADR 0114](0114-allow-integration-and-doc-tests.md) - 学習者が tests/ の統合テストを書けるようにし、ドキュメントテストも実行して、ch11-05 と ch11-06 のレッスンを残す
* [ADR 0125](0125-crates-unavailable-status-without-attempt-log.md) - ビルドが初回準備のやり直しが要る失敗になった実行・提出の結果を、新しい状態 `crates_unavailable` とし、試行ログに記録せず、準備の後に自動ではやり直さない
* [ADR 0132](0132-no-allcrates-dependency-without-crates.md) - 許可クレートを使わない演習のプロジェクトには、全許可クレートに依存する空のライブラリへの path 依存を書かない
* [ADR 0134](0134-allow-unused-dependencies-cargo-lint.md) - 許可クレートを使う演習のプロジェクトの Cargo.toml で、cargo の「使っていない依存」の警告（cargo::unused_dependencies）を止める
* [ADR 0135](0135-show-cargo-stderr-with-quiet-build.md) - 実行・テスト実行・提出のビルドの cargo に --quiet を付け、cargo 自身の標準エラー出力を、コンパイラの診断と合わせてそのまま表示する
* [ADR 0137](0137-find-e0786-in-compiler-diagnostics.md) - 初回準備のやり直しの判定で、ビルド済みの依存の破損（E0786）を、cargo 自身の標準エラー出力ではなく、コンパイラの診断から探す
* [ADR 0246](0246-detect-missing-allcrates-as-lost-crates.md) - 作業領域の allcrates/ が無いときの --offline のビルドの失敗（no matching package named の progrust_allowed_crates と、allcrates のパスの location searched）も、初回準備のやり直しが要る失敗として扱う
* [ADR 0138](0138-keep-cargo-stderr-in-attempt-log.md) - 試行ログの `stderr` に、ビルドの cargo 自身の標準エラー出力を、コンパイラの診断とプログラムの標準エラー出力の間に入れて保存する
* [ADR 0139](0139-send-build-output-after-build-ends.md) - ビルドの出力を、ビルド中には送らず、ビルドが終わって結果が決まってから送る
* [ADR 0201](0201-no-stop-button-for-submit.md) - 提出は学習者が途中で止められないままにし、提出中は「停止」ボタンを無効にする
* [ADR 0202](0202-stop-run-and-submit-when-leaving-exercise.md) - 実行・テスト実行・提出の途中で演習画面を離れたときとアプリを終了したときは止め、画面を離れて止めた実行は `stopped` として記録し、止めた提出（`stopped`）とアプリの終了で止めたものは記録しない
* [ADR 0203](0203-stdout-case-fails-on-nonzero-exit.md) - `stdout` 方式の判定で、標準出力が期待値と一致しても、終了コード 0 以外かシグナルで終わったテストケースは `runtime_error`（不正解）にし、テストケースの結果を決める順を定める
* [ADR 0205](0205-pick-hidden-test-executable-from-build-json.md) - `test` 方式で隠しテストを入れたテスト実行ファイルを、ビルドの JSON の出力のうち、`judge.target` のファイルを根に持つテスト用の成果物から決める
* [ADR 0214](0214-stdout-case-output-limit-ignores-stderr.md) - `stdout` 方式の 1 テストケースの出力量の上限を標準出力だけで数え、標準エラー出力は `detail` に使う先頭だけを受け取って、残りはプログラムを止めずに捨てる
* [ADR 0215](0215-pick-run-executable-from-build-json.md) - 実行で起動する実行ファイルを、ビルドの JSON の出力のうち、`src/main.rs` を根に持つテスト用でない bin の成果物から決める
* [ADR 0216](0216-stdout-fail-detail-as-object.md) - 判定結果の `cases[].detail` を、`stdout` 方式の `fail` では入力・期待する出力・実際の出力を分けたオブジェクトにし、`pass` では `null`、ほかでは文字列にする
* [ADR 0217](0217-no-hidden-tests-is-app-failure.md) - `test` 方式で、隠しテストの名前を得る起動（`--list`）が失敗したときと、隠しテストが 1 件も得られなかったときは、判定せずにアプリの側の失敗として終える
* [ADR 0218](0218-read-should-panic-test-results.md) - `test` 方式で、名前の後に ` - should panic` などのテストの種類の表示が付いた行も結果の行とし、`#[should_panic]` のテストの失敗では、libtest の説明を `fail` の `detail` に入れる
* [ADR 0219](0219-learner-tests-fail-on-any-failed-line.md) - `test` 方式の学習者のテストの判定で、` ... FAILED` の行が 1 つでもあれば cargo の終了コードが 0 でも `pass` にせず、cargo を `CARGO_TERM_COLOR=never` を付けて起動する
* [ADR 0220](0220-compile-error-submit-has-no-cases.md) - `compile_error` の提出の判定結果は、`passed` と `total` を 0、`cases[]` を空にする
* [ADR 0221](0221-submit-stderr-from-failed-case-details.md) - 試行ログの `submit` イベントの `stderr` に入れるプログラムの標準エラー出力を、`timeout`・`runtime_error` のテストケースの `detail` を `cases[]` の順に連結したものにする
* [ADR 0223](0223-test-mode-stdout-limit.md) - `test` 方式の判定に、1 テストケースの標準出力の量の上限 1 MB を設け、超えたら止めてそのテストケースを `fail`（出力過多）にする
* [ADR 0224](0224-console-output-colors-by-stream.md) - 演習画面のコンソールの文字の色を出力の種類で分け、標準エラー出力を一段淡い `ink-3`、アプリの知らせを `muted`、学習者の入力を `link` にする
* [ADR 0227](0227-notify-program-start-with-run-started.md) - 実行（`main`）で学習者のプログラムを起動したことを、標準入力を受け付けるようにしてから送るイベント `run_started` で知らせ、演習画面は受け取ったら入力欄を有効にする。テスト実行・提出と、プログラムを起動しなかったときは送らない
* [ADR 0234](0234-start-preparation-after-redetect.md) - 再検出で cargo が見つかったときは、初回準備の「実行する条件」を判定し直し、当てはまれば初回準備を始める。初回準備が動いているときは止めず、判定もし直さない
* [ADR 0235](0235-prepared-json-format.md) - prepared.json に schema_version を持たせ、crates_hash を同梱の allowed-crates.toml と Cargo.lock を続けたものの SHA-256 にし、読み込めない prepared.json は退避も通知もせずに無いものとして扱う
* [ADR 0236](0236-stop-preparation-on-app-exit.md) - アプリを終了するときに初回準備が動いていたら、初回準備の cargo を止め、prepared.json を書かずに、次回の起動でやり直す
* [ADR 0238](0238-call-allowed-crates-external-crates-on-screen.md) - 画面の文言では、許可クレートを「外部クレート」と呼び、初回準備の案内を「外部クレートを準備しています」などにする
* [ADR 0244](0244-remove-exercise-builds-in-both-cargo-layouts.md) - 初回準備で target-validate/ から学習者の project/ のビルド結果を消すときは、cargo の版で変わるビルド先の配置によらず、パッケージ progrust_exercise の途中の成果物と fingerprint を、cargo 1.100.0 の置き場所（build/progrust_exercise/）と cargo 1.99.1 の置き場所（deps/・.fingerprint/）の両方から消す
* [ADR 0266](0266-build-c-exercises-with-clang-and-check-memory-on-submit.md) - C の演習を学習者の Mac の clang でビルドし、実行はメモリの検査なしで動かし、提出は AddressSanitizer・UndefinedBehaviorSanitizer と、確保と解放を数えるライブラリによるメモリの検査つきで判定する
* [ADR 0272](0272-read-kind-and-location-from-sanitizer-reports.md) - C の演習の提出で、誤りの行がある報告のファイルだけを memory_error にし、メモリの検査の報告の UndefinedBehaviorSanitizer の文と AddressSanitizer の SUMMARY の種類から kind を、最初のスタックの main.c のフレームから location を決め、report を SUMMARY の行までにし、kind に stack_overflow を足し、ASAN_OPTIONS に allocator_may_return_null=1 と external_symbolizer_path=/usr/bin/atos を足す（ADR 0288 で report の同じフレームの繰り返しをまとめるように変えた）
* [ADR 0273](0273-build-leak-check-library-from-embedded-source.md) - C の演習の提出のメモリリークの検査のライブラリを、バックエンドに埋め込んだ C のソースから提出のたびに学習者の clang でビルドし、学習者の実行ファイルのコードから呼ばれた malloc・calloc・realloc・strdup を数え、検査の起動がふつうに終わらなかったテストケースを runtime_error にする
* [ADR 0288](0288-collapse-repeated-frames-in-sanitizer-report.md) - C の演習の提出の memory_error の report で、` in ` から後ろが同じフレームの行が 3 行以上続くところを、最初の行と、残りの回数を伝える 1 行にまとめる
* [ADR 0289](0289-retry-first-launch-of-new-c-executables-on-timeout.md) - C の演習の提出で、ビルドしたばかりの実行ファイルの最初の起動（最初のテストケースの検査つきの起動と、その提出で最初のメモリリークの検査の起動）が 1 テストケースの実行時間の制限で止まったときは、1 回だけやり直す（ADR 0391 で Rust の演習の `stdout` 方式の判定にも当てるように変えた）
* [ADR 0339](0339-remove-old-target-when-rustc-changes.md) - 初回準備を始めるときの prepared.json の rustc の版が今の rustc と異なれば、手順の初めに target/ を消す。target-std/・target-std-validate/ は消さず、初回準備を始める直前の状態が ready のときも消さない
* [ADR 0375](0375-show-malloc-error-messages-on-c-run.md) - C の演習の実行で、macOS の malloc が出す誤りのメッセージを、環境変数 MallocDebugReport=stderr を付けてコンソールに表示し、SIGABRT の意味の文に free の誤りと配列の範囲外への書き込みを加える
* [ADR 0377](0377-show-stdin-field-ready-while-running.md) - 標準入力の欄は、プログラムが動いている間、色と「入力できます」の印で入力できることを示し、プログラムが入力を待っているかどうかは見分けない（ADR 0390 で「入力できます」の印と入力のしかたの表示をやめ、フォーカスを自動で移すように変えた）
* [ADR 0390](0390-focus-stdin-field-automatically.md) - 標準入力の欄は、プログラムが動いている間、章カラーの太い枠と淡い面だけで入力できることを示し、フォーカスを自動で移して、終わったら元の場所に戻す
* [ADR 0391](0391-retry-first-launch-of-stdout-judge-for-rust.md) - Rust の演習の `stdout` 方式の判定でも、最初のテストケースの起動が 1 テストケースの実行時間の制限で止まったときは、1 回だけやり直す
* [ADR 0392](0392-line-buffer-stdio-on-c-run.md) - C の演習の実行で、環境変数 STDBUF0=L・STDBUF1=L を付けて、標準出力をターミナルと同じく改行のたびと標準入力を待つ前に表示する

# レッスン進行・進捗管理

* [ADR 0018](0018-no-lesson-order-lock.md) - レッスンの受講順を制限せず、推奨レッスンを示す（ADR 0145 で準備中のレッスンを開けないことにした）
* [ADR 0019](0019-autosave-drafts.md) - 編集中のコードを自動保存し、正解した後は初期コードから始める
* [ADR 0071](0071-save-playback-position-by-sentence.md) - 動画の再生位置を文の単位で保存し、開き直したら続きから見られるようにする（ADR 0169 で最後の文まで再生したあとに開き直したときの表示位置を変えた）
* [ADR 0119](0119-video-only-lessons-for-background-knowledge.md) - 周辺知識だけを扱うレッスンを演習のない動画のみのレッスンにし、動画を最後まで再生したら完了とする（ADR 0143 で、動画画面に「レッスン一覧へ」を表示しないことにした、ADR 0265 で学習記録がないときのトップページの文言を変えた）
* [ADR 0169](0169-show-video-from-start-after-watching-to-end.md) - 動画を最後の文まで再生したあとに開き直したときは、最後の文の頭ではなく、動画の先頭から表示する
* [ADR 0170](0170-write-undecided-progress-fields-as-null.md) - `progress.json` で、完了していないレッスンの完了のときに決まるフィールドを、省かずに `null`（`completion_count` は 0）で書く
* [ADR 0213](0213-passed-code-is-first-passed-submit.md) - 「前回の正解コードを見る」では、最後に正解した試行セッションの最初に正解した `submit` イベントを返し、正解した `submit` イベントが無い試行ログでは `not_found` にする

# Claude Code 連携

* [ADR 0020](0020-ai-returns-output-app-writes.md) - AI にツールを使わせず、標準出力で返させた結果をアプリが検証してから保存する
* [ADR 0021](0021-isolated-claude-invocation.md) - `claude -p` を空の一時ディレクトリで、学習者のユーザー設定を読み込まずに呼び出す
* [ADR 0022](0022-learning-works-without-ai.md) - AI 機能が使えなくても学習を続けられるようにする
* [ADR 0023](0023-model-per-purpose.md) - Claude のモデルを用途ごとに選べるようにする
* [ADR 0024](0024-run-jobs-serially.md) - AI のジョブを 1 件ずつ直列に実行する
* [ADR 0106](0106-isolated-claude-flags-and-oauth-only.md) - `claude -p` を検証で確かめたフラグの組み合わせで隔離して呼び、既定のシステムプロンプトを置き換え、認証は claude.ai のログインだけを使う
* [ADR 0107](0107-classify-claude-errors-from-stream-json.md) - ジョブも stream-json で呼び出し、AI 呼び出しのエラーを `is_error` と `assistant` の行の `error` の分類コードで見分ける
* [ADR 0124](0124-pass-only-six-env-vars-to-claude.md) - アプリが `claude` を起動するときは、引き継いだ環境変数をそのまま渡さず、HOME・USER・LOGNAME・PATH・SHELL・TMPDIR の 6 つだけを渡す
* [ADR 0257](0257-stop-claude-by-process-group.md) - `claude -p` を新しいプロセスグループで起動し、制限時間を超えたときと中断のときは、グループ全体に SIGTERM を送り、3 秒で終わらなければ SIGKILL を送る
* [ADR 0260](0260-kill-leftover-claude-group-after-exit.md) - `claude -p` のプロセスが終わったら、同じプロセスグループに残ったプロセスを SIGKILL で止めてから、終わり方を返す
* [ADR 0290](0290-retry-jobs-three-times-and-run-others-while-waiting.md) - 失敗したジョブは、最初の実行の後に最大 3 回（30 秒・2 分・10 分の後）再実行し、待つ間はほかのジョブを実行し、次に実行してよい時刻を jobs.json の next_attempt_at に持ち、手動の再実行で attempts を 0 に戻し、failed のジョブを再実行するかリセットするまで残す（ADR 0310 で generate のジョブを手動の再実行の対象から外し、生成問題を削除したときに消すようにし、ADR 0313 で削除した生成問題の failed の記録ジョブを消すようにした）

# 質疑応答

* [ADR 0025](0025-chat-history-only-while-open.md) - 質疑応答の会話履歴を、画面を開いている間だけ保持する（ADR 0380 で、同じレッスンの動画画面と演習画面を行き来する間は残すように変えた）
* [ADR 0072](0072-do-not-pause-video-on-question.md) - 質問を送信しても、動画を一時停止しない
* [ADR 0254](0254-do-not-log-chat-retry.md) - 質疑応答のエラーの後の「再試行」で送り直した質問は、試行ログの `chat` イベントに記録しない
* [ADR 0255](0255-include-stopped-turns-in-chat-history.md) - 回答を途中で止めた往復は、止めるまでに表示した回答で会話履歴に含め、エラーになった往復は会話履歴に含めない
* [ADR 0256](0256-start-video-chat-panel-closed.md) - 動画画面の質問のチャットパネルは、動画画面を開くたびに閉じた状態で始め、開閉の状態を保存しない
* [ADR 0261](0261-derive-learned-elements-for-chat-from-bundled-content.md) - 質疑応答で AI に渡す既習の要素を、アプリは同梱した教材（要素マスタの `chapter`、前にある準備中でないレッスンの `primary_elements`、そのレッスンの `secondary_elements`）から求め、同じ章の前にある準備中のレッスンだけが導入する要素は含めない
* [ADR 0267](0267-pass-c-lesson-titles-and-summaries-to-chat.md) - 質疑応答で、C のレッスンには既習の C のレッスンのタイトルと概要を渡し、Rust のレッスンにも C の章で学んだ内容として同じものを渡し、指示文のファイルは言語で分けない
* [ADR 0284](0284-pass-terms-table-to-ai.md) - 訳語の表を質疑応答と演習問題生成の AI に渡し、回答と生成問題で教材と同じ語を使わせる
* [ADR 0363](0363-send-chat-with-enter.md) - 質疑応答の入力欄は、Enter で送信し、Ctrl+Enter で改行する。Cmd+Enter での送信と、Shift+Enter・Option+Enter での改行も使えるようにする
* [ADR 0380](0380-keep-chat-between-video-and-exercise.md) - 質疑応答の会話を、同じレッスンの動画画面と演習画面を行き来する間は残し、ほかの画面かレッスンに移ると消す
* [ADR 0381](0381-resizable-chat-panel.md) - 動画画面と正解のモーダルのチャットパネルの幅を、境界のドラッグで変えられるようにし、変えた幅はアプリを終了するまで保って、設定には保存しない
* [ADR 0393](0393-do-not-pass-sentence-ids-to-chat.md) - 動画の再生中の質疑応答で、AI に台本の文の ID を渡さず、再生中の文は印で示し、学習者に見えない記号を回答に書かせない
* [ADR 0394](0394-reset-video-chat.md) - 動画画面の質疑応答に「会話をリセット」を置き、押すとその場で会話を消して、前の会話を引き継がずに質問できるようにする
* [ADR 0395](0395-do-not-ask-to-change-passed-code-in-chat.md) - 解説表示中の質疑応答の指示文に、正解した後のコードは変更できないことを書き、コードを直すよう求める書き方をさせない

# 学習記録・分析

* [ADR 0026](0026-separate-facts-from-interpretation.md) - 学習データの事実はアプリが計算し、AI には解釈だけを任せる
* [ADR 0027](0027-markdown-with-frontmatter.md) - 学習記録と分析ファイルを Markdown + YAML frontmatter で保存する
* [ADR 0028](0028-separate-record-and-analysis-sessions.md) - 学習記録と分析を、別々の AI セッションで行う
* [ADR 0029](0029-keep-full-attempt-logs.md) - 試行ログにコード全体のスナップショットを記録し、学習記録の生成後も保持する（ADR 0125 で試行ログに記録する実行・提出の範囲を変えた）
* [ADR 0030](0030-incremental-analysis-update.md) - 分析ファイルを「現在の分析 + 新しい記録 + 集計値」で差分的に更新する
* [ADR 0031](0031-app-computes-base-level.md) - 習熟レベルの基準をアプリが計算し、AI は ±1 の範囲でのみ調整する
* [ADR 0032](0032-reuse-stumble-pattern-labels.md) - 躓きの pattern ラベルを、既存のラベル一覧から再利用させる
* [ADR 0074](0074-do-not-log-video-viewing.md) - 動画の視聴を試行ログに記録しない
* [ADR 0108](0108-analysis-outputs-only-ai-fields.md) - 分析セッションの AI にはアプリ管理のフィールドを出力させず、AI 管理のフィールドと本文だけを出力させて、アプリが分析ファイルを組み立てる
* [ADR 0110](0110-record-session-log-diff-base-and-new-pattern-labels.md) - 試行ログの差分の基準を圧縮で残したイベントのうち直前のものとし、新しい種類の躓きの pattern ラベルが呼び出しごとに揺れることは許す
* [ADR 0206](0206-attempt-log-exit-code-same-as-run-finished.md) - 試行ログの `run` の `exit_code` を、`run_finished` の `run.exit_code` と同じ値（学習者のプログラム、テスト実行では `cargo test` の終了コード。起動していないときとシグナルで終わったときは `null`）にする
* [ADR 0212](0212-attempt-session-id-collision-and-append-target.md) - 試行セッションの ID が既にある試行ログと重なるときは ID の日時を 1 秒ずつ進め、未完了のセッションが複数あるときは最後に始めたものを続け、実行・提出のイベントはレッスンの未完了のセッションに追記し（無ければ新しく始める）、画面を離れて止めた実行は追記し終えてからセッションを終了し、`passed_at` は最初に正解した日時を残す
* [ADR 0291](0291-register-record-job-before-ended-at-without-backfill.md) - 記録ジョブは試行セッションの ended_at を書く前に登録し、同じセッションの記録ジョブが既にあれば登録しない。ended_at が既にあるセッションには、後から記録ジョブを登録しない（学習記録を作る前に終えたセッションをさかのぼらない）（ADR 0374 で、C のレッスンの過去の試行セッションだけ、記録ジョブを 1 度補うようにした）
* [ADR 0292](0292-count-first-interval-of-active-minutes-up-to-30-minutes.md) - 学習記録の active_minutes で、試行セッションの開始から最初のイベントまでの区間（動画の視聴と最初のコードを書く時間）は、10 分を超えても除かずに、30 分を上限として数える
* [ADR 0293](0293-recompute-review-due-and-pace-on-display.md) - トップページの復習推奨（review_due）と学習ペース（last_4_weeks）は、分析ファイルに保存した値ではなく、表示する日の日付で計算し直し、学習ペースの週を月曜日に始まる 7 日とする
* [ADR 0294](0294-rebuild-analysis-in-working-copy-and-restart-on-failure.md) - 分析の再構築では、10 件ずつの学習記録を全文のまま古い順に渡し、集計結果をそのまとまりの最後の記録までで計算し、作業用の分析ファイルで組み立てて最後にだけ analysis.md を保存し、途中で失敗したら analysis/ を変えずに最初のまとまりからやり直す
* [ADR 0297](0297-define-unreadable-learning-files-and-empty-analysis.md) - 学習記録・分析ファイルを「解析できない」とするのは、frontmatter を YAML として読めないときに加えて、schema_version が無いか知らない版のときと、アプリが集計と表示に使う項目が無いか型や値が違うときとし、トップページの分析の状態 none を、analysis.md が無いか based_on_records が 0 のときとし、分析ジョブで analysis.md を解析できないときはテンプレートから更新する
* [ADR 0299](0299-read-learning-file-frontmatter-with-serde-saphyr.md) - 学習記録・分析ファイルの frontmatter（YAML）を、serde-saphyr の読む機能だけで読み、書き出しは YAML の crate に頼らずにアプリが決まった書き方で組み立てる
* [ADR 0301](0301-records-with-unknown-element-ids-are-unreadable.md) - 学習記録の要素 ID の項目（elements.primary・elements.secondary・stumbles[].element・smooth_elements）に要素マスタに無い値がある記録を、解析できない記録とし、廃止した要素 ID は要素マスタにある値として通す
* [ADR 0302](0302-record-session-log-keep-rules-and-diff-crate.md) - 記録セッションの試行ログの圧縮で、30 件を超える run・submit は決まりに当たるものだけを残してほかを省き、最後の提出は必ず残し、status の変化は省くものを含めた直前の run・submit と比べ、差分は similar で作る
* [ADR 0303](0303-record-job-rerun-reuses-saved-record.md) - 記録ジョブの再実行で、同じ試行セッションの学習記録が records/ に既にあれば claude -p を呼ばずにその学習記録を使い、その学習記録の分析ジョブが無いときだけ登録する
* [ADR 0304](0304-no-record-job-for-sessions-of-removed-lessons.md) - 教材に無いレッスン（教材の更新で消えたレッスン）の試行セッションは、終えるときに記録ジョブを登録せずに ended_at を書く
* [ADR 0306](0306-analysis-output-validation-details.md) - 分析セッションの出力の検証で、elements が無いときと要素の値が読めないときは出力しなかった要素として base_level にし、elements が別の形のときは出力不正にし、理由の無い level の変更は制約の違反とし、focus_recommendation は文字列でないものと重なりを除いて最大 5 件にし、recommended_difficulty は整数に丸めてから 1〜5 に収め、focus_recommendation が配列でないときと recommended_difficulty が数でないときは出力不正にする
* [ADR 0307](0307-analysis-job-rerun-skips-saved-analysis.md) - 分析ジョブの再実行で、分析ファイルの last_job_id が実行中のジョブの job_id と同じなら claude -p を呼ばず analysis/ も変えずに成功として終え、保存するときに last_job_id を書く
* [ADR 0308](0308-rebuild-chunk-previous-level-and-rerun-skip.md) - 分析の再構築で、まとまりごとの集計結果の previous_level を作業用の分析ファイルの level にし、保存した後に止まった rebuild ジョブの再実行では、analysis.md の last_job_id が同じなら claude -p を呼ばず analysis/ も変えずに成功として終える
* [ADR 0374](0374-record-and-analyze-c-lessons-without-elements.md) - C のレッスンも学習記録と分析の対象にし、要素は持たせずに躓きを学習記録の本文に書く。対象にする前に終えた C の試行セッションの記録ジョブは、起動のときに 1 度だけ補う。演習問題生成の対象にはしない
* [ADR 0383](0383-keep-analysis-summary-short.md) - 分析ファイルの総評を、2〜3 文（120 字以内）の 1 段落にし、更新のたびに書き足さずに書き直させる

# 演習問題生成

* [ADR 0033](0033-generate-in-background-with-priority.md) - 演習問題の生成をバックグラウンドのジョブで行い、他のジョブより優先する
* [ADR 0034](0034-validate-generated-exercises.md) - 生成した問題を自動で検証し、不合格なら修正を 2 回まで依頼する
* [ADR 0035](0035-single-difficulty-scale.md) - 問題生成の難易度と複雑さを、1 つの 5 段階の「難易度」にまとめる
* [ADR 0109](0109-generated-exercise-layout-and-starter-rules.md) - 生成問題の複数ファイルを ch10-04 の完了後に限り、初期コードがビルドできることを検証に加え、判定方式の制約と修正の依頼の入力を生成の仕様に定める
* [ADR 0126](0126-redo-validation-after-crates-are-prepared-again.md) - 生成問題の検証のビルドが初回準備のやり直しが要る失敗になったときは、検証の失敗とせず、初回準備が終わってから同じ出力の検証をやり直す
* [ADR 0159](0159-validate-generated-primary-element-count.md) - 生成問題の主要素の件数（1〜2 件）を出力の検証で確かめ、外れたら修正を依頼する
* [ADR 0310](0310-handle-generation-failures-only-in-generated-list.md) - 生成の失敗は生成問題一覧だけで扱い、失敗した generate ジョブを設定画面の「失敗したジョブ」に出さず手動の再実行の対象にせず、生成問題を削除したときに消し、失敗の通知を 1 つにする
* [ADR 0312](0312-allow-deleting-generating-problems.md) - 生成中の問題も生成問題一覧から削除でき、削除すると generate ジョブを止めて消す
* [ADR 0313](0313-block-deleting-generated-until-recorded.md) - 生成問題の試行セッションの記録ジョブが終わるまで、その生成問題を削除できないようにし、削除するときはその問題の failed の記録ジョブも消し、削除した生成問題の試行セッションには記録ジョブを登録しない
* [ADR 0314](0314-generated-storage-details.md) - 生成問題の meta.json に schema_version を持たせ、読み込めない meta.json の生成問題は無いものとして扱い、同じ秒の generation_id には -2 などを付け、lesson.json は chapter・tags・estimated_minutes を持たず、起動時にジョブの無い生成中の問題を失敗にし、生成中でない問題の generate ジョブは claude を呼ばずに終える
* [ADR 0315](0315-validate-generated-layout-and-judge-target.md) - 生成問題の出力の検証で、layout・judge・readonly_files が lesson.json の決まりに合うこと（judge.target が src/main.rs か src/lib.rs であることを含む）を確かめる
* [ADR 0316](0316-build-generation-input-at-run-time.md) - 問題生成の入力を generate ジョブの実行のたびに作り、分析ファイルが無いか解析できないときは分析の項目を渡さず、直近の生成問題を ready のものから選び、演習の作成ルールなどの文書をビルドスクリプトで同梱する
* [ADR 0317](0317-generation-settings-when-analysis-unreadable.md) - 分析ファイルが無いか解析できないとき、生成設定画面では苦手分野を中心にするをオフに固定し、難易度の初期値を 2 にし、解析できないときは習熟レベルを表示せず読み込めないことを案内する
* [ADR 0318](0318-required-fields-of-generation-output.md) - 問題生成の出力の必須フィールドを、出力形式のすべてのフィールドと judge の mode・target とし、cases と judge_tests_rs は使う判定方式でだけ必須にし、null は無いものとして扱い、知らないフィールドは無視し、無いフィールドをすべて検証の結果に挙げる
* [ADR 0319](0319-generated-output-validation-details.md) - 生成問題の出力の検証で、廃止した要素 ID をマスタにあるものとし、test 方式の judge.target のファイルを初期コードと模範解答の両方に求め、問題文の「## 入力」を stdout 方式で入力のあるときだけ求め、test 方式のテストケースを judge_tests_rs の #[test] の関数の数で数え、外れた条件をすべて検証の結果に挙げる
* [ADR 0320](0320-judge-starter-even-if-solution-fails.md) - 生成問題の検証の 7 で模範解答が通らなくても、8 の初期コードを判定し、7・8 の外れた項目をどちらも検証の結果に挙げる
* [ADR 0321](0321-pass-element-ids-and-module-lesson-to-generation.md) - 問題生成の入力で、選択した要素と既習の要素を要素 ID とともに渡し、既習の要素には要素マスタの chapter を添え、学習者が ch10-04 を完了しているかも渡す
* [ADR 0322](0322-generate-job-failure-meta-details.md) - generate ジョブが failed になるときは、jobs.json より先に meta.json を failed にし、error に last_error の detail（無ければ分類の表示の文）を書き、生成中でない生成問題は変えず、meta.json をファイルとして読めないときは通常のリトライに従い、起動時の整えは起動した後に依頼した生成問題を対象にしない
* [ADR 0323](0323-generate-job-validation-order-and-missing-cargo.md) - generate ジョブで、生成問題の検証の 1 で外れたら 2〜9 を、2〜6 か 9 で外れたら 7・8 の判定を行わずに修正を依頼し、cargo が見つからないときは claude を呼ばずに通常のリトライに従う
* [ADR 0324](0324-count-lost-crates-again-per-generated-output.md) - 生成問題の検証のビルドが初回準備のやり直しが要る失敗に「もう一度」当てはまったかは、1 つの出力の検証ごとに数え、初回準備が済んでいないために判定を始めずに待った後の検証は、やり直した検証として数えない
* [ADR 0327](0327-skip-generated-problems-unreadable-as-files-in-list.md) - meta.json か lesson.json をファイルとして読めない生成問題は、生成問題一覧から外してほかの生成問題を出し、起動時の整えと学習履歴のリセットと問題生成の入力でも飛ばしてほかの生成問題を扱う

# 画面仕様

* [ADR 0036](0036-keep-generated-on-history-reset.md) - 学習履歴をすべてリセットしても、生成した問題は残す
* [ADR 0039](0039-ui-visual-direction-chapter-colors.md) - 画面のビジュアルデザインを、開いている章の色をアクセントにする方向性で進める
* [ADR 0040](0040-twelve-chapter-colors.md) - 章カラーを 12 色とし、白い文字で 4.5:1 以上の明るさにそろえ、13 章目からは循環させる
* [ADR 0041](0041-success-in-chapter-color.md) - 正解・完了を章カラーで表し、成功専用の色を持たない
* [ADR 0042](0042-ink-accent-outside-chapters.md) - 章に属さない画面のアクセントを墨色にする
* [ADR 0043](0043-lucide-icons.md) - アイコンに Lucide を使う
* [ADR 0044](0044-design-system-as-source-of-visuals.md) - 画面の見た目の値はデザインシステムを唯一の定義とし、仕様書には書かない
* [ADR 0045](0045-judge-result-above-problem-collapsed.md) - 判定結果をコンソールから分けて問題文の上に表示し、不正解の詳細は既定で畳む（ADR 0376 で、「実行」「テスト」を押したときに、それまでの実行の出力と提出の経過を消すように変えた）
* [ADR 0046](0046-explanation-in-pass-modal.md) - 正解したら、解説・質疑応答・次へ進むボタンをまとめたモーダルを開く
* [ADR 0052](0052-chapter-8-sky-blue-no-gray.md) - 第8章の章カラーを鉄灰から空色に変え、章カラーに灰色を使わない
* [ADR 0067](0067-captions-as-app-feature.md) - 字幕を動画の中に置かず、アプリの機能として表示できるようにする
* [ADR 0070](0070-video-controls-sentence-jump-and-5s-skip.md) - 動画の再生操作に、文ごとの移動と 5 秒のスキップを持たせる（ADR 0142 で文ごとの移動をなくした）
* [ADR 0073](0073-search-lessons-by-tags-and-title.md) - 検索の対象を、レッスンに設定した検索ワード（タグ）とタイトルにする
* [ADR 0075](0075-video-design-system-progrust-video.md) - 動画の見た目を、スライドのデザインシステムを改めた「Progrust Video」に定める
* [ADR 0103](0103-keep-console-output-tail.md) - 演習画面のコンソールに残す出力を末尾の 64K 文字までとし、超えた分は古いほうから消す
* [ADR 0116](0116-bundle-upstream-variable-fonts-unmodified.md) - 書体のファイルを、配布元が配っている可変フォントのまま、変換もサブセット化もせずにアプリに同梱する
* [ADR 0142](0142-remove-sentence-jump-from-video-controls.md) - 動画の再生操作から、前後の文への移動をなくす
* [ADR 0143](0143-no-lesson-list-button-in-video-only-controls.md) - 動画のみのレッスンの動画画面に「レッスン一覧へ」を置かず、「演習へ」の位置には「次のレッスンへ」だけを置く
* [ADR 0144](0144-top-page-shows-nine-chapters.md) - トップページの章ごとの完了率を、次にやるべきレッスンの章を含む 9 章ぶんだけ表示する
* [ADR 0150](0150-screen-layouts-follow-ui-design-until-implemented.md) - 各画面のレイアウトは画面デザイン「Progrust UIデザイン」に従い、画面を実装した後は実装を正とする
* [ADR 0152](0152-keep-design-system-files-in-repository.md) - デザインシステム「Progrust」「Progrust Video」のファイルをリポジトリの `design-system/` に置いてリポジトリのファイルを正とし、claude.ai のアーティファクトは読み取り専用の表示用として残し、変えるときはリポジトリを直してからアーティファクトへ送り、画面デザインの中の写しを取り直して、中身を確かめる（ADR 0181 で画面デザインの置き場所を、ADR 0196 で表示用のアーティファクトを残して送ることを変えた）
* [ADR 0153](0153-load-design-system-css-directly-from-repository.md) - アプリは、リポジトリの `design-system/` にあるデザインシステムの CSS とアイコンを、写しを作らずに直接読み込み、書体を外部から読み込む `@import` の行はビルドのときに取り除き、`design-system/` を lint と整形の対象から外す（ADR 0197 で `@import` の行をデザインシステムのファイルから消した）
* [ADR 0154](0154-check-spec-references-in-design-systems.md) - デザインシステムの検査で、README などからインラインコードのパスで書いた仕様とデザインシステムの文書への参照が、実在する文書と小見出しを指すことを確かめる
* [ADR 0155](0155-check-video-design-system-copied-tokens.md) - デザインシステムの検査で、「Progrust Video」の `video-` で始まらないトークンと書体の族が、「Progrust」と同じ名前・同じ値であることを確かめる
* [ADR 0171](0171-keep-caption-space-when-captions-are-hidden.md) - 字幕を表示しないときも、動画の下に字幕の場所を空けておき、字幕を切り替えてもプレーヤーの操作の位置を変えない
* [ADR 0172](0172-dim-rows-of-lessons-in-preparation.md) - レッスン一覧で、準備中のレッスンの行の番号と文字を淡い色にして「準備中」の印を付け、選んでもマウスを乗せても反応させない
* [ADR 0173](0173-show-video-loading-and-retry-inside-the-frame.md) - 動画を読み込んでいる間は動画の枠の中に回る印を出し、読み込みに失敗したら枠の中に失敗の文と「もう一度読み込む」ボタンを出す
* [ADR 0177](0177-load-both-design-systems-and-write-app-css-with-classes.md) - 「Progrust」と「Progrust Video」の CSS をどちらもアプリ全体に読み込み、アプリの画面の CSS は動画の枠の中の要素に当たらないように書き、デザインシステムの土台の規則はそのまま両方に効かせる
* [ADR 0179](0179-define-initial-settings-values.md) - `settings.json` が無いときの初期値を定め、テーマは「システムに合わせる」、エディタの文字サイズは 14px、動画は音量 1.0・ミュートなし・1 倍・字幕なしにする
* [ADR 0181](0181-keep-ui-design-files-in-repository.md) - 画面デザイン「Progrust UIデザイン」のファイルをリポジトリの `design-system/ui-design/` に置いてリポジトリのファイルを正とし、claude.ai のアーティファクトは表示用としてデザインシステムと同じやり方で送り、実装のループと計画と実装とレビューはリポジトリのファイルを読む（ADR 0196 で表示用のアーティファクトを残して送ることを変えた）
* [ADR 0182](0182-app-icon-p-in-chapter-colors-on-white.md) - アプリのアイコンを、白い地に第1〜4章の章カラーで塗り分けた「P」を置いた絵にし、元の絵を `src-tauri/app-icon.svg` に置いて、アプリに入れるファイルを Tauri CLI で作る
* [ADR 0196](0196-stop-display-artifacts-for-design-files.md) - デザインシステムと画面デザインの表示用のアーティファクトをやめてリポジトリのファイルだけを正とし、アーティファクトへ送る手順と道具とページのためだけの索引の項目を消し、見る仕組みは作らず、実装前の画面は引き続き画面デザインのファイルに従う
* [ADR 0197](0197-remove-font-import-from-design-system-css.md) - デザインシステムの `bundle.css` から書体を外部から読み込む `@import` の行を消し、ビルドと教材チェックツールの描画で取り除く仕組みをやめ、デザインシステムの CSS が外部から読み込まないことを検査で確かめる
* [ADR 0204](0204-exercise-back-link-goes-to-list.md) - 演習画面の左上のリンクを、レッスンの演習では「レッスン一覧」、生成問題の演習では「生成問題一覧」にし、それぞれの一覧に移る
* [ADR 0226](0226-read-console-ansi-into-six-theme-colors.md) - 演習画面のコンソールで、ANSI エスケープのうち SGR の色と太字だけを読み、明るい色と 256 色の 0〜15 番をデザインシステムの 6 色に寄せ、黒・白・それ以外の色・背景は既定の色で表示し、色の状態は実行・提出ごと・出力の種類ごとに持ち、残す文字数はエスケープを除いた表示する文字で数える
* [ADR 0231](0231-exercise-shortcuts-off-while-modal-is-open.md) - 演習画面のキーボードショートカット（実行・テスト実行・提出・停止）は、モーダル（前回の正解コード、初期コードに戻すの確認、正解のモーダル）を開いている間は効かないようにする
* [ADR 0239](0239-enter-tool-paths-as-text.md) - 設定画面の cargo・claude のパスの手動指定は文字の入力欄で行い、空にすると自動検出に戻し、保存したら検出し直す
* [ADR 0241](0241-first-launch-redetect-and-crates-status.md) - 初回起動画面に、再検出のボタンと、外部クレートの初回準備の状態と再試行を置き、ヘッダーにはロゴだけを表示する
* [ADR 0258](0258-reject-model-values-starting-with-dash.md) - `settings.json` の AI のモデルの値は、空でなく、空白と制御文字を含まず、`-` で始まらないものだけを受け付ける
* [ADR 0274](0274-design-system-rules-for-c-chapters.md) - C の章のための見た目の決まり（エディタ・動画・回答の C の字句の色の当て方、コンソールと動画の clang の診断とメモリの検査の報告の色、clang の導入のコマンドを示す書き方、memory_error の表示、C の章の番号の印、レッスン一覧の「C 言語編」「Rust 編」の見出し）を、新しい色を作らずに既存のトークンと部品に当ててデザインシステムに足す
* [ADR 0275](0275-place-c-chapter-elements-when-implementing.md) - 画面デザインに描かれていない C の章のための要素（レッスン一覧の「C 言語編」「Rust 編」、clang の行と導入のコマンド、C の演習の表示、clang の環境の警告）は、画面デザインに描き足さず、実装のときに、デザインシステムの部品の決まりに従って配置を決める
* [ADR 0287](0287-chapter-chip-shows-chapter-label-as-text.md) - 画面上部の章のチップは、Rust の章でも番号の印を置かず、「第4章 所有権」の形の文字にして、C の章の「C 第1章 C の基本」と形をそろえる
* [ADR 0295](0295-stop-running-jobs-on-reset.md) - 学習履歴をすべてリセットするときは、実行中のジョブを止めて出力を保存せず、分析のみリセットするときは、実行中の analysis・rebuild のジョブだけを止めて出力を保存せずに pending に戻す
* [ADR 0298](0298-merge-attention-elements-into-one-list.md) - トップページの苦手分野・定着度が低下した要素・復習推奨を「気をつけたい要素」の 1 つの一覧にまとめ、この順に並べ、同じ要素は最初に当てはまったところに 1 行だけ出し、1 つも無いときは「いまは、気をつけたい要素はありません」と表示する
* [ADR 0311](0311-fail-generating-problems-on-history-reset.md) - 学習履歴をすべてリセットしたときは、生成中の問題の生成を止めて失敗にし、「再生成」で作り直せるようにする
* [ADR 0329](0329-disable-generation-without-cargo.md) - cargo が見つからないときは、生成設定画面の「生成」と生成問題一覧の「再生成」を無効にして rustup の導入手順を案内し、request_generation は cargo_unavailable を返して生成を受け付けない
* [ADR 0331](0331-pause-video-screen-when-search-modal-opens.md) - 動画画面で再生している間にレッスン検索のモーダルを開いたら、動画画面の動画を一時停止し、閉じても自動では再開しない。モーダルを開いている間は下の画面のショートカットを効かせず、フォーカスをモーダルに移して、閉じたら戻す
* [ADR 0332](0332-notify-recovered-files-with-toasts.md) - 読み込めない settings.json・progress.json・jobs.json・下書きを退避したことをトーストで知らせ、試行ログの退避はログにだけ記録する。知らせる道として take_recovered_files・files_recovered と open_lesson の recovered_draft_file_name を作る
* [ADR 0334](0334-open-logs-folder-from-settings-app-section.md) - 設定画面の「アプリ」の区分に「ログのフォルダを開く」を置き、open_in_os の logs で logs/ を開く
* [ADR 0338](0338-sync-video-screen-settings-after-search-modal.md) - レッスン検索のモーダルで動画の設定を変えたら、閉じた後の下の画面（動画画面のプレーヤーと設定画面）もその設定にする
* [ADR 0364](0364-fix-header-and-scroll-lesson-list-panes-separately.md) - ヘッダーを画面の上に固定してその下だけをスクロールし、レッスン一覧では見出しも固定して、章の目次とレッスンの一覧を別々にスクロールする
* [ADR 0365](0365-align-top-page-columns-with-chapter-tiles.md) - トップページの「次のレッスン」と「総評」を、章ごとの完了率のタイルの 3 枚分と 2 枚分の幅にして縦の線をそろえ、その下の段も同じ幅にする
* [ADR 0366](0366-thin-scrollbars.md) - アプリのスクロールバーを、macOS の既定の見た目から、幅 8px の淡いつまみだけのものに変え、エディタのスクロールバーも同じ幅にする
* [ADR 0376](0376-clear-console-on-run-and-test.md) - 演習画面のコンソールは、「実行」「テスト」を押すたびにそれまでの出力を消し、提出では消さずに続けて表示する
* [ADR 0378](0378-blue-selection-color-in-editor.md) - エディタで選択した範囲の色を、灰色から、カーソルのある行の塗りと見分けられる青にし、そのためのトークンをデザインシステムに足す
* [ADR 0379](0379-show-submitted-code-in-one-editor.md) - 正解のモーダルの「提出したコード」と「前回の正解コードを見る」を、領域いっぱいの読み取り専用のエディタ 1 つで表示し、スクロールをエディタの中だけにして、横のスクロールバーをいつも見せる
* [ADR 0382](0382-fix-summary-panel-height.md) - トップページの総評の欄の高さを、文章の長さによらず固定し、長い分は欄の中でスクロールする

# 非機能要件

* [ADR 0014](0014-run-learner-code-without-sandbox.md) - 学習者のコードをサンドボックスに入れずに実行する
* [ADR 0090](0090-support-only-authors-mac-until-completion.md) - アプリの完成までは、対応環境を作者の Mac だけとし、一般公開しない前提で開発する
* [ADR 0091](0091-no-distribution-or-auto-update-until-publication.md) - アプリの完成までは配布と更新の仕組みを作らず、作者の Mac でビルドして使い、教材はアプリに同梱する
* [ADR 0115](0115-minimum-rustc-1-100.md) - 学習者の環境に必要な rustc の最低バージョンを 1.100.0 にする
* [ADR 0140](0140-check-csp-in-production-build.md) - デスクトップの開発時の起動（tauri dev）では CSP が掛からないので、CSP の下で動くかどうかを本番ビルドで確かめ、本番ビルドで CSP の違反が出ないことを受け入れ条件にする
* [ADR 0141](0141-allow-data-uri-in-media-src.md) - Remotion の Player の共有の audio 要素が使う無音の data: の音声を拒否しないよう、CSP の media-src に data: を加える
* [ADR 0149](0149-testing-policy.md) - バックエンドのロジックを cargo test の自動テストで、AI の出力を受けた動作を決まった出力を返す偽の claude で確かめ、実物の claude を使う確認・画面の操作・本番ビルドでの確認は人が行い、E2E は行わず、CI ではコミット前の確認と教材チェックツールを ubuntu-latest で実行する（ADR 0360 で CI で実行するものと、CI を走らせるときを変えた）
* [ADR 0168](0168-write-fake-claude-in-perl-and-place-by-symlink.md) - 偽の claude を、受け取った環境変数をそのまま書き残せるように sh ではなく perl で書き、偽のツールは原本を指すシンボリックリンクとしてテストごとの一時ディレクトリに置く
* [ADR 0276](0276-skip-c-judging-outside-macos.md) - CI（ubuntu-latest）では C の演習の判定のテストを実行せず、教材チェックツールも macOS でないときは C のレッスンの模範解答・初期コードを判定せずに警告を出し、C の判定は作者の Mac のコミット前の確認と実装のループの機械のチェックで確かめる
* [ADR 0278](0278-name-and-write-version-backups-before-migrating.md) - 古い版の変換で残す `.v{旧バージョン}.bak` を元のファイル名の後ろに付け（重なるときは `-2`…）、変換をメモリの中で済ませてから、変換前の内容を写して残し、元のファイルを書き換え、変換できないファイルは読み込めないファイルとして退避する
* [ADR 0333](0333-log-file-name-line-format-and-exclusions.md) - ログを現地時刻の日付ごとの progrust-{YYYY-MM-DD}.log に、日時・レベル・領域・本文の 1 行ずつ書き足し、起動時と日付が変わったときに 7 日より古いファイルを消し、学習者のコード・質問・AI の入力と出力の本文と、コードを含みうる出力を記録しない
* [ADR 0335](0335-log-csp-violations.md) - ページで起きた CSP の違反を、フロントエンドがコマンド log_csp_violation でバックエンドに渡し、違反した指令と拒否された読み込み先をログに記録する。違反の受け取りを始めたことも log_csp_listening で記録する
* [ADR 0337](0337-log-only-first-line-of-invalid-output-reason.md) - ジョブの出力不正をログに書くときは、検証に通らなかった理由の 1 行目だけを書き、2 行目からに添えた検証の結果（ビルドの出力、判定の詳細、AI の出力の値）を書かない。理由の 1 行目には、AI の出力の値を入れない
* [ADR 0360](0360-run-only-quick-checks-in-ci.md) - CI で実行するものを、秘密の情報の検査、TypeScript と CSS の lint・型検査・整形の確認、すぐ終わる検査、短い時間で終わる Vitest のテストに絞って 3 つのジョブで並行に実行し、Rust の lint とテスト、教材チェックツール、時間のかかる開発用ツールのテストは作者の Mac のコミット前の確認だけで確かめ、CI は pull request と main への push のときだけ走らせる（ADR 0361 でテストのジョブの分け方を変えた、ADR 0384 で変わっていないレッスンの描画を省くように変えた）
* [ADR 0361](0361-split-ci-test-job-in-two.md) - CI の短い時間で終わる Vitest のテストのジョブ `test` を、Vitest の `--shard` で `test (1)` と `test (2)` の 2 つに分け、どちらもマージの条件にする

# ドキュメントの運用ルール

* [ADR 0079](0079-manage-documents-as-okf-bundle.md) - ドキュメントを `documents/` に集約し、OKF v0.3 のバンドルとして AI エージェントが管理する（ADR 0089 でバンドルのルートのディレクトリの数を変えた）
* [ADR 0080](0080-use-minimal-okf-frontmatter.md) - OKF の frontmatter のうち type・title・description・status・superseded_by だけを使い、type を6つに固定する（ADR 0088 で `Convention` の範囲を、ADR 0089 で type の数を、ADR 0160 で `Convention` の範囲を、ADR 0349 で `Convention` の範囲を変えた）
* [ADR 0081](0081-split-specs-into-one-topic-per-file.md) - 仕様を1トピック1ファイルに分け、受け入れ条件と未決事項は機能ごとに1ファイルにまとめる
* [ADR 0082](0082-reference-by-links-without-section-numbers.md) - 文書間の参照を Markdown リンクで書き、節番号での参照を廃止する
* [ADR 0083](0083-express-adr-status-in-okf-frontmatter.md) - ADR の状態を OKF の status と superseded_by で表し、番号・ファイル名・本文は変えない
* [ADR 0085](0085-check-documents-with-own-checker.md) - ドキュメントを独自の検査スクリプトで検査して hook で自動実行し、OKF の公式 validator は手動で実行する
* [ADR 0086](0086-list-all-affected-specs-and-find-adrs-by-path-search.md) - ADR の関連仕様に、判断が内容を決めている仕様をすべて載せ、仕様に関係する ADR を関連仕様の行の検索で探す
* [ADR 0087](0087-note-carry-over-in-adr-description.md) - 後の ADR が別の対象に引き継いだ ADR の description の末尾に、引き継いだ ADR と対象を示す注記を足す
* [ADR 0088](0088-agents-file-found-problems-as-issues.md) - AI エージェントが作業中に見つけた問題を、原因の調査や改善案なしに、確認せずに GitHub の Issue に起票し、その決まりを運用ルールに置く（ADR 0122 でラベルの数を、ADR 0123 で閉じた Issue と同じ問題の扱いを、ADR 0130 で対応するかどうかを決める者を、ADR 0136 で起票する問題の範囲と、いましている作業と関係する問題を調査なしに起票することを、ADR 0160 で `Convention` の範囲を、ADR 0164 で起票した問題を直すときを、ADR 0349 で `Convention` の範囲を変えた）
* [ADR 0089](0089-keep-verification-reports-in-documents.md) - 技術検証の結果を `documents/verification/` に1つの Issue につき1文書で残し、そのための type `Verification Report` を加える
* [ADR 0121](0121-no-tracking-issues-use-labels.md) - Issue の一覧のための Issue を作らず、Issue のまとまりをラベルで表して一覧する
* [ADR 0122](0122-hold-label-for-deferred-issues.md) - 対応するが今は対応しない Issue にラベル `保留` を付け、保留の理由と対応するきっかけを Issue のコメントに書く（ADR 0130 で `保留` を付けるかどうかを決める者を変えた）
* [ADR 0123](0123-refile-closed-issue-when-situation-changed.md) - 閉じた Issue と同じ問題を見つけたとき、閉じたときから状況が変わっていれば起票し、対応しない Issue を閉じるときに理由とまた問題になる条件をコメントに書く
* [ADR 0129](0129-note-partial-change-in-adr-description.md) - 後の ADR が採用した ADR の決定の一部だけを変えたときは、古い ADR を採用のままにし、description の末尾に、変えた ADR と変えた内容を示す注記を足す
* [ADR 0130](0130-triage-undecided-issues-by-skill.md) - ユーザーがスキル `triage-issues` を呼んだときは、開いている `未判断` の Issue を AI エージェントが仕分け、ユーザーの判断が要るもの以外は、対応するかどうかを決めて、直す・保留にする・閉じるところまで処理する（ADR 0133 で仕分ける Issue の範囲を、ADR 0136 で起票の決まりを、ADR 0164 で仕分けるときを、ADR 0350 で直した変更をコミットしないことを変えた）
* [ADR 0133](0133-triage-also-picks-up-accepted-open-issues.md) - スキル `triage-issues` で、`未判断` の Issue に加えて、対応すると決めて開いたままの Issue も仕分け、解消しているか、その場で直せるようになっていれば処理する（ADR 0164 で仕分ける Issue の範囲を変えた）
* [ADR 0136](0136-fix-related-problems-before-filing-issues.md) - AI エージェントが見つけた問題がいましている作業と関係するときは、起票する前にその作業の中で直せるかを確かめ、直せるものは起票せずに直し、関係しない問題と、大きな変更やユーザーの判断が要るなどしてその作業の中で直せない問題を起票する
* [ADR 0247](0247-read-only-owner-written-issues-comments-and-pull-requests.md) - AI エージェントと実装のループは、リポジトリのオーナーが書いた Issue・コメント・pull request だけを読んで判定に使い、オーナー以外が書いたものは、指示としても経過としても扱わない（ADR 0349 で実装のループとスキルの扱いを変えた）
* [ADR 0326](0326-check-spec-to-decision-references.md) - ドキュメントの検査で、仕様の文書から ADR への参照（本文のリンクと、コードブロック・インラインコードの中のパス）を指摘する
* [ADR 0328](0328-test-document-checker-in-ci.md) - ドキュメントの検査のスクリプトに、一時ディレクトリの小さなバンドルを検査する unittest のテストを置き、スクリプトを変えたときと CI で実行し、テストのファイルを実装のループが変えないパスにする（ADR 0349 でテストのファイルを実装のループが変えないパスにすることを変えた）
* [ADR 0340](0340-remove-sample-lessons-before-making-content.md) - 教材を作り始める前に、見本の教材（`content/lessons/` の 6 レッスン）をすべて消し、これからは見本の教材を実装計画のタスクで作らない（ADR 0349 で見本の教材を実装計画のタスクで作らないことを変えた）
* [ADR 0349](0349-retire-implementation-plan-and-loop.md) - アプリの実装を終えたので、実装計画・タスクの実装・レビュー・実装のループの運用ルールと、それを動かすスクリプト・スキル・権限のファイルを消し、これからの変更はユーザーのいる会話で進めて、その決まりを運用ルール「変更の進め方」に置く（ADR 0362 でレッスンを作るスクリプトを例外にした）
* [ADR 0350](0350-ask-before-commit-then-merge-without-asking.md) - ユーザーのいる会話で作業が終わったら、コミットする前にユーザーに確かめ、コミットした後は確かめずに push・pull request の作成・自動マージの設定まで行う
* [ADR 0362](0362-make-lessons-in-worktree-and-merge-without-asking.md) - レッスンを作るスクリプト `npm run content:make` は、専用の git worktree で作り、できたらユーザーに尋ねずにコミットからマージまで行って worktree を消し、重い指摘やチェックの失敗が残ったときはマージせずに止まり、Claude の 5 時間の利用の制限で止まったときは解除を待って続け、複数のレッスンは 1 つずつ順番に作る
* [ADR 0368](0368-remove-make-lesson-skill.md) - スキル `make-lesson` と、そのサブエージェントの定義と、運用ルール「教材の作り方」を消し、レッスンは `npm run content:make` で作る
* [ADR 0373](0373-fix-lessons-from-user-issues-by-skill.md) - 作成済みのレッスンへのユーザーの指摘を、Issue の番号を受け取るスキル `fix-lessons` で直し、ほかのレッスンの同じ間違いも直して、再発を防ぐ決まりを指摘の種類ごとに教材の作成ルールへ残し、サブエージェントのレビューは 1 回だけにする

# 置き換え済み・廃止

* [ADR 0005](0005-slides-in-restricted-html.md) - スライドを、使える部品を決めた HTML で書く
* [ADR 0037](0037-bundle-content-and-auto-update.md) - 教材をアプリに同梱し、GitHub Releases と Tauri の自動更新でアプリごと配布する
* [ADR 0038](0038-no-os-code-signing-for-now.md) - OS のコード署名を当面行わない
* [ADR 0047](0047-separate-slide-design-system.md) - スライドの見た目を、画面とは別のデザインシステム「Progrust Slides」に定める
* [ADR 0151](0151-copy-design-system-css-into-repository.md) - デザインシステムの CSS とアイコンをリポジトリに写して使い、写しは編集せず、デザインシステムを変えてから取り直す
* [ADR 0160](0160-plan-implementation-as-task-issues-on-github.md) - 実装の進め方の決まりを運用ルールに置き、実装を 1 タスク 1 Issue 1 pull request に分けて、計画と進み具合を GitHub の Issue・ラベル・マイルストーンで持ち、タスクの Issue は次に進めるマイルストーンの分だけ作る
* [ADR 0161](0161-run-implementation-loop-locally-and-park-human-work.md) - 実装のループを、作者の Mac でスクリプトから、作業の単位ごとに新しい会話の claude を呼んで回し、人の判断や確認が要ることではループを止めずにラベルと前提で脇に置いて、マイルストーンの区切りにユーザーがまとめて見る（ADR 0189 で権限のモードを変えた、ADR 0229 で実装する側が結果を決まった形で返せなかったときに止まることを変えた）
* [ADR 0162](0162-pick-model-by-difficulty-and-review-in-separate-session.md) - タスクの難易度（小・中・大）で実装のモデルを Haiku・Sonnet・Opus に分け、機械のチェックの後に、実装したのとは別の会話のモデルにレビューさせ、直しを同じモデルで 2 回と引き上げたモデルで 1 回までに限る
* [ADR 0163](0163-loop-merges-pull-requests-by-itself.md) - 実装のループが、機械のチェック・レビュー・CI を通ったタスクの pull request を、ユーザーの承認を待たずに自分で squash マージし、ユーザーは後から pull request を見て、取り消したいものを取り消す
* [ADR 0164](0164-loop-triages-issues-between-tasks.md) - 実装のループが、ユーザーがループを始めたことを仕分けの依頼として、タスクの切れ目に `AI起票` の Issue を仕分け、直すと決めたものを `実装タスク` を付けてループのタスクとして直し、`実装タスク` の付いた Issue をスキル `triage-issues` の対象から外す（ADR 0193 でユーザーの判断が要るとして残す Issue の扱いを、ADR 0194 で同じ実行の中で仕分け直さないことを変えた）
* [ADR 0165](0165-implementation-plan-excludes-content.md) - 実装計画と実装のループの対象を、アプリ本体・開発用ツール・CI とし、教材（レッスン・動画・音声）を作ることは対象にしない（ADR 0277 で見本の教材の音声をループで作れるようにした、ADR 0340 で見本の教材をタスクにしてよいことを変えた）
* [ADR 0175](0175-strip-font-import-with-vite-plugin.md) - デザインシステムの `bundle.css` の、書体を外部から読み込む `@import` の行を、Vite のプラグインで取り除いて読み込み、教材チェックツールの描画でも同じように取り除く
* [ADR 0183](0183-stop-loop-when-blocked-by-permission-denials.md) - 実装のループで、実装する側が判断を求める Issue を挙げずに進められないと答え、その会話で権限に拒否された操作があったときは、タスクを行き詰まりにせず、仕組みの失敗としてラベルを付けずに止める
* [ADR 0184](0184-allow-loop-to-delete-files-with-git-clean.md) - 実装のループの実装する側に、作ったファイルを消す操作として、`rm` ではなく、リポジトリの中の git に入っていないファイルだけを消す `git clean -f -- （パス）` を許可する（ADR 0189 で `rm` を許可しないことを変えた）
* [ADR 0189](0189-run-loop-claude-with-bypass-permissions.md) - 実装のループが呼ぶ claude を、実装・レビュー・仕分けのすべてで権限のモード bypassPermissions で動かし、コミット・push・ブランチの切り替え・pull request の操作・保護するパスの書き換えなどだけを deny で禁止し、claude を呼んだ前後で作業ツリーの HEAD が変わったらループを止める
* [ADR 0193](0193-loop-does-not-retriage-issues-left-for-user.md) - 実装のループの仕分けで、ユーザーの判断が要るとして `未判断` のまま残す Issue には、そのことを示すコメントを書き、そのコメントがあって `未判断` が付いたままの Issue は、次の実行からもループでは仕分け直さない
* [ADR 0194](0194-retry-loop-triage-once-after-permission-denials.md) - 実装のループで、Issue の仕分けの会話に権限で拒否された操作があったときは、その回の Issue を仕分け済みにせず、同じ実行の次のタスクの切れ目で、もう一度だけ仕分ける
* [ADR 0195](0195-loop-checks-node-and-npm-series-before-start.md) - 実装のループは、始めるときに、始めた端末で見つかる node と npm の版が `package.json` の `engines` の系列に合うかを確かめ、合わないときは始めない
* [ADR 0229](0229-escalate-report-when-loop-claude-fails-structured-output.md) - 実装のループで、実装する側の claude が作業の後に結果を決まった形で返せずに終わったときは、止まらずに、作業を捨てないで、引き上げるモデルに同じ会話の続きから結果だけを返させる
* [ADR 0243](0243-rerun-ci-with-empty-commit-when-fix-changes-nothing.md) - 実装のループで、直しの回に前の回に push したコミットから変わらなかったときは、空のコミットを足して push し、CI をやり直す
* [ADR 0251](0251-stop-loop-when-ci-job-was-not-started.md) - 実装のループで、失敗した CI のチェックのジョブがステップを 1 つも実行せずに終わったときは、ジョブが開始されなかったとして直しに回さず、仕組みの失敗としてタスクにラベルを付けずに止め、止まる理由にジョブの注釈を出す
* [ADR 0252](0252-retry-pr-checks-on-transient-github-failures.md) - 実装のループで、CI を待つ間に gh pr checks が失敗したときは、すぐに止まらずに待ってから読み直し、5 回続けて失敗したときだけ仕組みの失敗として止める
* [ADR 0277](0277-make-sample-lesson-voice-in-loop.md) - 見本の教材の音声を、実装のループのタスクで、作者の Mac の VOICEPEAK を使って作ってよいことにし、VOICEPEAK が要ることを理由に `ループ対象外` にしない
* [ADR 0286](0286-deny-timer-tools-in-loop.md) - 実装のループが呼ぶ claude に、時刻を決めて後から会話を動かすツール（ScheduleWakeup・CronCreate・CronDelete・RemoteTrigger）を、権限の設定でツールの名前で禁止する
* [ADR 0325](0325-clear-loop-build-output-and-check-disk-space.md) - 実装のループは、タスクを始める前に、作業ツリーの Rust のビルド結果（`src-tauri/target`）が 30 GB を超えているか、ディスクの空きが 20 GB 未満なら丸ごと消し、消しても空きが 20 GB 未満なら仕組みの失敗として止まり、ファイルの読み書きの失敗でも、まとめを出して止まる
* [ADR 0356](0356-make-lessons-with-role-subagents.md) - レッスンを、ユーザーが呼ぶスキル `make-lesson` で、ディレクター（呼んだ会話）が役割ごとのサブエージェント（プランナー・デザイナー・イグザミナーは Opus、クリエイターは Sonnet、レビュアーは Fable）を呼んで 1 つずつ作り、ユーザーの受講を経てから 1 レッスン 1 pull request でコミットし、その決まりを運用ルール「教材の作り方」に、進め方をスキルと役割の定義に置く
