pub mod analysis;
pub mod attempts;
pub mod chat;
pub mod claude;
pub mod commands;
pub mod completion;
pub mod content;
pub mod dashboard;
pub mod drafts;
pub mod environment;
pub mod generation;
pub mod jobs;
pub mod logging;
pub mod progress;
pub mod records;
pub mod reset;
pub mod runner;
pub mod settings;
pub mod storage;

use tauri::{AppHandle, Builder, Context, Manager, Runtime};

use analysis::job::AnalysisJobHandler;
use analysis::rebuild::RebuildJobHandler;
use chat::PromptDir;
use chat::answering::Chats;
use content::ContentDir;
use content::search::LessonSearch;
use environment::ToolSearch;
use generation::{GenerateJobHandler, GenerationRulesDir};
use jobs::JobType;
use jobs::executor::{JobHandlers, SystemClock};
use records::job::RecordJobHandler;
use records::templates::TemplateDir;
use runner::RunnerDir;
use runner::runs::Runs;
use storage::AppDataDir;

/// コマンドのハンドラを載せたビルダーを返す。`run` と、モックの実行環境のテストで使う。
pub fn app_builder<R: Runtime>(builder: Builder<R>) -> Builder<R> {
    builder
        // 導入手順の URL を OS の既定ブラウザで開く。開ける URL は capabilities/ の権限で絞る
        // （spec/architecture/tauri-permissions.md）。`open_in_os` も、このプラグインの Rust の API で開く。
        .plugin(tauri_plugin_opener::init())
        // CSP について何を記録したかを覚える状態（`log_csp_listening`・`log_csp_violation` が使う）。差し替えないので、
        // テストでも同じものを使えるように、ここで置く。
        .manage(logging::csp::CspLog::default())
        .invoke_handler(tauri::generate_handler![
            commands::chat::cancel_chat,
            commands::chat::send_chat,
            commands::content::list_chapters,
            commands::content::get_lesson,
            commands::content::search_lessons,
            commands::environment::get_environment_status,
            commands::environment::redetect_tools,
            commands::environment::retry_crate_preparation,
            commands::generation::delete_generated,
            commands::generation::get_generation_options,
            commands::generation::list_generated,
            commands::generation::request_generation,
            commands::jobs::list_jobs,
            commands::jobs::retry_job,
            commands::learning_record::get_dashboard,
            commands::learning_record::list_unreadable_records,
            commands::learning_record::rebuild_analysis,
            commands::learning_record::reset_all,
            commands::learning_record::reset_analysis,
            commands::progress::end_session,
            commands::progress::get_passed_code,
            commands::progress::get_progress,
            commands::progress::open_lesson,
            commands::progress::reset_draft,
            commands::progress::save_draft,
            commands::progress::save_video_position,
            commands::run::close_stdin,
            commands::run::run_code,
            commands::run::send_stdin,
            commands::run::stop_run,
            commands::run::submit_code,
            commands::settings::get_app_version,
            commands::settings::get_settings,
            commands::settings::log_csp_listening,
            commands::settings::log_csp_violation,
            commands::settings::open_in_os,
            commands::settings::take_recovered_files,
            commands::settings::update_settings,
            commands::settings::test_claude_connection,
        ])
}

/// アプリでジョブを実行する、種類ごとの処理。記録（`record`）と分析（`analysis`）と再構築（`rebuild`）と
/// 問題生成（`generate`）。
pub fn job_handlers<R: Runtime>() -> JobHandlers<R> {
    JobHandlers::new()
        .with(JobType::Generate, GenerateJobHandler::default())
        .with(JobType::Record, RecordJobHandler::default())
        .with(JobType::Analysis, AnalysisJobHandler::default())
        .with(JobType::Rebuild, RebuildJobHandler::default())
}

/// `tauri.conf.json` と `capabilities/` から作ったアプリのコンテキスト。
pub fn app_context<R: Runtime>() -> Context<R> {
    tauri::generate_context!()
}

