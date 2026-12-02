# Implementation Plan

## Overview

Build the Linux app in small slices on top of the Windows reference shell. Each slice keeps its security checks and end-to-end coverage. The Linux app claims only what the headless end-to-end run and the package checks show.

## Tasks

- [x] 1. Host the desktop shell in Electron
  - [x] 1.1 Start Electron, load the shell from `dino-app://shell`, and build with pinned versions.
    - _Evidence: `npm run validate` in apps/linux passed type checks, 17 unit tests, build, and the headless end-to-end run on 2026-12-02._
  - [x] 1.2 Keep the shell see-through so calls and video stay visible behind menus.
    - _Evidence: End-to-end checks "page is on top normally", "menu opens above the live page", and "call keeps playing while a menu is open" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L1.1, L1.3_

- [x] 2. Isolate page views from the shell
  - [x] 2.1 Create each page view with the sandbox on, context isolation on, and Node.js off.
    - _Evidence: End-to-end checks "website cannot reach Dino or Node" and "sandbox is on for the interface" passed on 2026-12-02._
  - [x] 2.2 Validate and refuse unknown or malformed shell commands.
    - _Evidence: End-to-end check "unknown commands are refused" and the policy unit tests passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L1.1, L1.2, L1.3, L1.4_

- [x] 3. Enforce navigation and popup policy
  - [x] 3.1 Refuse unsafe addresses and unsafe schemes.
    - _Evidence: End-to-end check "unsafe addresses are refused" and `policy.test.ts` passed on 2026-12-02._
  - [x] 3.2 Block popups without a click and lock down allowed sign-in popups.
    - _Evidence: End-to-end checks "popup without a click is blocked" and "popup is locked down too" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L2.1, L2.3, L2.4_

- [x] 4. Handle load failures and certificate errors
  - [x] 4.1 Cancel certificate errors and explain failed loads with a safe recovery.
    - _Evidence: End-to-end checks "failed page explains the problem" and "working page shows after an error" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L2.2_

- [x] 5. Gate permissions and calls
  - [x] 5.1 Deny by default, bind to origin and active tab, and stop repeated asking after a denial.
    - _Evidence: End-to-end checks "denied permission is respected" and "a site cannot keep asking after no" passed on 2026-12-02._
  - [x] 5.2 Support camera, microphone, and screen sharing with a picker that shares nothing when cancelled.
    - _Evidence: End-to-end checks "video call sends real picture and sound" and "cancelled screen sharing shares nothing" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L3.1, L3.2, L3.3, L3.4_

- [x] 6. Gate downloads and private tabs
  - [x] 6.1 Ask before a download, sanitize names, and clean up after a cancellation.
    - _Evidence: End-to-end checks "download asks first, above the live page", "file name cannot leave the folder", and "cancelled download leaves nothing behind" passed on 2026-12-02._
  - [x] 6.2 Separate private tabs from normal cookies, keep them out of the session, and discard them on close.
    - _Evidence: End-to-end checks "private tab cannot see normal cookies", "private tab is never saved", and "private data is gone after closing" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L4.1, L4.2, L4.3, L4.4_

- [x] 7. Keep tabs light and add split view and tracker blocking
  - [x] 7.1 Load only the visible tab on restore and unload sleeping tabs with state restoration.
    - _Evidence: End-to-end checks "only the tab on screen is loaded", "sleeping tab is fully unloaded", and "woken tab keeps its form, scroll, and history" passed on 2026-12-02._
  - [x] 7.2 Show two live pages in split view and block tracker hosts with a prebuilt in-memory rule list.
    - _Evidence: End-to-end checks "split pages never overlap", "tracker is blocked", and "blocked count shows" passed on 2026-12-02._
  - _Evidence: `npm run validate` in apps/linux passed with 17 unit tests and 76 headless end-to-end checks on 2026-12-02._
  - _Requirements: L5.1, L5.2, L5.3, L5.4_

- [ ] 8. Package, install, and document the Linux app
  - [x] 8.1 Build the `.deb`, run package checks, and verify install and default-browser registration on an Ubuntu machine.
    - _Evidence: `npm run package` in apps/linux passed every package check on 2026-12-02, and the installed package on the developer PC has a desktop entry handling http and https. The owner also reports using the installed app._
  - [x] 8.2 Keep the README unsupported-feature list and Electron update notice accurate.
    - _Evidence: `apps/linux/README.md` lists the unsupported features and the Electron update notice, and they match the app code reviewed on 2026-12-02._
  - [ ] 8.3 Verify removal and a fresh install on a clean Ubuntu or Debian machine.
  - _Requirements: L6.1, L6.2, L6.3, L6.4_
