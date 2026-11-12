# Design Document

## Overview

The release system treats source revision, dependency state, platform, and build configuration as an immutable candidate. Verification produces packages and an evidence bundle; approval promotes the exact verified application bits. Signing and store upload occur only in protected environments. A machine-readable manifest links every artifact and external claim to source and evidence without containing credentials or browsing data.

Windows enters this pipeline first. Android uses the same stages only after the Android implementation spec is complete. Hackathon material can describe Android architecture earlier, but the claim ledger distinguishes architecture, prototype, measured test, and shipped behavior.

## Goals and Non-Goals

### Goals

- Make package identity, source, toolchains, shared inputs, tests, signatures, and claims traceable.
- Keep production credentials inaccessible to untrusted contribution builds.
- Block promotion on security, privacy, data-loss, install, signing, severe crash, or licensing failures.
- Produce truthful store metadata and a resilient offline-capable hackathon demo.
- Preserve compact non-secret evidence for later audit, rollback, and comparison.

### Non-Goals

- Replacing Microsoft Store or Google Play signing, review, rollout, or rollback controls.
- Treating CI success as store approval or claiming byte-for-byte reproducibility where platform signatures inject documented metadata.
- Uploading private browsing fixtures, raw personal device data, credentials, or large build outputs into source control.
- Releasing both platforms on the same date when only one passes.
- Waiving high-impact security, privacy, legal, signing, installation, data-loss, or crash defects.

## Architecture

```text
Reviewed source revision + app-local locks
                 |
      Unprivileged verification build
                 |
  root/platform tests and package inspection
                 |
        immutable unsigned inputs
                 |
 protected sign -> signature verify -> checksum
                 |
 evidence + privacy/security/legal approvals
                 |
      channel promotion of same bits
                 |
 store receipt / rollout / rollback record
```

A `release-evidence/<version>/manifest.json` outside source control is the index. CI jobs emit attestable result fragments; the release coordinator validates and merges them. Human reviewers approve privacy, security, legal/originality, accessibility, performance waivers, and store copy in protected environments. No pull-request workflow receives production secrets.

### Candidate state machine

```text
Draft -> Frozen -> Verifying -> Verified -> Signed -> Approved -> Promoted
                       |           |          |          |
                     Failed      Revoked    Rejected    Halted
```

Any application-bit change returns to `Draft` with a new build identity. Metadata-only store changes retain package identity but create a new metadata revision and rerun disclosure/claim checks. A credential incident revokes the affected candidate even if its tests passed.

### Platform sequence

Windows and Android each provide app-local commands that create unsigned or test-signed release-like packages and deterministic reports. Shared root checks run before platform work. A clean-device job verifies install/launch/update/uninstall. Signing jobs consume already verified unsigned inputs where platform tooling permits, then signature-verification and package-inspection jobs confirm equivalence and identity.

## Components and Interfaces

### Candidate freezer

The freezer records source commit/tag, clean-tree status, submodule state if used, root lock hash, platform lock/catalog/project hashes, shared artifact tree hash, build configuration, target architecture, and semantic/platform version. It rejects a mutable branch reference as the sole identity.

### Verification orchestrator

The orchestrator invokes documented app-local commands in clean environments and records start/end UTC times, tool versions, exit status, report hashes, and skipped tests. It has no permission to sign or publish. Root validation, compilation, static analysis, unit/contract/integration/UI/lifecycle tests, accessibility, package inspection, security matrix, and performance gates produce separate result fragments.

### Secret broker and signer

Protected release infrastructure authenticates a limited release workflow to a secret store. Credentials are injected as short-lived handles or masked environment inputs, never command arguments where avoidable. The signer accepts only a verified candidate digest and expected package identity. Logs redact secret values and sensitive paths. Signature verification executes before any upload.

### Evidence assembler

The assembler checks schema, candidate identity, expected gates, report hashes, timestamps, and cross-file platform/version consistency. It emits a non-secret manifest, gate summary, checksum list, software inventory/SBOM, known limitations, and claim ledger. Large raw benchmark and media files remain in protected artifact storage and are referenced by immutable hash and access-controlled URI.

### Claim ledger reviewer

Each external claim has:

- exact statement and destination;
- classification: implemented, measured, target, architecture, or limitation;
- platform/package version;
- evidence references and hashes;
- reviewer and approval time;
- expiry when runtime/provider changes could invalidate it.

Automated checks can verify links and required fields. A reviewer determines whether wording matches the evidence.

### Store adapter checklist

A platform-specific checklist maps package identity, version, capabilities/permissions, privacy declarations, age/content rating, support/security contacts, screenshots, video, descriptions, and rollout controls. Store portals remain manual/protected integrations unless a reviewed minimal API workflow is added. Portal credentials cannot enter repository hooks.

### Demo kit builder

The builder gathers the exact candidate package, prerequisite installers allowed for redistribution, local deterministic fixture, reset instructions, checksums, architecture/evidence slides, and candidate-matched fallback recording. It runs link/media checks and emits an offline index. It excludes signing credentials, personal profiles, and editable secrets.