pub fn run() {
    app_builder(Builder::default())
        // 学習者データのディレクトリは、アプリでは Tauri の `app_data_dir()` にする。
        // `app_builder` には入れず、テストでは一時ディレクトリの `AppDataDir` を `manage` で置けるようにする。
        .setup(|app| {
            let data_dir = AppDataDir::from_app(app.handle())?;
            // アプリのログ（`{app_data_dir}/logs/`）を始め、起動したことを書く。古いログを消す。ほかの処理がログを
            // 書けるように、最初に置く（spec/non-functional/logging.md）。
            logging::start(
                app.handle(),
                logging::logs_dir(&data_dir),
                std::sync::Arc::new(SystemClock),
            );
            // 読み込めないファイルを退避したら、ログに記録し、設定・進捗・ジョブの一覧なら画面に知らせる
            // （spec/screens/notifications.md）。下の設定の読み込みでも退避しうるので、読む前に付ける。
            let data_dir = commands::settings::report_moved_aside(app.handle(), data_dir);
            // 設定の `tool_paths`。設定を読めないときは、設定のパスを使わずに探す。
            let configured_cargo = environment::configured_cargo(&data_dir);
            let configured_claude = environment::configured_claude(&data_dir);
            let configured_clang = environment::configured_clang(&data_dir);
            app.manage(data_dir);
            // `open_in_os` が、OS の既定アプリで開くための処理。テストでは、実際には開かない処理に差し替える。
            app.manage(commands::settings::PathOpener::system());
            // 教材のディレクトリは、アプリでは `resource_dir()` の下の `content/` にする。同じく、テストでは差し替える。
            let content = ContentDir::from_app(app.handle())?;
            // レッスン検索の索引は、起動時に教材から作る（spec/screens/lesson-search.md）。作れなくても起動は止めず、
            // `search_lessons` がその失敗を返す。
            let search = LessonSearch::build(&content);
            if let Some(error) = search.error() {
                eprintln!("起動時にレッスン検索の索引を作れなかった: {error:?}");
            }
            app.manage(search);
            app.manage(content);
            // 正解した後に終わっていないセッション（前回、異常終了したときのもの）を終える。教材にあるレッスンと
            // 生成問題の記録ジョブを登録するので、上の AppDataDir と ContentDir を置いた後に行う。
            // 画面がレッスンを開く前に終えるように、ここで待って行う。終えられなくても、起動は止めない。
            // その前に、C のレッスンを学習記録の対象にする前に終えたセッションの記録ジョブを、1 度だけ補う（ADR 0374）。
            for error in completion::backfill::backfill_c_records_of_app(app.handle()).errors {
                eprintln!("起動時に C のレッスンの過去の記録ジョブを登録できなかった: {error}");
            }
            report_session_errors(
                "起動時",
                completion::end_all_passed_sessions_of_app(app.handle()),
            );
            // 同梱の許可クレートの定義（`runner/`）も、`resource_dir()` の下にある。
            app.manage(RunnerDir::from_app(app.handle())?);
            // 質疑応答と記録・分析セッションの指示文（`prompts/`）も、`resource_dir()` の下にある。
            app.manage(PromptDir::from_app(app.handle())?);
            // 学習記録・分析のテンプレート（`templates/`）も、`resource_dir()` の下にある。
            app.manage(TemplateDir::from_app(app.handle())?);
            // 問題生成の入力に使う文書（`generation-rules/`）も、`resource_dir()` の下にある。
            app.manage(GenerationRulesDir::from_app(app.handle())?);
            // 回答中の質問を同時に 1 つだけ持つ状態。実行・提出とは別に数える。
            app.manage(Chats::default());
            // 実行・提出を同時に 1 つだけ行う状態。作業領域は `{app_data_dir}/workspace/`（実行のコマンドが使う）。
            app.manage(Runs::default());
            // cargo・rustc と claude と clang を、画面の表示を待たせずに別のスレッドで探す。cargo が見つかったら、
            // 初回準備の「実行する条件」を判定し、当てはまれば初回準備を始める（上の AppDataDir と RunnerDir を使う）。
            environment::start_detection(
                app.handle(),
                ToolSearch::from_process(configured_cargo, configured_claude, configured_clang),
            );
            // ジョブを、別のスレッドで 1 件ずつ実行する。そのスレッドは、まず起動時の整え（前回の終了で running の
            // まま残ったジョブを pending に戻し、保持期間を過ぎた done のジョブを消す）を、書けるまでやり直してから、
            // ジョブを選ぶ。claude が見つかるまでは待つ（上の Environment を使う）。
            jobs::executor::start_executor(
                app.handle(),
                job_handlers(),
                std::sync::Arc::new(SystemClock),
            );
            Ok(())
        })
        .build(app_context())
        .expect("error while running tauri application")
        .run(|app, event| {
            if let tauri::RunEvent::Exit = event {
                on_exit(app);
            }
        });
}

