//! 学習記録・分析のテンプレート（`{app_resources}/templates/`。spec/architecture/data-locations.md
//! 「アプリ同梱データ（`{app_resources}`）」）を読む部品。
//!
//! 原本はリポジトリの `documents/spec/learning-record-and-analysis/templates/` の `record.md.tmpl` と
//! `analysis.md.tmpl` で、ビルドスクリプトが `.tmpl` を取った名前で同梱する（ADR 0084）。

use std::fmt;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use tauri::{AppHandle, Manager, Runtime};

/// 学習記録のテンプレートのファイル名（spec/learning-record-and-analysis/ai-jobs.md「記録セッション」）。
pub const RECORD_TEMPLATE: &str = "record.md";

/// 分析のテンプレートのファイル名（spec/learning-record-and-analysis/ai-jobs.md「分析セッション」）。
pub const ANALYSIS_TEMPLATE: &str = "analysis.md";

/// テンプレートのディレクトリ（`{app_resources}/templates/`）。
#[derive(Debug, Clone)]
pub struct TemplateDir {
    root: PathBuf,
}

impl TemplateDir {
    /// `root` をテンプレートのディレクトリとして使う。
    pub fn new(root: impl Into<PathBuf>) -> Self {
        Self { root: root.into() }
    }

    /// Tauri の `resource_dir()` の下の `templates/` をテンプレートのディレクトリとして使う。
    pub fn from_app<R: Runtime>(app: &AppHandle<R>) -> tauri::Result<Self> {
        Ok(Self::new(app.path().resource_dir()?.join("templates")))
    }

    /// テンプレートのディレクトリのパス。
    pub fn root(&self) -> &Path {
        &self.root
    }

    /// テンプレートのファイル `file`（[`RECORD_TEMPLATE`] か [`ANALYSIS_TEMPLATE`]）を読む。
    pub fn read(&self, file: &str) -> Result<String, TemplateReadError> {
        let path = self.root.join(file);
        fs::read_to_string(&path).map_err(|source| TemplateReadError { path, source })
    }
}

/// テンプレートのファイルを読めなかった。
#[derive(Debug)]
pub struct TemplateReadError {
    pub path: PathBuf,
    pub source: io::Error,
}

impl fmt::Display for TemplateReadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}: {}", self.path.display(), self.source)
    }
}

impl std::error::Error for TemplateReadError {
    fn source(&self) -> Option<&(dyn std::error::Error + 'static)> {
        Some(&self.source)
    }
}
