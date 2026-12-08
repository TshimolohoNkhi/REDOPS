//! Small, controlled checks for services on one saved host.

use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::{Deserialize, Serialize};
use tokio::{net::TcpStream, task::JoinSet, time::timeout};
use uuid::Uuid;

use crate::core::{Assessment, EnvironmentKind, TargetKind};

// This first version only tries these common TCP ports. It never chooses ports
// from a network range or invents additional targets.
const COMMON_TCP_PORTS: [u16; 12] = [21, 22, 25, 53, 80, 110, 143, 443, 445, 3306, 5432, 8080];
const DEVICE_CHECK_PORTS: [u16; 3] = [22, 80, 443];
const PORTS_AT_ONCE: usize = 4;
const CONNECTION_TIMEOUT: Duration = Duration::from_millis(1200);
const RANGE_CHECKS_AT_ONCE: usize = 32;
const RANGE_CONNECTION_TIMEOUT: Duration = Duration::from_millis(500);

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

#[derive(Debug, Clone, Copy, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum PortOutcome {
    Open,
    Closed,
    TimedOut,
    Unreachable,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoverNetworkRequest {
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub target_index: usize,
    // The screen sets this only after the user reviews and confirms the range.
    pub confirmed: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NetworkDiscoveryRun {
    pub id: String,
    pub assessment_id: String,
    pub environment: EnvironmentKind,
    pub range: String,
    pub addresses_checked: usize,
    pub hosts: Vec<DiscoveredHost>,
    pub created_at: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DiscoveredHost {
    pub address: String,
    // A response means a port accepted or refused a TCP connection.
    pub responded: bool,
    pub results: Vec<DiscoveredPort>,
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

/// Checks common TCP ports across one small, private IPv4 range the user confirmed.
pub async fn discover_network(
    assessment: &Assessment,
    request: &DiscoverNetworkRequest,
) -> Result<NetworkDiscoveryRun, String> {
    if !assessment.authorization_confirmed {
        return Err("Confirm authorization before running discovery".to_string());
    }
    if !request.confirmed {
        return Err("Review and confirm the network range before starting".to_string());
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
    if !matches!(target.kind, TargetKind::Network) {
        return Err("Network discovery needs a saved network-range target".to_string());
    }

    let range = parse_private_range(&target.address)?;
    let addresses: Vec<String> = (range.first..=range.last)
        .map(|number| std::net::Ipv4Addr::from(number).to_string())
        .collect();
    let mut host_results = vec![Vec::new(); addresses.len()];

    // First look for a response on three common ports across the selected range.
    let mut probes = Vec::with_capacity(addresses.len() * DEVICE_CHECK_PORTS.len());
    for (index, address) in addresses.iter().enumerate() {
        for port in DEVICE_CHECK_PORTS {
            probes.push((index, address.clone(), port));
        }
    }
    run_network_probes(&probes, &mut host_results).await?;

    // Only try the rest of the common ports on addresses that replied above.
    let mut follow_up_probes = Vec::new();
    for (index, address) in addresses.iter().enumerate() {
        let replied = host_results[index]
            .iter()
            .any(|result| matches!(result.outcome, PortOutcome::Open | PortOutcome::Closed));
        if replied {
            for port in COMMON_TCP_PORTS {
                if !DEVICE_CHECK_PORTS.contains(&port) {
                    follow_up_probes.push((index, address.clone(), port));
                }
            }
        }
    }
    run_network_probes(&follow_up_probes, &mut host_results).await?;

    let hosts = addresses
        .into_iter()
        .zip(host_results)
        .map(|(address, mut results)| {
            results.sort_by_key(|result| result.port);
            let responded = results
                .iter()
                .any(|result| matches!(result.outcome, PortOutcome::Open | PortOutcome::Closed));
            DiscoveredHost {
                address,
                responded,
                results,
            }
        })
        .collect();

    Ok(NetworkDiscoveryRun {
        id: Uuid::new_v4().to_string(),
        assessment_id: assessment.id.clone(),
        environment: request.environment,
        range: target.address.clone(),
        addresses_checked: range.count,
        hosts,
        created_at: SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap_or_default()
            .as_secs() as i64,
    })
}

struct PrivateRange {
    first: u32,
    last: u32,
    count: usize,
}

// Only small RFC1918 private ranges are accepted. The /24 limit keeps the first
// network scan to at most 254 device addresses.
fn parse_private_range(value: &str) -> Result<PrivateRange, String> {
    let (address, prefix) = value
        .split_once('/')
        .ok_or_else(|| "Enter a private IPv4 range such as 192.168.1.0/24".to_string())?;
    let address = address
        .parse::<std::net::Ipv4Addr>()
        .map_err(|_| "Use an IPv4 network range such as 192.168.1.0/24".to_string())?;
    let prefix = prefix
        .parse::<u8>()
        .map_err(|_| "Use a range size between /24 and /30".to_string())?;
    if !(24..=30).contains(&prefix) {
        return Err("For now, choose a small range from /24 to /30".to_string());
    }

    let mask = u32::MAX << (32 - prefix);
    let address_number = u32::from(address);
    let network = address_number & mask;
    if network != address_number {
        return Err("Use the network address, such as 192.168.1.0/24".to_string());
    }
    let broadcast = network | !mask;
    let first = network + 1;
    let last = broadcast - 1;
    let first_address = std::net::Ipv4Addr::from(first);
    let last_address = std::net::Ipv4Addr::from(last);
    if !is_private_ipv4(first_address) || !is_private_ipv4(last_address) {
        return Err(
            "Only private local ranges (10.x, 172.16–31.x, or 192.168.x) are allowed".to_string(),
        );
    }

    Ok(PrivateRange {
        first,
        last,
        count: (last - first + 1) as usize,
    })
}

fn is_private_ipv4(address: std::net::Ipv4Addr) -> bool {
    let octets = address.octets();
    octets[0] == 10
        || (octets[0] == 172 && (16..=31).contains(&octets[1]))
        || (octets[0] == 192 && octets[1] == 168)
}

async fn check_port_with_timeout(host: String, port: u16, duration: Duration) -> DiscoveredPort {
    let started = Instant::now();
    let outcome = match timeout(duration, TcpStream::connect((host.as_str(), port))).await {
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

// Keep no more than 32 TCP attempts active at the same time.
async fn run_network_probes(
    probes: &[(usize, String, u16)],
    host_results: &mut [Vec<DiscoveredPort>],
) -> Result<(), String> {
    for group in probes.chunks(RANGE_CHECKS_AT_ONCE) {
        let mut attempts = JoinSet::new();
        for (host_index, address, port) in group {
            let host_index = *host_index;
            let address = address.clone();
            let port = *port;
            attempts.spawn(async move {
                (
                    host_index,
                    check_port_with_timeout(address, port, RANGE_CONNECTION_TIMEOUT).await,
                )
            });
        }
        while let Some(result) = attempts.join_next().await {
            let (host_index, port_result) =
                result.map_err(|error| format!("Port check task failed: {error}"))?;
            host_results[host_index].push(port_result);
        }
    }
    Ok(())
}
