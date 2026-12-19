# ADR 0005: Decide which special addresses are never scanned from the IANA registries

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

Before any connection, redOps looks up a host name and refuses to scan certain addresses, such as the cloud metadata service at `169.254.169.254`. The first version of that list was written by hand in `safety/mod.rs` with no stated source. It covered only link-local, multicast, broadcast and unspecified addresses, and it missed other reserved ranges. It also had no way to notice when the standards changed.

## Decision

Keep the facts and the decisions in separate places.

1. **The facts come from IANA.** `redOps/data/iana-special-purpose.json` is a saved copy of IANA's IPv4 and IPv6 special-purpose address registries. `scripts/update-special-addresses.mjs` builds it from IANA's **XML**, the authoritative structured form, where footnotes, RFC references and dates are real elements instead of text to be picked apart (the CSV mixes footnote markers into its values). The file records each source URL, a SHA-256 hash of what was downloaded, and IANA's own "last updated" date for each registry. `npm run update:special-addresses` refreshes it; `npm run check:special-addresses` reports whether it is out of date. Nothing is downloaded while scanning, so a safety check never depends on the network, and a network failure or tampered response cannot loosen it. The XML reader stops, rather than guessing, if IANA changes the format, and the CSV and XML forms were checked against each other (same 51 ranges, same values).
2. **The decisions are ours.** `POLICY` in `redOps/src/safety/special_addresses.rs` says Allow or Block for every registry entry, with a reason. The rule of thumb: allow this machine and private networks (the purpose of the tool), block everything else the registry reserves.
3. **Unreviewed means refused.** An address in a registry range with no decision is not scanned. A test also fails, listing the ranges that need a decision, so a refresh that adds a range cannot ship without someone reviewing it.
4. **Cloud metadata addresses are listed separately** and win over the policy, because some sit inside ranges we allow (for example `100.100.100.200` in shared address space, `fd00:ec2::254` in unique-local space). They come from each provider's documentation.
5. **Multicast** is checked by the Rust standard library, because IANA keeps multicast in separate registries.
6. IPv4 addresses written as IPv6 (`::ffff:a.b.c.d`) are checked as IPv4. NAT64, 6to4 and Teredo ranges are blocked outright, because they can carry a blocked IPv4 address inside an IPv6 one.

## Weekly check

`.github/workflows/special-addresses.yml` runs `npm run check:special-addresses` every Monday and on demand (Actions tab, "Run workflow"). New ranges need an IETF RFC and arrive about once a year, so weekly is more than enough. If IANA has changed, the job fails and GitHub notifies; it changes nothing by itself. Note that GitHub pauses scheduled workflows in a public repository after 60 days without repository activity.

## Refreshing the data

1. `npm run update:special-addresses` (from `redOps/`).
2. `cargo test`. If it names ranges without a decision, add an `Allow` or `Block` with a reason for each in `POLICY`.
3. Commit the data file and the policy together.

## Consequences

- The blocked set is now traceable to RFCs, and the list of exceptions we chose is explicit and reviewable.
- Documentation addresses (`192.0.2.0/24`, `2001:db8::/32` and others) are now refused as scan targets. They are never real hosts, so a scan of one is almost certainly a typo.
- Shared address space (`100.64.0.0/10`) and benchmarking ranges were judgement calls: the first is allowed (VPNs such as Tailscale use it), the second is blocked. Change them in `POLICY` if your network differs.
- The saved data goes stale if nobody refreshes it. Staleness only means a newly reserved range is missing, never that a blocked range becomes scannable. The weekly check makes staleness visible.
- The refresh script depends on `saxes`, an XML reader already in the dependency tree (it is used by `jsdom`). It is a development dependency only; it is not part of the app.
- The cloud metadata list is maintained by hand and may miss a provider.
