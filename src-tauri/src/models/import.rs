//! Records of screenshots that were read into a game.

use serde::{Deserialize, Serialize};

use super::enums::ScreenType;
use crate::error::{AppError, AppResult};

#[derive(Debug, Clone, PartialEq, Serialize, sqlx::FromRow)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotImport {
    pub id: i64,
    pub game_id: i64,
    pub image_hash: String,
    pub screen_type: ScreenType,
    pub team_shown: Option<String>,
    pub imported_at: String,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScreenshotImportInput {
    /// SHA-256 of the image file, as 64 hexadecimal characters.
    pub image_hash: String,
    pub screen_type: ScreenType,
    pub team_shown: Option<String>,
}

impl ScreenshotImportInput {
    pub fn validated(self) -> AppResult<Self> {
        let hash = self.image_hash.trim().to_ascii_lowercase();
        if hash.len() != 64 || !hash.chars().all(|c| c.is_ascii_hexdigit()) {
            return Err(AppError::validation(
                "imageHash",
                "The image fingerprint is not valid.",
            ));
        }
        Ok(Self {
            image_hash: hash,
            ..self
        })
    }
}
