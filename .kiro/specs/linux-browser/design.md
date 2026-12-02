# Design Document

## Overview

The Linux app wraps the Windows reference interface in Electron. `apps/linux/src/main.ts` starts the app and checks every shell command. Each remote page runs in its own sandboxed view managed by `tabs.ts`. Policy that does not need Electron lives in `policy.ts` so unit tests can cover it directly.

## Goals and Non-Goals

### Goals

- Show the same shell, runner, awakening, and browser fundamentals as Windows.
- Keep video calls working, which WebKitGTK cannot do on Ubuntu.
- Keep every security decision in a small number of testable places.

### Non-Goals

- Extensions, account sync, saved passwords, autofill, Widevine video, and in-app updates.
- A custom browser engine or a fork of Chromium.
- Sharing runtime code with the Windows or Android apps beyond the shell and the `shared/` contracts.

## Architecture

```text
apps/desktop Svelte shell (dino-app://shell, sandboxed, see-through)
        | validated commands, top frame only
apps/linux/src/main.ts  -> tabs.ts -> page views (sandbox, no Node.js, no preload)
                        -> permissions.ts, downloads.ts, policy.ts
Electron 45 / Chromium -> Ubuntu 22.04+ or Debian 12+ (.deb)
```

The shell stays see-through and moves above the page only while a menu or dialog is open, so calls and video keep showing.

## Components and Interfaces

| Component | Responsibility |
| --- | --- |
| `main.ts` | App start, window, certificate handling, command validation |
| `tabs.ts` | Page views, layout, popups, full screen, sleeping tabs, tracker blocking |
| `permissions.ts` | The permission gate for camera, microphone, screen sharing, and other requests |
| `downloads.ts` | The download gate: ask first, sanitize names, cancel cleanly |
| `policy.ts` | URL, scheme, file-name, shortcut, and tracker-pattern rules without Electron types |
| `e2e/main.cjs` | Drives the real app headlessly, including a WebRTC call |
| `scripts/package.mjs` | Builds the `.deb` and runs package checks |

## Data Models

- Tab state: identifier, URL, title, private flag, sleeping flag, and saved page state, bounded in count and length.
- Session file: normal tabs only. Private tabs are never written.
- Tracker patterns: derived from `shared/blocklists` at build time and kept in memory.

## Error Handling

Expected failures return typed refusals: an unsafe address, an unknown command, a denied permission, or a cancelled download. A load error shows a readable page with a safe retry. A crashed shell restarts with its tabs. A renderer failure does not loop automatically.

## Security

Page views use Chromium's sandbox, context isolation, and no Node.js. Only the top page of the shell origin can send commands. Certificate errors are cancelled, and permissions default to deny. Downloads need consent, and file names are sanitized. The release app has no remote debugging.

## Performance

A restored session loads one tab. Sleeping tabs unload fully. Tracker matching uses Chromium's own URL filter. No measured speed claim is made for Linux until release-build evidence exists under the performance steering rule.

## Testing Strategy

- Unit tests (Vitest) cover `policy.ts` and file handling.
- `npm run test:app` drives the real Electron app headlessly through 76 checks that cover isolation, tabs, popups, downloads, calls, permissions, sleeping tabs, split view, private tabs, and shutdown.
- `npm run package` builds the `.deb` and runs the package checks.
- GitHub Actions only builds the package. It runs no tests, so checks run locally.

## Requirements Traceability

| Requirement | Primary components | Verification |
| --- | --- | --- |
| L1 | `main.ts`, `tabs.ts` | End-to-end isolation checks |
| L2 | `policy.ts`, `main.ts`, `tabs.ts` | Unit tests and end-to-end address, popup, and error checks |
| L3 | `permissions.ts`, `tabs.ts` | End-to-end call, denial, and screen-share checks |
| L4 | `downloads.ts`, `policy.ts`, `tabs.ts` | End-to-end download and private-tab checks |
| L5 | `tabs.ts` | End-to-end sleep, split-view, and tracker checks |
| L6 | `scripts/package.mjs`, `README.md` | Package checks and documentation review |
