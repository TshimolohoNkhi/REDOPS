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

pub fn run() {
    tauri::Builder::default()
        .manage(app::AppState::default())
        .invoke_handler(tauri::generate_handler![
            app::commands::list_assessments,
            app::commands::create_assessment,
        ])
        .run(tauri::generate_context!())
        .expect("error while running redOps");
}
