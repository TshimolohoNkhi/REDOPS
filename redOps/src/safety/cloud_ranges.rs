//! Cloud and CDN networks, so redOps can ask "is this host really yours?" before scanning.
//!
//! This is a **warning**, not a block. A host on AWS may well be yours, and testing it is
//! allowed. But a shared address may belong to someone else, cloud providers set their
//! own rules for security testing, and a host behind a CDN resolves to the CDN's servers,
//! so scanning it tests the CDN, not you. So redOps asks the user to confirm first.
//!
//! The ranges are the lists the providers publish about their own networks, saved in
//! `data/cloud-provider-ranges.json` by `npm run update:cloud-ranges`. Nothing is
//! downloaded while scanning. The lists change every few days, so the saved copy is a
//! recent snapshot; a stale one can miss a new range, which only means a missed warning.

use std::{net::IpAddr, sync::OnceLock};

use serde::{Deserialize, Serialize};

use super::cidr::{Cidr, unwrap_mapped};

const RANGES_JSON: &str = include_str!("../../data/cloud-provider-ranges.json");

/// What kind of network a provider runs, which changes what the warning says.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum HostingKind {
    /// Rented servers. The host may be yours, but the address is shared infrastructure.
    Cloud,
    /// A content delivery network. The address is the CDN's server in front of the site.
    Cdn,
}

/// One provider's networks, as the screen shows them.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HostingNotice {
    pub provider: String,
    pub kind: HostingKind,
    /// The addresses of the host that are on this provider's network.
    pub addresses: Vec<String>,
}

#[derive(Deserialize)]
struct RangesFile {
    providers: Vec<RawProvider>,
}

#[derive(Deserialize)]
struct RawProvider {
    name: String,
    kind: HostingKind,
    ranges: Vec<String>,
}

pub(super) struct Provider {
    pub(super) name: String,
    pub(super) kind: HostingKind,
    pub(super) ranges: Vec<Cidr>,
}

pub(super) fn load(json: &str) -> Result<Vec<Provider>, String> {
    let file: RangesFile = serde_json::from_str(json)
        .map_err(|error| format!("cloud ranges are not valid: {error}"))?;
    file.providers
        .into_iter()
        .map(|raw| {
            let ranges = raw
                .ranges
                .iter()
                .map(|range| Cidr::parse(range))
                .collect::<Result<Vec<_>, _>>()?;
            Ok(Provider {
                name: raw.name,
                kind: raw.kind,
                ranges,
            })
        })
        .collect()
}

fn providers() -> &'static [Provider] {
    static PROVIDERS: OnceLock<Vec<Provider>> = OnceLock::new();
    PROVIDERS.get_or_init(|| {
        // The file is built into the app and checked by tests, so this cannot fail in a release.
        load(RANGES_JSON).expect("data/cloud-provider-ranges.json is checked by the tests")
    })
}

fn provider_in(providers: &[Provider], address: IpAddr) -> Option<&Provider> {
    providers
        .iter()
        .find(|provider| provider.ranges.iter().any(|range| range.contains(address)))
}

/// Groups a host's addresses by the cloud or CDN provider they belong to.
/// Empty when none of them is on a known provider's network.
pub fn hosting_notices(addresses: &[IpAddr]) -> Vec<HostingNotice> {
    notices_for(providers(), addresses)
}

