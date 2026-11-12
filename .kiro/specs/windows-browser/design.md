# Design Document

## Overview

The Windows client is the reference implementation of Dino's shared behavior. It uses a packaged Svelte 5/TypeScript shell in Tauri's trusted local `main` webview, a Rust command and lifecycle boundary, and separate unprivileged child webviews backed by Evergreen WebView2 for remote pages. The design separates presentation, application state, policy, and native infrastructure so remote content cannot invoke privileged shell behavior.

The existing app already contains the runner-to-browser slice, trusted browser chrome, tabs, bounded persistence, and policy scaffolding. This design is the hardening target: consume shared contracts, complete native WebView2 callbacks, verify the pinned child-view integration on Windows, and meet accessibility, security, packaging, and performance gates without replacing the working Svelte/Tauri/Rust architecture.

## Goals and Non-Goals

### Goals

- Deliver a complete keyboard, mouse, touch, high-contrast, and screen-reader-capable Windows browser shell.
- Make first-frame, transition, navigation, tab, and crash behavior deterministic and testable.
- Centralize trust-boundary policy around WebView2 callbacks.
- Consume shared themes and vectors without runtime code sharing.
- Keep private-mode and performance claims narrower than verified platform behavior.

### Non-Goals

- Forking Chromium or replacing WebView2's renderer, networking, cookie jar, or sandbox.
- Supporting browser extensions, account synchronization, a password manager, VPN/proxy behavior, or arbitrary native script bridges in the first release.
- Applying Dino theme CSS to third-party pages.
- Guaranteeing arbitrary page speed, anonymity, or complete tracker coverage.

## Architecture

```text
Trusted local Svelte views + accessibility semantics
                       |
          TypeScript stores and coordinators
                       |
       typed Tauri commands and event envelopes
                       |
         Rust validation and domain policy
                       |
       Tauri child-webview lifecycle adapter
 bounded JSON | OS dialogs | WebView2 remote views
```

The local `main` webview is the only trusted Tauri UI. Its composition root creates the browser coordinator and a narrow typed desktop bridge. Rust owns child-view records, validated commands, persistence, and native policy seams. A `TabCoordinator` is the sole owner of logical tabs; each live child-view lease has a tab label and generation and unregisters native callbacks before disposal. Remote `page-<tab-id>` views receive no Tauri capability, remote URL ACL, arbitrary command forwarding, or initialization bridge.

### Startup sequence

1. Read the minimal settings envelope and validate its version.
2. Create the app window and render either `GameView` or returning-user browser chrome.
3. Start cancellable shared-contract decode and one WebView2 environment warm-up in parallel.
4. For first launch, keep engine content visually and accessibly hidden behind an opaque game surface.
5. At threshold, atomically move the state machine to `TRANSFORMATION`; duplicate score events become no-ops.
6. Reveal the local new-tab view, move to `BROWSER`, then persist completion.
7. On failure, cancel owned work and return a typed recovery state.

### Trust boundaries

All desktop commands cross a typed Tauri bridge and are revalidated in Rust. Native child-view events become bounded envelopes that include tab and navigation generations before the trusted shell handles them. `NavigationPolicy`, `PermissionBroker`, `DownloadCoordinator`, `PopupPolicy`, and `ExternalLaunchPolicy` return explicit allow/deny/cancel outcomes. Remote origins cannot invoke Tauri commands or reach services through a host-object bridge.

## Components and Interfaces

### AppCoordinator

Owns application lifecycle and top-level route.

```typescript
interface AppCoordinator {
  readonly state: AppViewState;
  start(signal: AbortSignal): Promise<void>;
  replayAwakening(signal: AbortSignal): Promise<void>;
  suspend(signal: AbortSignal): Promise<void>;
}
```

It never stores a raw remote child-webview handle. It coordinates `AwakeningCoordinator`, `BrowserWorkspace`, persistence commands, and a typed bridge whose Rust handlers validate every argument.

### AwakeningCoordinator

A serialized state machine with `Game`, `Transformation`, and `Browser` states. `SubmitScore` accepts any nonnegative score; only the first value at least 100 from `Game` starts the transition. A monotonic timer enforces the 1,500 ms upper bound. Reduced motion selects a short crossfade renderer without changing transitions. Persistence occurs after the browser-ready acknowledgment.

