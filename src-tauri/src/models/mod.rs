//! Records stored in the database, and the inputs used to create or change them.
//!
//! Inputs validate themselves before anything is written, so the user gets a
//! clear message naming the field. The database's own constraints are a
//! second line of defense. See docs/data-model.md.

pub mod advanced_efficiency;
pub mod all_americans;
pub mod calendar;
pub mod career;
pub mod career_dashboard;
pub mod checks;
pub mod csv_export;
pub mod dynasty;
pub mod enums;
pub mod fbs;
pub mod game;
pub mod game_moments;
pub mod game_page;
pub mod import;
pub mod national_ranks;
pub mod opponents;
pub mod player;
pub mod player_awards;
pub mod player_names;
pub mod player_profiles;
pub mod playoff;
pub mod poll;
pub mod recognized;
pub mod recognized_all_americans;
pub mod recognized_leaders;
pub mod recognized_rankings;
pub mod recognized_roster;
pub mod recognized_schedule;
pub mod recognized_scouting;
pub mod recognized_season;
pub mod records_book;
pub mod schedule;
pub mod scouting;
pub mod season_players;
pub mod season_stats;
pub mod season_sums;
pub mod situations;
pub mod stats;
pub mod team_efficiency;
pub mod team_names;
pub mod team_trends;
pub mod validate;

pub use advanced_efficiency::*;
pub use calendar::*;
pub use career::*;
pub use career_dashboard::*;
pub use checks::*;
pub use dynasty::*;
pub use enums::*;
pub use fbs::*;
pub use game::*;
pub use game_page::*;
pub use import::*;
pub use player::*;
pub use playoff::*;
pub use poll::*;
pub use schedule::*;
pub use scouting::TeamRatings;
pub use season_stats::*;
pub use stats::*;
pub use team_efficiency::*;
