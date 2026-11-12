# Requirements Document

## Introduction

The Windows browser is Dino's reference implementation and first complete product slice. It combines an original first-launch pixel runner and bounded awakening with a trusted local Svelte/Tauri shell, a Rust native boundary, and separate unprivileged child webviews backed by the maintained Evergreen WebView2 Runtime. These requirements define observable behavior, not a custom browser engine.

## Glossary

- **Windows client:** The packaged Dino application for supported Windows desktop systems.
- **Browser chrome:** Controls in the trusted local Svelte/Tauri shell, including the omnibox, tabs, navigation, menus, and dialogs.
- **Engine:** The Evergreen WebView2 Runtime and each remote Tauri child-webview resource.
- **Awakening:** The one-time transition from the score-100 game state to the browser.
- **Regular profile:** The durable browsing profile and Dino-managed regular data stores.
- **Private session:** A session that avoids Dino-managed durable history and uses the strongest practical ephemeral engine profile documented by the client.
- **Shared contract:** A versioned file under `shared/` and its normative golden vectors.
- **Local new-tab page:** Bundled content mapped to a controlled application origin.
- **Site permission:** A page request for a privileged capability such as camera, microphone, location, notifications, clipboard, fullscreen, or file selection.

## Requirements

### Requirement 1: Supported Windows shell and shared inputs (W1)

**User Story:** As a Windows user, I want Dino to behave like a platform-integrated, maintainable application so that installation, accessibility, updates, and troubleshooting are predictable.

#### Acceptance Criteria

1. WHEN the Windows client is built for release THE Windows client SHALL use a trusted local Svelte/TypeScript shell, a Rust/Tauri native boundary, separate WebView2-backed child views for remote pages, and the supported WebView2 distribution strategy declared by the package.
2. WHEN the Windows client starts THE Windows client SHALL load only supported versions of bundled theme, tracker, and golden-vector contracts and SHALL fall back to validated bundled defaults after a contract error.
3. WHEN a shared artifact path is resolved THE Windows client SHALL keep resolution within the packaged shared-resource boundary.
4. WHEN package identity or runtime prerequisites are unavailable THE Windows client SHALL show an actionable compatibility message without attempting an unsafe partial startup.
5. WHEN app version information is requested THE Windows client SHALL display the application version, source revision, shared schema versions, and WebView2 runtime version without exposing browsing data.

### Requirement 2: First launch, runner, and awakening (W2)

**User Story:** As a first-time user, I want a short accessible game and striking transformation so that Dino's costume is memorable without delaying future browsing.

#### Acceptance Criteria

1. WHEN Dino has no completed-onboarding record THE Windows client SHALL show an interactive runner frame before initializing nonessential features.
2. WHEN the runner score remains below 100 THE Windows client SHALL remain in `GAME` and SHALL not persist onboarding completion.
3. WHEN the runner score first reaches or exceeds 100 THE Windows client SHALL enter `TRANSFORMATION` exactly once, stop score mutation, and complete the visual sequence within 1,500 milliseconds.
4. WHILE reduced motion is enabled THE Windows client SHALL replace the lunge/glitch sequence with a short crossfade while preserving the same state transitions.
5. WHEN the browser becomes interactive after the awakening THE Windows client SHALL enter `BROWSER` before persisting onboarding completion.
6. IF the transition fails or the process terminates before browser reveal THEN THE Windows client SHALL recover to a playable game or safe browser state without a false completion record.
7. WHEN a returning user launches Dino THE Windows client SHALL skip the runner unless the user explicitly requests **Replay awakening**.

### Requirement 3: Omnibox and navigation (W3)

**User Story:** As a user, I want one predictable address and search field so that I can reach sites safely with the keyboard, mouse, or touch.

#### Acceptance Criteria

1. WHEN omnibox input matches a valid HTTP or HTTPS URL THE Windows client SHALL navigate to its normalized URL according to the shared omnibox vectors.
2. WHEN omnibox input is a valid DNS-like host without a scheme THE Windows client SHALL default to HTTPS.
3. WHEN omnibox input is loopback or an IP literal without a scheme THE Windows client SHALL apply the local-development HTTP behavior in the shared omnibox vectors.
4. WHEN omnibox input is not a URL or host THE Windows client SHALL encode it as a query for the selected search provider without sending partial text before submission.
5. WHEN omnibox input has a blocked scheme, unsupported explicit scheme, control character, empty value, or excessive length THE Windows client SHALL refuse navigation and explain the validation category.
6. WHEN navigation state changes THE Windows client SHALL update back, forward, reload/stop, title, security indicator, and displayed origin from the active tab only.
7. WHEN a redirect or popup requests navigation THE Windows client SHALL pass it through the same scheme and external-launch policy as a typed navigation.