### Promotion and incident coordinator

Promotion records artifact checksum, metadata revision, channel, actor, UTC time, and receipt. The incident path can pause staged rollout, remove links, delist where supported, publish accurate status, rotate credentials, and initiate a fixed candidate. It never mutates an already signed package and calls it the same candidate.

## Data Models

```text
ReleaseManifest
  schemaVersion
  productVersion
  platformVersion
  candidateId
  source: {commit, tag, treeState}
  inputs: [{name, versionOrHash, kind}]
  sharedSchemas: [{name, version, hash}]
  builds: [{platform, architecture, configuration, toolchains, artifactHash}]
  gates: [GateResult]
  signatures: [{artifactHash, identity, verification, timestampState}]
  evidence: [{kind, hash, uri, retentionClass}]
  claims: [ClaimRecord]
  approvals: [Approval]
  limitations: [Limitation]
  promotions: [PromotionRecord]

GateResult
  id, platform, status: Pass | Fail | NotApplicable | Waived
  startedAtUtc, finishedAtUtc, reportHash
  waiver: optional {reason, userEffect, owner, approver, expiresAtUtc, issue}

ClaimRecord
  id, statement, destination, classification, platform,
  packageHash, evidenceHashes, reviewer, reviewedAtUtc, expiresAtUtc?

PromotionRecord
  channel, artifactHash, metadataRevision, actor, promotedAtUtc,
  receiptHash, rolloutState
```

The manifest stores contributor/reviewer identities only to the level required by project governance. Secret identifiers can be opaque aliases; secret values and private paths are prohibited. Raw benchmark data uses a separate versioned format defined by platform harnesses.

## Error Handling

A failed or missing gate sets candidate state to `Failed` and stops dependent jobs. Artifact hash mismatch, signature mismatch, package-identity mismatch, source dirtiness, secret scanning alert, or evidence identity mismatch revokes promotion eligibility immediately. The system retains non-secret logs and hashes for diagnosis.

Store rejection is not rewritten as technical test success. Metadata-only corrections receive review and a new metadata revision; package changes create a new candidate. Upload uncertainty requires checking the store receipt/state before retrying to prevent duplicate or conflicting submissions.

Performance deviations can use only the bounded waiver model. Waiver schema validation checks owner, approver, expiry, issue, and user effect. Expired waivers fail future promotion. No waiver path exists for the non-waivable classes defined in requirements.

## Security

- Separate unprivileged verification from protected signing and publishing.
- Run contribution-controlled code without production credentials and with least network privilege.
- Pin actions/tools or equivalent build dependencies and retain their identities.
- Prevent shell interpolation of branch names, artifact names, and store metadata; pass structured values through safe interfaces.
- Mask secrets, avoid command-line passwords, scan outputs, and manually inspect signing/release configuration.
- Verify signatures, identities, versions, capabilities, artifact hashes, and store targets after signing and before upload.
- Require confirmation and recorded target for publication, rollout, delisting, or credential rotation because these are consequential actions.
- Keep evidence free of personal browsing data and use fictional demo profiles.

Threat review covers compromised dependencies, artifact substitution, malicious contribution workflows, log leakage, wrong-store target, stale screenshots, unauthorized promotion, and rollback failure.

## Performance

Release orchestration performance is secondary to integrity, but redundant work is controlled by content-addressed immutable artifacts. Verification can parallelize independent tests after candidate freeze. Signing never requires rebuilding. Large evidence files upload once and are referenced by hash.

Application performance gates follow `docs/PERFORMANCE.md`: optimized candidate package, physical declared hardware, deterministic fixture, warm-ups, at least 30 measured iterations for latency distributions, failures retained, p50/p95, prior comparison, and absolute budgets. Runtime/provider upgrades invalidate affected claim-ledger entries until a representative rerun.

## Correctness Properties

Generative release tests use synthetic candidate manifests, artifacts, reports, credentials, and clocks. No test requires a production signer or live public-store target.

### Property 1: Candidate identity changes with application inputs

For every candidate and mutation to source, dependency locks, toolchain/configuration, shared artifacts, platform target, or application bits, the resulting build identity differs and affected verification is no longer inherited. Metadata-only revision preserves package hash but not metadata revision.

**Validates: Requirements 1.1, 1.3, 1.4**

### Property 2: Platform claims cannot exceed platform evidence

For every combination of Windows and Android gate states, a shipped claim or store package is eligible only for its own fully gated platform; incomplete platforms can appear only with their exact architecture/prototype status.

**Validates: Requirements 1.2, 6.6, 8.5**

### Property 3: Build provenance is complete and content-addressed

For every clean candidate build, manifest input hashes, tool versions, shared schemas, package checksums, inventory/notices, and provenance point to that candidate. Dirty state, lock mutation, missing notice, or unexplained rebuild difference makes provenance invalid.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6**

### Property 4: Mandatory failures monotonically stop promotion

