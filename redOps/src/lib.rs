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
    // Load a local .env file when one exists; the connection string is never stored in source code.
    let _ = dotenvy::dotenv();

    tauri::Builder::default()
        .invoke_handler(tauri::generate_handler![
            app::commands::list_assessments,
            app::commands::create_assessment,
            app::commands::list_scan_runs,
            app::commands::run_target_check,
            app::commands::list_discovery_runs,
            app::commands::discover_host_ports,
            app::commands::list_network_discovery_runs,
            app::commands::discover_network_range,
        ])
        .setup(|app| {
            use tauri::Manager;

            // DATABASE_URL tells redOps which PostgreSQL server and database to use.
            let database_url = std::env::var("DATABASE_URL").map_err(|_| {
                std::io::Error::other("Set DATABASE_URL to your PostgreSQL connection string")
            })?;
            let storage = tauri::async_runtime::block_on(storage::Storage::connect(&database_url))
                .map_err(std::io::Error::other)?;
            app.manage(app::AppState::new(storage));
            Ok(())
        })
        .run(tauri::generate_context!())
        .expect("error while running redOps");
}
