# Design Document

## Overview

The Android client brings Dino's shared behavior to the existing Compose/System-WebView application. A central `WebViewHost` boundary translates engine callbacks into typed application events and owns lifecycle operations. The Windows client remains the reference for shared semantics; Android contract adoption and device tests prevent drift while Android-specific tests cover activity, process, permission, and memory behavior.

The current app already contains the runner-to-browser slice, tabs, Room/DataStore, a private process, and system integrations. The design below is the hardening target: adopt shared contracts, prove lifecycle/security behavior on devices, add accessibility and benchmark coverage, and close release gates without replacing the working platform architecture.

## Goals and Non-Goals

### Goals

- Preserve shared state, omnibox, tracker, theme, and product semantics on Android.
- Make every WebView lifecycle, permission, intent, and Activity Result operation owner-aware and cancellable.
- Start quickly on a representative lower-spec physical device and release effect resources after onboarding.
- Keep regular local data useful and private-mode wording aligned with verified WebView capabilities.
- Use Android-native accessibility, storage, chooser, scheduling, and packaging practices.

### Non-Goals

- Bundling or forking Chromium, replacing Android System WebView, or promising a fixed renderer across devices.
- Pixel-identical Windows UI, Chrome extensions, account sync, a password manager, VPN/proxy behavior, or broad native JavaScript bridges.
- Claiming perfect cookie isolation, anonymity, complete blocking, or arbitrary page acceleration.
- Keeping many live WebViews solely to make a tab screenshot look instant.

## Architecture

```text
Compose screens and semantics
            |
 ViewModels + immutable UiState
            |
 Application coordinators and policies
 Awakening | Tabs | Navigation | Permissions
            |
 Pure domain models and repository ports
            |
Android infrastructure
WebViewHost | Room | DataStore | OS intents | WorkManager
```

The app uses unidirectional state flow. Views send intents to ViewModels, which call application coordinators and expose immutable state. The domain module contains no Android classes. Infrastructure implementations convert Android callbacks into bounded values before invoking domain policy.

### Lifecycle model

A `WebViewLease` belongs to one logical tab ID, activity owner ID, and monotonically increasing generation. Compose hosts the corresponding Android view but never stores it in durable state. On detach, stale callbacks lose authority immediately. `onPause`, `onResume`, timer/media policy, renderer events, memory callbacks, and final `destroy()` are centralized in `WebViewHost`.

Saved state contains bounded logical tab metadata, never WebView objects, callbacks, Activity references, permission deferrals, or raw page snapshots. Restoration may reload a page and communicates that limitation.

### Startup sequence

1. Read a minimal DataStore envelope with a strict deadline and safe defaults.
2. Draw the game or returning browser chrome.
3. Decode bundled shared contracts and initialize Room off the main thread.
4. Warm one WebView only after first-frame work and only when benchmark evidence supports it.
5. Serialize threshold handling through `AwakeningCoordinator`.
6. Attach/reveal the local new-tab WebView, emit `BrowserReady`, then persist completion.
7. On interrupted transition, restore a recoverable state from persisted completion plus logical saved state.

## Components and Interfaces

### AwakeningCoordinator and DinoGameSurface

`AwakeningCoordinator` is platform-neutral and runs the shared state vectors. `DinoGameSurface` is a lightweight custom-drawn native surface hosted by Compose when frame profiling supports it; it accepts normalized jump/duck commands and emits score snapshots. Gameplay pauses when invisible. A deadline and idempotency guard bound the transition. Accessibility exposes equivalent named actions outside raw canvas gestures.

### BrowserViewModel and TabCoordinator

`BrowserViewModel` maps coordinator state to native controls. `TabCoordinator` owns ordered logical tabs, active selection, profile scope, restoration metadata, and leases. It handles final-tab replacement atomically. A memory policy selects eligible least-recently-used leases for destruction; tab metadata remains bounded and private metadata is not persisted.

```kotlin
interface WebViewLease : AutoCloseable {
    val tabId: TabId
    val generation: Long
    suspend fun navigate(uri: NormalizedUri): NavigationStart
    suspend fun captureRestoration(): RestorationToken?
    override fun close()
}

interface WebViewHost {
    suspend fun acquire(owner: OwnerToken, profile: ProfileScope): WebViewLease
    fun onForegroundChanged(isForeground: Boolean)
    fun onMemoryPressure(level: MemoryPressure)
}
```