### Requirement 4: Tabs and engine lifecycle (W4)

**User Story:** As a user, I want responsive tabs that recover from memory and renderer failures so that multi-page browsing remains dependable.

#### Acceptance Criteria

1. WHEN the user creates, selects, reorders, duplicates, or closes a tab THE Windows client SHALL update one authoritative tab model before reflecting the change in the UI.
2. WHEN the final regular tab closes THE Windows client SHALL keep one safe new tab instead of exiting or displaying an ownerless engine view.
3. WHEN a background tab exceeds the measured live-engine budget THE Windows client SHALL suspend an eligible least-recently-used tab while retaining its title, URL, and restorable state.
4. WHEN a suspended tab is selected THE Windows client SHALL restore or reload it with visible progress and without blocking tab-strip input.
5. WHEN a renderer process fails THE Windows client SHALL contain the failure to affected tabs and present one explicit reload action without an automatic reload loop.
6. WHEN the application window closes normally THE Windows client SHALL persist only regular-session restoration metadata allowed by settings and SHALL dispose every owned engine controller.

### Requirement 5: History, bookmarks, settings, and private sessions (W5)

**User Story:** As a user, I want useful local records and an honestly described private mode so that I control what Dino retains.

#### Acceptance Criteria

1. WHEN a committed top-level regular navigation succeeds THE Windows client SHALL record bounded history metadata without recording blocked, failed, local-app, or private navigation.
2. WHEN the user adds, edits, searches, or deletes a bookmark THE Windows client SHALL persist the change transactionally and preserve a normalized URL plus user-facing title.
3. WHEN a private session is active THE Windows client SHALL avoid durable Dino-managed history, search recents, tab restoration, thumbnails, and permission decisions.
4. WHEN the user closes the final private window THE Windows client SHALL dispose private engine resources and clear app-owned in-memory private records.
5. WHEN the user requests browsing-data deletion THE Windows client SHALL clear selected app-owned and supported engine-owned categories and report success or failure for each category.
6. WHEN settings are changed THE Windows client SHALL validate and persist only explicit choices, including theme, search provider, startup behavior, motion, sound, protection, and history retention.
7. WHEN private-mode information is shown THE Windows client SHALL state that private browsing limits Dino's records but does not provide anonymity.

### Requirement 6: Browser fundamentals and operating-system integration (W6)

**User Story:** As a user, I want downloads, uploads, sharing, page search, and display controls so that Dino can handle normal browsing tasks.

#### Acceptance Criteria

1. WHEN a page initiates a download THE Windows client SHALL show the source origin, sanitized filename, type, size when known, destination flow, progress, and a cancellable outcome.
2. WHEN a page requests a file THE Windows client SHALL use the operating-system picker and expose only user-selected file handles to that request.
3. WHEN the user invokes find-in-page THE Windows client SHALL provide match count, next/previous controls, and a clear close action tied to the active tab.
4. WHEN the user invokes share, copy-link, print, zoom, source-view alternatives, or open-externally THE Windows client SHALL expose only supported actions and handle operating-system cancellation safely.
5. WHEN a site requests fullscreen THE Windows client SHALL identify the requesting origin, provide a persistent exit gesture, and restore browser chrome on exit or tab change.
6. WHEN a page is offline THE Windows client SHALL show a local recovery surface with retry and an optional runner that does not alter onboarding completion.

### Requirement 7: Security-sensitive web behavior (W7)

**User Story:** As a user, I want unsafe page behavior contained and privileged actions placed under my control.

#### Acceptance Criteria

