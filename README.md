# redOps

redOps is a local-first desktop workspace for planning authorized network security assessments. The desktop shell uses Tauri and Rust; the interface uses React, TypeScript, Vite, and Tailwind CSS. The assessment execution backend is still being defined.

## Run locally

Prerequisites: Rust, Node.js with npm, PostgreSQL, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide. On macOS, install Xcode or the Xcode Command Line Tools.

```sh
cd redOps
cp .env.example .env
# Edit .env and set DATABASE_URL to your PostgreSQL database.
npm install
npm run tauri dev
```

The PostgreSQL database must already exist. The app creates and updates its tables with migrations when it connects (see below).

Build a distributable app with `npm run tauri build`.

## Run the tests

```sh
cd redOps
npm install
npm test                 # screen and helper tests (no database needed)
npm run typecheck        # TypeScript check
cargo test               # Rust tests; database tests are skipped without the next line
TEST_DATABASE_URL=postgres://you@127.0.0.1:5432/postgres cargo test
```

`TEST_DATABASE_URL` must be a login that can create databases on a PostgreSQL server you are happy to run tests on, such as one on your own computer. Each database test creates its own empty database named `redops_test_<random>` and deletes it afterwards. The tests never read `DATABASE_URL`, so your real assessment data is not touched. Do not point `TEST_DATABASE_URL` at a server that holds real data.

The same checks run on GitHub for every pull request (`.github/workflows/ci.yml`): formatting (`cargo fmt --check`), Clippy, Rust tests against a fresh PostgreSQL, TypeScript, frontend tests, a secret scan, and dependency audits (`npm audit`, `cargo audit`). To repeat them locally, run the commands above plus `cargo fmt --check` and `cargo clippy --all-targets -- -D warnings`.

## Database updates (migrations)

redOps changes its database with numbered SQL files in `redOps/migrations/`. When the app starts it runs every file the database has not run yet, in order, and records each one in a table called `_sqlx_migrations`. If an update fails, redOps stops with an error instead of starting; the failed update is rolled back, so it leaves nothing half-done.

Rules for contributors:
- To change the database, add a new file such as `0002_describe_the_change.sql`. Never edit a file that has already shipped; redOps detects the change and refuses to start.
- Test both a new database and an upgrade (see the migration tests in `src/storage/mod.rs`).

### How the data is stored

```
assessments ─┬─ assessment_environments ── assessment_targets
             ├─ scan_runs
             ├─ discovery_runs ── discovery_port_results
             └─ network_discovery_runs ── network_hosts ── network_host_ports
```

Every arrow is a database-enforced link: a result cannot point at a missing assessment or run, and deleting an assessment deletes everything beneath it. A scan and all of its hosts and ports are saved in one transaction, so a failed save never leaves a half-saved run. Migration `0002` moved the earlier one-JSON-blob-per-record tables into this layout and checks that every row count matches, or it changes nothing. The old tables remain as `legacy_*` so the original data stays recoverable; a later migration can drop them.

Before upgrading a database that holds real assessments, take a backup:

```sh
pg_dump --format=custom --file=redops-backup.dump "$DATABASE_URL"
```

To recover, create an empty database and restore into it, then point `DATABASE_URL` at it:

```sh
createdb redops_restored
pg_restore --dbname=redops_restored redops-backup.dump
```


The React frontend lives in `redOps/frontend/`; Rust backend modules live in `redOps/src/`. In the Tauri desktop app, the assessment form calls Rust to create and list drafts. Assessments and scan results are saved in PostgreSQL. When opened in a regular browser, the interface uses demo records instead.

The assessment data model represents Development and Staging environments, local services, hosts, network ranges, scan triggers, and focused/full scan profiles. The Rust commands check for authorization confirmation, targets, and basic target formats. A manual endpoint check tests one saved host and port. Host discovery checks these 13 TCP ports on one saved host: 21, 22, 23, 25, 53, 80, 110, 143, 443, 445, 3306, 5432, and 8080. It checks four ports at a time, waits up to 1.2 seconds for each, and saves every result in PostgreSQL. Network discovery supports private IPv4 ranges from /24 to /30 (up to 254 device addresses). It first checks TCP ports 22, 23, 80, and 443 across the range, then checks the remaining common ports only on addresses that respond. It makes at most 32 attempts at once, waits up to 500 ms per attempt, and saves results in PostgreSQL. Devices that block the initial ports may not be found. On open ports, redOps tries short read-only checks for HTTP, SSH, FTP, Telnet, mail, DNS, MySQL, and PostgreSQL responses. Where a server provides a version banner, the response is saved with the scan evidence. Open FTP, Telnet, and HTTP services are flagged for review because they may carry data without encryption; redOps does not send credentials. Other labels, including HTTPS and SMB, are guesses based on the common port number. This does not scan for vulnerabilities or identify every software version. The Analytics page summarizes the latest saved scan for each assessment, environment, and range, including responding devices, open-port counts, and possible plaintext services. Firewall settings, Wi-Fi encryption, MAC vendor lookups, OS fingerprinting, and DNS activity monitoring need information beyond a basic port scan and are not active yet. Automatic schedules, full vulnerability scans, reports, and GitHub/GitLab connections are not active yet. The trigger and scan-profile choices are saved settings only at this stage.

Backend boundaries are split across `app`, `core`, `safety`, `discovery`, `analysis`, `execution`, `engines`, `defense`, `evidence`, and `reporting`. Keep assessment actions scoped to environments the operator is authorized to test.
