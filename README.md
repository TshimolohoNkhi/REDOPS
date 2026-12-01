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

The current interface is a frontend prototype for the assessment-management phase. It uses demo records held in page state; it does not persist assessments or execute network tests. The React frontend lives in `redOps/frontend/`; Rust backend modules live in `redOps/src/`. Assessment drafts currently live in memory for the app session. Keep assessment actions explicit and scoped to environments the operator is authorized to test.

Backend boundaries are split across `app`, `core`, `safety`, `discovery`, `analysis`, `execution`, `engines`, `defense`, `evidence`, and `reporting`. Only assessment draft creation/listing and its initial authorization/scope gate are wired today; the remaining modules are interfaces for later backend work.
