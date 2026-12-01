use tauri::State;

use crate::{
    app::AppState,
    core::{self, Assessment, CreateAssessmentRequest},
};

#[tauri::command]
pub fn list_assessments(state: State<'_, AppState>) -> Result<Vec<Assessment>, String> {
    state
        .assessments
        .lock()
        .map(|assessments| assessments.clone())
        .map_err(|_| "Assessment state is unavailable".to_string())
}

#[tauri::command]
pub fn create_assessment(
    request: CreateAssessmentRequest,
    state: State<'_, AppState>,
) -> Result<Assessment, String> {
    let id = state.next_assessment_id.fetch_add(1, std::sync::atomic::Ordering::Relaxed) + 1;
    let assessment = core::create_assessment(format!("RA-{id:03}"), request)
        .map_err(|error| error.to_string())?;

    let mut assessments = state
        .assessments
        .lock()
        .map_err(|_| "Assessment state is unavailable".to_string())?;
    assessments.insert(0, assessment.clone());
    Ok(assessment)
}
