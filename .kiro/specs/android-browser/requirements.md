# Requirements Document

## Introduction

The Android browser is Dino's native companion to the Windows reference client. It consumes the same shared themes and normative behavior vectors while using Jetpack Compose, a lifecycle-owned Android System WebView boundary, and Android storage, permission, download, and scheduling APIs. These requirements prioritize parity in observable policy rather than identical platform UI or engine internals.

## Glossary

- **Android client:** The Dino application package for the supported Android API and device range declared by its app-local build.
- **System WebView:** The installed Android System WebView provider used to render web content.
- **Browser chrome:** Native Compose controls and dialogs surrounding web content.
- **WebView host:** The single platform boundary that creates, attaches, pauses, resumes, and destroys a WebView.
- **Activity generation:** A token that changes when a tab/activity navigation or lifecycle owner becomes stale.
- **Awakening:** The first-launch score-100 transition from the runner to browser chrome.
- **Private session:** A session that avoids Dino-managed durable records and discloses the verified isolation limits of the device's WebView implementation.
- **Shared contract:** A versioned file under `shared/` and its normative golden vectors.
- **Site permission:** A web request that may require both a WebView decision and an Android runtime permission.
- **Reference device:** A declared physical device used for release-like correctness and performance evidence.

## Requirements

### Requirement 1: Native application and compatibility (A1)

**User Story:** As an Android user, I want Dino to fit platform lifecycle and accessibility behavior so that it remains reliable across devices and system WebView updates.

#### Acceptance Criteria

1. WHEN the Android client is built for release THE Android client SHALL use native Jetpack Compose browser chrome and Android System WebView through one reviewed host boundary.
2. WHEN the Android client starts THE Android client SHALL verify required WebView capabilities and present an actionable safe state when the provider is missing, disabled, or unsupported.
3. WHEN shared resources are decoded THE Android client SHALL accept only supported schema versions, bounded values, known IDs, and packaged paths.
4. WHEN an activity, process, configuration, or saved-state recreation occurs THE Android client SHALL restore only valid logical state and SHALL never reuse a WebView owned by a destroyed lifecycle.
5. WHEN version information is requested THE Android client SHALL show app version, source revision, shared schema versions, Android version, and WebView provider version without browsing data.

### Requirement 2: Runner and awakening parity (A2)

**User Story:** As a first-time Android user, I want the same memorable Dino unlock with touch-friendly controls and accessible alternatives.

#### Acceptance Criteria

1. WHEN no completed-onboarding record exists THE Android client SHALL render a playable runner frame before starting nonessential database or network work.
2. WHEN the user taps, holds, or uses an equivalent accessible action THE Android client SHALL provide deterministic jump/duck input with visible and announced instructions.
3. WHEN the score remains below 100 THE Android client SHALL remain in `GAME` without persisting completion.
4. WHEN the score first reaches or exceeds 100 THE Android client SHALL enter `TRANSFORMATION` exactly once and complete the bounded effect within 1,500 milliseconds.
5. WHILE system or app reduced motion is enabled THE Android client SHALL use a short crossfade with no lunge, camera-like shake, or rapid flashing.
6. WHEN browser chrome becomes interactive THE Android client SHALL enter `BROWSER` before writing onboarding completion to DataStore.
7. IF activity loss, process death, or rendering failure interrupts the transition THEN THE Android client SHALL recover without a false completion record.

### Requirement 3: Omnibox, navigation, and intents (A3)

**User Story:** As an Android user, I want safe, consistent address/search behavior and explicit app handoffs.

#### Acceptance Criteria

1. WHEN submitted input matches a valid HTTP or HTTPS URL THE Android client SHALL navigate according to the shared omnibox vectors.
2. WHEN submitted input is a valid DNS-like host without a scheme THE Android client SHALL default to HTTPS.
3. WHEN submitted input is loopback or an IP literal THE Android client SHALL apply the shared local-development routing behavior.
4. WHEN submitted input is ordinary text THE Android client SHALL encode a query for the selected search provider without transmitting suggestions by default.
5. WHEN input contains a blocked scheme, unsupported explicit scheme, control character, empty value, or excessive length THE Android client SHALL reject it with a category-specific accessible message.
6. WHEN a page, redirect, popup, or Android app link requests navigation THE Android client SHALL apply one navigation and external-intent policy before acting.
7. WHEN an external intent is eligible THE Android client SHALL require a user-visible handoff, constrain intent resolution, remove unsafe extras, and handle no matching activity safely.