### AndroidWebViewAdapter

The adapter configures `WebSettings`, `WebViewClient`, and `WebChromeClient` in one reviewed place. It maps navigation, TLS, Safe Browsing, renderer, popup, permission, file chooser, fullscreen, title/progress, and download callbacks to application requests. Raw Android objects do not cross into domain policy. Release debugging is compile-time and runtime disabled.

### OmniboxRouter, NavigationPolicy, and ExternalIntentPolicy

The pure router runs shared vectors. `NavigationPolicy` handles HTTP/HTTPS and the controlled local origin for typed engine navigations. `ExternalIntentPolicy` parses eligible schemes, strips components/extras not constructed by Dino, avoids implicit fallback URLs that bypass policy, resolves safely, and requires a user-visible handoff. App links enter the same normalized pipeline.

### PermissionCoordinator

A request token includes canonical origin, tab ID, navigation generation, activity owner generation, site capability, and requested Android resources. The coordinator first validates the site request, presents native rationale/UI, requests Android permission if needed, then revalidates ownership before granting the intersection. Tab changes, navigation, backgrounding where appropriate, and destroyed activity owners deny stale requests.

### ActivityResultCoordinator

File chooser and other operating-system results use registered Activity Result contracts. Each launch has an owner token; a late result for a different generation is discarded and URI grants are released. Returned content URIs are narrowed to the request and never written to diagnostics.

### Data and profile services

Room stores regular history, bookmarks, restoration metadata, regular permission decisions, and download metadata. DataStore stores bounded settings and onboarding state. Repositories run through dispatchers appropriate for I/O and expose Flow snapshots. Private scopes inject in-memory/no-write repositories.

Android WebView isolation varies by supported provider/API. A `PrivateCapabilityProbe` records which tested strategy the release uses, such as an available supported profile API or a dedicated process/data-directory strategy. The UI makes only the verified claim. Final-session cleanup calls supported cookie, storage, cache, and WebView disposal APIs and records category outcomes locally without URLs.

### DownloadCoordinator

The coordinator validates source, user gesture, filename, MIME declaration, and destination choice before using the selected Android download mechanism. It tracks status without granting pages filesystem access. Completion notifications open only through an explicit user action and a content URI accepted by the operating system.

### ThemeCatalog and TrackerPolicy

The catalog maps semantic shared colors into a Compose color scheme, then applies accessibility overrides. SVGs load through an image decoder, never a WebView. The tracker policy is immutable and preloaded. `shouldInterceptRequest` extracts a canonical host and executes an allocation-conscious lookup only; exceptions are immutable snapshots replaced outside the callback.

### Diagnostics and background work

Typed diagnostics omit URL-bearing fields. Nothing uploads unless a later separately reviewed opt-in feature exists. WorkManager is reserved for bounded maintenance with declared network/power constraints; the initial bundled starter policy needs no periodic worker.

## Data Models

```text
LogicalTab
  id: UUID
  profile: Regular | Private(sessionId)
  title: bounded string
  displayUri: sanitized URI
  navigationGeneration: long
  state: New | Loading | Ready | Evicted | Crashed
  restoration: optional bounded token

OwnerToken
  activityId: UUID
  generation: long

SiteRequestToken
  tabId, navigationGeneration, ownerToken, canonicalOrigin,
  capability, requestedAndroidPermissions, expiresAtMonotonic

Settings
  schemaVersion, onboardingComplete, selectedThemeId,
  searchProvider, startupBehavior, motionMode, soundEnabled,
  trackerProtectionEnabled, historyRetentionDays

ClearDataResult
  requestedCategories: set
  categoryOutcomes: map<Category, Cleared | Unsupported | Failed>
```

Room entities use stable IDs and UTC instants. Domain constructors enforce URI/title lengths and canonical origin forms. Parcelable/saved-state representations are separate bounded transfer models.

## Error Handling

The application represents missing/disabled WebView, unsupported capability, malformed shared data, invalid omnibox input, offline navigation, TLS cancellation, Safe Browsing warning, denied/stale permission, canceled Activity Result, failed download, database migration error, evicted renderer, and renderer termination as typed outcomes.

