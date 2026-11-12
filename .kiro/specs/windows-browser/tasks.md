# Implementation Plan

## Overview

Implement the Windows reference client as gated vertical slices. Security, accessibility, shared-contract parity, and release-like measurement are part of each slice rather than deferred polish.

## Task Dependency Graph

```json
{
  "waves": [
    {"wave": 1, "tasks": ["1"]},
    {"wave": 2, "tasks": ["2", "4"]},
    {"wave": 3, "tasks": ["3", "5", "6", "8", "9"]},
    {"wave": 4, "tasks": ["7", "10", "11"]},
    {"wave": 5, "tasks": ["12"]}
  ]
}
```

```mermaid
flowchart LR
  T1[1 Build foundation] --> T2[2 Shared contracts]
  T1 --> T4[4 WebView2 boundary]
  T2 --> T3[3 Runner and awakening]
  T2 --> T9[9 Theme and tracker policy]
  T4 --> T5[5 Navigation policy]
  T4 --> T6[6 Tab lifecycle]
  T4 --> T8[8 Permissions and integrations]
  T5 --> T7[7 Data and private sessions]
  T3 --> T11[11 Performance]
  T6 --> T11
  T7 --> T12[12 Release handoff]
  T8 --> T10[10 Accessibility]
  T9 --> T10
  T10 --> T12
  T11 --> T12
```

## Tasks

- [ ] 1. Harden the existing Windows desktop build foundation
  - [x] 1.1 Refine the existing Svelte/TypeScript shell, Rust native modules, child-WebView2 adapter, tests, and package configuration under `apps/desktop/` without replacing the working architecture.
    - _Evidence: `npm run validate` passed with zero Svelte diagnostics and 63 Vitest cases; Windows-target Rust compile and strict Clippy also passed on 2026-11-12._
  - [x] 1.2 Keep Node/Svelte/Tauri/Rust/WebView2 inputs pinned, commit a generated reviewed `Cargo.lock`, and retain the documented child-webview feature rationale and rollback.
    - _Evidence: Exact versions are pinned in app manifests and `cargo check --locked --target x86_64-pc-windows-msvc` passed with the committed Cargo lock on 2026-11-12._
  - [ ] 1.3 Add clean npm restore, frontend checks/tests/build, Rust format/test/lint, Windows integration, package, and artifact-version commands without changing root shared tooling.
  - [ ] 1.4 Implement runtime/package prerequisite diagnostics and source/shared-version build metadata.
  - _Requirements: W1.1, W1.4, W1.5, W10.5_

- [ ] 2. Implement typed shared-contract ingestion
  - [x] 2.1 Copy validated shared JSON and SVG inputs into packaged resources during the app build.
    - _Evidence: `npm run sync:shared` passed and `scripts/verify-dist.mjs` confirmed 13 packaged shared SVGs in the production bundle._
  - [ ] 2.2 Implement bounded schema-version readers for themes, tracker policy, and golden vectors with validated bundled fallback.
  - [x] 2.3 Enforce resource path containment, duplicate-ID checks, enum checks, and immutable typed catalogs.
    - _Evidence: Root contract validation and desktop generation safety checks passed for exact IDs, paths, enums, passive SVGs, and collection limits._
  - [x] 2.4 Run all shared vectors in Windows contract tests and fail release builds on drift.
    - _Evidence: `npm run validate` passed 63 tests, including 16 omnibox, 10 tracker, and 10 awakening vectors, and the build runs the same sync gate._
  - _Requirements: W1.2, W1.3, W8.1, W10.1_

- [ ] 3. Build the first-launch runner and awakening state machine
  - [x] 3.1 Implement deterministic runner physics, keyboard/touch controls, score model, pause behavior, and accessible instructions with original assets.
    - _Evidence: Runner, collision, score, pause, and threshold tests passed inside the 63-case desktop Vitest run on 2026-11-12._
  - [x] 3.2 Implement serialized `GAME`, `TRANSFORMATION`, and `BROWSER` transitions with idempotent threshold handling and a monotonic deadline.
    - _Evidence: The shared awakening reducer passed all 10 normative vectors and the Svelte flow persists completion only after browser presentation._
  - [x] 3.3 Add reduced-motion crossfade, mute/haptic-equivalent settings, transition failure recovery, and replay behavior.
    - _Evidence: Shared reduced-motion, replay-retention, duplicate threshold, and transition-failure vectors passed in `npm run validate`._
  - [ ] 3.4 Warm one cancellable browser environment behind the game, reveal a ready local new-tab surface, then persist onboarding completion.
  - [ ] 3.5 Cover the shared state vectors, process interruption, repeated score events, timing bounds, and persistence order.
  - _Requirements: W2.1, W2.2, W2.3, W2.4, W2.5, W2.6, W2.7, W9.1_