### Requirement 4: Tabs, WebView ownership, and process state (A4)

**User Story:** As an Android user, I want tabs to stay responsive through rotation, backgrounding, memory pressure, and renderer failure.

#### Acceptance Criteria

1. WHEN a tab is created, selected, reordered, duplicated, or closed THE Android client SHALL update one authoritative tab state before changing attached WebView content.
2. WHEN a WebView is attached THE Android client SHALL bind it to one tab and one current lifecycle owner and SHALL detach/destroy it through explicit lifecycle operations.
3. WHEN the app backgrounds THE Android client SHALL pause eligible WebViews, timers, media, and game rendering without blocking process lifecycle callbacks.
4. WHEN memory pressure crosses a measured threshold THE Android client SHALL evict eligible least-recently-used background WebViews while retaining bounded logical restoration data.
5. WHEN an evicted tab is selected THE Android client SHALL recreate and restore or reload it with progress while chrome input remains responsive.
6. WHEN a renderer becomes unresponsive or terminates THE Android client SHALL isolate affected tabs and provide close or explicit reload actions without a loop.
7. WHEN the final regular tab closes THE Android client SHALL create one safe local new tab.

### Requirement 5: Local data and private-session honesty (A5)

**User Story:** As an Android user, I want useful local history and bookmarks with clear control over retention and private-mode limitations.

#### Acceptance Criteria

1. WHEN a committed eligible regular top-level navigation succeeds THE Android client SHALL write bounded history metadata through Room outside the UI thread.
2. WHEN bookmarks are created, edited, searched, or removed THE Android client SHALL apply transactional validated changes and expose deterministic ordering.
3. WHEN a private session is active THE Android client SHALL avoid durable Dino-managed history, search recents, restoration records, thumbnails, and remembered permissions.
4. WHEN private browsing is offered on a device THE Android client SHALL disclose the tested cookie, cache, process, download, and operating-system record limitations for that implementation.
5. WHEN the final private session closes THE Android client SHALL destroy app-owned in-memory records and invoke every supported private WebView cleanup operation without claiming unsupported erasure.
6. WHEN selected browsing data is cleared THE Android client SHALL coordinate Room, DataStore categories, and supported WebView APIs and report each category outcome.
7. WHEN DataStore or Room migration fails THE Android client SHALL preserve recoverable source data and present a safe recovery path rather than silently deleting it.

### Requirement 6: Android browser integrations (A6)

**User Story:** As an Android user, I want normal browser tasks to use familiar system surfaces and remain under my control.

#### Acceptance Criteria

1. WHEN a page requests a file upload THE Android client SHALL use the Activity Result APIs and expose only user-selected content URIs with the narrowest required temporary grants.
2. WHEN a user accepts a download THE Android client SHALL use a reviewed Android download path, sanitize metadata, show progress/status, and never auto-open an executable payload.
3. WHEN the user shares or opens a page externally THE Android client SHALL build a minimal explicit chooser intent without private referrer or unrelated extras.
4. WHEN find-in-page, zoom, desktop mode, reload/stop, back/forward, or pull-to-refresh is invoked THE Android client SHALL apply the command to the current tab and expose current state accessibly.
5. WHEN a site requests fullscreen THE Android client SHALL show an exit affordance, respect system bars/insets, and restore chrome on exit, navigation, backgrounding, or tab change.
6. WHEN network loading fails THE Android client SHALL show a controlled local offline surface with retry and an optional runner that cannot modify onboarding completion.
7. WHEN back navigation is requested THE Android client SHALL apply a documented order across dialogs, fullscreen, in-page history, tab state, and activity exit.

### Requirement 7: WebView and permission security (A7)

**User Story:** As an Android user, I want site capabilities and unsafe content constrained by browser and operating-system controls.

#### Acceptance Criteria

