# ADR 0002: Assessments group environments and scan runs

- **Status:** Accepted
- **Date:** 2026-12-08

## Context

Users want to keep working checks for a system while it is being developed, then run a fuller assessment after it is deployed to staging. They also want one place to review scan history, reports, and findings, and to choose findings to send to GitHub or GitLab.

Targets may be a local service such as `localhost:3000`, a specific host or port, or an authorized network range. Scan timing should be chosen by the user.

## Decision

An assessment is a named workspace for one system or project. It can contain separate environments such as Development and Staging. Each environment has its own approved targets and scan trigger.

Users can choose to start scans manually, after a local code change, after a commit, after a push, or on a daily schedule. A scan creates a run record under the assessment so its environment, time, results, and report can be reviewed later.

Development can use repeated, focused checks. When the system is ready, the user can run a fuller scan against Staging in the same assessment. Findings are reviewed by the user; only selected findings are sent to GitHub or GitLab, using a chosen issue template.

Exploit tests continue to follow [ADR 0001](0001-risk-review-before-exploit-tests.md): review the risk and get approval before execution. The selected environment and scope are recorded with the results.

## Consequences

- Assessment data needs to separate the project, its environments, targets, scan settings, and individual runs.
- `localhost` means the machine where the scan runs. In CI, it means the CI runner.
- Scheduled and change-triggered scans need a process with access to the selected target and trigger source.
- Reports and issue-tracker integration can be added after assessment setup and run history are established.
- Exact scan profiles, schedule times, trigger integrations, and issue templates remain implementation decisions.
