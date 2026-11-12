# Tracker starter set: license and provenance

## Purpose

`starter-trackers.json` is a small, conservative seed for deterministic policy work and demos. It is not an ad-blocking claim, an exhaustive privacy product, or a substitute for a maintained filter-list program. Blocking can break sign-in, payments, media, consent flows, and site analytics; every client needs a visible per-site disable path.

## Independent provenance

The domain selection and annotations were compiled specifically for Dino on 2026-11-12. No EasyList, EasyPrivacy, Disconnect, DuckDuckGo Tracker Radar, AdGuard, hosts-file project, or other third-party blocklist was copied, transformed, or merged. Selection was manual and limited to well-known hostnames associated primarily with advertising, audience measurement, analytics, session replay, or sponsored-content systems. The list intentionally excludes broad content/CDN and social-login hosts even when they can participate in tracking.

Domain names and service associations are factual observations. Names and trademarks belong to their respective owners. Inclusion does not allege unlawful or malicious conduct. Maintainers must verify ownership, current use, breakage, and platform policy before enabling an entry in a release.

## License

The original selection, arrangement, rationales, schema, and documentation are offered under the repository's MIT License. Factual domain labels may not be copyrightable in some jurisdictions; the MIT grant still applies to Dino's protectable contributions. This file adds no license rights to third-party trademarks or services.

## Matching contract

1. Parse the URL with a standards-compliant URL parser. A parse failure is `invalid`, not `block`.
2. Obtain the hostname only. Never search the whole URL or query string for a domain.
3. Canonicalize an internationalized hostname to ASCII, lowercase it, and remove one terminal root dot.
4. Reject empty labels, control characters, invalid ports, and hosts that exceed DNS length limits.
5. Match when the host equals an entry, or when `includeSubdomains` is true and the host ends with `.` plus the entry.
6. Do not treat `notdoubleclick.net` or `doubleclick.net.example.org` as matches for `doubleclick.net`.
7. Apply user/site exceptions after a list match so the UI can explain both the matched rule and the final decision.

The normative examples are in `shared/test-vectors/tracker-matching.json`.

## Maintenance

Every change requires a rationale, a review date, sorted unique domains, golden vectors for unusual boundary behavior, and a compatibility check against deterministic test pages. A future downloaded list needs its own license review, authenticated integrity metadata, size limits, atomic activation, last-known-good rollback, and privacy documentation. Do not imply that this starter list inherits the reputation, coverage, or update process of another project.
