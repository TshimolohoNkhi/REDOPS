use tauri::State;

use crate::{
    app::AppState,
    core::{self, Assessment, CreateAssessmentRequest},
    execution::{self, RunScanRequest, ScanRun},
};

#[tauri::command]
pub async fn list_assessments(state: State<'_, AppState>) -> Result<Vec<Assessment>, String> {
    state.storage.list_assessments().await
}

#[tauri::command]
pub async fn create_assessment(
    request: CreateAssessmentRequest,
    state: State<'_, AppState>,
) -> Result<Assessment, String> {
    let assessment = core::create_assessment(format!("RA-{}", uuid::Uuid::new_v4()), request)
        .map_err(|error| error.to_string())?;
    state.storage.save_assessment(&assessment).await?;
    Ok(assessment)
}

#[tauri::command]
pub async fn list_scan_runs(assessment_id: String, state: State<'_, AppState>) -> Result<Vec<ScanRun>, String> {
    state.storage.list_scan_runs(&assessment_id).await
}

#[tauri::command]
pub async fn run_target_check(
    request: RunScanRequest,
    state: State<'_, AppState>,
) -> Result<ScanRun, String> {
    let assessment = state
        .storage
        .get_assessment(&request.assessment_id)
        .await?
        .ok_or_else(|| "Assessment not found".to_string())?;

    let run = execution::run_target_check(&assessment, &request).await?;
    state.storage.save_scan_run(&run).await?;
    Ok(run)
}
