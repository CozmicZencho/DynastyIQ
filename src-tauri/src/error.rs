//! Errors returned to the frontend by Tauri commands.
//!
//! Every error carries a plain-English message for the user. Validation
//! errors also name the field, so forms can show the message next to it.

use serde::ser::SerializeStruct;
use serde::{Serialize, Serializer};

#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("could not resolve the {0} folder: {1}")]
    Path(&'static str, String),

    #[error("{message}")]
    Validation { field: String, message: String },

    #[error("{0} was not found.")]
    NotFound(String),

    #[error("{0}")]
    Duplicate(String),

    #[error("{0}")]
    Conflict(String),

    #[error("{0}")]
    Database(String),

    #[error("{0}")]
    Backup(String),

    /// A part of the app that isn't working, such as the recognition engine.
    #[error("{0}")]
    Unavailable(String),

    #[error("file error: {0}")]
    Io(#[from] std::io::Error),
}

impl AppError {
    pub fn validation(field: impl Into<String>, message: impl Into<String>) -> Self {
        Self::Validation {
            field: field.into(),
            message: message.into(),
        }
    }

    pub fn not_found(what: impl Into<String>) -> Self {
        Self::NotFound(what.into())
    }

    /// A short machine-readable category for the frontend.
    pub fn kind(&self) -> &'static str {
        match self {
            Self::Path(..) => "path",
            Self::Validation { .. } => "validation",
            Self::NotFound(_) => "not_found",
            Self::Duplicate(_) => "duplicate",
            Self::Conflict(_) => "conflict",
            Self::Database(_) => "database",
            Self::Backup(_) => "backup",
            Self::Unavailable(_) => "unavailable",
            Self::Io(_) => "io",
        }
    }
}

impl From<sqlx::Error> for AppError {
    fn from(error: sqlx::Error) -> Self {
        use sqlx::error::ErrorKind;
        match &error {
            sqlx::Error::RowNotFound => Self::NotFound("The record".into()),
            sqlx::Error::Database(db) => match db.kind() {
                ErrorKind::UniqueViolation => {
                    Self::Duplicate("A record with these details already exists.".into())
                }
                ErrorKind::ForeignKeyViolation => {
                    Self::validation("", "This refers to a record that does not exist.")
                }
                ErrorKind::NotNullViolation => Self::validation("", "A required value is missing."),
                ErrorKind::CheckViolation => {
                    Self::validation("", "A value is outside the allowed range.")
                }
                _ => {
                    log::error!("database error: {error}");
                    Self::Database("The database could not complete the request.".into())
                }
            },
            _ => {
                log::error!("database error: {error}");
                Self::Database("The database could not complete the request.".into())
            }
        }
    }
}

impl From<sqlx::migrate::MigrateError> for AppError {
    fn from(error: sqlx::migrate::MigrateError) -> Self {
        log::error!("database upgrade failed: {error}");
        match error {
            sqlx::migrate::MigrateError::VersionMissing(_) => Self::Database(
                "This database was created by a newer version of DynastyIQ. Update DynastyIQ to open it."
                    .into(),
            ),
            _ => Self::Database("The database could not be upgraded.".into()),
        }
    }
}

/// Sent to the frontend as `{ kind, message, field? }`.
impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        let field = match self {
            Self::Validation { field, .. } if !field.is_empty() => Some(field.as_str()),
            _ => None,
        };
        let mut state = serializer.serialize_struct("AppError", 3)?;
        state.serialize_field("kind", self.kind())?;
        state.serialize_field("message", &self.to_string())?;
        state.serialize_field("field", &field)?;
        state.end()
    }
}

pub type AppResult<T> = Result<T, AppError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn errors_reach_the_frontend_as_kind_and_message() {
        let error = AppError::Path("data", "no home directory".into());
        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({
                "kind": "path",
                "message": "could not resolve the data folder: no home directory",
                "field": null
            })
        );
    }

    #[test]
    fn validation_errors_name_the_field() {
        let error = AppError::validation("name", "Enter a name.");
        assert_eq!(
            serde_json::to_value(&error).unwrap(),
            serde_json::json!({ "kind": "validation", "message": "Enter a name.", "field": "name" })
        );
    }
}
