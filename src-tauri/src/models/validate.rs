//! Small validation helpers shared by the input types.

use crate::error::{AppError, AppResult};

/// A required piece of text: trimmed, not empty, at most `max` characters.
pub fn required_text(field: &str, label: &str, value: &str, max: usize) -> AppResult<String> {
    let trimmed = value.trim();
    if trimmed.is_empty() {
        return Err(AppError::validation(field, format!("Enter {label}.")));
    }
    if trimmed.chars().count() > max {
        return Err(AppError::validation(
            field,
            format!("{} can be at most {max} characters.", capitalize(label)),
        ));
    }
    Ok(trimmed.to_owned())
}

/// Optional text: trimmed; empty becomes `None`.
pub fn optional_text(
    field: &str,
    label: &str,
    value: Option<&str>,
    max: usize,
) -> AppResult<Option<String>> {
    match value.map(str::trim).filter(|v| !v.is_empty()) {
        None => Ok(None),
        Some(v) => required_text(field, label, v, max).map(Some),
    }
}

pub fn in_range(field: &str, label: &str, value: i64, min: i64, max: i64) -> AppResult<()> {
    if value < min || value > max {
        return Err(AppError::validation(
            field,
            format!("{} must be between {min} and {max}.", capitalize(label)),
        ));
    }
    Ok(())
}

pub fn optional_in_range(
    field: &str,
    label: &str,
    value: Option<i64>,
    min: i64,
    max: i64,
) -> AppResult<()> {
    value.map_or(Ok(()), |v| in_range(field, label, v, min, max))
}

pub fn not_negative(field: &str, label: &str, value: Option<i64>) -> AppResult<()> {
    match value {
        Some(v) if v < 0 => Err(AppError::validation(
            field,
            format!("{} cannot be negative.", capitalize(label)),
        )),
        _ => Ok(()),
    }
}

/// `made` must not exceed `attempts` when both are known.
pub fn not_more_than(
    field: &str,
    made_label: &str,
    made: Option<i64>,
    attempts_label: &str,
    attempts: Option<i64>,
) -> AppResult<()> {
    if let (Some(m), Some(a)) = (made, attempts)
        && m > a
    {
        return Err(AppError::validation(
            field,
            format!(
                "{} ({m}) cannot be more than {attempts_label} ({a}).",
                capitalize(made_label)
            ),
        ));
    }
    Ok(())
}

fn capitalize(text: &str) -> String {
    let mut chars = text.chars();
    match chars.next() {
        Some(first) => first.to_uppercase().chain(chars).collect(),
        None => String::new(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn message(result: AppResult<impl std::fmt::Debug>) -> String {
        result.unwrap_err().to_string()
    }

    #[test]
    fn required_text_is_trimmed_and_checked() {
        assert_eq!(
            required_text("name", "a name", "  Maryland  ", 20).unwrap(),
            "Maryland"
        );
        assert_eq!(
            message(required_text("name", "a name", "   ", 20)),
            "Enter a name."
        );
        assert_eq!(
            message(required_text("name", "a name", "abcdef", 5)),
            "A name can be at most 5 characters."
        );
    }

    #[test]
    fn optional_text_treats_blank_as_missing() {
        assert_eq!(
            optional_text("n", "a nickname", Some("  "), 10).unwrap(),
            None
        );
        assert_eq!(optional_text("n", "a nickname", None, 10).unwrap(), None);
        assert_eq!(
            optional_text("n", "a nickname", Some(" Terps "), 10).unwrap(),
            Some("Terps".into())
        );
    }

    #[test]
    fn ranges_and_counts() {
        assert!(in_range("rank", "rank", 25, 1, 25).is_ok());
        assert_eq!(
            message(in_range("rank", "rank", 26, 1, 25)),
            "Rank must be between 1 and 25."
        );
        assert!(optional_in_range("rank", "rank", None, 1, 25).is_ok());
        assert_eq!(
            message(not_negative("punts", "punts", Some(-1))),
            "Punts cannot be negative."
        );
        assert_eq!(
            message(not_more_than(
                "c",
                "completions",
                Some(30),
                "attempts",
                Some(27)
            )),
            "Completions (30) cannot be more than attempts (27)."
        );
        assert!(not_more_than("c", "completions", Some(23), "attempts", None).is_ok());
    }
}