Every outcome has a bounded UI state and safe action. TLS cannot proceed. Renderer recovery requires explicit reload or close. Missing provider opens only trusted operating-system management when the user chooses. Data migration keeps recoverable source data. Shared-data failure activates packaged defaults. A late callback checks both tab and activity generations and becomes a no-op after releasing owned resources.

Process death does not rely on `finally` for privacy cleanup. Startup detects an incomplete private-session marker where the chosen profile strategy needs it and performs supported cleanup before opening a new regular WebView, without deleting regular data.

## Security

- Centralize secure WebSettings and inspect them in release instrumentation tests.
- Keep `addJavascriptInterface` absent for arbitrary pages; local messages require exact controlled origin and typed size-bounded JSON.
- Cancel TLS errors, deny active mixed content, restrict file/content access, enable Safe Browsing when supported, and disable debugging in release.
- Revalidate tab/navigation/activity generations around every permission and Activity Result boundary.
- Sanitize intents, downloads, notification actions, URIs, and filenames; use explicit user gestures for app handoff.
- Separate private app repositories and disclose tested engine isolation accurately.
- Authenticate, bound, atomically activate, and roll back any future remote policy update before enabling its worker.

## Performance

The first composition avoids Room queries, WebView construction, and SVG decoding not needed for the initial frame. Game rendering invalidates only while visible. WebView warm-up is measured and limited to one. Lists use lazy containers and stable keys; state avoids carrying bitmaps. Thumbnails are sampled, coalesced, skipped for private tabs unless explicitly justified, and released under pressure.

Baseline Profiles cover returning startup, runner first frame, reveal, omnibox, and tab switch. Macrobenchmarks run release-like packages on physical lower-spec and typical reference devices. Memory scenarios include 1, 5, and 10 logical tabs, eviction, recreation, backgrounding, and renderer loss. Request interception has no I/O.

## Correctness Properties

Generative tests use bounded inputs and virtual time where possible. Device/provider capability examples and operating-system failure paths remain explicit scenario tests in the next section.

### Property 1: Shared decode is strict and lifecycle restoration is logical

For every generated shared document, path, and saved-state payload, the client returns a fully valid supported bounded model or safe bundled fallback, resource paths remain contained, and restoration contains no WebView or destroyed owner.

**Validates: Requirements 1.3, 1.4**

### Property 2: Awakening preserves threshold and persistence invariants

For every score/input/lifecycle event sequence, sub-threshold scores remain in `GAME`, at most one threshold event enters `TRANSFORMATION`, equivalent input actions yield deterministic game commands, and completion persists only after `BROWSER` is observable.

**Validates: Requirements 2.2, 2.3, 2.4, 2.6, 2.7**

### Property 3: Omnibox and intent routing are deterministic and safe

For every bounded Unicode input and entry source, routing produces one deterministic navigate/search/reject result; only policy-approved HTTP(S)/local destinations enter WebView, blocked schemes cannot navigate, and external intents contain only reviewed schemes and constructed safe fields.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6, 3.7**

### Property 4: Every WebView lease has one current owner

For every attach, detach, recreation, background, memory-pressure, selection, and close sequence, a live WebView belongs to exactly one current tab/activity generation, stale callbacks cannot mutate state, destruction is idempotent, and one regular logical tab remains.

**Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 4.7**

### Property 5: Local persistence obeys profile boundaries

For every generated navigation, bookmark, profile, setting, migration, and clear-data sequence, only eligible regular records reach Room/DataStore, private operations never write prohibited records, transactional failures preserve prior data, and every requested clear category receives a truthful outcome.

**Validates: Requirements 5.1, 5.2, 5.3, 5.5, 5.6, 5.7**

### Property 6: Activity results and commands remain scoped

For every upload, download, share, fullscreen, back, and browser-command sequence, only current user-selected URIs and narrow grants survive, generated filenames/intents are safe, stale results are discarded, commands target the active tab, and chrome is restored after context changes.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5, 6.7**

### Property 7: Site permission is the intersection of current grants

For every origin, site decision, Android runtime decision, tab generation, and activity generation, Dino grants no capability broader than both allow; any stale, hidden, changed, or denied dimension yields denial and releases the request.

