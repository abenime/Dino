---
inclusion: always
---
# Security steering

## Trust model

Treat remote pages, redirects, certificates, web messages, downloads, filenames, file selections, external protocols, persisted browser state, and remotely obtained policy data as untrusted. Treat repository SVG and JSON as data that still requires build-time and decode-time validation.

## Required defaults

- Cancel certificate errors and active mixed content. Never add a broad bypass.
- Allow ordinary web navigation only over `https` and `http`; reserve one controlled origin for bundled pages.
- Reject `javascript:`, `data:`, and `file:` from the omnibox. Mediate all external schemes through one allowlisted, user-visible policy.
- Disable release web debugging, unrestricted file access, and general native script bridges.
- Bind site permissions to the exact requesting origin and active tab. Default to deny and reject stale requests.
- Sanitize download names, prevent traversal and automatic execution, and reveal only user-selected upload handles.
- Keep secrets, signing keys, store credentials, and private test data outside source and logs.
- Keep private-tab URLs out of durable app stores, thumbnails, recents, and diagnostics.

## Policy implementation

Centralize navigation, popup, permission, download, and external-launch decisions so every engine callback follows the same checks. Compare canonical hostname labels, never URL substrings. Apply site exceptions after a tracker rule match and expose the final reason to the user.

Cap URL, title, filename, tab, and imported-data sizes. Rate-limit popup, permission, and external-app requests. Recover renderer failures without an automatic loop. Parse stored and shared data into typed bounded models before use.

## Updates and dependencies

Use locked dependency restores and supported stable platform engines. Future remote tracker updates require HTTPS, authenticated integrity, version/size bounds, atomic activation, and last-known-good rollback before networking is enabled. Record third-party licenses and a software inventory for releases.

## Review gate

Any change that adds a web message, script injection, external protocol, new permission, remote endpoint, credential, data import, download behavior, or private-mode claim requires focused threat review and tests. A security-sensitive test must exercise denial, malformed input, stale lifecycle state, and recovery, not only the success path.

Follow `docs/SECURITY.md` and keep `docs/PRIVACY.md` synchronized with observable release behavior.
