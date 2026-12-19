//! Which special-purpose IP addresses redOps will never scan.
//!
//! Two kinds of information are kept apart on purpose:
//!
//! * **The facts come from IANA.** `data/iana-special-purpose.json` is a saved copy of
//!   IANA's official IPv4 and IPv6 special-purpose address registries (every range
//!   reserved for something other than an ordinary host, with the RFC that reserved
//!   it). `npm run update:special-addresses` refreshes it. Nothing is downloaded
//!   while scanning, so a safety check never depends on the network.
//! * **The decisions are ours.** The registry says what a range *is*; it does not say
//!   whether a security tool should scan it. `POLICY` below decides, entry by entry,
//!   and gives a reason. A test fails if any registry entry has no decision, and a
//!   range with no decision is refused (never scanned) until someone reviews it. So a
//!   range IANA adds later cannot quietly become scannable.
//!
//! IANA keeps multicast in separate registries, so multicast is checked by the
//! standard library in `forbidden_reason` instead of here.

use std::{net::IpAddr, sync::OnceLock};

use serde::Deserialize;

const REGISTRY_JSON: &str = include_str!("../../data/iana-special-purpose.json");

/// What redOps does with a registry entry.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(super) enum Decision {
    /// Scanning this range is fine. The reason says why it is not blocked.
    Allow(&'static str),
    /// Never scan this range. The reason is shown to the user.
    Block(&'static str),
}
use Decision::{Allow, Block};

/// Shown for a range IANA lists that nobody here has reviewed yet.
const UNREVIEWED: &str =
    "listed by IANA as a special-purpose range that redOps has not reviewed yet";

const NOT_A_HOST: &str = "reserved for network protocols, not an ordinary host";
const DOCUMENTATION: &str = "a documentation range that is never a real host, so likely a typo";
const ANYCAST: &str = "a shared internet service address, not a host you own";
const TRANSLATION: &str = "an address-translation range that hides an IPv4 address; scan the IPv4 address itself so its own checks apply";
const PRIVATE: &str = "a private network, which is what redOps is for";

/// One decision for every entry in the IANA registries, keyed by the entry's address block.
///
/// Rule of thumb: allow your own machine and your own private networks, block
/// everything else the registry reserves.
pub(super) const POLICY: &[(&str, Decision)] = &[
    // ---- IPv4 ----
    ("0.0.0.0/8", Block("the \"this network\" range")),
    ("0.0.0.0/32", Block("the unspecified address")),
    ("10.0.0.0/8", Allow(PRIVATE)),
    (
        "100.64.0.0/10",
        Allow("shared address space, used by carrier NAT and by VPNs such as Tailscale"),
    ),
    ("127.0.0.0/8", Allow("loopback: this machine")),
    (
        "169.254.0.0/16",
        Block("a link-local address; this range holds the cloud metadata service"),
    ),
    ("172.16.0.0/12", Allow(PRIVATE)),
    ("192.0.0.0/24", Block(NOT_A_HOST)),
    ("192.0.0.0/29", Block(NOT_A_HOST)),
    ("192.0.0.8/32", Block(NOT_A_HOST)),
    ("192.0.0.9/32", Block(ANYCAST)),
    ("192.0.0.10/32", Block(ANYCAST)),
    ("192.0.0.170/32", Block(NOT_A_HOST)),
    ("192.0.0.171/32", Block(NOT_A_HOST)),
    ("192.0.2.0/24", Block(DOCUMENTATION)),
    ("192.31.196.0/24", Block(ANYCAST)),
    ("192.52.193.0/24", Block(ANYCAST)),
    ("192.88.99.0/24", Block("a deprecated 6to4 relay range")),
    ("192.88.99.2/32", Block(ANYCAST)),
    ("192.168.0.0/16", Allow(PRIVATE)),
    ("192.175.48.0/24", Block(ANYCAST)),
    (
        "198.18.0.0/15",
        Block("a benchmarking range, not used on real networks"),
    ),
    ("198.51.100.0/24", Block(DOCUMENTATION)),
    ("203.0.113.0/24", Block(DOCUMENTATION)),
    ("240.0.0.0/4", Block("a reserved range")),
    ("255.255.255.255/32", Block("the broadcast address")),
    // ---- IPv6 ----
    ("::1/128", Allow("loopback: this machine")),
    ("::/128", Block("the unspecified address")),
    (
        "::ffff:0:0/96",
        Block("an IPv4-mapped address (normally unwrapped and checked as IPv4 first)"),
    ),
    ("64:ff9b::/96", Block(TRANSLATION)),
    ("64:ff9b:1::/48", Block(TRANSLATION)),
    ("100::/64", Block("the discard-only range")),
    ("100:0:0:1::/64", Block("a dummy prefix")),
    ("2001::/23", Block(NOT_A_HOST)),
    ("2001::/32", Block(TRANSLATION)),
    ("2001:1::1/128", Block(ANYCAST)),
    ("2001:1::2/128", Block(ANYCAST)),
    ("2001:1::3/128", Block(ANYCAST)),
    (
        "2001:2::/48",
        Block("a benchmarking range, not used on real networks"),
    ),
    ("2001:3::/32", Block(ANYCAST)),
    ("2001:4:112::/48", Block(ANYCAST)),
    (
        "2001:10::/28",
        Block("a deprecated overlay-identifier range"),
    ),
    (
        "2001:20::/28",
        Block("an overlay-identifier range, not a host range"),
    ),
    (
        "2001:30::/28",
        Block("a drone-identifier range, not a host range"),
    ),
    ("2001:db8::/32", Block(DOCUMENTATION)),
    ("2002::/16", Block(TRANSLATION)),
    ("2620:4f:8000::/48", Block(ANYCAST)),
    ("3fff::/20", Block(DOCUMENTATION)),
    (
        "5f00::/16",
        Block("a segment-routing range, not an ordinary host"),
    ),
    (
        "fc00::/7",
        Allow("unique-local addresses, the IPv6 version of a private network"),
    ),
    ("fe80::/10", Block("a link-local address")),
];

/// Cloud "metadata" services hand out credentials to whoever asks from inside the
/// machine, which makes them a classic target for abuse. Some sit inside ranges we
/// allow above, so they are listed on their own, and this list wins over `POLICY`.
/// Each address comes from the provider's own documentation.
pub(super) const CLOUD_METADATA: &[(&str, &str)] = &[
    (
        "169.254.169.254",
        "the cloud metadata service (AWS, Google Cloud, Azure and others)",
    ),
    ("169.254.170.2", "the AWS container metadata service"),
    ("fd00:ec2::254", "the AWS metadata service over IPv6"),
    ("100.100.100.200", "the Alibaba Cloud metadata service"),
    ("168.63.129.16", "the Azure platform service address"),
];

/// A block of addresses such as `10.0.0.0/8`.
#[derive(Debug, Clone, Copy)]
struct Cidr {
    network: IpAddr,
    length: u8,
}

impl Cidr {
    fn parse(text: &str) -> Result<Self, String> {
        let (address, length) = text
            .split_once('/')
            .ok_or_else(|| format!("{text} is not an address block"))?;
        let network: IpAddr = address
            .parse()
            .map_err(|_| format!("{text} has an invalid address"))?;
        let length: u8 = length
            .parse()
            .map_err(|_| format!("{text} has an invalid length"))?;
        let width = if network.is_ipv4() { 32 } else { 128 };
        if length > width {
            return Err(format!("{text} has a length longer than the address"));
        }
        Ok(Self { network, length })
    }

    fn contains(&self, address: IpAddr) -> bool {
        match (self.network, address) {
            (IpAddr::V4(network), IpAddr::V4(address)) => same_prefix(
                u32::from(network).into(),
                u32::from(address).into(),
                32,
                self.length,
            ),
            (IpAddr::V6(network), IpAddr::V6(address)) => {
                same_prefix(u128::from(network), u128::from(address), 128, self.length)
            }
            _ => false,
        }
    }
}

/// True when the first `length` bits (of `width`) of both numbers are equal.
fn same_prefix(a: u128, b: u128, width: u32, length: u8) -> bool {
    let shift = width - u32::from(length);
    a.checked_shr(shift).unwrap_or(0) == b.checked_shr(shift).unwrap_or(0)
}

#[derive(Deserialize)]
struct RegistryFile {
    entries: Vec<RawEntry>,
}

#[derive(Deserialize)]
struct RawEntry {
    prefix: String,
}

/// One range from the IANA registry.
struct Entry {
    prefix: String,
    cidr: Cidr,
}

fn load(json: &str) -> Result<Vec<Entry>, String> {
    let file: RegistryFile =
        serde_json::from_str(json).map_err(|error| format!("registry is not valid: {error}"))?;
    file.entries
        .into_iter()
        .map(|raw| {
            Ok(Entry {
                cidr: Cidr::parse(&raw.prefix)?,
                prefix: raw.prefix,
            })
        })
        .collect()
}

fn registry() -> &'static [Entry] {
    static REGISTRY: OnceLock<Vec<Entry>> = OnceLock::new();
    REGISTRY.get_or_init(|| {
        // The file is built into the app and checked by tests, so this cannot fail in a release.
        load(REGISTRY_JSON).expect("data/iana-special-purpose.json is checked by the tests")
    })
}

