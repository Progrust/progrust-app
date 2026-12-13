//! `request_generation` の生成設定の確かめ（spec/architecture/commands/generation.md「request_generation」、
//! spec/exercise-generation/settings.md）。

use std::fmt;

use super::meta::GenerationSettings;
use crate::content::Element;

/// 選べる要素の最大数。
pub const MAX_ELEMENTS: usize = 5;
/// 難易度の最小。
pub const MIN_DIFFICULTY: u32 = 1;
/// 難易度の最大。
pub const MAX_DIFFICULTY: u32 = 5;
/// AI へのメッセージの文字数の上限。Unicode の文字（`char`）で数える。
pub const MAX_MESSAGE_CHARS: usize = 1_000;

/// 生成設定が条件を満たさない理由。
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum SettingsError {
    /// 要素が 5 件より多い。値は、選んだ件数。
    TooManyElements(usize),
    /// 要素マスタに無い要素。値は、その要素 ID。
    UnknownElement(String),
    /// 難易度が 1〜5 でない。値は、渡された難易度。
    Difficulty(u32),
    /// AI へのメッセージが 1,000 文字より長い。値は、その文字数。
    MessageTooLong(usize),
    /// 分析ファイルに要素が無い（`focus_weak_available` が `false`）のに、「苦手分野を中心にする」がオン。
    FocusWeakUnavailable,
}

impl SettingsError {
    /// 学習者にそのまま見せてよい説明。
    pub fn message(&self) -> &'static str {
        match self {
            Self::TooManyElements(_) => "要素は 5 件まで選べます。",
            Self::UnknownElement(_) => "選んだ要素が、要素の一覧にありません。",
            Self::Difficulty(_) => "難易度は 1〜5 から選んでください。",
            Self::MessageTooLong(_) => "AI へのメッセージは 1,000 文字までにしてください。",
            Self::FocusWeakUnavailable => {
                "分析ファイルに要素が無いので、「苦手分野を中心にする」はオンにできません。"
            }
        }
    }
}

impl fmt::Display for SettingsError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::TooManyElements(count) => write!(f, "要素が {count} 件"),
            Self::UnknownElement(id) => write!(f, "要素 {id} が要素マスタに無い"),
            Self::Difficulty(difficulty) => write!(f, "難易度が {difficulty}"),
            Self::MessageTooLong(chars) => write!(f, "AI へのメッセージが {chars} 文字"),
            Self::FocusWeakUnavailable => {
                write!(f, "focus_weak_available が false なのに focus_weak が true")
            }
        }
    }
}

impl std::error::Error for SettingsError {}

/// 生成設定 `settings` が、条件（要素は要素マスタ `master` にある最大 5 件、難易度は 1〜5、AI へのメッセージは
/// 最大 1,000 文字、`focus_weak_available` が `false` のときの「苦手分野を中心にする」はオフ）を満たすかを確かめる。
/// 満たさない条件が複数あるときは、この順で最初のものを返す。
pub fn check_settings(
    settings: &GenerationSettings,
    master: &[Element],
    focus_weak_available: bool,
) -> Result<(), SettingsError> {
    if settings.elements.len() > MAX_ELEMENTS {
        return Err(SettingsError::TooManyElements(settings.elements.len()));
    }
    if let Some(unknown) = settings
        .elements
        .iter()
        .find(|id| !master.iter().any(|element| &element.id == *id))
    {
        return Err(SettingsError::UnknownElement(unknown.clone()));
    }
    if !(MIN_DIFFICULTY..=MAX_DIFFICULTY).contains(&settings.difficulty) {
        return Err(SettingsError::Difficulty(settings.difficulty));
    }
    let chars = settings.message.chars().count();
    if chars > MAX_MESSAGE_CHARS {
        return Err(SettingsError::MessageTooLong(chars));
    }
    if settings.focus_weak && !focus_weak_available {
        return Err(SettingsError::FocusWeakUnavailable);
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn element(id: &str) -> Element {
        serde_json::from_value(serde_json::json!({
            "id": id, "chapter": "ch04", "name": id, "description": "", "related_errors": [],
        }))
        .unwrap()
    }

    fn master() -> Vec<Element> {
        ["a", "b", "c", "d", "e", "f"]
            .iter()
            .map(|id| element(id))
            .collect()
    }

    fn settings(elements: &[&str], difficulty: u32, message: &str) -> GenerationSettings {
        GenerationSettings {
            focus_weak: false,
            elements: elements.iter().map(|id| id.to_string()).collect(),
            difficulty,
            message: message.into(),
        }
    }

    fn check(settings: &GenerationSettings) -> Result<(), SettingsError> {
        check_settings(settings, &master(), true)
    }

    #[test]
    fn up_to_five_elements_from_the_master_can_be_chosen() {
        assert_eq!(check(&settings(&[], 2, "")), Ok(()));
        assert_eq!(check(&settings(&["a", "b", "c", "d", "e"], 2, "")), Ok(()));
        assert_eq!(
            check(&settings(&["a", "b", "c", "d", "e", "f"], 2, "")),
            Err(SettingsError::TooManyElements(6))
        );
        assert_eq!(
            check(&settings(&["a", "z"], 2, "")),
            Err(SettingsError::UnknownElement("z".into()))
        );
    }

    #[test]
    fn the_difficulty_is_from_1_to_5() {
        for difficulty in 1..=5 {
            assert_eq!(check(&settings(&[], difficulty, "")), Ok(()));
        }
        assert_eq!(
            check(&settings(&[], 0, "")),
            Err(SettingsError::Difficulty(0))
        );
        assert_eq!(
            check(&settings(&[], 6, "")),
            Err(SettingsError::Difficulty(6))
        );
    }

    #[test]
    fn the_message_has_a_limit_of_1000_chars() {
        // 日本語も 1 文字と数える。
        let max = "あ".repeat(MAX_MESSAGE_CHARS);
        assert_eq!(check(&settings(&[], 2, &max)), Ok(()));
        let over = format!("{max}a");
        assert_eq!(
            check(&settings(&[], 2, &over)),
            Err(SettingsError::MessageTooLong(1_001))
        );
    }

    #[test]
    fn focus_weak_can_be_on_only_when_available() {
        let mut on = settings(&[], 2, "");
        on.focus_weak = true;
        assert_eq!(check_settings(&on, &master(), true), Ok(()));
        assert_eq!(
            check_settings(&on, &master(), false),
            Err(SettingsError::FocusWeakUnavailable)
        );
        let off = settings(&[], 2, "");
        assert_eq!(check_settings(&off, &master(), false), Ok(()));
    }

    #[test]
    fn every_error_has_a_message_for_the_learner() {
        let errors = [
            SettingsError::TooManyElements(6),
            SettingsError::UnknownElement("z".into()),
            SettingsError::Difficulty(0),
            SettingsError::MessageTooLong(1_001),
            SettingsError::FocusWeakUnavailable,
        ];
        for error in errors {
            assert!(!error.message().is_empty());
            assert!(!error.to_string().is_empty());
        }
    }
}
