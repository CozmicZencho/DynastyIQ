//! DynastyIQ desktop backend.

pub mod commands;
pub mod database;
pub mod error;
mod logging;
pub mod models;
pub mod recognition;

use std::sync::Arc;
use std::time::Duration;

use tauri::Manager;

use commands::database::DatabaseState;
use database::Database;

/// How often the app checks whether the six-hourly backup is due.
const BACKUP_CHECK_INTERVAL: Duration = Duration::from_secs(15 * 60);

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(logging::plugin())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_dialog::init())
        .manage(commands::updates::PendingUpdate::default())
        .setup(|app| {
            let package = app.package_info();
            log::info!("{} {} starting", package.name, package.version);

            let state = match open_database(app.handle()) {
                Ok(db) => {
                    spawn_backup_schedule(db.clone());
                    DatabaseState::Ready(db)
                }
                Err(error) => {
                    log::error!("database could not be opened: {error}");
                    DatabaseState::Failed(error.to_string())
                }
            };
            app.manage(state);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::app::get_app_info,
            commands::database::get_database_status,
            commands::database::create_backup,
            commands::database::restore_backup,
            commands::database::delete_backup,
            commands::export::export_csv,
            commands::dynasties::list_fbs_teams,
            commands::dynasties::list_dynasties,
            commands::dynasties::get_dynasty,
            commands::dynasties::start_dynasty,
            commands::dynasties::select_dynasty,
            commands::dynasties::update_dynasty,
            commands::dynasties::delete_dynasty,
            commands::career::get_career,
            commands::career::advance_season,
            commands::career::get_season_deletion,
            commands::career::delete_season,
            commands::career::record_new_job,
            commands::career::leave_job,
            commands::career::undo_job_change,
            commands::career::get_dynasty_overview,
            commands::career::get_career_dashboard,
            commands::career::get_records_book,
            commands::opponents::get_opponents,
            commands::opponents::get_opponent_report,
            commands::games::get_game,
            commands::games::save_game_score,
            commands::games::save_box_scores,
            commands::games::save_player_lines,
            commands::games::get_game_moments,
            commands::schedule::get_season_calendar,
            commands::schedule::list_seasons,
            commands::schedule::list_teams,
            commands::schedule::get_schedule,
            commands::schedule::save_schedule,
            commands::rankings::get_rankings,
            commands::rankings::set_tracked_polls,
            commands::rankings::save_team_rank,
            commands::rankings::clear_team_rank,
            commands::rankings::save_poll_release,
            commands::rankings::delete_poll_release,
            commands::rankings::get_bracket,
            commands::rankings::save_playoff_seeds,
            commands::rankings::save_playoff_result,
            commands::rankings::clear_playoff_result,
            commands::rankings::clear_playoff,
            commands::rankings::save_imported_poll,
            commands::rankings::save_imported_bracket,
            commands::recognition::get_recognition_status,
            commands::recognition::read_screenshots,
            commands::recognition::read_schedule_screenshots,
            commands::recognition::read_season_screenshots,
            commands::recognition::read_roster_screenshots,
            commands::recognition::read_scouting_screenshots,
            commands::recognition::read_rankings_screenshots,
            commands::recognition::read_all_american_screenshots,
            commands::recognition::read_national_rank_screenshots,
            commands::awards::get_all_americans,
            commands::awards::save_all_american_list,
            commands::awards::delete_all_american_list,
            commands::awards::get_player_awards,
            commands::awards::save_player_awards,
            commands::season_stats::get_season_totals,
            commands::season_stats::save_season_totals,
            commands::season_stats::save_season_player_totals,
            commands::season_stats::get_team_efficiency,
            commands::season_stats::get_team_trends,
            commands::season_stats::get_situations,
            commands::season_stats::get_offensive_identity,
            commands::season_stats::get_player_profiles,
            commands::season_stats::get_national_ranks,
            commands::season_stats::save_national_ranks,
            commands::recognition::record_screenshot_imports,
            commands::roster::get_roster,
            commands::roster::add_roster_player,
            commands::roster::save_roster_entry,
            commands::roster::save_roster_import,
            commands::roster::save_team_ratings,
            commands::scouting::list_scouted_rosters,
            commands::scouting::get_scouted_roster,
            commands::scouting::save_scouted_roster,
            commands::scouting::delete_scouted_roster,
            commands::roster::rename_player,
            commands::roster::remove_roster_entry,
            commands::teams::update_team,
            commands::teams::add_team,
            commands::teams::replace_with_custom_team,
            commands::teams::restore_replaced_school,
            commands::teams::list_team_conferences,
            commands::teams::move_team_conference,
            commands::teams::list_team_aliases,
            commands::teams::add_team_alias,
            commands::teams::remove_team_alias,
            commands::updates::check_for_update,
            commands::updates::install_update,
        ])
        .run(tauri::generate_context!())
        .expect("error while running DynastyIQ");
}

fn open_database(app: &tauri::AppHandle) -> error::AppResult<Arc<Database>> {
    let data_dir = app
        .path()
        .app_data_dir()
        .map_err(|e| error::AppError::Path("data", e.to_string()))?;
    let db = tauri::async_runtime::block_on(Database::open_in(&data_dir))?;
    Ok(Arc::new(db))
}

/// Takes the regular backup at start-up if one is due, then every six hours while the app runs.
fn spawn_backup_schedule(db: Arc<Database>) {
    tauri::async_runtime::spawn(async move {
        loop {
            if let Err(error) = db.backup_if_due().await {
                log::error!("scheduled backup failed: {error}");
            }
            tokio::time::sleep(BACKUP_CHECK_INTERVAL).await;
        }
    });
}