/// Why this address must never be scanned, or `None` if it may be.
pub(super) fn block_reason(address: IpAddr) -> Option<&'static str> {
    decide(registry(), POLICY, address)
}

/// The decision, with the registry and policy passed in so tests can try other ones.
fn decide(
    entries: &[Entry],
    policy: &[(&'static str, Decision)],
    address: IpAddr,
) -> Option<&'static str> {
    if let Some((_, reason)) = CLOUD_METADATA
        .iter()
        .find(|(listed, _)| listed.parse::<IpAddr>().ok() == Some(address))
    {
        return Some(reason);
    }
    // The most specific range wins: 192.0.0.9 is its own entry inside 192.0.0.0/24.
    // An address in no special-purpose range is an ordinary address and may be scanned.
    let range = entries
        .iter()
        .filter(|entry| entry.cidr.contains(address))
        .max_by_key(|entry| entry.cidr.length)?;
    match policy.iter().find(|(prefix, _)| *prefix == range.prefix) {
        Some((_, Allow(_))) => None,
        Some((_, Block(reason))) => Some(reason),
        // Not reviewed yet: refuse. Safe by default.
        None => Some(UNREVIEWED),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(text: &str) -> IpAddr {
        text.parse().unwrap()
    }

    fn real_entries() -> Vec<Entry> {
        load(REGISTRY_JSON).expect("the saved IANA registry should parse")
    }

    // ---------- the saved IANA data ----------

    #[test]
    fn the_saved_iana_registry_loads_and_looks_complete() {
        let entries = real_entries();
        let v4 = entries.iter().filter(|e| e.cidr.network.is_ipv4()).count();
        let v6 = entries.len() - v4;
        assert!(v4 >= 20 && v6 >= 20, "only {v4} IPv4 and {v6} IPv6 entries");
        // A few ranges that must always be there, whatever else changes.
        let prefixes: Vec<&str> = entries.iter().map(|e| e.prefix.as_str()).collect();
        for expected in [
            "169.254.0.0/16",
            "127.0.0.0/8",
            "10.0.0.0/8",
            "fe80::/10",
            "::1/128",
        ] {
            assert!(prefixes.contains(&expected), "{expected} is missing");
        }
        // A registry row that lists two blocks became two entries.
        assert!(prefixes.contains(&"192.0.0.170/32") && prefixes.contains(&"192.0.0.171/32"));
    }

    #[test]
    fn the_registry_file_says_where_it_came_from() {
        let file: serde_json::Value = serde_json::from_str(REGISTRY_JSON).unwrap();
        for family in ["v4", "v6"] {
            let source = &file["sources"][family];
            assert!(
                source["url"]
                    .as_str()
                    .unwrap()
                    .starts_with("https://www.iana.org/assignments/")
            );
            assert_eq!(source["sha256"].as_str().unwrap().len(), 64);
            // IANA's own "last updated" date for the registry, so the age of our copy is visible.
            let updated = source["updated"].as_str().unwrap();
            assert!(
                updated.len() == 10 && updated.as_bytes()[4] == b'-',
                "odd date {updated}"
            );
        }
        assert!(file["retrievedOn"].as_str().is_some());
    }

    // ---------- every range has a decision ----------

    #[test]
    fn every_range_iana_lists_has_a_decision() {
        let entries = real_entries();
        let undecided: Vec<&str> = entries
            .iter()
            .map(|entry| entry.prefix.as_str())
            .filter(|prefix| !POLICY.iter().any(|(decided, _)| decided == prefix))
            .collect();
        assert!(
            undecided.is_empty(),
            "IANA lists ranges that POLICY in safety/special_addresses.rs has no decision for: \
             {undecided:?}. Add an Allow or a Block, with a reason, for each."
        );
    }

    #[test]
    fn no_decision_refers_to_a_range_iana_no_longer_lists() {
        let listed: Vec<String> = real_entries().into_iter().map(|e| e.prefix).collect();
        let stale: Vec<&str> = POLICY
            .iter()
            .map(|(prefix, _)| *prefix)
            .filter(|prefix| !listed.iter().any(|listed| listed == prefix))
            .collect();
        assert!(
            stale.is_empty(),
            "POLICY decides about ranges not in the registry: {stale:?}"
        );
    }

    #[test]
    fn no_range_is_decided_twice() {
        for (index, (prefix, _)) in POLICY.iter().enumerate() {
            assert!(
                !POLICY[index + 1..].iter().any(|(other, _)| other == prefix),
                "{prefix} has two decisions"
            );
        }
    }

    #[test]
    fn every_cloud_metadata_address_is_a_real_address() {
        for (address, reason) in CLOUD_METADATA {
            assert!(
                address.parse::<IpAddr>().is_ok(),
                "{address} is not an address"
            );
            assert!(!reason.is_empty());
        }
    }

    // ---------- what is blocked and what is allowed ----------

    #[test]
    fn addresses_that_must_never_be_scanned_are_blocked() {
        for text in [
            "0.0.0.0",
            "0.1.2.3",         // "this network"
            "169.254.169.254", // cloud metadata
            "169.254.1.1",     // anywhere link-local
            "192.0.0.9",       // anycast service
            "192.0.0.200",     // inside the IETF protocol block
            "192.0.2.1",       // documentation
            "198.51.100.7",
            "203.0.113.9",
            "198.18.0.1",      // benchmarking
            "240.0.0.1",       // reserved
            "255.255.255.255", // broadcast
            "::",
            "fe80::1",     // link-local
            "2001:db8::1", // documentation
            "3fff::1",     // newer documentation range
            "2001:2::1",   // benchmarking
            "100::1",      // discard-only
        ] {
            assert!(block_reason(ip(text)).is_some(), "{text} should be blocked");
        }
    }

    #[test]
    fn cloud_metadata_inside_an_allowed_range_is_still_blocked() {
        // These sit in ranges that are otherwise allowed (shared space, unique-local).
        assert!(
            block_reason(ip("100.100.100.200")).is_some(),
            "Alibaba metadata"
        );
        assert!(
            block_reason(ip("fd00:ec2::254")).is_some(),
            "AWS IPv6 metadata"
        );
        // Their neighbours are ordinary private addresses.
        assert!(block_reason(ip("100.100.100.201")).is_none());
        assert!(block_reason(ip("fd00:ec2::255")).is_none());
    }

    #[test]
    fn translation_addresses_cannot_smuggle_in_a_blocked_ipv4_address() {
        // 169.254.169.254 written inside NAT64, 6to4 and Teredo style IPv6 addresses.
        for text in [
            "64:ff9b::a9fe:a9fe",
            "64:ff9b:1::a9fe:a9fe",
            "2002:a9fe:a9fe::1",
            "2001:0:a9fe:a9fe::1",
        ] {
            assert!(block_reason(ip(text)).is_some(), "{text} should be blocked");
        }
    }

    #[test]
    fn your_own_machine_and_private_networks_are_allowed() {
        for text in [
            "127.0.0.1",
            "127.1.2.3",
            "::1",
            "10.0.0.1",
            "172.16.5.5",
            "172.31.255.1",
            "192.168.1.1",
            "100.101.102.103", // shared space (Tailscale)
            "fd12:3456:789a::1",
        ] {
            assert!(block_reason(ip(text)).is_none(), "{text} should be allowed");
        }
    }

    #[test]
    fn ordinary_public_addresses_are_allowed() {
        for text in [
            "8.8.8.8",
            "1.1.1.1",
            "192.0.1.1",  // next to a special block, not inside it
            "172.15.0.1", // just outside the private block
            "172.32.0.1",
            "2606:4700:4700::1111",
            "2001:4860:4860::8888", // outside 2001::/23
        ] {
            assert!(block_reason(ip(text)).is_none(), "{text} should be allowed");
        }
    }

    // ---------- how a range is chosen ----------

    fn pick<'a>(entries: &'a [Entry], text: &str) -> Option<&'a str> {
        entries
            .iter()
            .filter(|entry| entry.cidr.contains(ip(text)))
            .max_by_key(|entry| entry.cidr.length)
            .map(|entry| entry.prefix.as_str())
    }

    #[test]
    fn the_most_specific_range_wins() {
        let entries = real_entries();
        assert_eq!(pick(&entries, "192.0.0.9"), Some("192.0.0.9/32"));
        assert_eq!(pick(&entries, "192.0.0.200"), Some("192.0.0.0/24"));
        assert_eq!(pick(&entries, "100.100.100.200"), Some("100.64.0.0/10"));
        assert_eq!(pick(&entries, "2001:1::1"), Some("2001:1::1/128"));
        assert_eq!(pick(&entries, "2001:1::9"), Some("2001::/23"));
        assert_eq!(pick(&entries, "8.8.8.8"), None);
    }

    #[test]
    fn address_blocks_match_on_exact_boundaries() {
        let block = Cidr::parse("172.16.0.0/12").unwrap();
        assert!(block.contains(ip("172.16.0.0")) && block.contains(ip("172.31.255.255")));
        assert!(!block.contains(ip("172.15.255.255")) && !block.contains(ip("172.32.0.0")));
        let host = Cidr::parse("192.0.0.9/32").unwrap();
        assert!(host.contains(ip("192.0.0.9")) && !host.contains(ip("192.0.0.10")));
        let everything = Cidr::parse("0.0.0.0/0").unwrap();
        assert!(everything.contains(ip("8.8.8.8")) && !everything.contains(ip("::1")));
        // An IPv4 block never matches an IPv6 address, and the other way round.
        assert!(
            !Cidr::parse("fe80::/10")
                .unwrap()
                .contains(ip("169.254.0.1"))
        );
    }

    #[test]
    fn badly_written_address_blocks_are_rejected() {
        for text in [
            "10.0.0.0",
            "10.0.0.0/33",
            "::/129",
            "nonsense/8",
            "10.0.0.0/x",
        ] {
            assert!(Cidr::parse(text).is_err(), "{text} should be rejected");
        }
    }

    // ---------- refusing what nobody has reviewed ----------

    #[test]
    fn a_range_nobody_has_reviewed_is_refused_not_allowed() {
        // Pretend IANA added 203.0.113.0/24 to its list and POLICY has no decision for it.
        let entries = load(r#"{"entries":[{"prefix":"203.0.113.0/24"}]}"#).unwrap();
        assert_eq!(decide(&entries, &[], ip("203.0.113.5")), Some(UNREVIEWED));
        // Once it has a decision, that decision is used.
        let allow = [("203.0.113.0/24", Allow("reviewed"))];
        assert_eq!(decide(&entries, &allow, ip("203.0.113.5")), None);
        let block = [("203.0.113.0/24", Block("reviewed"))];
        assert_eq!(
            decide(&entries, &block, ip("203.0.113.5")),
            Some("reviewed")
        );
    }

    #[test]
    fn a_damaged_registry_is_reported_not_trusted() {
        assert!(load("not json").is_err());
        assert!(load(r#"{"entries":[{"prefix":"300.0.0.0/8"}]}"#).is_err());
        assert!(load(r#"{"entries":[{"name":"no prefix"}]}"#).is_err());
    }
}