/// アプリを終了するときの処理。終了することをログに書いてから、動いているものを止める。
pub fn on_exit<R: Runtime>(app: &AppHandle<R>) {
    logging::record_exit(app);
    // 動いている実行・テスト実行・提出を止める。run_finished を送らず、試行ログに追記しない。
    commands::run::stop_runs_on_exit(app);
    // 回答中の質問の claude を止め、終わるまで待つ（最大で数秒）。chat_finished は送らない。
    commands::chat::stop_chats_on_exit(app);
    // 実行中のジョブの claude を止め、終わるまで待つ（最大で数秒）。ジョブは running のまま残し、
    // 次の起動で pending に戻す。
    jobs::executor::stop_jobs_on_exit(app);
    // 動いている初回準備の cargo を止める。prepared.json は書かず、次回の起動でやり直す（ADR 0236）。
    environment::preparation::stop_crate_preparation_on_exit(app);
    end_sessions_on_exit(app);
}

/// アプリを終了するときに、正解済みで終わっていないセッションを終える（教材にあるレッスンと生成問題の記録ジョブを
/// 登録する。登録したジョブは、次の起動で実行する）。
fn end_sessions_on_exit<R: Runtime>(app: &AppHandle<R>) {
    report_session_errors("終了時", completion::end_all_passed_sessions_of_app(app));
}

/// セッションを終えられなかったことを、標準エラー出力に書く。
fn report_session_errors(when: &str, ended: completion::EndedSessions) {
    for error in ended.errors {
        eprintln!("{when}に試行セッションを終えられなかった: {error}");
    }
}

#[cfg(test)]
mod tests {
    fn config() -> tauri::Config {
        serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json を読めない")
    }

    #[test]
    fn identifier_and_product_name() {
        let config = config();
        assert_eq!(config.identifier, "com.progrust.desktop");
        assert_eq!(config.product_name.as_deref(), Some("Progrust"));
    }

    #[test]
    fn dev_config_identifier() {
        let dev: serde_json::Value = serde_json::from_str(include_str!("../tauri.dev.conf.json"))
            .expect("tauri.dev.conf.json を読めない");
        assert_eq!(dev["identifier"], "com.progrust.desktop.dev");
    }

    /// CSP（spec/non-functional/security-privacy.md「アプリ自体」）。
    /// `tauri dev` では CSP が掛からないので、設定の値をここで確かめる。
    #[test]
    fn csp() {
        let config = config();
        let csp = config.app.security.csp.expect("CSP を設定する").to_string();
        let mut directives: Vec<(String, Vec<String>)> = csp
            .split(';')
            .map(str::trim)
            .filter(|directive| !directive.is_empty())
            .map(|directive| {
                let mut parts = directive.split_whitespace().map(String::from);
                let name = parts.next().unwrap();
                (name, parts.collect())
            })
            .collect();
        directives.sort();
        let expected = [
            ("connect-src", "'self' ipc: http://ipc.localhost"),
            ("default-src", "'self'"),
            ("font-src", "'self' data:"),
            ("img-src", "'self' data:"),
            ("media-src", "'self' asset: data:"),
            ("script-src", "'self'"),
            ("style-src", "'self' 'unsafe-inline'"),
            ("worker-src", "'self'"),
        ]
        .map(|(name, sources)| {
            (
                name.to_string(),
                sources.split(' ').map(String::from).collect::<Vec<_>>(),
            )
        });
        assert_eq!(directives, expected);
    }

    /// アセットプロトコルで読める範囲は、同梱データの音声ファイルだけ（spec/architecture/tauri-permissions.md）。
    /// Tauri のスコープの照合では、`*` は `/` をまたがない。
    #[test]
    fn asset_protocol_scope() {
        let config = config();
        assert!(config.app.security.asset_protocol.enable);
        let raw: serde_json::Value = serde_json::from_str(include_str!("../tauri.conf.json"))
            .expect("tauri.conf.json を読めない");
        assert_eq!(
            raw["app"]["security"]["assetProtocol"],
            serde_json::json!({
                "enable": true,
                "scope": { "allow": ["$RESOURCE/content/lessons/*/video/voice/*.m4a"] }
            })
        );
    }

    #[test]
    fn window_size() {
        let config = config();
        let [window] = config.app.windows.as_slice() else {
            panic!("ウィンドウは 1 つ");
        };
        assert_eq!((window.width, window.height), (1280.0, 800.0));
        assert_eq!(
            (window.min_width, window.min_height),
            (Some(1024.0), Some(700.0))
        );
    }
}
