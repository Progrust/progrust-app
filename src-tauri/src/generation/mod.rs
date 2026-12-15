//! 生成問題（`generated/{generation_id}/`。spec/exercise-generation/storage.md）の保存と読み込み。
//!
//! - [`id`]: `generation_id` の採番と、レッスン ID（`gen-{generation_id}`）との変換。
//! - [`meta`]: `meta.json` の型と読み書き、生成問題の一覧と 1 件の読み込み、生成問題と下書きの削除。
//!   読み込めない `meta.json` は、退避も作り直しもせず、その生成問題を無いものとして扱う
//!   （spec/architecture/data-locations.md「書き込みの規則」、ADR 0314）。
//! - [`output`]: AI の出力（spec/exercise-generation/output-and-validation.md「出力形式」）の型と解析（「検証」の 1）。
//! - [`validate`]: 解析した出力が、判定でビルドする前に確かめられる条件（「検証」の 2〜6 と 9）を満たすかの検証。
//! - [`judge`]: 模範解答と初期コードを、学習者の作業領域と別の `validate/` で判定して確かめる（「検証」の 7・8）。
//! - [`input`]: 生成で AI に渡す入力と、修正の依頼の入力を組み立てる（spec/exercise-generation/ai-input.md）。
//! - [`write`]: 検証に通った出力から `lesson.json` と `exercise/` を書き、`meta.json` を `ready` にする。
//! - [`options`]: `get_generation_options` が返す、要素の一覧と習熟レベル、要素の初期値、難易度の初期値。
//! - [`request`]: `request_generation` の生成設定の確かめ（要素・難易度・AI へのメッセージ・「苦手分野を中心にする」）。
//! - [`list`]: `list_generated` が返す一覧の項目（`lesson.json` の要素と、記録ジョブが終わっていないかの `recording`）。
//! - [`delete`]: `delete_generated` の生成問題の削除。生成中なら generate ジョブを止めて消し、記録ジョブが終わって
//!   いなければ削除しない（ADR 0312、ADR 0313）。
//! - [`job`]: generate ジョブを始めるときに `meta.json` を読み、生成中でなければ `claude` を呼ばずに終える結果を
//!   決める部品と、起動時に、ジョブの無い生成中の問題を `failed` にする整え。
//! - [`generate`]: generate ジョブの処理。問題を生成し、検証し、修正を最大 2 回依頼して、生成問題を `ready` か
//!   `failed` にする（spec/exercise-generation/flow.md、ADR 0034）。
//!
//! `meta.json` を読んでから書き換える処理と、`generation_id` を決めてディレクトリを作る処理は、[`GENERATION_LOCK`] で
//! 直列化する。ファイルごとのロック（[`crate::storage`]）だけでは、読んでから書くまでの間に、ほかのスレッドが
//! 書き換えるのを防げないからである。

pub mod delete;
pub mod generate;
pub mod id;
pub mod input;
pub mod job;
pub mod judge;
pub mod list;
pub mod meta;
pub mod options;
pub mod output;
pub mod request;
pub mod validate;
pub mod write;

use std::sync::{Mutex, MutexGuard, PoisonError};

pub use generate::{GENERATION_TIME_LIMIT, GenerateJobHandler, MAX_FIXES};
pub use id::{generation_id_of, is_generation_id, lesson_id};
pub use input::{
    GenerationInputError, GenerationRulesDir, GenerationSources, LearningState,
    ValidationResultItem, build_fix_input, build_generation_input, learning_state,
};
pub use job::{GenerateStart, start_generate_job};
pub use judge::{
    BuildValidation, BuildValidationFailure, BuildValidationRequest, judge_generation_output,
};
pub use meta::{
    FailGenerating, GeneratedLesson, GeneratedLessonExercise, GeneratedListing, GeneratedProblem,
    GenerationMeta, GenerationSettings, GenerationStatus, LessonJudge, SCHEMA_VERSION,
    UnreadableGenerated,
};
pub use output::{
    GeneratedCase, GenerationOutput, JudgeMode, Layout, OutputError, OutputJudge,
    parse_generation_output,
};
pub use validate::{
    Document, FileSet, ValidationContext, ValidationFailure, validate_generation_output,
};

/// 生成問題を置くディレクトリ（`{app_data_dir}` からの相対パス）。
const GENERATED_DIR: &str = "generated";

/// 生成問題の `meta.json` の読み書きと、`generation_id` の採番を直列化するロック。
static GENERATION_LOCK: Mutex<()> = Mutex::new(());

/// [`GENERATION_LOCK`] を取る。ほかのスレッドがロックを持ったままパニックしても取る（守るのはファイルへの操作の
/// 順番だけで、壊れて困るメモリ上の値は無い）。
fn lock() -> MutexGuard<'static, ()> {
    GENERATION_LOCK
        .lock()
        .unwrap_or_else(PoisonError::into_inner)
}

/// 生成問題のディレクトリの、`{app_data_dir}` からの相対パス。
fn problem_dir(generation_id: &str) -> String {
    format!("{GENERATED_DIR}/{generation_id}")
}