### BrowserWorkspace and TabCoordinator

`BrowserWorkspace` exposes immutable window state and commands. `TabCoordinator` maintains ordered `BrowserTab` records, active selection, regular/private scope, and engine lease state. It applies a measured live-controller policy and cancels stale activation. Closing the last regular tab creates a local new tab in the same committed state update.

```typescript
interface DesktopTabBridge {
  create(input: CreateTabRequest): Promise<EngineLease>;
  navigate(input: GenerationBoundNavigation): Promise<NavigationStart>;
  captureRestoration(input: OwnerToken): Promise<EngineSnapshot | null>;
  close(input: OwnerToken): Promise<void>;
}
```

Rust maintains the authoritative native child-view map behind this interface. Every request includes a constrained tab ID and current generation; a stale request fails closed. Close is idempotent, removes event handlers/capability state, and disposes the child view.

### OmniboxRouter and NavigationPolicy

`OmniboxRouter` is a pure function over bounded input and search-provider configuration. It returns `Navigate`, `Search`, or `Reject`. `NavigationPolicy` then evaluates top-level/redirect/popup context, allowed schemes, local origin, and external launch. UI displays a Unicode-safe origin while security decisions use canonical URI host data.

### PermissionBroker

The broker receives a request token containing tab ID, navigation generation, canonical origin, capability, and native request handle. It verifies that the tab is active and unchanged before presenting trusted shell UI and again before completion. Decisions are `AllowOnce`, `AllowRemembered`, or `Deny`; only reviewed low-risk capabilities can support remembered allow. Private decisions stay in session memory.

### DownloadCoordinator and FileSelectionCoordinator

Downloads are stateful user-visible jobs with sanitized suggested names, engine cancellation, destination handles, progress, and terminal outcomes. File selection starts only from a current user-mediated request and returns operating-system handles; raw unrestricted paths never enter page-facing messages.

### Persistence boundary

Rust owns one versioned, bounded, sanitized state envelope for regular history, bookmarks, settings, permission decisions, session restoration, and download metadata. Writes use a temporary file, durable replacement where supported, and one recoverable backup; decode validates every collection and string before replacing in-memory defaults. Private scopes are filtered at both command and serialization boundaries and use in-memory/no-write state for prohibited records. If scale or query needs later justify SQLite, that is a reviewed migration rather than an implicit requirement.

### ThemeCatalog and TrackerPolicy

`ThemeCatalog` validates schema version, exact semantic palette roles, known IDs, and packaged paths before exposing immutable theme models. `TrackerPolicy` stores canonical domain labels in an immutable reversed-label trie or equivalent allocation-bounded lookup. Request interception performs no file, database, or network work.

### Diagnostics

A local event sink accepts event name, monotonic duration, build identifiers, and coarse outcome. Its type excludes raw URL fields. Opt-in export is a deliberate user action and passes through redaction before writing a user-selected file.

## Data Models

```text
BrowserTab
  id: UUID
  profileScope: Regular | Private(sessionId)
  title: bounded string
  displayUri: sanitized URI
  navigationGeneration: uint64
  state: New | Loading | Ready | Suspended | Crashed
  engineLease: optional opaque handle
  restoration: optional bounded token

HistoryEntry
  id, normalizedUri, displayTitle, visitedAtUtc, transition

Bookmark
  id, normalizedUri, displayTitle, createdAtUtc, updatedAtUtc

PermissionDecision
  canonicalOrigin, capability, decision, expiresAtUtc, regularProfileOnly

DownloadRecord
  id, sourceOrigin, sanitizedName, mimeType, declaredBytes,
  receivedBytes, status, createdAtUtc, destinationToken

SettingsEnvelope
  schemaVersion, onboardingComplete, selectedThemeId, searchProvider,
  startupBehavior, reducedMotionOverride, soundEnabled,
  trackerProtectionEnabled, historyRetentionDays
```

URLs, titles, tokens, and collection sizes have named limits in both TypeScript and Rust validation. State-schema migration writes a new envelope atomically and retains a recoverable prior generation. Engine-owned cookies and storage are not represented as if Dino fully owns them.

## Error Handling

Expected failures become typed states: invalid input, blocked policy, runtime unavailable, contract invalid, navigation failure, certificate failure, offline, permission denial, canceled picker, failed download, state-file unavailable, renderer crash, and resource pressure.

