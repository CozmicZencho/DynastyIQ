//! DynastyIQ desktop backend.

mod commands;
mod error;
mod logging;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(logging::plugin())
        .setup(|app| {
            let package = app.package_info();
            log::info!("{} {} starting", package.name, package.version);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![commands::app::get_app_info])
        .run(tauri::generate_context!())
        .expect("error while running DynastyIQ");
}
