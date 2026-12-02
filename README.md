# Dino

Dino is a browser for Windows, Linux, and Android. A short original pixel runner unlocks the browser on first launch, then reveals direct, readable browser controls. Dino uses maintained platform web engines instead of shipping a custom engine: Microsoft WebView2 on Windows, Chromium through Electron on Linux, and Android System WebView on Android.

The browser layout and default dark palette are inspired by Google Chrome. Dino's sprites, icons, scenery, and runner game are original; no Google or Chrome artwork is included. The project is not affiliated with or endorsed by Google. The interface font is [Pixelify Sans](https://github.com/eifetx/Pixelify-Sans), used under the SIL Open Font License 1.1.

## Repository status

Three apps now live alongside this shared foundation:

- [`apps/desktop`](apps/desktop/README.md) is the Windows reference shell built with Svelte 5, TypeScript, Tauri 2, Rust, and separate WebView2-backed child webviews for remote pages.
- [`apps/linux`](apps/linux/README.md) is the Linux app. It shows the same interface as Windows and uses Electron, because Ubuntu's WebKitGTK cannot make video calls.
- [`apps/android`](apps/android/README.md) is the Kotlin/Jetpack Compose companion around Android System WebView.

All three apps run the same game first: a scary pixel T. rex chases a runaway through a haunted night of skulls, graves, coffins, and reapers. Score 100 to catch her, and the browser wakes up. After that, the game stays one tap away as free play.

Each app has tabs, private tabs, bookmarks, history, and a new-tab page. The Windows and Linux apps also have split view. On Android, private tabs show a notification with **Close all private tabs**, and are hidden in the recent-apps screen.

Dino was built for the Kiroween 2026 hackathon in the Costume Contest category. The [`.kiro`](.kiro) folder holds the specs, steering, and hooks used to build it.

## Product principles

- **Windows first:** prove the complete game-to-browser flow and browser fundamentals in the Tauri/WebView2 client before claiming cross-platform parity.
- **Trusted shell, maintained engine:** keep privileged desktop commands in the trusted local Tauri shell, remote pages in unprivileged child webviews, Android chrome in Compose, and web content in the platform engine.
- **Fast by measurement:** effects stop after the awakening transition; release builds have explicit startup, navigation, tab, memory, and frame-time budgets.
- **Safe defaults:** reject certificate errors, restrict dangerous schemes, mediate site permissions, and keep telemetry off unless a user explicitly opts in.
- **Honest privacy:** private browsing avoids durable app-managed history, but documentation does not claim anonymity or unverified engine-storage guarantees.
- **Shared target behavior:** JSON contracts, golden vectors, SVG artwork, and policy data define cross-platform behavior. Each platform keeps its own lifecycle and UI implementation.

## Architecture

```text
shared/ contracts and original assets
              |
       validated at source
          /         \
Windows reference   Android companion
Svelte/Tauri/Rust   Jetpack Compose/Kotlin
WebView2 children   Android System WebView
bounded JSON state  Room/DataStore
```

On Windows, the local Svelte webview is the only trusted Tauri UI and Rust owns native child-webview lifecycle and privileged commands. Remote pages receive no Tauri capability. On Android, a centralized WebView host owns lifecycle and Android boundary callbacks. The shared files are passive JSON and script-free SVG. Each app validates them, copies them into ignored app-owned build output, and decodes them without evaluating shared code.

See [Architecture](docs/ARCHITECTURE.md), [Security](docs/SECURITY.md), [Privacy](docs/PRIVACY.md), and [Performance methodology](docs/PERFORMANCE.md).

## Repository layout

```text
.kiro/
  steering/                 Always-on project decisions
  specs/                    Windows, Android, and release plans
  hooks/                    Scoped, non-mutating validation hooks
apps/
  desktop/                  Existing Windows Tauri/WebView2 reference client
  linux/                    Electron app and .deb package
  android/                  Existing Compose/System-WebView companion
shared/
  assets/dinos/             Eight original pixel dinosaur SVGs
  assets/themes/            Five original pixel scene SVGs
  themes/                   Versioned theme contract
  blocklists/               Conservative tracker-domain starter data
  test-vectors/             Cross-platform golden behavior
tools/                      Dependency-free Node.js validators and tests
docs/                       Product operations and engineering guidance
```

`dino.txt` is an optional project-intent record. When present, validation checks that it is unchanged.

## Download builds

Every push to `main` runs the **Build apps** workflow. It builds all three apps without running tests, then publishes them on the repository's **Releases** page as `Dino build <number>`: a Windows installer, a Linux `.deb`, and an Android APK. If any app fails to build, no release is published. You can also start it from the **Actions** tab.

