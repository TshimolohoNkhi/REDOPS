# redOps

redOps is a local-first desktop workspace for planning authorized network security assessments. The desktop shell uses Tauri and Rust; the interface uses React, TypeScript, Vite, and Tailwind CSS. The assessment execution backend is still being defined.

## Run locally

Prerequisites: Rust, Node.js with npm, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide. On macOS, install Xcode or the Xcode Command Line Tools.

```sh
cd redOps
npm install
npm run tauri dev
```

Build a distributable app with `npm run tauri build`.

The current interface is a frontend prototype for the assessment-management phase. It uses demo records held in page state and is not connected to the Rust commands yet. The React frontend lives in `redOps/frontend/`; Rust backend modules live in `redOps/src/`.

The assessment data model can represent Development and Staging environments, local services, hosts, network ranges, scan triggers, and focused/full scan profiles. The current Rust commands create and list in-memory drafts and check that authorization, targets, and basic target formats are present. They do not run scans, schedule them, save reports, or connect to GitHub/GitLab.

Backend boundaries are split across `app`, `core`, `safety`, `discovery`, `analysis`, `execution`, `engines`, `defense`, `evidence`, and `reporting`. Keep assessment actions scoped to environments the operator is authorized to test.