1. WHEN a TLS certificate error occurs THE Android client SHALL call the cancellation path and show a non-bypassable origin-specific error.
2. WHEN WebView settings are created THE Android client SHALL deny active mixed content, unnecessary file/content access, unsafe universal file access, and release debugging.
3. WHEN a site requests camera, microphone, geolocation, notifications, clipboard, protected media, or another privileged capability THE Android client SHALL bind it to exact origin, tab, navigation generation, and activity generation.
4. WHEN an Android runtime permission is also needed THE Android client SHALL request it only after a current site request and SHALL grant the site no broader capability than both decisions allow.
5. WHEN the requesting tab becomes hidden, navigates, closes, or loses its activity owner THE Android client SHALL deny or cancel the stale site request.
6. WHEN page JavaScript communicates with the app THE Android client SHALL expose no general JavaScript interface and SHALL accept typed bounded messages only from the controlled local origin.
7. WHEN Safe Browsing or an equivalent supported engine security feature is available THE Android client SHALL enable it and handle its warning callbacks without silently bypassing protection.

### Requirement 8: Themes, tracker policy, and accessibility (A8)

**User Story:** As an Android user, I want Dino's costume and optional protection to respect my device settings and site compatibility.

#### Acceptance Criteria

1. WHEN a shared theme is selected THE Android client SHALL map its semantic colors to native Compose roles and its decoration to the matching passive SVG.
2. WHEN assets are rendered THE Android client SHALL preserve crisp integer scaling where layout permits and SHALL not embed shared SVG as an active web document.
3. WHEN tracker protection is enabled THE Android client SHALL classify canonical request hosts according to shared vectors using a preloaded immutable structure.
4. WHEN a tracker rule matches THE Android client SHALL expose a bounded category/count explanation and apply a canonical per-site exception after matching.
5. WHEN TalkBack, keyboard navigation, switch access, large text, display scaling, high contrast, reduced motion, or reduced transparency affects the UI THE Android client SHALL preserve named controls, logical focus, readable content, and reachable actions.
6. WHEN a decorative palette conflicts with system accessibility or minimum native contrast THE Android client SHALL use the accessible native override.
7. WHEN the app is idle on a local new-tab page THE Android client SHALL run no decorative frame loop or periodic Dino-owned network request.

### Requirement 9: Performance, energy, and memory (A9)

**User Story:** As an Android user, I want Dino to feel quick and avoid needless battery or memory use on non-flagship hardware.

#### Acceptance Criteria

1. WHEN measured on declared physical reference devices with release-like builds THE Android client SHALL meet the budgets in `docs/PERFORMANCE.md` or carry an approved time-bounded waiver.
2. WHEN baseline profiles are generated THE Android client SHALL cover returning startup, first game frame, browser reveal, omnibox submission, and tab switch paths from release code.
3. WHEN normal browsing begins THE Android client SHALL stop game/transition render loops and release effect-only graphics resources.
4. WHEN request interception occurs THE Android client SHALL perform no synchronous disk, database, or network access.
5. WHEN background maintenance is scheduled THE Android client SHALL use bounded platform scheduling constraints and SHALL not poll while idle.
6. WHEN performance results are reported THE Android client SHALL include device, Android build, WebView provider, app build/source, thermal/power setup, iterations, p50, p95, failures, and memory scenario.

### Requirement 10: Testing and release integration (A10)

**User Story:** As a maintainer, I want Android behavior verified across platform boundaries so that shared parity does not hide lifecycle-specific defects.

#### Acceptance Criteria

1. WHEN Android domain tests run THE Android client SHALL execute every shared omnibox, tracker, and awakening vector.
2. WHEN WebView integration tests run THE Android client SHALL use deterministic local content for redirects, TLS, mixed content, permissions, downloads, uploads, fullscreen, offline, and renderer recovery.
3. WHEN lifecycle tests run THE Android client SHALL cover rotation, recreation, process restoration, background/foreground, memory callbacks, stale Activity Results, and late WebView callbacks.
4. WHEN diagnostics are disabled THE Android client SHALL send no Dino-owned analytics, crash upload, or periodic background traffic.
5. WHEN a diagnostic record is created THE Android client SHALL exclude private URLs, query/fragment data, form content, selected file names/URIs, and stable cross-install identifiers.
6. WHEN a release candidate is promoted THE Android client SHALL pass locked restore, unit, lint/static analysis, Compose UI, instrumentation, accessibility, security, baseline-profile, benchmark, package, and clean-device install gates.