- [ ] 4. Complete the secure Tauri/WebView2 child-view boundary
  - [x] 4.1 Keep Tauri capability limited to the trusted local `main` shell and centralize child-view settings with release devtools, extensions, unsafe file access, and general bridges disabled.
    - _Evidence: Tauri ACL generation and Windows-target compilation passed; `main.json` grants the command permission only to local webview `main`, while page labels receive no capability._
  - [ ] 4.2 Complete generation-bound native events/deferrals, navigation capability state, cancellation, renderer/crash notification, and idempotent child-view disposal in Rust.
  - [x] 4.3 Keep local new-tab/offline content in trusted shell routes or one restricted origin and enforce typed, origin-checked, size-bounded messages.
    - _Evidence: Local Dino routes remain shell-only, remote child URLs are restricted in Rust, and native command compilation plus frontend policy tests passed._
  - [ ] 4.4 Add Windows fixture tests that inspect effective release settings/capabilities, compile the pinned child-view feature, and reject callbacks or commands from stale owners.
  - _Requirements: W1.1, W7.3, W7.4, W7.6, W7.7_

- [ ] 5. Implement omnibox, navigation, popup, and external-launch policy
  - [x] 5.1 Port the shared omnibox behavior as a pure bounded router with configurable submitted-search templates.
    - _Evidence: Desktop omnibox tests passed all 16 shared vectors plus property cases for bounded malformed and Unicode input._
  - [ ] 5.2 Centralize HTTP/HTTPS, redirect, popup, local-origin, blocked-scheme, and external-protocol decisions.
  - [ ] 5.3 Bind native navigation controls and security/origin display to the active tab's committed state.
  - [ ] 5.4 Test deceptive hostname boundaries, Unicode hosts, malformed/oversized input, popup bypass attempts, and missing external handlers.
  - _Requirements: W3.1, W3.2, W3.3, W3.4, W3.5, W3.6, W3.7, W7.2, W7.5_

- [ ] 6. Implement tab coordination and resource-pressure recovery
  - [ ] 6.1 Build the authoritative immutable tab state, commands, final-tab replacement, selection, ordering, and profile scoping.
  - [ ] 6.2 Add measured live-controller leases, cancellable activation, least-recently-used suspension, bounded restoration metadata, and virtualized tab UI.
  - [ ] 6.3 Contain renderer failures, expose one reload action, and prevent reload loops and late callback mutation.
  - [ ] 6.4 Test rapid create/select/close races, window closure, memory pressure, suspension restoration, and disposal leaks.
  - _Requirements: W4.1, W4.2, W4.3, W4.4, W4.5, W4.6, W9.3, W9.5_

- [ ] 7. Harden atomic regular state and private-session boundaries
  - [ ] 7.1 Extend the Rust-owned versioned, bounded JSON persistence envelope for history, bookmarks, regular restoration, permission decisions, and download metadata using temporary replacement and one recoverable backup.
  - [ ] 7.2 Record only committed eligible regular navigations and implement bounded retention, search, edit, delete, and virtualized presentation.
  - [ ] 7.3 Filter private records at command and serialization boundaries, retain WebView2 incognito isolation, and verify/document cleanup on the minimum supported runtime.
  - [ ] 7.4 Implement category-based clear data across app state and supported engine stores with per-category results and no silent state-file deletion.
  - [ ] 7.5 Test hostile/old persisted JSON, atomic replacement failure, backup recovery, private write prevention, final-private-tab cleanup, and honest private-mode copy.
  - _Requirements: W5.1, W5.2, W5.3, W5.4, W5.5, W5.6, W5.7_

