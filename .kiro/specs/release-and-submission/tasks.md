# Implementation Plan

## Overview

Build a least-privilege release path that promotes immutable verified artifacts. Windows and Android enter independently, and no publication or signing action is automatic from repository hooks.

## Task Dependency Graph

```json
{
  "waves": [
    {"wave": 1, "tasks": ["1"]},
    {"wave": 2, "tasks": ["2"]},
    {"wave": 3, "tasks": ["3", "4"]},
    {"wave": 4, "tasks": ["5", "7"]},
    {"wave": 5, "tasks": ["6", "9"]},
    {"wave": 6, "tasks": ["8"]},
    {"wave": 7, "tasks": ["10"]},
    {"wave": 8, "tasks": ["11"]}
  ]
}
```

```mermaid
flowchart LR
  T1[1 Schemas] --> T2[2 Candidate freeze]
  T2 --> T3[3 Verification gates]
  T2 --> T4[4 Provenance]
  T3 --> T5[5 Reviews and claims]
  T3 --> T7[7 Performance evidence]
  T4 --> T5
  T5 --> T6[6 Protected signing]
  T6 --> T8[8 Store rehearsal]
  T7 --> T8
  T5 --> T9[9 Demo kit]
  T7 --> T9
  T8 --> T10[10 Promotion and rollback]
  T9 --> T11[11 Release decision]
  T10 --> T11
```

## Tasks

- [x] 1. Define release manifest, evidence, gate, and claim schemas
  - _Evidence: `npm run check:release-fixtures` and the 30-case root suite passed 8 valid and 8 invalid release fixtures on 2026-11-12._
  - [x] 1.1 Create versioned schemas for candidate identity, inputs, shared hashes, platform builds, gate outcomes, waivers, signatures, evidence, claims, approvals, limitations, and promotions.
    - _Evidence: Versioned manifest, gate, evidence, and claim schemas under `tools/release/schemas` pass the release fixture validator._
  - [x] 1.2 Add validators for unique IDs, UTC times, monotonic versions, cross-record artifact hashes, required gates, waiver expiry, and prohibited secret fields.
    - _Evidence: Dependency-free semantic release validation tests passed valid linkage and rejected malformed identity, hash, time, waiver, and secret fixtures._
  - [x] 1.3 Add synthetic valid and invalid fixtures for Windows-only, Android-only, multi-platform, failed, waived, revoked, and metadata-revision cases.
    - _Evidence: Release fixture validation passed 8 valid and 8 intentionally invalid records._
  - [x] 1.4 Document external artifact storage, hash algorithms, access control, retention classes, and redaction rules.
    - _Evidence: `docs/VALIDATION.md` documents ignored evidence output, SHA-256 identity, sanitized child environments, retention boundaries, and redaction requirements._
  - _Requirements: R1.1, R1.3, R1.4, R1.5, R3.6, R9.5, R9.6_

- [ ] 2. Build candidate freezing and clean verification entry points
  - [x] 2.1 Record immutable source/tag, clean-tree state, root/platform lock hashes, shared tree hash, configuration, architecture, version, and build identity.
    - _Evidence: Candidate inventory tests passed deterministic bounded source and lock hashing; a clean committed candidate is still required before task 2 can close._
  - [ ] 2.2 Reject mutable-only identity, dirty release inputs, unlocked restore, and silent lockfile changes.
  - [x] 2.3 Invoke root and platform-local release commands without granting signing or publishing credentials.
    - _Evidence: Release-tool tests verified allowlisted non-signing plans for foundation, Windows, Android, and all scopes, with signing and publishing commands absent._
  - [ ] 2.4 Record toolchain/runtime/provider versions and documented nondeterministic package fields.
  - _Requirements: R1.1, R1.3, R1.4, R2.1, R2.2, R2.6_

- [ ] 3. Assemble mandatory platform verification gates
  - [ ] 3.1 Integrate build, static analysis, unit, shared-contract, integration, UI, lifecycle, accessibility, package, and clean-install result fragments.
  - [ ] 3.2 Integrate TLS, mixed-content, schemes, popup/intent, permission, private-write, upload/download, message, and renderer security results.
  - [x] 3.3 Distinguish pass, fail, not-applicable, and waived outcomes and stop dependencies after failure or unclassified skip.
    - _Evidence: Release verification unit tests passed outcome classification, dependency stopping, and incomplete-evidence behavior._
  - [ ] 3.4 Enforce non-waivable security, privacy, signing, licensing, data-loss, installation, and severe-crash classes.
  - [x] 3.5 Test Windows and Android scope independently so one platform cannot inherit another platform's evidence.
    - _Evidence: Verification-plan and evidence-linkage tests passed independent foundation, Windows, Android, and combined scope records._
  - _Requirements: R2.1, R3.1, R3.2, R3.3, R3.4, R3.5, R3.6, R6.6_

- [ ] 4. Produce inventory, provenance, and legal evidence
  - [ ] 4.1 Generate artifact checksums and supported software inventory/SBOM from the candidate inputs.
  - [ ] 4.2 Gather third-party notices and verify package redistribution terms against actual dependencies and media.
  - [x] 4.3 Include MIT, non-affiliation, original SVG authorship, and independent tracker-compilation notes in evidence and submission material.
    - _Evidence: Root license, README, shared asset/blocklist provenance, privacy/security docs, and hackathon guidance contain the required notices and pass root validation._
  - [ ] 4.4 Review names, icons, descriptions, and screenshots for accurate descriptive trademark use and candidate behavior.
  - _Requirements: R2.3, R2.4, R2.5, R4.4, R4.5_