The UI presents one safe next action: edit input, retry, return to safety, choose a destination, reload one crashed tab, or use bundled defaults. It never retries a certificate error or renderer crash indefinitely. Contract decode retains validated defaults. State decode/migration failure keeps the recoverable source and backup untouched and starts recovery rather than silently deleting user data.

Unhandled TypeScript failures reach the trusted-shell boundary and Rust errors return redacted typed command failures; neither path records a browsing URL by default. Disposal is idempotent, and cancellation plus late child-view callbacks check owner generations before changing state.

## Security

- Keep Tauri capability restricted to the exact local `main` webview; remote child labels receive no capability.
- Configure child WebView2 instances through one reviewed Rust/Tauri adapter; disable release devtools, extensions, remote bridges, and unsafe initialization scripts.
- Map bundled content to trusted shell routes or one restricted virtual host and reject messages from remote origins.
- Route navigation, popup, permission, download, certificate, and external-protocol events through dedicated Rust-owned or generation-bound policies.
- Display origins with anti-spoofing care and make certificate errors non-bypassable.
- Filter private state at command and serialization boundaries; verify WebView2 incognito storage cleanup before wording private claims.
- Use OS-protected storage only for secrets that must exist, and keep package signing outside app source.
- Rate-limit prompts and cap tabs, input, state files, metadata, policy files, and messages.

Security tests use a local TLS/HTTP fixture capable of controlled redirects, mixed content, downloads, popup requests, messages, and permission cases.

## Performance

The trusted shell's first-frame path reads only minimal sanitized state and predecoded resource references. At most one WebView2 child warms and only when measured; Tauri command setup remains cancellable/generation-bound. History and tabs are bounded and virtualized. The coordinator limits live child views from Windows measurements, sleeps or disposes eligible least-recently-used views, and coalesces thumbnail work without blocking selection.

Instrumentation marks process start, first presented frame, first input-ready frame, score threshold, transition completion, engine ready, new-tab ready, tab command, and tab content ready. Release benchmarks report p50/p95 under the protocol in `docs/PERFORMANCE.md`. Normal browsing disables all transition render loops.

## Correctness Properties

Generative checks complement the concrete platform and failure scenarios below. Generators must respect named production bounds and retain minimized counterexamples.

### Property 1: Contract decoding is closed and contained

For every generated shared document and resource path, the loader either returns a fully valid supported typed model whose paths remain under packaged shared resources, or returns the validated bundled fallback; it never returns a partial model or escaped path.

**Validates: Requirements 1.2, 1.3**

### Property 2: Awakening is single-entry and completion-safe

For every score/event sequence, scores below 100 leave the state in `GAME`, the first score at least 100 causes at most one `TRANSFORMATION`, and onboarding completion is durable only after `BROWSER` is observable. Any failure before that point leaves completion false.

**Validates: Requirements 2.2, 2.3, 2.5, 2.6**

### Property 3: Omnibox routing is deterministic and scheme-safe

For every bounded Unicode input and fixed search provider, routing returns exactly one of navigate, search, or reject; only valid HTTP(S) destinations navigate, DNS-like hosts default to HTTPS, blocked/unsupported schemes never navigate, and equivalent input always produces the same normalized result.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5**

### Property 4: Stale navigation cannot mutate active chrome

For every interleaving of tab selection, navigation generations, redirect/popup callbacks, and engine events, browser chrome reflects only the active tab's current committed generation and every destination receives the same navigation policy.

**Validates: Requirements 3.6, 3.7**

### Property 5: Tab commands preserve ownership invariants

For every valid command and resource-pressure sequence, tab IDs remain unique, selection names an existing tab, at least one regular tab remains, no engine has more than one owner, suspended tabs keep bounded restoration data, and every removed owner is disposed at most once.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.6**

### Property 6: Persistence follows profile and eligibility

For every generated navigation, bookmark, setting, profile, and clear-data sequence, only eligible committed regular history persists, bookmark/settings mutations are atomic and validated, private operations never write prohibited stores, and clear-data output contains one truthful outcome for each requested category.

**Validates: Requirements 5.1, 5.2, 5.3, 5.5, 5.6**

### Property 7: Privileged web actions require current authority

