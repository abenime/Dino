# Third-party software inventory

Direct runtime and build dependencies are pinned in `package.json`, `package-lock.json`, `src-tauri/Cargo.toml`, and `src-tauri/Cargo.lock`.

| Package | Version | Purpose | License |
| --- | ---: | --- | --- |
| Svelte | 5.57.3 | Trusted shell UI | MIT |
| Vite | 8.3.8 | Frontend build | MIT |
| Svelte Vite plugin | 7.3.1 | Svelte compilation | MIT |
| esbuild | 0.28.2 | Vite compatibility transpilation | MIT |
| TypeScript | 5.8.2 | Static typing | Apache-2.0 |
| Vitest | 5.1.0 | Unit tests | MIT |
| fast-check | 4.10.2 | Property-style tests | MIT |
| Tauri JS API / CLI | 2.12.4 | Desktop bridge and tooling | Apache-2.0 / MIT |
| Tauri Rust | 2.12.5 | Desktop runtime | Apache-2.0 / MIT |
| Tauri build | 2.7.4 | Native package generation | Apache-2.0 / MIT |
| serde / serde_json | 1.0.229 / 1.0.154 | Typed state serialization | Apache-2.0 / MIT |
| url | 2.5.8 | Native URL and origin parsing | Apache-2.0 / MIT |
| parking_lot | 0.12.5 | Bounded in-process state locks | Apache-2.0 / MIT |
| uuid | 1.29.2 | Opaque request identifiers | Apache-2.0 / MIT |
| webview2-com | 0.39.1 | Windows WebView2 callbacks | Apache-2.0 / MIT |
| windows | 0.62.2 | Windows COM types | Apache-2.0 / MIT |
| Pixelify Sans | Variable | Interface font (`public/fonts`, licence alongside) | OFL-1.1 |

`npm audit --audit-level=moderate` passes. npm currently reports one low-severity advisory through the Svelte build plugin's `deepmerge` dependency, with no upstream fix available. It is development-only and must be reviewed again before release.

This table is a development inventory, not a substitute for a final SBOM and locked-graph license report. Verify package metadata and all required notices before public distribution.