fn notices_for(providers: &[Provider], addresses: &[IpAddr]) -> Vec<HostingNotice> {
    let mut notices: Vec<HostingNotice> = Vec::new();
    for &address in addresses {
        let address = unwrap_mapped(address);
        let Some(provider) = provider_in(providers, address) else {
            continue;
        };
        match notices
            .iter_mut()
            .find(|notice| notice.provider == provider.name)
        {
            Some(notice) => notice.addresses.push(address.to_string()),
            None => notices.push(HostingNotice {
                provider: provider.name.clone(),
                kind: provider.kind,
                addresses: vec![address.to_string()],
            }),
        }
    }
    notices
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ip(text: &str) -> IpAddr {
        text.parse().unwrap()
    }

    fn real() -> Vec<Provider> {
        load(RANGES_JSON).expect("the saved cloud ranges should parse")
    }

    // ---------- the saved data ----------

    #[test]
    fn the_saved_ranges_load_and_cover_the_expected_providers() {
        let providers = real();
        let names: Vec<&str> = providers.iter().map(|p| p.name.as_str()).collect();
        for expected in [
            "Amazon Web Services",
            "Google Cloud",
            "Oracle Cloud",
            "DigitalOcean",
            "Cloudflare",
            "Fastly",
        ] {
            assert!(
                names.contains(&expected),
                "{expected} is missing from {names:?}"
            );
        }
        for provider in &providers {
            assert!(
                provider.ranges.len() >= 10,
                "{} has only {} ranges",
                provider.name,
                provider.ranges.len()
            );
        }
    }

    #[test]
    fn the_saved_ranges_say_where_they_came_from_and_when() {
        let file: serde_json::Value = serde_json::from_str(RANGES_JSON).unwrap();
        let date = file["retrievedOn"].as_str().unwrap();
        assert!(
            date.len() == 10 && date.as_bytes()[4] == b'-',
            "odd date {date}"
        );
        for provider in file["providers"].as_array().unwrap() {
            let sources = provider["sources"].as_array().unwrap();
            assert!(!sources.is_empty(), "{} has no source", provider["name"]);
            for source in sources {
                assert!(source["url"].as_str().unwrap().starts_with("https://"));
                assert_eq!(source["sha256"].as_str().unwrap().len(), 64);
            }
        }
    }

    #[test]
    fn no_cloud_range_overlaps_a_private_or_special_purpose_network() {
        // If a bad feed made 10.x or localhost look like a cloud, redOps would nag about
        // the user's own machines. Check against every range IANA reserves.
        let special: Vec<Cidr> = super::super::special_addresses::all_registry_blocks();
        assert!(
            special.len() > 40,
            "expected the IANA ranges, got {}",
            special.len()
        );
        for provider in real() {
            for range in &provider.ranges {
                for reserved in &special {
                    assert!(
                        !range.contains(reserved.network) && !reserved.contains(range.network),
                        "{} lists {:?}, which overlaps the reserved {:?}",
                        provider.name,
                        range,
                        reserved
                    );
                }
            }
        }
    }

    #[test]
    fn your_own_machine_and_private_networks_never_look_like_a_cloud() {
        for text in [
            "127.0.0.1",
            "10.0.0.1",
            "172.16.5.5",
            "192.168.1.1",
            "100.64.0.1",
            "::1",
            "fd12::1",
            "fe80::1",
        ] {
            assert!(hosting_notices(&[ip(text)]).is_empty(), "{text}");
        }
    }

    // ---------- finding a provider ----------

    #[test]
    fn every_providers_own_ranges_are_found_as_that_provider() {
        let providers = real();
        for provider in &providers {
            for range in provider.ranges.iter().take(25) {
                let found = provider_in(&providers, range.network).map(|p| p.name.as_str());
                assert_eq!(found, Some(provider.name.as_str()), "{:?}", range);
            }
        }
    }

    #[test]
    fn cloudflare_is_recognised_as_a_cdn_not_a_cloud() {
        let notices = hosting_notices(&[ip("104.16.0.1"), ip("2606:4700::1")]);
        assert_eq!(notices.len(), 1, "both addresses belong to one provider");
        assert_eq!(notices[0].provider, "Cloudflare");
        assert_eq!(notices[0].kind, HostingKind::Cdn);
        assert_eq!(notices[0].addresses, ["104.16.0.1", "2606:4700::1"]);
    }

    #[test]
    fn an_ipv4_address_written_as_ipv6_is_still_recognised() {
        let notices = hosting_notices(&[ip("::ffff:104.16.0.1")]);
        assert_eq!(notices[0].provider, "Cloudflare");
        assert_eq!(
            notices[0].addresses,
            ["104.16.0.1"],
            "shown as the IPv4 address it is"
        );
    }

    #[test]
    fn a_host_on_two_providers_gets_one_notice_each_and_other_addresses_are_ignored() {
        let providers = load(
            r#"{"providers":[
                {"name":"A Cloud","kind":"cloud","ranges":["203.0.113.0/24"]},
                {"name":"A CDN","kind":"cdn","ranges":["198.51.100.0/24"]}]}"#,
        )
        .unwrap();
        let notices = notices_for(
            &providers,
            &[
                ip("203.0.113.1"),
                ip("198.51.100.9"),
                ip("203.0.113.2"),
                ip("8.8.8.8"),
            ],
        );
        assert_eq!(notices.len(), 2);
        assert_eq!(notices[0].provider, "A Cloud");
        assert_eq!(notices[0].addresses, ["203.0.113.1", "203.0.113.2"]);
        assert_eq!(notices[1].provider, "A CDN");
        assert_eq!(notices[1].kind, HostingKind::Cdn);
    }

    #[test]
    fn an_address_on_no_provider_gives_no_notice() {
        let providers =
            load(r#"{"providers":[{"name":"X","kind":"cloud","ranges":["203.0.113.0/24"]}]}"#)
                .unwrap();
        assert!(notices_for(&providers, &[ip("203.0.114.1"), ip("2001:db8::1")]).is_empty());
        assert!(notices_for(&providers, &[]).is_empty());
    }

    #[test]
    fn damaged_data_is_reported_not_trusted() {
        assert!(load("not json").is_err());
        assert!(
            load(r#"{"providers":[{"name":"X","kind":"cloud","ranges":["300.0.0.0/8"]}]}"#)
                .is_err()
        );
        assert!(load(r#"{"providers":[{"name":"X","kind":"unknown","ranges":[]}]}"#).is_err());
    }
}