The Windows installer is not signed, so Windows may show a SmartScreen warning. Until the [Android signing key](apps/android/README.md#signing) is added as GitHub secrets, each APK uses a different temporary key, so a new APK will not install over an older one.

## Validate the shared foundation

Prerequisites: Node.js 20 or newer and npm 10 or newer. The root package has no third-party dependencies and is intentionally not a workspace, so root commands never install or rewrite app-local dependency trees.

```bash
npm ci
npm run check
```

Individual checks:

```bash
npm run check:contracts          # SVG safety, shared schemas, semantics, and executable vectors
npm run check:assets             # compatibility alias for check:contracts
npm run check:specs              # Kiro structure, evidence markers, hooks, and protected intent
npm run check:release-fixtures   # release schemas plus valid/invalid synthetic records
npm test                         # all dependency-free validator unit tests
npm run test:release             # focused release-tool tests
```

The root check validates source contracts only. It does not establish native WebView behavior, package installation, accessibility, private-profile cleanup, signing, or release performance. See [validation and release evidence](docs/VALIDATION.md) for the exact boundary.

## Generate non-signing release evidence

The release tools never sign, upload, deploy, or publish. They write only to ignored `artifacts/` or `reports/` paths.

```bash
npm run release:inventory -- --scope all
npm run verify:release -- --scope all --plan
npm run verify:release -- --scope foundation
```

Windows and Android scopes add their app-local checks after the root checks. An incomplete native/device gate remains a recorded limitation and cannot become a release pass. Commands, output layout, evidence schemas, task completion markers, and known gaps are documented in [`docs/VALIDATION.md`](docs/VALIDATION.md).

## Cross-check the Windows reference client

Run these commands on Windows with Node.js 20.19+, Rust 1.93.1/MSVC, Visual Studio C++ build tools, and WebView2 Runtime:

```powershell
cd apps/desktop
npm ci
npm run validate
cd src-tauri
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets --all-features -- -D warnings
cd ..
npm run tauri -- build
```

The committed `Cargo.lock` fixes the native dependency graph. The current implementation also passed Windows-target `cargo check`, strict Clippy, test-executable linking, and an unsigned NSIS cross-build through `cargo-xwin` on Linux. That proves compilation and packaging, but not launch-time WebView2 behavior. Real Windows 10/11 fixture, accessibility, installation, private-profile, and performance gates remain unchecked.

Tauri's child-webview API remains pinned behind its `unstable` feature because ordinary iframes cannot host many sites. Remote pages must never receive shell capability as a workaround. See [`apps/desktop/README.md`](apps/desktop/README.md) for the exact versions, implemented native boundaries, and remaining Windows-only checks.

## Build the Android companion

The Android build requires Node.js 20 or newer for shared-contract generation, plus its pinned Gradle/Android toolchain. A local debug check on Linux is:

```bash
cd apps/android
GRADLE_USER_HOME="$PWD/.gradle-user-home" ./gradlew --no-daemon testDebugUnitTest assembleDebug
```

To run the full Android checks on your computer:

```bash
GRADLE_USER_HOME="$PWD/.gradle-user-home" ./gradlew --no-daemon testDebugUnitTest lintRelease assembleRelease
```

On Windows, use `gradlew.bat` with the same tasks. Shared runtime/test copies stay below ignored `app/build/`. The APK output and device-only validation gaps are documented in [`apps/android/README.md`](apps/android/README.md). Release signing material must remain external. Local JVM tests and an unsigned package do not replace WebView, permission, private-process, accessibility, lifecycle, installation, or performance tests on representative devices.

## Shared-data rules

- Consumers must reject unsupported `schemaVersion` values; silent best-effort parsing can create platform drift.
- Domain matching uses normalized host labels, never substring matching against an entire URL.
- SVG consumers treat artwork as untrusted declarative input even though repository validation bans scripts, event handlers, external references, CSS, and fractional geometry.
- Shared behavior changes require matching golden-vector changes and tests in both app-local clients.
- Both clients now validate/copy the canonical contracts and run the applicable golden vectors in app-local source tests. Native engine behavior and release evidence remain platform-owned.

## License and provenance

Code, documentation, contracts, and original SVG artwork are licensed under the [MIT License](LICENSE). Asset authorship is documented in [`shared/assets/README.md`](shared/assets/README.md). The tracker starter set is an independently selected factual compilation; its methodology and limitations are documented in [`shared/blocklists/README.md`](shared/blocklists/README.md).

Use the [hackathon demo and submission guide](docs/HACKATHON.md) before publishing claims or deliverables.
