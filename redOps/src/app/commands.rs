use tauri::State;

use crate::{
    app::AppState,
    core::{self, Assessment, CreateAssessmentRequest},
    discovery::{
        self, DiscoverHostRequest, DiscoverNetworkRequest, HostDiscoveryRun, NetworkDiscoveryRun,
    },
    execution::{self, RunScanRequest, ScanRun},
};

#[tauri::command]
// This gives the screen all assessment drafts saved in PostgreSQL.
pub async fn list_assessments(state: State<'_, AppState>) -> Result<Vec<Assessment>, String> {
    state.storage.list_assessments().await
}

#[tauri::command]
// This checks the request, saves it, and sends the saved draft back to the screen.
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
// This loads the saved endpoint-check history for one assessment.
pub async fn list_scan_runs(
    assessment_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<ScanRun>, String> {
    state.storage.list_scan_runs(&assessment_id).await
}

#[tauri::command]
// This runs one small check against a target already saved in the assessment.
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

#[tauri::command]
// This loads old host-discovery results for the assessment.
pub async fn list_discovery_runs(
    assessment_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<HostDiscoveryRun>, String> {
    state.storage.list_discovery_runs(&assessment_id).await
}

#[tauri::command]
// This discovers a fixed set of ports on one host already saved in the assessment.
pub async fn discover_host_ports(
    request: DiscoverHostRequest,
    state: State<'_, AppState>,
) -> Result<HostDiscoveryRun, String> {
    let assessment = state
        .storage
        .get_assessment(&request.assessment_id)
        .await?
        .ok_or_else(|| "Assessment not found".to_string())?;

    let run = discovery::discover_host(&assessment, &request).await?;
    state.storage.save_discovery_run(&run).await?;
    Ok(run)
}

#[tauri::command]
// This loads old network-range results for the assessment.
pub async fn list_network_discovery_runs(
    assessment_id: String,
    state: State<'_, AppState>,
) -> Result<Vec<NetworkDiscoveryRun>, String> {
    state
        .storage
        .list_network_discovery_runs(&assessment_id)
        .await
}

#[tauri::command]
// This scans only the small private range saved in the assessment and confirmed on screen.
// Rust re-checks the saved range, the confirmation, and the limits before connecting.
pub async fn discover_network_range(
    request: DiscoverNetworkRequest,
    state: State<'_, AppState>,
) -> Result<NetworkDiscoveryRun, String> {
    let assessment = state
        .storage
        .get_assessment(&request.assessment_id)
        .await?
        .ok_or_else(|| "Assessment not found".to_string())?;

    let run = discovery::discover_network(&assessment, &request).await?;
    state.storage.save_network_discovery_run(&run).await?;
    Ok(run)
}
