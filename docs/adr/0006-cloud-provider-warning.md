# ADR 0006: Warn, but do not block, when a host is on a cloud or CDN network

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

[ADR 0005](0005-never-scanned-addresses.md) refuses addresses that are never legitimate targets. A public host on AWS, Google Cloud or Cloudflare is different: it may be the user's own server, and testing it is allowed. But three things can go wrong that the user may not have thought about.

- The address can be shared or reassigned, so the host the user *thinks* they own may not be the one answering.
- Cloud providers set their own rules for security testing, and some require notice or forbid certain checks.
- A host behind a CDN resolves to the CDN's servers. Scanning it tests the provider's network, not the user's.

The existing checks (authorization ticked, target unchanged, address not reserved) say nothing about any of this.

## Decision

1. **Warn, never block.** When a host scan resolves to an address inside a known provider's published ranges, the command answers `needsHostingConfirmation` and starts nothing. The screen names the provider and the addresses, and says nothing has been scanned. If the user answers "It is mine, start scan", the screen sends the same request again with `hostingConfirmed: true`. A missing flag means not confirmed, so an old or doctored request is asked about, not waved through.
2. **Rust is the authority.** The lookup and the decision are in `begin_scan`. The screen only displays the question. Every other check (authorization, unchanged target, forbidden addresses, limits) still runs, and a confirmation does not excuse any of them.
3. **Only host scans can ask.** A single-port check is limited to this machine and a network range to private addresses, so neither can reach a provider's network.
4. **The provider is recorded.** `ApprovedScope.hostingProviders` stores which providers the scanned addresses belonged to, so a saved run shows what the user was told. Runs saved earlier have none.
5. **The data is the providers' own lists**, merged into larger blocks (about 5,700 blocks instead of 20,000 entries) and saved in `redOps/data/cloud-provider-ranges.json`: AWS, Google Cloud, Oracle Cloud, DigitalOcean (cloud) and Cloudflare, Fastly (CDN). `npm run update:cloud-ranges` rebuilds it. Nothing is downloaded while scanning.
6. **Bad feeds are refused.** The script stops if a feed has a different shape, comes back nearly empty, lists a private or special-purpose network, lists an implausibly large block, or shrinks by more than half (override: `--accept-shrink`). A test also checks that no saved range overlaps anything IANA reserves, so a bad feed cannot make the user's own machines look like a cloud.

## Weekly check

`.github/workflows/cloud-ranges.yml` runs `npm run check:cloud-ranges` every Monday and on demand. Unlike the IANA check it cannot demand an exact match, because these lists change every few days. It checks that every feed still parses and that the saved copy is under 45 days old. A failure means "a feed changed shape" or "refresh the data". GitHub pauses scheduled workflows in a public repository after 60 days without activity.

## Refreshing the data

1. `npm run update:cloud-ranges` (from `redOps/`).
2. `cargo test` and `npm test`.
3. Commit the data file.

## Consequences

- A stale copy can miss a new range. That only means a missed warning, never a wrongly blocked scan.
- **Azure is not covered.** Microsoft publishes its ranges at a download address that changes every week, and the page refuses scripted requests. The official route needs an Azure login. Hosts on Azure are not warned about.
- Smaller providers and many hosting companies publish no list and are not covered. The warning is a prompt to think, not a complete detector.
- The lookup happens twice: once to ask the question, and again inside the scan, which records the addresses it really used. DNS could answer differently the second time. The scan's own forbidden-address check still applies to what it actually connects to.
- The saved file is about 140 KB and is built into the app.
