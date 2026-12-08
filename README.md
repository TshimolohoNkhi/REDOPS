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

The React frontend lives in `redOps/frontend/`; Rust backend modules live in `redOps/src/`. In the Tauri desktop app, the assessment form calls Rust to create and list drafts. Drafts are held in memory for the app session. When opened in a regular browser, the interface uses demo records instead.

The assessment data model represents Development and Staging environments, local services, hosts, network ranges, scan triggers, and focused/full scan profiles. The Rust commands check for authorization confirmation, targets, and basic target formats. They do not run or schedule scans, save reports, or connect to GitHub/GitLab. The trigger and scan-profile choices are settings only at this stage.

Backend boundaries are split across `app`, `core`, `safety`, `discovery`, `analysis`, `execution`, `engines`, `defense`, `evidence`, and `reporting`. Keep assessment actions scoped to environments the operator is authorized to test.
