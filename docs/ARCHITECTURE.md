# Architecture

## Scope and status

Dino has a Windows-first desktop client under `apps/desktop`, an Android companion under `apps/android`, and a canonical shared foundation under `shared/`. Both app build pipelines now validate and copy the root contracts into app-owned generated output, and both app-local unit suites are wired to every golden-vector set. Source integration is present; native WebView, lifecycle, package, accessibility, privacy, and performance release evidence remains incomplete.

## Platform decisions

| Concern | Windows reference | Android companion | Shared target |
| --- | --- | --- | --- |
| Trusted chrome | Svelte 5 + TypeScript in Tauri's local `main` webview | Kotlin + Jetpack Compose | Theme roles, IDs, behavior vectors |
| Native boundary | Rust commands/events through Tauri 2 | Kotlin WebView host and Android callbacks | No executable shared code |
| Remote web content | Separate WebView2-backed child webviews with no Tauri capability | Android System WebView | Navigation and tracker semantics |
| Local state | Bounded atomic JSON state | Room plus DataStore | Logical record constraints |
| Async ownership | Rust/TypeScript command IDs and generations | Coroutines, Flow, lifecycle generations | Observable state semantics |
| Tests | Vitest/fast-check over all shared vectors and Rust unit checks; Windows integration planned | JUnit over all shared vectors; instrumentation and device benchmarks planned | Golden JSON vectors |

The desktop uses Tauri's pinned child-webview feature because an iframe cannot display sites that deny framing. The app-local README records that feature's current `unstable` status, version pins, required Windows checks, and a safe local preview fallback. Remote child webviews must never receive the trusted shell's capability as a workaround.

## Runtime layers

1. **Presentation** renders the runner, awakening, browser chrome, settings, and recovery UI. The trusted desktop shell is local Svelte content; Android presentation is Compose.
2. **Application coordination** owns the explicit `GAME -> TRANSFORMATION -> BROWSER` state machine, tabs, commands, and policy requests.
3. **Browser boundary** translates application commands and engine callbacks. Rust owns desktop child-webview lifecycle; the Android WebView host owns Android lifecycle and callbacks.
4. **Domain policy** defines tabs, navigation decisions, persistence eligibility, permissions, downloads, themes, and tracker decisions without granting pages platform authority.
5. **Infrastructure** persists bounded local state, loads shared files, integrates operating-system services, and records privacy-safe local diagnostics.

On desktop, the Svelte-to-Rust command boundary is privileged even though both halves belong to the trusted shell. Rust validates labels, URLs, IDs, lengths, and lifecycle generations rather than trusting frontend arguments. On Android, raw WebView and Activity objects stay inside infrastructure boundaries.

## Trust boundaries

```text
Typed/user navigation
  -> trusted shell parser and policy request
  -> validated native/browser adapter command
  -> platform web engine process or child webview
  -> untrusted remote content

Bundled shared JSON/SVG
  -> build and decode validation
  -> typed immutable models
  -> trusted shell/domain consumers
```

Remote pages, redirects, messages, external schemes, file selections, downloads, certificates, and permission requests are untrusted. The desktop local `main` shell is the only webview allowed Tauri capability; remote `page-<tab-id>` views receive none. Dino exposes no general native object bridge to arbitrary page JavaScript.

## Startup and awakening

On first launch, the client presents a playable frame before nonessential storage or engine work. At most one browser engine warms behind an opaque game when measurement supports it. At score 100, the coordinator freezes scoring, enters one bounded transition, reveals an interactive local new-tab surface, enters `BROWSER`, then records completion. Duplicate score events are idempotent.

A failed or interrupted transition cannot create a completion record. Returning users skip the game unless they request replay. Both app-local reducer suites consume every awakening vector. Platform UI/lifecycle evidence must still verify that browser visibility precedes persistence and that interruption recovery matches the reducer.

## Navigation

The canonical omnibox pipeline is:

1. Reject control characters and values over the platform bound, then trim surrounding Unicode whitespace.
2. Reject empty values and blocked or unsupported explicit schemes.
3. Parse explicit `https` and `http` URLs.
4. Recognize loopback/IP forms and use the shared local-development behavior.
5. Recognize a valid DNS-like host and default it to `https`.
6. Encode all other text as a query for the selected search provider.

Both app-local source suites run every case in `shared/test-vectors/omnibox-routing.json`. Redirects, popups, app links, and in-page top-level navigations still require platform integration evidence through the same destination policy.

## Tab and engine lifecycle

A logical tab owns one navigation state; a central coordinator owns ordering and selection. Desktop tabs can own Tauri child-webview leases. Android tabs can own lifecycle-bound WebView leases. A lease includes owner and navigation generations, unregisters callbacks before disposal, and cannot be transferred to a destroyed window/activity.

Background engines can sleep or be destroyed after measured pressure. Dino retains bounded title, URL, and restoration state rather than promising arbitrary page-state survival. Renderer failure is isolated to affected tabs and offers explicit reload/close without an automatic loop.

## Shared artifact integration

`shared/themes/themes.json`, passive SVGs, tracker policy, and golden vectors are canonical source artifacts. Neither app generator rewrites them.

Desktop `scripts/sync-shared.mjs` runs root validation, validates bounded shared inputs, copies the 13 passive SVGs below ignored `public/generated/`, and emits ignored typed contracts under `src/lib/generated/`. Its Vitest suites consume every omnibox, tracker, and awakening vector.

Android's `generateSharedContracts` Gradle task runs the shared repository validator, copies runtime JSON/SVG and test vectors below `app/build/generated/shared-contracts/`, and emits bounded fallback bytes. Generated source/resource directories are registered with the Android source sets. Local JUnit suites consume every vector and exercise contract decode failures.

The remaining platform obligations are to preserve this source integration while proving native engine behavior, lifecycle recovery, package behavior, accessibility, privacy boundaries, and performance on supported systems. A changed required field, matching rule, state transition, or enum meaning still requires a schema-version increment plus updates to root validation and both app consumers. Any future downloaded tracker policy requires authenticated integrity, bounds, atomic activation, and last-known-good rollback before network updates are enabled.

## Data ownership

Desktop regular state uses a bounded, sanitized JSON snapshot written through a temporary file and backup strategy; future changes must keep one Rust-owned persistence boundary. Android regular state uses Room and DataStore. History, bookmarks, settings, download metadata, permissions, and session restoration have separate logical eligibility and retention even if one physical state document stores several desktop collections.

Private sessions bypass durable app-managed history, recents, restoration, and thumbnails. The desktop currently requests WebView2 incognito views; Android uses a separate private process/data-directory strategy. Each release must verify actual engine cleanup and phrase privacy claims according to observed behavior. Downloads, clipboard, sharing, and external apps can leave the private boundary and must be disclosed.

## Versioning

Shared files use integer `schemaVersion` values. Unknown optional fields may be ignored only where the schema permits them. A new required field, changed field meaning, matching-rule change, state transition change, or enum reinterpretation increments the version and updates consumers and vectors before release.

App-local state schema versions are separate from shared-contract versions. A matching number does not imply compatibility.

## Current validation status

The root suite validates shared schemas, all golden-vector shapes, tracker and omnibox reference outcomes, and every awakening transition. Both app projects now have source-level shared generation and golden-vector tests. This repository still contains no immutable native/device release evidence. Windows WebView2 integration and Android instrumentation, installation, accessibility, private-profile/process, lifecycle, and performance gates remain open. [Validation and release evidence](VALIDATION.md) lists the exact boundary.

## Related material

- [Windows browser spec](../.kiro/specs/windows-browser/requirements.md)
- [Android browser spec](../.kiro/specs/android-browser/requirements.md)
- [Security](SECURITY.md)
- [Privacy](PRIVACY.md)
- [Performance methodology](PERFORMANCE.md)
