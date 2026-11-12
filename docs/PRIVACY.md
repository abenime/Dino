# Privacy

## Product position

Dino is designed to browse without an account, bundled advertising, or analytics enabled by default. This document is the release target for both existing clients. The root shared foundation itself processes no browsing data, and no app build may rely on this document as proof until its observed network, storage, permission, and private-session behavior passes the release review.

A browser cannot make a user anonymous. Websites, search providers, network operators, the platform web engine, and the operating system may observe activity. Private browsing limits Dino's own durable records; it does not promise network anonymity, fingerprint resistance, or perfect cookie isolation beyond the guarantees of the selected platform engine.

## Data inventory

| Data | Purpose | Default location | Default retention |
| --- | --- | --- | --- |
| Settings and onboarding state | Preserve explicit choices | Local app storage | Until reset or uninstall |
| Bookmarks | User-requested saved pages | Local database | Until deleted |
| Regular history | Back/forward and history UI | Local database | Until configured expiry or deletion |
| Private history | In-session navigation only | Memory where platform permits | Destroyed when the private session closes |
| Cookies and web storage | Website functionality | Platform web-engine profile | Per engine/site policy; clearable in settings |
| Permission decisions | Remember explicit site choices | Local scoped store | Until changed, cleared, or expired |
| Download records | Show user-initiated downloads | Local metadata plus chosen files | Until cleared; downloaded files remain user-owned |
| Crash/performance diagnostics | Troubleshooting | None unless the user opts in | Bounded by the disclosed diagnostics policy |

## Network behavior

Dino may contact a destination a user navigates to, the user's selected search provider, and platform services required by the maintained web engine, including security services exposed by that engine. Tracker-list updates are disabled until an update source, integrity format, cadence, and privacy review are documented. Search suggestions must be off by default because they transmit partial omnibox input before submission.

The application must not silently send history, bookmarks, full URLs, search text, stable device identifiers, or private-tab events to Dino maintainers.

## Permissions

Sites receive camera, microphone, location, notifications, clipboard, and file access only after a visible request tied to the requesting origin. The browser shows the exact origin and requested capability, defaults to deny, and provides a settings screen to revoke remembered decisions. File pickers expose only files the user selects; Dino never gives a page an unrestricted filesystem path.

## Private browsing

A private session must not write app-managed history, search recents, tab restoration, thumbnails, or permission decisions. Downloads and externally opened applications can leave operating-system records, and downloaded files persist by user choice. Before release, each platform must test cookie/cache behavior and phrase the UI according to observed engine guarantees.

## Controls

Users can:

- clear history, cookies/site data, cache, saved permissions, and download metadata by category;
- disable optional tracker protection if a site breaks;
- choose a search provider without enabling suggestions;
- enable reduced motion and mute effects without changing browsing behavior;
- opt out of any future diagnostics as easily as they opted in.

A clear-data operation reports completion per category. It must not claim success when a platform API fails.

## Data sharing and sale

Dino must not sell personal data. Dino must not share browsing data with maintainers or third parties except when the user deliberately navigates, searches, downloads, shares a link, invokes an external application, or opts into a separately disclosed diagnostic flow.

## Release gate

Before distribution, maintainers must replace provisional store-form answers with behavior verified from release builds, identify a privacy contact, document any web-engine/platform network behavior they can observe, and reconcile this document with Microsoft Store and Google Play disclosures. Any new analytics, synchronization, remote configuration, or account feature requires a privacy review and an update to this document before implementation.