**Validates: Requirements 7.3, 7.4, 7.5**

### Property 8: Page-to-app communication is closed by default

For every generated page origin, script message, navigation scheme, and engine configuration, only a typed bounded message from the exact controlled origin can enter the application; no general interface, unsafe file setting, release debugger, or policy bypass becomes available.

**Validates: Requirements 7.2, 7.6**

### Property 9: Theme and tracker policy is complete, accessible, and I/O-free

For every shared theme, system accessibility combination, request host, and site exception, all native roles resolve with system overrides, SVG stays on a passive image path, DNS-label matching is correct, and interception performs no disk, database, or network operation.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.5, 8.6, 9.4**

### Property 10: Browser state tears down decorative and obsolete work

For every transition to normal browsing, background state, cancellation, and memory signal, game/effect render loops and obsolete resources stop, idle Dino-owned frame/network work is zero, and scheduled maintenance remains bounded by declared constraints.

**Validates: Requirements 8.7, 9.3, 9.5**

### Property 11: Diagnostics cannot encode sensitive browsing values

For every generated URL, query, fragment, form value, selected URI, filename, and identifier, the diagnostic serializer excludes prohibited fields; when diagnostics are disabled, upload and periodic traffic remain zero.

**Validates: Requirements 10.4, 10.5**

### Property 12: Platform evidence is complete and cannot be inherited

For every candidate result set, Android readiness requires every shared vector, lifecycle/security scenario, package gate, benchmark environment field, and Android-specific release gate to pass; evidence from another platform cannot satisfy it.

**Validates: Requirements 9.1, 9.2, 9.6, 10.1, 10.2, 10.3, 10.6**

## Testing Strategy

### Unit and contract tests

Run every shared golden vector. Add generated boundary cases for hosts, score/idempotency, tab transitions, stale owner tokens, repository limits, and redaction. Use coroutine test dispatchers and virtual time for deadlines; no unit test sleeps for real transition durations.

### Instrumentation and local fixture tests

A deterministic local HTTP/TLS fixture drives navigation, redirects, blocked schemes, mixed content, Safe Browsing callback handling where injectable, permissions, upload, download, popup, fullscreen, offline, and renderer recovery. Instrumentation asserts effective WebSettings and absence of a general script interface.

### Lifecycle and UI tests

Exercise rotation/configuration, activity recreation, saved-state restoration, background/foreground, process recreation, low-memory callbacks, late Activity Results, late WebView callbacks, and private-session cleanup. Compose tests cover semantics, TalkBack-friendly names/states, keyboard/switch order, large text, insets, reduced motion, high contrast, and final-tab behavior.

### Release tests

Use locked builds, lint/static analysis, unit/instrumentation suites, baseline-profile verification, release-like benchmarks, package inspection, and clean physical-device installation. Record Android and provider versions. Test update, backup/restore policy, uninstall expectations, and signing configuration without exposing credentials.

## Requirements Traceability

| Requirement | Primary components | Verification |
| --- | --- | --- |
| A1 | Composition root, WebViewCapabilityProbe, SharedContractLoader | Device compatibility and contract tests |
| A2 | DinoGameSurface, AwakeningCoordinator, DataStore gateway | Shared vectors, virtual-time and recreation tests |
| A3 | OmniboxRouter, NavigationPolicy, ExternalIntentPolicy | Shared vectors, intent and local fixture tests |
| A4 | TabCoordinator, WebViewHost, memory policy | Lifecycle, pressure, renderer, and leak tests |
| A5 | Room/DataStore repositories, PrivateCapabilityProbe, ClearDataCoordinator | Migration, private-write, cleanup, and copy tests |
| A6 | ActivityResult, Download, command, fullscreen, offline coordinators | Android integration tests |
| A7 | AndroidWebViewAdapter, PermissionCoordinator | Settings inspection and security matrix |
| A8 | ThemeCatalog, TrackerPolicy, Compose semantics | Asset/vector, exception, and accessibility tests |
| A9 | Startup path, Baseline Profile, benchmark module | Physical-device release-like measurements |
| A10 | Fixture, diagnostic types, CI/release tasks | Full gate and redaction assertions |
