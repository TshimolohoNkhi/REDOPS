//! Controlled test planning and execution live here.
//! The first check only tries one approved host and port; it sends no exploit traffic.

use std::time::{Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::{net::TcpStream, time::timeout};
use uuid::Uuid;

use crate::{
    core::{Assessment, EnvironmentKind},
    discovery::{self, ServiceIdentification},
    safety::{self, ApprovedScope, ScanKind, ScanRequest},
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RunScanRequest {
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target_index: usize,
    // The target as the screen showed it; a changed target is refused.
    pub expected_target: String,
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
    // Runs saved before scope records existed have none.
    #[serde(default)]
    pub approved_scope: Option<ApprovedScope>,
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
    let approved = safety::authorize_scan(
        assessment,
        &ScanRequest {
            kind: ScanKind::SinglePort,
            environment: request.environment,
            target_index: request.target_index,
            expected_target: &request.expected_target,
            range_confirmed: false,
        },
    )?;
    // authorize_scan has already required a port for this kind of scan.
    let port = approved
        .target
        .port
        .ok_or("Choose a port before checking this target")?;

    // Look the name up once and connect to that exact address, so it cannot change midway.
    let resolved =
        safety::resolve_approved_host(&approved.target.address, port, &approved.limits).await?;
    let scope = approved.scope(resolved.iter().map(|ip| ip.to_string()).collect());
    let address = resolved[0].to_string();
    let wait = approved.limits.connect_timeout();

    let (outcome, duration_ms, service) = safety::within_run_limit(&approved.limits, async {
        // Stop waiting so one unavailable service cannot hang the app.
        let started = Instant::now();
        let result = timeout(wait, TcpStream::connect((address.as_str(), port))).await;
        let outcome = match result {
            Ok(Ok(_stream)) => ScanOutcome::Open,
            Ok(Err(error)) if error.kind() == std::io::ErrorKind::ConnectionRefused => {
                ScanOutcome::Closed
            }
            Ok(Err(_)) => ScanOutcome::Unreachable,
            Err(_) => ScanOutcome::TimedOut,
        };
        let service = if matches!(outcome, ScanOutcome::Open) {
            discovery::identify_service(&address, port, wait).await
        } else {
            None
        };
        Ok((outcome, started.elapsed().as_millis(), service))
    })
    .await?;

    Ok(ScanRun {
        id: Uuid::new_v4().to_string(),
        assessment_id: assessment.id.clone(),
        environment: request.environment,
        target: approved.target.address.clone(),
        port,
        outcome,
        duration_ms,
        service,
        created_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64,
        approved_scope: Some(scope),
    })
}
