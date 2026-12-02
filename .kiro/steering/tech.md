---
inclusion: always
---
# Technology steering

## Platform stacks

- **Windows reference:** Svelte 5 and TypeScript in the trusted local UI, Tauri 2 with a Rust native layer, separate unprivileged WebView2-backed child webviews for remote pages, bounded atomic JSON state, and cancellable commands/events.
- **Android companion:** Kotlin, Jetpack Compose with Material 3, Android System WebView wrapped at one boundary, Coroutines/Flow/ViewModel, Room, DataStore, and platform download/file APIs.
- **Linux desktop:** the same Svelte shell from `apps/desktop` hosted in Electron with a sandboxed view per remote page and a `.deb` package. Electron is used because WebKitGTK cannot make video calls. Page views get no Node.js, preload bridge, or shell link, and Chromium security updates arrive only through new Electron builds.
- **Shared foundation:** versioned JSON, passive SVG, Markdown, and dependency-free Node.js validation. Shared artifacts contain no executable runtime code.

Pin exact platform versions in app-local lockfiles, Cargo files/toolchains, Gradle files, or manifests. Prefer stable supported releases. The desktop currently pins Tauri's child-webview API behind its `unstable` feature because ordinary iframes cannot host many sites; retain the app-local rationale, exact pins, Windows integration gate, and safe preview fallback until a stable reviewed replacement exists. Do not widen remote-page capabilities to avoid that limitation.

## Architectural constraints

On desktop, only the local `main` shell receives Tauri capability. Remote `page-<tab-id>` webviews receive no Tauri capability, arbitrary command forwarding, remote URL ACL, or initialization bridge. Rust owns child-webview lifecycle and validates privileged commands. On Android, Compose owns chrome and one WebView host owns engine lifecycle and callbacks.

Wrap each platform engine behind a narrow adapter; domain and policy code cannot depend on raw engine callback types. One tab coordinator owns engine lifetimes and selection. Every engine instance has an explicit owner, cancellation path, crash path, and disposal path.

Do not build or fork a browser engine. Do not expose a general native object or JavaScript bridge to untrusted pages. Bundled local pages use the platform's controlled local-content mechanism rather than unrestricted file URLs.

## Shared contracts

`shared/` defines target cross-platform theme IDs, tracker host rules, omnibox outcomes, and awakening transitions. Existing app-local equivalents are migration inputs, not competing contracts. Consumers must reject unsupported `schemaVersion` values and validate path, color, collection, domain, and string bounds. App builds copy shared artifacts without rewriting source assets and run every applicable golden vector.

A required field, changed meaning, changed matching rule, or changed state transition increments the relevant schema version. Update Windows and Android contract tests in the same change.

## Coding rules

- Keep I/O, persistence, and engine initialization off UI/rendering paths.
- Pass cancellation or generation tokens through navigation, bounds, thumbnail, storage, and update operations.
- Model expected failures as typed outcomes; reserve exceptions/panics for exceptional boundaries and recover at process edges.
- Bound input lengths and collection sizes before persistence or rendering.
- Use safe structured command arguments, atomic persistence, parameterized Room APIs, and platform-protected secret storage.
- Log event categories and timings, not full browsing URLs. Never log private-tab URLs.
- Keep release web debugging off and diagnostics opt-in.
- Prefer platform APIs over dependencies for small utilities.

## Validation

Root `npm run check` validates shared assets, JSON behavior, Kiro artifacts, and validator tests. It intentionally does not install or validate app-local dependencies. Desktop validation includes locked npm restore, Svelte/TypeScript checks, Vitest, Vite build, Rust formatting/tests/lints, Windows child-WebView2 integration, packaging, accessibility, and release benchmarks. Android validation includes its pinned Gradle restore, unit/lint, instrumentation, accessibility, package, private-process, lifecycle, and release benchmark checks.

A change is complete only when relevant release-like checks pass. Frontend preview or local JVM success alone cannot establish native security, WebView integration, packaging, or performance behavior.