- [ ] 8. Add permissions, downloads, uploads, and browser commands
  - [ ] 8.1 Implement origin/tab/generation-bound permission requests with deny defaults, stale-request rejection, revocation, and prompt rate limits.
  - [ ] 8.2 Implement sanitized, cancellable downloads and operating-system file selection without unrestricted page-facing paths.
  - [ ] 8.3 Add find-in-page, share/copy, print, zoom, external-open, fullscreen with persistent exit, and safe cancellation behavior.
  - [x] 8.4 Build a controlled offline page with retry and a runner mode that cannot change onboarding completion.
    - _Evidence: The local offline route and onboarding-neutral replay path compile in the production shell and are covered by persistence/awakening tests._
  - [ ] 8.5 Exercise each integration against deterministic local pages, including denial, cancellation, tab changes, malformed filenames, and unsupported actions.
  - _Requirements: W6.1, W6.2, W6.3, W6.4, W6.5, W6.6, W7.3, W7.4_

- [ ] 9. Add TLS, mixed-content, theme, and tracker controls
  - [ ] 9.1 Implement non-bypassable certificate failure UI and centrally enforced active mixed-content policy.
  - [x] 9.2 Apply all five themes through native semantic tokens while preserving native accessibility settings and integer-scaled decorative assets.
    - _Evidence: Theme tests and release asset verification passed for the five canonical palettes and 13 passive integer-grid SVGs._
  - [x] 9.3 Load tracker entries into an immutable hostname-label lookup and make interception free of synchronous file/network work.
    - _Evidence: Shared tracker vectors passed; Windows-target compile and strict Clippy passed with native WebView2 subresource interception backed only by the in-memory 18-domain policy._
  - [ ] 9.4 Add bounded per-tab category counts and canonical per-site exceptions without private full-URL logs.
  - [ ] 9.5 Test certificate, mixed-content, host-boundary, exception, reload, high-contrast, text-scale, and reduced-transparency behavior.
  - _Requirements: W7.1, W7.2, W8.1, W8.2, W8.3, W8.4, W8.5, W8.7, W9.4_

- [ ] 10. Complete accessibility and input verification
  - [ ] 10.1 Define accessible HTML semantics, names, roles, states, focus order, shortcuts, focus restoration, and announcements for trusted-shell game and browser controls.
  - [ ] 10.2 Test keyboard-only use, screen readers, touch, high contrast, 200 percent text scaling, reduced motion, and no keyboard traps.
  - [ ] 10.3 Resolve contrast and clipped-content failures without applying decorative CSS to remote pages.
  - _Requirements: W2.4, W8.2, W8.6, W8.7_

- [ ] 11. Instrument and meet release performance budgets
  - [ ] 11.1 Add privacy-safe monotonic markers for process, frame, game, transition, engine, new-tab, command, and tab-ready milestones.
  - [ ] 11.2 Build deterministic packaged-release startup, transition, tab, frame, and 1/5/10-tab memory scenarios.
  - [ ] 11.3 Remove normal-browsing effect loops, virtualize large lists, coalesce thumbnails, and tune controller limits from traces.
  - [ ] 11.4 Run the documented iteration protocol on lower-spec and typical reference systems and retain raw evidence plus summaries.
  - _Requirements: W9.1, W9.2, W9.3, W9.4, W9.5, W9.6_

- [ ] 12. Finish diagnostics, security review, packaging, and release handoff
  - [ ] 12.1 Implement local typed diagnostics and opt-in redacted export with zero Dino-owned telemetry when disabled.
  - [ ] 12.2 Run the complete navigation, permission, private-data, download, crash, malformed-contract, and release-configuration security matrix.
  - [ ] 12.3 Verify clean install/update/uninstall behavior, package identity integrations, checksums, inventory/SBOM, and runtime prerequisite handling.
  - [ ] 12.4 Hand the immutable candidate and evidence manifest to the release-and-submission process only after all mandatory gates pass.
  - _Requirements: W10.2, W10.3, W10.4, W10.5, W10.6_

## Notes

- Execute a subtask only after its direct prerequisites in the graph are usable and tested.
- Keep tasks unchecked until implementation and the cited validation both pass.
- Signing, publishing, and store submission belong to the release-and-submission spec, not this plan.
