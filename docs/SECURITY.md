# Security

## Security objectives

Dino must isolate untrusted web content from privileged browser-shell capabilities, make security-sensitive actions visible to the user, protect local browsing records, and fail closed when certificate, permission, navigation, or policy checks are uncertain.

## Threat model

The browser expects hostile pages, redirects, downloads, filenames, certificates, web messages, SVG/JSON updates, and external-protocol requests. It also expects renderer crashes and malformed persisted state. The initial threat model does not claim resistance to a compromised operating system, a compromised platform web engine, physical access to an unlocked device, or a malicious app with equivalent user privileges.

## Mandatory controls

### Engine configuration

- On desktop, grant Tauri capability only to the local `main` shell. Remote child-webview labels receive no capability, remote URL ACL, initialization bridge, or arbitrary command forwarding; Rust revalidates every typed command argument.
- Keep the pinned child-webview feature behind the documented adapter and Windows integration gate. A feature/API failure falls back to the non-privileged local preview, never to granting remote content shell authority.
- Exclude production source maps from distributed packages unless a reviewed support need, access policy, and source-disclosure decision explicitly permit them.
- On Android, keep WebView construction/settings in one host and narrow cleartext/network configuration to implemented behavior where platform policy permits.
- Use only supported stable platform engine APIs and apply security updates through the platform's maintained runtime.
- Keep developer tools and remote web debugging disabled in release builds.
- Cancel certificate-error navigation. Do not expose a generic “proceed anyway” action.
- Block active mixed content by default and do not globally weaken the policy for one site.
- Disable file-URL access and universal file access unless a narrowly scoped, reviewed feature requires them.
- Do not inject a general native object or privileged script bridge into arbitrary pages.
- Open bundled pages through the platform's secure local-content mechanism, not a permissive filesystem URL.

### Navigation and external protocols

Every top-level navigation and popup passes through one navigation-policy component. Allow `https` and `http`; handle local app content through one reserved origin. Reject script/data/file schemes for omnibox input. For external protocols, show the destination application and normalized target, require user action, allowlist only necessary schemes, and provide a safe cancellation path. Popups cannot bypass these checks.

### Permissions

Bind each request to the displayed origin and active tab. Default to deny, reject requests from hidden or stale tabs, request the corresponding operating-system permission only after the site request, and expire one-time decisions. Fullscreen, clipboard, geolocation, camera, microphone, notifications, and file selection each need dedicated handling and tests.

### Downloads and files

Treat server filenames and MIME types as untrusted. Sanitize names, prevent path traversal and silent executable launch, respect operating-system destination selection, and scan where platform services permit. A downloaded file never executes automatically. Upload UI reveals only user-selected handles and clears them when the tab closes.

### Local data

Keep signing credentials, API secrets, and store tokens outside the repository. Use operating-system-protected storage for secrets that truly must persist. Parameterize database operations, bound imported data, and separate regular from private repositories. Clear-data operations must cover app-owned data and supported engine-owned data without overstating completeness.

### Tracker data and shared assets

Bundled policy data is validated during the build. Future remote updates require HTTPS, an authenticated integrity mechanism, version and size bounds, atomic activation, and last-known-good rollback. Domain decisions compare canonical host labels, not URL substrings. SVG files remain script-free and external-reference-free and are rendered as images, never embedded as active document content.

## Abuse and reliability cases

- Cap URL, title, history, bookmark, and filename lengths before persistence or display.
- Bound tab count and concurrent engine creation to prevent memory exhaustion.
- Rate-limit repeated permission prompts, popup creation, and external-app launches per origin.
- Recover a crashed renderer without an automatic reload loop.
- Redact query strings and fragments from default logs. Never log private-tab URLs.
- Treat malformed shared files as a startup fallback event, not as permission to accept partial policy.

## Dependency and build integrity

Pin app dependencies and build tools in app-local lockfiles or catalogs. Release CI must use clean, locked restores, generate a software inventory/SBOM where supported, scan release inputs, build from a tagged commit, and reserve signing for protected infrastructure. The desktop Cargo lock and Android dependency lock are present, and local locked compile/package checks pass; no retained clean CI run, complete SBOM, production signature, or device-runtime candidate exists yet. Build logs must not print signing paths, passwords, tokens, or full browsing test URLs.

## Verification targets and current coverage

The release gate must cover blocked schemes, deceptive hostnames, certificate failures, mixed content, popup policy, stale permission requests, private-store writes, filename traversal, renderer crashes, malformed shared files, and tracker suffix boundaries. Platform tests must use local deterministic servers; production sites are not test fixtures.

The dependency-free root suite currently covers shared-file schemas, malformed shared documents, SVG restrictions, tracker label boundaries, omnibox routing, and the awakening reducer. App-local unit and compile checks cover additional policy code, but no retained run in this repository establishes the Windows certificate/mixed-content/WebView2 gates or Android device/private-process gates. Those checks remain mandatory before release.

Before release, complete a focused review of every engine setting and trust-boundary callback. Record accepted residual risks in the release evidence bundle. See [validation and release evidence](VALIDATION.md) for current commands and limitations.

## Reporting vulnerabilities

Until a public security contact is published, report vulnerabilities privately through the repository host's private security-advisory mechanism or directly to the project maintainer through a non-public channel. Do not include private browsing data, active credentials, or exploit traffic against systems you do not own. The release checklist must add a monitored contact before public distribution.
