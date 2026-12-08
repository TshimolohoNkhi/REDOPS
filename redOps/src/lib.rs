pub mod analysis;
pub mod app;
pub mod core;
pub mod defense;
pub mod discovery;
pub mod engines;
pub mod evidence;
pub mod execution;
pub mod reporting;
pub mod safety;
pub mod storage;

pub fn run() {
    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            app::commands::list_assessments,
            app::commands::create_assessment,
            app::commands::list_scan_runs,
            app::commands::run_target_check,
        ])
        .setup(|app| {
            use tauri::Manager;

            // Save the database in the OS's normal app-data folder.
            let data_dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&data_dir)?;
            let storage = storage::Storage::open(data_dir.join("redops.sqlite"))
                .map_err(std::io::Error::other)?;
            app.manage(app::AppState::new(storage));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running redOps");
}
