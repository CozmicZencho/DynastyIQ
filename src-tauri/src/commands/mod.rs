//! Tauri commands: the functions the frontend can call through IPC.
//!
//! Each command module keeps its logic in plain functions that can be
//! unit-tested without a running application.

pub mod app;
pub mod awards;
pub mod career;
pub mod database;
pub mod dynasties;
pub mod export;
pub mod games;
pub mod opponents;
pub mod rankings;
pub mod recognition;
pub mod roster;
pub mod schedule;
pub mod scouting;
pub mod season_stats;
pub mod teams;
pub mod updates;