1. WHEN WebView2 reports a TLS certificate error THE Windows client SHALL cancel navigation and show a non-bypassable error with the affected origin.
2. WHEN active mixed content or an omnibox `javascript:`, `data:`, or `file:` request is encountered THE Windows client SHALL block it without weakening policy for later navigations.
3. WHEN a site requests a privileged capability THE Windows client SHALL bind the request to the exact origin and active tab, default to deny, and require an informed user action.
4. WHEN a permission request belongs to a hidden, navigated-away, closed, or otherwise stale tab THE Windows client SHALL deny it.
5. WHEN a page requests an external protocol THE Windows client SHALL allow only reviewed schemes, show normalized destination context, require user confirmation, and handle missing handlers safely.
6. WHEN a page sends a web message THE Windows client SHALL accept it only from a controlled local origin through a typed, size-bounded message contract.
7. WHEN the release package runs THE Windows client SHALL keep developer tools, remote debugging, unrestricted file access, and general native script bridges disabled.

### Requirement 8: Themes, protection, and accessibility (W8)

**User Story:** As a user, I want Dino's visual identity and optional protection without losing readability, accessibility, or site compatibility.

#### Acceptance Criteria

1. WHEN the user selects one of the five shared themes THE Windows client SHALL apply its semantic accessible shell color tokens and matching decorative asset without making web content inherit browser-chrome colors.
2. WHEN a theme is rendered THE Windows client SHALL preserve pixel edges at integer scales and SHALL expose meaningful shell labels rather than relying on SVG text alternatives for controls.
3. WHEN tracker protection is enabled THE Windows client SHALL classify request hostnames according to the shared policy and vectors without disk or network work in the interception callback.
4. WHEN a request is blocked THE Windows client SHALL retain a bounded per-tab count and matched category without logging the full private URL.
5. WHEN the user disables protection for a site THE Windows client SHALL scope the exception to the canonical site, explain the effective state, and allow immediate reload.
6. WHEN keyboard or assistive technology is used THE Windows client SHALL provide logical focus order, visible focus, named controls, announced tab/permission state, and no keyboard trap.
7. WHILE high contrast, text scaling, reduced motion, or reduced transparency is active THE Windows client SHALL prioritize system accessibility settings over decorative theme effects.

### Requirement 9: Performance and resource behavior (W9)

**User Story:** As a user on ordinary hardware, I want the browser shell to start and respond quickly without draining resources for decorative work.

#### Acceptance Criteria

1. WHEN measured as a packaged release build on declared reference hardware THE Windows client SHALL meet the startup, first-frame, transition, tab-switch, input, and frame budgets in `docs/PERFORMANCE.md` or carry an approved time-bounded waiver.
2. WHEN normal browsing is visible THE Windows client SHALL stop awakening animation loops and decorative overlays above the web surface.
3. WHEN history, bookmarks, downloads, or tabs exceed one viewport THE Windows client SHALL virtualize their list presentation and avoid eager thumbnail or record loading.
4. WHEN a tracker decision is required THE Windows client SHALL use an immutable in-memory lookup and perform no synchronous file or network I/O.
5. WHEN cancellation or window closure occurs THE Windows client SHALL stop obsolete initialization, thumbnail, navigation-adjacent, and persistence work.
6. WHEN performance evidence is produced THE Windows client SHALL report release configuration, device, OS, WebView2 version, iterations, p50, p95, failures, and source revision.

### Requirement 10: Diagnostics, tests, and release readiness (W10)

**User Story:** As a maintainer, I want deterministic tests and privacy-safe diagnostics so that regressions can be found without collecting browsing activity.

#### Acceptance Criteria

1. WHEN Windows domain behavior is tested THE Windows client SHALL run every shared omnibox, tracker, and awakening golden vector.
2. WHEN an integration test needs web content THE Windows client SHALL use a deterministic local fixture for navigation, permissions, downloads, crashes, and offline behavior.
3. WHEN diagnostics are disabled THE Windows client SHALL send no Dino-owned telemetry or periodic background network request.
4. WHEN a local diagnostic event is recorded THE Windows client SHALL omit private-tab URLs, URL query/fragment data, form values, file paths, and user content.
5. WHEN the release candidate is evaluated THE Windows client SHALL pass locked restore, release build, static analysis, unit, integration, accessibility, package-install, security, and performance gates.
6. IF a mandatory gate fails THEN THE Windows client SHALL not be labeled releasable unless the release process records an explicit bounded waiver allowed by the release specification.
