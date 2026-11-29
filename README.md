# redOps

redOps is a desktop application for planning and running authorized network security assessments. The desktop shell and assessment engine use Rust; the interface uses Vite and JavaScript.

## Run locally

Prerequisites: Rust, Node.js with npm, and the platform dependencies listed in the [Tauri prerequisites](https://v2.tauri.app/start/prerequisites/) guide. On macOS, install Xcode or the Xcode Command Line Tools.

```sh
cd redOps
npm install
npm run tauri dev
```

Build a distributable app with `npm run tauri build`.

The current screen is a starter shell. Rust commands exposed to the interface belong in `src/main.rs`; frontend code lives in `src/` and `index.html`. Keep assessment actions explicit and scoped to environments the operator is authorized to test.
