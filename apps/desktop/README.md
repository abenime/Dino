# Dino Desktop

Dino Desktop is the Windows reference browser. Its trusted local shell uses Svelte 5 and TypeScript; Rust owns separate Tauri child webviews backed by Microsoft WebView2 for remote pages.

Dino is independent, original work. It is not affiliated with or endorsed by Google or Chrome, and it does not use Chrome Dino art, sounds, wording, layouts, or UI trade dress.

## Implemented increment

- Deterministic Canvas runner with keyboard, pointer, jump, duck, score-100 awakening, three-death/60-second escape hatch, replay, and reduced motion.
- A bounded 1.3-second awakening followed by browser-ready persistence ordering.
- Five canonical themes and eight canonical dinosaur SVGs copied from validated `../../shared` inputs.
- Shared-vector-tested omnibox behavior for empty/control input, blocked schemes, localhost, IPv4, IPv6, IDN, URLs, and search.
- Normal and private tabs, navigation controls, bookmarks, history, session restoration, draggable split view, command palette, and keyboard shortcuts.
- Native back, forward, reload, and stop operations through WebView2 rather than page-script injection.
- Best-effort native `TrySuspend`/resume for hidden tabs, with bounded five-view selection in the shell.
- Native WebView2 subresource interception using the shared 18-domain hostname-label tracker policy. No request callback performs disk or network I/O, and only per-tab counts reach the shell.
- Origin-, tab-, freshness-, user-gesture-, and rate-bound WebView2 permission deferrals. Unsupported, stale, insecure, hidden-owner, and unhandled requests are denied; allowed decisions are one-shot and not saved to the WebView profile.
- User-confirmed WebView2 downloads with sanitized Windows filenames, deferred start, progress/status callbacks, cancellation, and no automatic execution. Full source URLs are not persisted.
- Typed schema-2 Rust persistence with collection/string/URL bounds, private-record rejection, serialized atomic replacement, and backup recovery.
- Renderer-process failure notification and an explicit reload message.
- A normal Vite preview fallback. Framing-protected sites intentionally do not render in preview because only the Windows build uses real child webviews.

## Trust boundary

The local `main` webview is the only trusted Tauri UI. `src-tauri/capabilities/main.json` grants the app command set only to that label. Remote views use `page-<tab-id>` labels and receive no capability, remote URL ACL, initialization bridge, extension access, or arbitrary command forwarding.

Rust admits only bounded, non-credentialed HTTP/HTTPS URLs plus the two controlled shell routes, `dino://newtab` and `dino://offline`. Local pages remain in the trusted shell. Release devtools and browser extensions are disabled for page views.

Private browsing avoids Dino-managed durable history. It does not claim anonymity. Private tabs use WebView2 incognito mode and are rejected again at the native persistence boundary.

## Pinned toolchain

- Node.js 20.19 or newer
- Svelte `5.57.3`
- Vite `8.3.8`
- Tauri JavaScript API/CLI `2.12.4`
- Tauri Rust crate `2.12.5`
- Rust `1.93.1`
- WebView2 COM bindings `0.39.1`

Tauri's multi-webview API remains behind the pinned `unstable` feature because ordinary iframes cannot host many websites. `Cargo.lock` is committed. Do not grant remote pages shell capabilities as a workaround for an upstream API change.

## Preview and frontend validation

```bash
npm ci
npm run validate
npm run dev
```

Preview state uses browser local storage. The Tauri build uses only native bounded state persistence.

## Windows build

Prerequisites:

- Windows 10 or 11 x64
- Visual Studio 2022 Build Tools with **Desktop development with C++**
- The pinned Rust MSVC target
- Node.js 20.19 or newer

```powershell
npm ci
npm run validate
cd src-tauri
cargo fmt --check
cargo test --locked
cargo clippy --locked --all-targets --all-features -- -D warnings
cd ..
npm run tauri -- build
```

The configured output is a per-user NSIS installer. It embeds Microsoft's small WebView2 bootstrapper rather than the full runtime. The portable executable still requires an installed Evergreen WebView2 Runtime.

A Linux cross-build using `cargo-xwin` produced a linked x64 executable and NSIS installer during this increment. Cross-building is experimental and does not replace a launch/install test on Windows.

## Validation completed in this increment

- Root source/contracts/release-fixture validation: 30 tests passed.
- Desktop Svelte/TypeScript diagnostics: zero errors and warnings.
- Desktop Vitest suites: 63 tests passed, including all 36 shared vectors.
- Production frontend build: passed with no source maps.
- Windows-target `cargo check --locked`: passed.
- Windows-target strict Clippy for all targets/features: passed.
- Windows test executables linked successfully through `cargo-xwin`.
- Unsigned x64 executable and NSIS installer linked and bundled successfully.
- Android checks are documented separately and were run without an emulator.

## Remaining Windows-only gates

These remain deliberately unchecked in the Kiro tasks:

- Launch and exercise the candidate on real Windows 10 and Windows 11 systems with WebView2.
- Run the linked Rust test executables on Windows rather than only compiling them.
- Exercise real redirects, popups, TLS failures, mixed content, permissions, downloads, uploads, private cleanup, renderer crashes, and split-view DPI changes against controlled fixtures.
- Add upload selection, find-in-page, print, zoom controls, external-app confirmation, accurate native back/forward capability events, and thumbnail capture.
- Run keyboard/screen-reader/high-contrast checks on Windows.
- Measure packaged release startup, transition, tab switching, and 1/5/10-tab memory on declared hardware.
- Sign only after an authorized owner supplies protected signing credentials and confirms the target artifact.

## Layout

- `src/lib/game/`: deterministic runner and Canvas UI
- `src/lib/awakening/`: shared transition reducer
- `src/lib/browser/`: pure URL, tracker, tab, geometry, theme, and persistence policy
- `src/lib/stores/`: browser and lifecycle coordinator
- `src/lib/components/`: trusted browser chrome
- `scripts/sync-shared.mjs`: bounded shared-contract generation
- `src-tauri/src/browser_manager.rs`: child-view ownership and geometry
- `src-tauri/src/webview2_adapter.rs`: native request, permission, download, process, navigation, and suspension integration
- `src-tauri/src/persistence.rs`: typed durable state boundary

The source app contains no account system, telemetry, analytics SDK, remote filter updater, or search suggestions.
