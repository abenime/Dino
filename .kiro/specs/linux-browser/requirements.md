# Requirements Document

## Introduction

This specification covers the Linux app in `apps/linux`. It reuses the trusted Svelte interface from `apps/desktop` and replaces the Tauri/WebView2 host with Electron, because Ubuntu's WebKitGTK cannot make video calls. The Linux app follows the Windows reference behavior for the `GAME -> TRANSFORMATION -> BROWSER` flow, omnibox decisions, tracker matching, and themes. It keeps its own process, permission, download, and packaging code.

## Glossary

- **Shell:** The trusted local Dino interface served from the single `dino-app://shell` origin.
- **Page view:** An Electron view that shows one remote page, with no Node.js, no preload bridge, and no link to the shell.
- **Sleeping tab:** A tab whose page view was unloaded and which restores history, scroll position, and most form text when opened.
- **Permission gate:** The single decision point for camera, microphone, screen sharing, and every other site permission.
- **Download gate:** The single decision point that asks the user before a download writes any file.
- **Package check:** A build-time assertion that the `.deb` has the expected files, sandbox helper mode, desktop entry, and metadata.

## Requirements

### Requirement 1: Isolated shell and page views (L1)

**User Story:** As a Linux user, I want websites kept away from Dino's own interface so that a hostile page cannot run commands on my computer.

#### Acceptance Criteria

1. WHEN a page view is created THE Linux app SHALL enable the Chromium sandbox and context isolation and SHALL disable Node.js integration for it.
2. WHEN a page asks to reach Dino, Node.js, a local file, or a Dino-internal page THE Linux app SHALL refuse the request.
3. WHEN the shell sends a command THE Linux app SHALL accept it only from the top frame of the shell origin and SHALL refuse unknown commands.
4. WHEN a command argument is a tab identifier, URL, or string THE Linux app SHALL validate type, form, and length before using it.

### Requirement 2: Navigation and external-scheme policy (L2)

**User Story:** As a user, I want unsafe addresses refused so that typing or clicking a link cannot run code or open files.

#### Acceptance Criteria

1. WHEN a navigation target is not an `https` or `http` address or a bundled Dino page THE Linux app SHALL refuse it.
2. WHEN a certificate error occurs THE Linux app SHALL cancel the load and SHALL show an explanation with a safe recovery action.
3. WHEN a page tries to open a popup without a user click THE Linux app SHALL block it.
4. WHEN a page requests an external scheme THE Linux app SHALL pass only an allowlisted scheme to the operating system.

### Requirement 3: Permissions and calls (L3)

**User Story:** As a user, I want to approve or deny camera, microphone, and screen sharing so that sites never record me without asking.

#### Acceptance Criteria

1. WHEN a site requests a permission THE Linux app SHALL deny it unless the user allows it for the exact requesting origin and the active tab.
2. WHEN the user denies a request THE Linux app SHALL respect the denial and SHALL stop the same site from asking repeatedly.
3. WHEN the user cancels the screen-sharing picker THE Linux app SHALL share nothing.
4. WHEN a tab is on a call or playing sound THE Linux app SHALL keep it awake and SHALL keep the call running while a Dino menu is open.

### Requirement 4: Downloads, private tabs, and local data (L4)

**User Story:** As a user, I want downloads and private tabs to behave safely so that files do not land unasked and private pages leave nothing behind.

#### Acceptance Criteria

1. WHEN a download starts THE Linux app SHALL ask the user before it continues and SHALL leave no file behind after a cancellation.
2. WHEN a download file name is unsafe THE Linux app SHALL sanitize it so it cannot leave the chosen folder and SHALL never run the file automatically.
3. WHEN a private tab is open THE Linux app SHALL keep it separate from normal cookies and SHALL not save it in the session.
4. WHEN a private tab closes THE Linux app SHALL discard its data.

### Requirement 5: Tabs, split view, and tracker blocking (L5)

**User Story:** As a user, I want tabs and split view to stay light and predictable so that the browser remains responsive.

#### Acceptance Criteria

1. WHEN a session is restored THE Linux app SHALL load only the tab on screen and SHALL load other tabs when the user opens them.
2. WHEN a tab sleeps THE Linux app SHALL fully unload its page view and SHALL restore its history, scroll position, and most form text when it wakes.
3. WHEN split view is on THE Linux app SHALL show two live pages that never overlap, with menus drawn above both.
4. WHEN a request matches a tracker host rule THE Linux app SHALL block it using a prebuilt in-memory match and SHALL show the blocked count without running Dino code per request.

### Requirement 6: Packaging and release honesty (L6)

**User Story:** As a user and a judge, I want an installable package and accurate claims so that I know what Linux support actually covers.

#### Acceptance Criteria

1. WHEN the package script runs THE Linux app SHALL build a `.deb` and SHALL stop if any package check fails.
2. WHEN the `.deb` is installed THE Linux app SHALL set the Chromium sandbox helper mode and register a desktop entry that supports the default-browser setting.
3. WHEN public text describes Linux support THE project SHALL list unsupported items, including extensions, account sync, saved passwords, and Widevine video.
4. WHEN Electron publishes a security update THE project SHALL document that users need a new `.deb`, because the app does not update itself.