- [ ] 5. Implement privacy, security, and claim-ledger review
  - [ ] 5.1 Compare release instrumentation/package inspection with privacy docs, network behavior, permissions, diagnostics, private-session wording, and store forms.
  - [ ] 5.2 Create claim records for speed, compatibility, security, privacy, protection, originality, architecture, prototype, and shipped-feature statements.
  - [ ] 5.3 Require evidence hashes, reviewer, destination, platform/package, classification, and expiry where engine changes can invalidate a claim.
  - [ ] 5.4 Configure monitored support and private vulnerability routes before public distribution.
  - [ ] 5.5 Block on disclosure mismatch, exposed secret, unlicensed input, unsupported privacy claim, or unresolved high-severity security issue.
  - _Requirements: R4.1, R4.2, R4.3, R4.4, R4.5, R4.6, R7.4_

- [ ] 6. Isolate protected signing and verify signed artifacts
  - [ ] 6.1 Configure least-privilege protected jobs and secret-store handles unavailable to contribution-controlled verification steps.
  - [ ] 6.2 Sign only expected verified candidate digests without logging passwords, private material, sensitive paths, or credential-bearing commands.
  - [ ] 6.3 Verify signature identity/validity, package identity, version, capabilities, and checksum before upload.
  - [ ] 6.4 Add secret-pattern and canary scans to source, logs, reports, packages where applicable, screenshots, and publication bundles.
  - [ ] 6.5 Rehearse stop, evidence preservation, rotation/revocation, candidate invalidation, and clean rebuild with test credentials.
  - _Requirements: R5.1, R5.2, R5.3, R5.4, R5.5, R5.6_

- [ ] 7. Establish candidate performance evidence
  - [ ] 7.1 Run optimized package scenarios on declared physical lower-spec and typical devices with controlled fixtures and documented warm-ups.
  - [ ] 7.2 Retain all required measured iterations and failures and calculate p50, p95, prior-candidate regression, and absolute budget status.
  - [ ] 7.3 Validate raw-data/report hashes and link each external speed claim to exact device, runtime/provider, package, scenario, and percentile.
  - [ ] 7.4 Implement only permitted bounded performance waivers with owner, user effect, approver, issue, and expiry.
  - _Requirements: R3.5, R7.1, R7.2, R7.3, R7.4, R7.5_

- [ ] 8. Prepare and rehearse platform package/store submissions
  - [ ] 8.1 Install, launch, update, and uninstall the intended package form on clean supported reference devices and retain results.
  - [ ] 8.2 Reconcile package identity, versions, capabilities/permissions, privacy answers, ratings, contacts, icons, copy, screenshots, and video.
  - [ ] 8.3 Use fictional profiles and inspect captures/logs for personal data, credentials, local paths, and notifications.
  - [ ] 8.4 Rehearse upload and receipt in private/draft channels, classify warnings/rejections, and enforce new candidate identity after bit changes.
  - [ ] 8.5 Exclude any platform that has not passed its own package and gate set.
  - _Requirements: R6.1, R6.2, R6.3, R6.4, R6.5, R6.6_

- [ ] 9. Build the offline-capable hackathon demo kit
  - [ ] 9.1 Assemble candidate package, allowed prerequisites, local fixture, reset/setup instructions, checksums, architecture and evidence summaries, provenance/license, and fallback media.
  - [ ] 9.2 Rehearse the fresh score-100 flow, returning launch, navigation, tabs, safety/protection, reduced motion, and evidence sequence within the time limit.
  - [ ] 9.3 Verify the fallback recording matches the candidate and is identified when used; verify the core sequence without venue networking.
  - [ ] 9.4 Have a second operator follow setup instructions and check every link, permission, media file, deadline/time zone, and upload receipt.
  - [ ] 9.5 Label Android consistently as architecture, prototype, measured test, or shipped package based on its gate state.
  - _Requirements: R8.1, R8.2, R8.3, R8.4, R8.5, R8.6_

- [ ] 10. Implement controlled promotion, rollout, and rollback records
  - [ ] 10.1 Promote the exact verified application-bit checksum and record channel, actor, UTC time, metadata revision, and receipt.
  - [ ] 10.2 Configure smallest-practical phased rollout and privacy-approved aggregate monitoring or explicit-report intake where supported.
  - [ ] 10.3 Document and rehearse channel-specific halt, delist, status communication, and fixed-candidate paths.
  - [ ] 10.4 Ensure changed source or bits create a new candidate and never relabel a failed artifact.
  - [ ] 10.5 Retain non-secret manifests, approvals, checksums, summaries, limitations, waivers, receipts, and incidents under the documented policy.
  - _Requirements: R9.1, R9.2, R9.3, R9.4, R9.5, R9.6_

- [ ] 11. Run the final release decision
  - [ ] 11.1 Freeze scope and verify supported systems, runtime prerequisites, distribution channels, feature status, and known limitations.
  - [ ] 11.2 Confirm every mandatory gate, approval, artifact hash, signature, disclosure, contact, claim, and receipt is complete and candidate-consistent.
  - [ ] 11.3 Stop on any failure, expired waiver, identity mismatch, unsupported claim, wrong target, credential concern, or unapproved application-bit change.
  - [ ] 11.4 Record approval and promote only after an authorized human confirms the actual platform, channel, package checksum, and rollout plan.
  - _Requirements: R1.2, R1.5, R3.4, R4.2, R5.4, R6.2, R7.3, R8.6, R9.1_

## Notes

- Signing, upload, rollout, delisting, and credential rotation always require an authorized human to confirm the actual target.
- Keep tasks unchecked until their implementation and synthetic safety rehearsals pass.
- A platform can advance independently; absent evidence is never inherited from the other platform.
