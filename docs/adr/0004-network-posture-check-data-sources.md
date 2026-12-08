# ADR 0004: Match security checks to the data they need

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

The requested checks include plaintext services, firewall setup, Wi-Fi encryption, operating-system and device identification, software versions, and DNS visibility. A TCP port scan can answer some of these questions, but it cannot reliably answer all of them. Reporting guesses as facts could mislead the operator.

## Decision

redOps will show what each check observed and how certain it is. Network results will not claim that a firewall is missing, a Wi-Fi password is weak, or a device is offline based only on port responses.

Checks will use the data source that can answer the question:

- **Plaintext services:** Flag reachable FTP, Telnet, and HTTP for review. Do not send usernames, passwords, or other test data.
- **Service versions:** Save version details when a service provides them. Match exact versions against a vulnerability data source before reporting a known vulnerability.
- **Firewall status:** Read settings from the assessed computer or router when the operator can grant access. Network reachability alone is evidence about exposure from that scan location, not proof that a firewall is absent.
- **Wi-Fi encryption:** Read the connected access point's security mode from the operating system or router. Do not infer it from an IP scan.
- **Device manufacturer and type:** Use a local MAC address and a manufacturer lookup where available. Label device-type guesses from ports as guesses.
- **Operating-system fingerprinting:** Defer active packet fingerprinting until its permissions, platform support, and accuracy limits are designed.
- **DNS activity:** Defer traffic monitoring to a separate, opt-in feature that clearly identifies which local interface is observed and what data is retained.

These checks produce findings for operator review. Exploit tests remain behind the risk review and explicit approval in ADR 0001.

## Consequences

- Results can distinguish confirmed replies from likely labels and missing information.
- Some checks will need operating-system, router, or packet-capture access that a normal desktop port scan does not have.
- The first implementation can safely flag reachable plaintext services while the other platform-specific data sources are designed.
- Version matching needs a maintained vulnerability data source and must not launch exploits automatically.
