//! A block of IP addresses such as `10.0.0.0/8`, and whether an address is inside it.

use std::net::IpAddr;

/// A block of addresses such as `10.0.0.0/8`.
#[derive(Debug, Clone, Copy)]
pub(super) struct Cidr {
    pub(super) network: IpAddr,
    pub(super) length: u8,
}

impl Cidr {
    pub(super) fn parse(text: &str) -> Result<Self, String> {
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

    pub(super) fn contains(&self, address: IpAddr) -> bool {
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

/// An IPv4 address written as IPv6 (`::ffff:a.b.c.d`) is the IPv4 address it wraps,
/// so every check treats the two forms the same.
pub(super) fn unwrap_mapped(address: IpAddr) -> IpAddr {
    match address {
        IpAddr::V6(v6) => v6.to_ipv4_mapped().map_or(IpAddr::V6(v6), IpAddr::V4),
        other => other,
    }
}