For every gate-result set, any failed/skipped mandatory gate places the candidate in a non-promotable state. No waiver can convert security, privacy, signing, data-loss, install, severe-crash, or licensing failure into approval.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4**

### Property 5: Waivers are bounded and expire

For every proposed waiver and evaluation time, acceptance requires an allowed class, failed gate, measured/user effect, owner, approver, linked issue, and future expiry; at or after expiry the next promotion is blocked unless a new reviewed decision exists.

**Validates: Requirements 3.5, 9.6**

### Property 6: Claims and disclosures are evidence-subsets

For every store answer or external claim, approval requires matching observed package behavior, platform/version, evidence hashes, classification, reviewer, and applicable expiry. Planned-only behavior, video timing, and unqualified private/protection language are rejected.

**Validates: Requirements 4.1, 4.2, 4.6, 7.4, 7.5**

### Property 7: Untrusted jobs have no release authority

For every untrusted contribution job and generated canary secret, production credential visibility and signing/publishing authority remain zero, logs/outputs contain no secret value, and only a protected signer can sign the exact verified digest.

**Validates: Requirements 5.1, 5.2, 5.3, 5.6**

### Property 8: Signed artifacts preserve verified identity

For every signed artifact, promotion eligibility requires signature identity/validity, package identity/version, and checksum to match the verified candidate. Any mismatch or exposure stops promotion, revokes the candidate as needed, and requires a new identity after rebuild.

**Validates: Requirements 5.4, 5.5**

### Property 9: Store metadata contains no unsupported capability

For every package and metadata pair, every declared permission/capability maps to an implemented reviewed flow, every screenshot/copy item maps to candidate behavior, and any application-bit change after rejection creates a new candidate.

**Validates: Requirements 6.1, 6.2, 6.3, 6.4, 6.5**

### Property 10: Performance summaries are faithful distributions

For every raw benchmark run set, the summary retains failures, computes the defined p50 and p95, records environment and comparison fields, and blocks a budget/regression miss unless a valid permitted waiver exists.

**Validates: Requirements 7.1, 7.2, 7.3**

### Property 11: Submission kits remain candidate-consistent and offline-capable

For every assembled kit, all package/media/checksum/evidence references resolve to the candidate, all required narrative fields exist, and removal of venue networking still leaves a runnable core demo or explicitly identified candidate-matched fallback.

**Validates: Requirements 8.1, 8.2, 8.3, 8.4, 8.6**

### Property 12: Promotion never mutates verified bits

For every promotion and rollback sequence, recorded artifact hashes equal verified hashes, consequential target fields are complete, a severe incident leads to halt/rollback state, and any source or bit change requires a newly verified candidate rather than relabeling.

**Validates: Requirements 9.1, 9.2, 9.3, 9.4, 9.5**

## Testing Strategy

### Pipeline tests

Use synthetic candidates to verify state transitions, dirty-tree rejection, missing gates, hash mismatch, signature mismatch, new-candidate triggers, metadata-only revisions, waiver expiry, and non-waivable failures. Tests run without real store credentials or production signing identities.

### Manifest and evidence tests

Validate schema, unique IDs, UTC timestamps, monotonic versions, cross-platform scope, all referenced hashes, no unclassified skips, no secret fields, and every external claim's evidence. Verify that Android absence cannot inherit Windows pass results.

### Security exercises

Inject canary secrets to confirm masking/scanning, attempt artifact substitution, run untrusted build steps without signer access, test malformed metadata as data rather than shell syntax, verify wrong-target confirmation, and rehearse credential revocation. Use test identities and private test channels.

### Package and store rehearsal

Install and exercise candidate packages on clean reference devices. Validate capabilities/permissions against implemented flows and compare package inspection with disclosure forms. Use private/draft store channels for upload, receipt, phased rollout, halt, and rollback rehearsal where event/store rules allow.

### Demo rehearsal

Run the three-minute sequence from a fresh state, returning state, offline local fixture, reduced motion, and fallback recording. Verify every displayed metric against the manifest and every screenshot against the candidate. A second operator follows written setup instructions without author assistance.

## Requirements Traceability

| Requirement | Primary components | Verification |
| --- | --- | --- |
| R1 | Candidate freezer, state machine | Identity, mutation, scope, and version tests |
| R2 | Clean builder, inventory/SBOM, evidence assembler | Locked restore and provenance review |
| R3 | Verification orchestrator, gate summary | Synthetic failure/skip/waiver and full candidate gates |
| R4 | Privacy/security/legal approvals, claim ledger | Package-to-disclosure and license review |
| R5 | Secret broker, signer, scanners | Canary, isolation, signature, and rotation exercises |
| R6 | Store checklist, package inspector | Clean-device and draft-channel rehearsal |
| R7 | Performance harnesses, claim ledger | Raw-data schema, budget, regression, and claim checks |
| R8 | Demo kit builder | Offline, fallback, link, media, and operator rehearsal |
| R9 | Promotion/incident coordinator | Same-bits promotion, halt, rollback, and retention tests |