For every origin, tab, navigation generation, capability, popup, external scheme, and web message, an action can be allowed only when its policy allows it and its owner token remains current; stale or malformed requests are denied and cannot weaken later decisions.

**Validates: Requirements 7.2, 7.3, 7.4, 7.5, 7.6**

### Property 8: File and browser integrations stay scoped

For every generated download, upload, find, command, and fullscreen sequence, filenames are sanitized, only selected handles are exposed, commands target the active tab, cancellation is terminal, and tab/navigation changes restore chrome safely.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5**

### Property 9: Themes and tracker decisions are complete and bounded

For every shared theme and generated request host, all semantic roles and the matching passive asset resolve, tracker outcomes obey DNS-label boundaries and site exceptions, interception performs no I/O, and explanations contain bounded category/count data without prohibited private URL fields.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 9.4**

### Property 10: Accessibility settings dominate decoration

For every theme combined with high contrast, text scaling, reduced motion, and reduced transparency, the effective trusted shell keeps required labels/focus/actions and system accessibility choices override conflicting decorative values.

**Validates: Requirements 2.4, 8.6, 8.7**

### Property 11: Cancellation and diagnostics do not leak obsolete data

For every cancellable operation and generated sensitive diagnostic input, closing or cancellation prevents later state mutation, and serialized diagnostics contain no private URL, query, fragment, form, or file-path data. With diagnostics disabled, Dino-owned telemetry count remains zero.

**Validates: Requirements 9.5, 10.3, 10.4**

### Property 12: Release evidence is complete or non-releasable

For every candidate gate/result set, release readiness is true only when every mandatory gate and required performance-evidence field is present and passing, except a deviation class explicitly allowed by a complete unexpired waiver.

**Validates: Requirements 9.1, 9.6, 10.1, 10.5, 10.6**

## Testing Strategy

### Unit and contract tests

- Run every shared awakening, omnibox, and tracker vector.
- Generate boundary cases for score transitions, URL parsing, DNS suffixes, stale permission tokens, and string limits.
- Test atomic state replacement/backup, retention, private serialization filters, schema migrations, and redaction.
- Test tab ordering, final-tab replacement, suspension, cancellation, and disposal state machines.

### Integration tests

A versioned local fixture tests navigation, redirect policy, history commits, downloads, uploads, fullscreen, permissions, external protocols, certificate errors, offline behavior, messages, and renderer recovery. Tests assert WebView2 outcome, Rust state, and trusted-shell state. Windows-only tests compile and exercise the pinned Tauri child-webview feature; Vite fallback success cannot satisfy them.

### UI and accessibility tests

Automate keyboard-only navigation, focus restoration, high contrast, 200 percent text scaling, screen-reader names/states, reduced motion, permission dialogs, and game controls. Snapshot decorative assets only at integer scales; do not use snapshots as the sole behavior assertion.

### Release and performance tests

Install the packaged build on clean supported systems, verify runtime bootstrap behavior, run cold/warm startup and tab scenarios for at least the required iterations, and retain environment metadata. Test update, downgrade rejection where applicable, uninstall data behavior, and package identity integrations.

## Requirements Traceability

| Requirement | Primary components | Verification |
| --- | --- | --- |
| W1 | Tauri composition/capability, SharedContractLoader, RuntimeProbe | Package and contract integration tests |
| W2 | Runner shell, AwakeningCoordinator, transition renderer | Shared vectors, clock-controlled UI tests |
| W3 | OmniboxRouter, NavigationPolicy, typed desktop bridge | Shared vectors and local navigation fixture |
| W4 | TabCoordinator, Rust child-view manager, recovery UI | Lifecycle unit tests and renderer-failure integration |
| W5 | Rust persistence boundary, ProfileScope, ClearDataCoordinator | Atomic-state, private-session, and engine cleanup tests |
| W6 | Download/File coordinators, command surface, offline page | OS-integration and local fixture tests |
| W7 | Policy services, profile factory, PermissionBroker | Security matrix and configuration inspection |
| W8 | ThemeCatalog, TrackerPolicy, accessibility peers | Asset contract, protection vectors, accessibility automation |
| W9 | Startup coordinator, live-engine policy, instrumentation | Packaged release benchmark suite |
| W10 | Test harness, diagnostic event sink, release pipeline | Clean-build gate and redaction tests |
