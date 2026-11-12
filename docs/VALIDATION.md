# Validation and release evidence

## Current evidence boundary

The root validation is dependency-free and checks repository source. It currently proves that:

- the checked-in theme and tracker documents satisfy every field, type, enum, version, pattern, and collection bound declared by their schemas;
- all three golden-vector documents satisfy their schemas;
- tracker and omnibox reference functions match every applicable vector;
- the awakening reference reducer matches every awakening vector;
- passive SVG and shared semantic checks pass;
- Kiro document structure, protected intent, hooks, and task evidence markers are valid; and
- release schemas accept the valid synthetic fixtures and reject the invalid fixtures.

These checks do not prove either platform package. They do not exercise WebView2 or Android System WebView, install a package, test a physical device, inspect a signature, establish private-session cleanup, run accessibility assistive technology, or produce release performance measurements.

## Root commands

From the repository root:

```bash
npm ci --ignore-scripts
npm run check
npm run test:release
```

`npm run check` runs shared-contract and SVG validation, Kiro validation, release-fixture validation, and all dependency-free Node tests. `npm run test:release` selects the release-tool test file when a focused rerun is useful.

## Task completion evidence

A checked implementation task must have one direct child marker in this form:

```markdown
- [x] 1. Example completed task
  - _Evidence: `npm run check` passed in immutable CI run 123; retained report SHA-256 is `...`._
  - _Requirements: R1.1_
```

A checked subtask needs its own marker indented directly below that subtask. Evidence for a child does not complete its parent. The marker should name the exact command or manual gate, result, candidate identity, and an immutable report or CI run when one exists. Do not put credentials, private URLs, personal paths, or browsing data in a marker.

`tools/validate-specs.mjs` validates marker placement and rejects checked tasks without one. It treats evidence text as data and never executes a command from a task file. A marker documents an assertion; it does not replace the underlying test report or review.

## Non-signing release tools

The source-owned release schemas are under `tools/release/schemas/`. Synthetic records under `tools/release/fixtures/` cover valid manifests, passed/failed/waived gates, multi-platform evidence, active/revoked claims, and malformed records.

Validate them with:

```bash
npm run check:release-fixtures
```

Create a bounded source inventory and SHA-256 manifest with:

```bash
npm run release:inventory -- --scope foundation
npm run release:inventory -- --scope windows
npm run release:inventory -- --scope android
npm run release:inventory -- --scope all
```

The generator reads candidate inputs, excludes dependency/cache/build trees and the desktop's two ignored shared-generation destinations, records Git identity and required lock presence, and writes only below ignored `artifacts/` or `reports/`. Source-owned inputs such as Android Room schemas remain inventoried. It refuses to overwrite an existing report. A dirty tree, missing revision, or missing required lock is recorded as a limitation rather than presented as release provenance.

Inspect or run the verification plan with:

```bash
npm run verify:release -- --scope all --plan
npm run verify:release -- --scope foundation
npm run verify:release -- --scope windows
npm run verify:release -- --scope android
```

Every app scope runs the root locked restore and root checks first. The Windows scope runs the desktop locked npm restore and `npm run validate`; that app command validates shared input, refreshes only ignored generated copies, runs Svelte/TypeScript checks and all shared-vector Vitest suites, and builds the frontend. Rust formatting follows, with Windows-only locked Rust tests/lints only when the host and `Cargo.lock` permit them. The Android scope requires Node for shared generation and runs `testDebugUnitTest`, `lintRelease`, and an unsigned `assembleRelease`; generated shared resources stay below `app/build/`.

After command gates, the verifier re-inventories candidate source and fails a dedicated `candidate-source-stability` gate if a non-excluded file was added, removed, or changed. This detects changes to source-owned outputs such as Android Room schemas while ignoring declared dependency/build/generated destinations. The process passes an allowlisted environment to children and contains no signing, upload, deployment, or publication command.

Reports go to `artifacts/release-verification/` by default. Exit code 0 means every planned gate passed with no recorded limitation, 1 means a gate failed, and 2 means the evidence is incomplete. Incomplete evidence must not be promoted as a release pass.

## Known release gaps

At the time this document was updated:

- both app build pipelines consume generated copies of the root contracts and both app-local unit suites execute all shared golden vectors;
- the desktop owns a committed `Cargo.lock`; its Windows target passes compile and strict Clippy checks, its test executables link through `cargo-xwin`, and an unsigned NSIS candidate can be bundled;
- the Android app owns a Gradle dependency lock and passes unit, lint, debug-APK, and optimized unsigned-release APK builds;
- the repository still needs an immutable clean baseline commit before a candidate manifest can report clean provenance;
- Windows launch-time child-WebView2 behavior, clean installation, fixture-driven TLS/mixed-content/popups/permissions/downloads, accessibility, private-profile cleanup, and release benchmarks still require a real Windows environment; and
- Android instrumentation, System WebView/device behavior, private-process cleanup, lifecycle recovery, clean installation, accessibility, and release benchmarks remain unrun. Per user direction, this increment did not start an Android emulator.

GitHub Actions is configured for root checks, complete locked desktop frontend/Rust/NSIS checks on Windows, and Android unit/lint/unsigned-build checks without an emulator. Each app workflow rejects unexpected non-ignored source changes. A workflow configuration, cross-compiled package, or local ignored report is not a retained device-runtime result.
