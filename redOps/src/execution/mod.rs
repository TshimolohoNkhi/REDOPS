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

#[cfg(test)]
mod tests {
    use super::*;
    use crate::core::{
        AssessmentEnvironment, AssessmentStatus, AssessmentTarget, ScanProfile, ScanTrigger,
        TargetKind,
    };
    use tokio::net::TcpListener;

    fn assessment(
        kind: TargetKind,
        address: &str,
        port: Option<u16>,
        authorized: bool,
    ) -> Assessment {
        Assessment {
            id: "a1".to_owned(),
            name: "Test".to_owned(),
            environments: vec![AssessmentEnvironment {
                kind: EnvironmentKind::Development,
                targets: vec![AssessmentTarget {
                    kind,
                    address: address.to_owned(),
                    port,
                }],
                trigger: ScanTrigger::Manual,
                profile: ScanProfile::Focused,
            }],
            status: AssessmentStatus::Draft,
            authorization_confirmed: authorized,
        }
    }

    fn request(shown: &str) -> RunScanRequest {
        RunScanRequest {
            assessment_id: "a1".to_owned(),
            environment: EnvironmentKind::Development,
            target_index: 0,
            expected_target: shown.to_owned(),
        }
    }

    #[tokio::test]
    async fn an_approved_check_records_exactly_what_was_approved() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let a = assessment(TargetKind::LocalService, "127.0.0.1", Some(port), true);

        let run = run_target_check(&a, &request(&format!("127.0.0.1:{port}")))
            .await
            .unwrap();

        assert!(matches!(run.outcome, ScanOutcome::Open));
        let scope = run.approved_scope.expect("every run records its scope");
        assert_eq!(scope.scan_kind, ScanKind::SinglePort);
        assert_eq!(scope.target, "127.0.0.1");
        assert_eq!(scope.port, Some(port));
        assert_eq!(scope.addresses, ["127.0.0.1"]);
        assert_eq!(scope.limits.max_parallel, 1);
        assert_eq!(scope.limits.connect_timeout_ms, 3000);
    }

    #[tokio::test]
    async fn a_closed_port_is_still_a_valid_recorded_result() {
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        drop(listener);
        let a = assessment(TargetKind::LocalService, "127.0.0.1", Some(port), true);
        let run = run_target_check(&a, &request(&format!("127.0.0.1:{port}")))
            .await
            .unwrap();
        assert!(matches!(run.outcome, ScanOutcome::Closed));
        assert!(run.approved_scope.is_some());
    }

    #[tokio::test]
    async fn a_refused_check_connects_to_nothing() {
        // If the gate failed open, this listener would receive a connection.
        let listener = TcpListener::bind("127.0.0.1:0").await.unwrap();
        let port = listener.local_addr().unwrap().port();
        let shown = format!("127.0.0.1:{port}");

        let unauthorized = assessment(TargetKind::LocalService, "127.0.0.1", Some(port), false);
        assert!(
            run_target_check(&unauthorized, &request(&shown))
                .await
                .is_err()
        );

        let a = assessment(TargetKind::LocalService, "127.0.0.1", Some(port), true);
        let changed = run_target_check(&a, &request("127.0.0.1:1"))
            .await
            .unwrap_err();
        assert!(changed.contains("changed"), "{changed}");

        let tampered = assessment(TargetKind::LocalService, "127.0.0.1", None, true);
        assert!(
            run_target_check(&tampered, &request("127.0.0.1"))
                .await
                .is_err()
        );

        let visit = timeout(std::time::Duration::from_millis(300), listener.accept()).await;
        assert!(visit.is_err(), "a refused scan still opened a connection");
    }

    #[tokio::test]
    async fn a_name_pointing_at_a_forbidden_address_is_refused() {
        let a = assessment(TargetKind::Host, "169.254.169.254", Some(80), true);
        let error = run_target_check(&a, &request("169.254.169.254:80"))
            .await
            .unwrap_err();
        assert!(error.contains("never scans"), "{error}");
    }
}
