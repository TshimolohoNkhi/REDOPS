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

The PostgreSQL database must already exist. The app creates its assessment, port-check, and host-discovery history tables when it connects.

Build a distributable app with `npm run tauri build`.

The React frontend lives in `redOps/frontend/`; Rust backend modules live in `redOps/src/`. In the Tauri desktop app, the assessment form calls Rust to create and list drafts. Assessments and scan results are saved in PostgreSQL. When opened in a regular browser, the interface uses demo records instead.

The assessment data model represents Development and Staging environments, local services, hosts, network ranges, scan triggers, and focused/full scan profiles. The Rust commands check for authorization confirmation, targets, and basic target formats. A manual endpoint check tests one saved host and port. Host discovery checks these 12 TCP ports on one saved host: 21, 22, 25, 53, 80, 110, 143, 443, 445, 3306, 5432, and 8080. It checks four ports at a time, waits up to 1.2 seconds for each, and saves every result in PostgreSQL. It does not expand network ranges. Network-range scans, automatic schedules, full vulnerability scans, reports, and GitHub/GitLab connections are not active yet. The trigger and scan-profile choices are saved settings only at this stage.

Backend boundaries are split across `app`, `core`, `safety`, `discovery`, `analysis`, `execution`, `engines`, `defense`, `evidence`, and `reporting`. Keep assessment actions scoped to environments the operator is authorized to test.
