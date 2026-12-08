//! Small, controlled checks for services on one saved host.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::{net::TcpStream, task::JoinSet, time::timeout};
use uuid::Uuid;

use crate::core::{Assessment, EnvironmentKind, TargetKind};

// This first version only tries these common TCP ports. It never chooses ports
// from a network range or invents additional targets.
const COMMON_TCP_PORTS: [u16; 12] = [21, 22, 25, 53, 80, 110, 143, 443, 445, 3306, 5432, 8080];
const PORTS_AT_ONCE: usize = 4;
const CONNECTION_TIMEOUT: Duration = Duration::from_millis(1200);

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverHostRequest {
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct HostDiscoveryRun {
    pub id: String,
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target: String,
    pub results: Vec<DiscoveredPort>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredPort {
    pub port: u16,
    pub outcome: PortOutcome,
    pub duration_ms: u128,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PortOutcome {
    Open,
    Closed,
    TimedOut,
    Unreachable,
}

/// Checks a fixed set of TCP ports on one host already saved in the assessment.
pub async fn discover_host(
    assessment: &Assessment,
    request: &DiscoverHostRequest,
) -> Result<HostDiscoveryRun, String> {
    if !assessment.authorization_confirmed {
        return Err("Confirm authorization before running discovery".to_string());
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

    if !matches!(target.kind, TargetKind::Host) {
        return Err("Common-port discovery is available for saved host targets only".to_string());
    }
    validate_host_name(&target.address)?;

    let mut results = Vec::with_capacity(COMMON_TCP_PORTS.len());
    // Run only four connection attempts together to avoid sending a burst of traffic.
    for port_group in COMMON_TCP_PORTS.chunks(PORTS_AT_ONCE) {
        let mut attempts = JoinSet::new();
        for port in port_group {
            let address = target.address.clone();
            let port = *port;
            attempts.spawn(async move { check_port(address, port).await });
        }
        while let Some(result) = attempts.join_next().await {
            let result = result.map_err(|error| format!("Port check task failed: {error}"))?;
            results.push(result);
        }
    }
    results.sort_by_key(|result| result.port);

    Ok(HostDiscoveryRun {
        id: Uuid::new_v4().to_string(),
        assessment_id: assessment.id.clone(),
        environment: request.environment,
        target: target.address.clone(),
        results,
        created_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64,
    })
}

// Reject URLs, paths, spaces, and malformed host names before making connections.
fn validate_host_name(host: &str) -> Result<(), String> {
    if host.is_empty()
        || host.len() > 253
        || host
            .chars()
            .any(|character| matches!(character, '/' | '\\' | '@' | ' ' | '\t' | '\n'))
    {
        return Err("Enter a host name or IP address, without a URL or path".to_string());
    }
    if host.parse::<std::net::IpAddr>().is_ok() {
        return Ok(());
    }

    let valid_name = host.split('.').all(|label| {
        !label.is_empty()
            && label.len() <= 63
            && !label.starts_with('-')
            && !label.ends_with('-')
            && label
                .chars()
                .all(|character| character.is_ascii_alphanumeric() || character == '-')
    });
    if valid_name {
        Ok(())
    } else {
        Err("Enter a valid host name or IP address".to_string())
    }
}

// A port is called open only when the TCP connection succeeds.
async fn check_port(host: String, port: u16) -> DiscoveredPort {
    let started = Instant::now();
    let outcome = match timeout(
        CONNECTION_TIMEOUT,
        TcpStream::connect((host.as_str(), port)),
    )
    .await
    {
        Ok(Ok(_stream)) => PortOutcome::Open,
        Ok(Err(error)) if error.kind() == std::io::ErrorKind::ConnectionRefused => {
            PortOutcome::Closed
        }
        Ok(Err(_)) => PortOutcome::Unreachable,
        Err(_) => PortOutcome::TimedOut,
    };

    DiscoveredPort {
        port,
        outcome,
        duration_ms: started.elapsed().as_millis(),
    }
}
