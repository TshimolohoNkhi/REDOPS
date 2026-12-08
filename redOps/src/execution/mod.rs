//! Controlled test planning and execution live here.
//! The first check only tries one approved host and port; it sends no exploit traffic.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::{net::TcpStream, time::timeout};
use uuid::Uuid;

use crate::{
    core::{Assessment, EnvironmentKind, TargetKind},
    discovery::{self, ServiceIdentification},
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunScanRequest {
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ScanRun {
    pub id: String,
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target: String,
    pub port: u16,
    pub outcome: ScanOutcome,
    pub duration_ms: u128,
    // Older saved scan results will not contain this field.
    #[serde(default)]
    pub service: Option<ServiceIdentification>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ScanOutcome {
    Open,
    Closed,
    TimedOut,
    Unreachable,
}

/// Checks one saved target. It never expands a target into a network range.
pub async fn run_target_check(
    assessment: &Assessment,
    request: &RunScanRequest,
) -> Result<ScanRun, String> {
    if !assessment.authorization_confirmed {
        return Err("Confirm authorization before running a check".to_string());
    }

    let environment = assessment
        .environments
        .iter()
        .find(|item| item.kind == request.environment)
        .ok_or_else(|| "That environment is not part of this assessment".to_string())?;
    let target = environment
        .targets
        .get(request.target_index)
        .ok_or_else(|| "That target is not part of this assessment".to_string())?;

    if matches!(target.kind, TargetKind::Network) {
        return Err(
            "Network range scans are not available yet. Choose one host and port for this check."
                .to_string(),
        );
    }
    let port = target
        .port
        .ok_or_else(|| "Choose a port before checking this target".to_string())?;

    // Stop waiting after three seconds so one unavailable service cannot hang the app.
    let started = Instant::now();
    let result = timeout(
        Duration::from_secs(3),
        TcpStream::connect((target.address.as_str(), port)),
    )
    .await;
    let outcome = match result {
        Ok(Ok(_stream)) => ScanOutcome::Open,
        Ok(Err(error)) if error.kind() == std::io::ErrorKind::ConnectionRefused => {
            ScanOutcome::Closed
        }
        Ok(Err(_)) => ScanOutcome::Unreachable,
        Err(_) => ScanOutcome::TimedOut,
    };
    let service = if matches!(outcome, ScanOutcome::Open) {
        discovery::identify_service(&target.address, port, Duration::from_millis(1200)).await
    } else {
        None
    };

    Ok(ScanRun {
        id: Uuid::new_v4().to_string(),
        assessment_id: assessment.id.clone(),
        environment: request.environment,
        target: target.address.clone(),
        port,
        outcome,
        duration_ms: started.elapsed().as_millis(),
        service,
        created_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64,
    })
}
