# Requirements Document

## Introduction

This specification governs promotion of Dino builds into hackathon deliverables, direct test packages, and platform-store submissions. It separates implementation status from claims, makes release evidence reproducible, protects signing credentials, and provides a stop/rollback path. Windows is the first release candidate; Android can enter the same process only after its own mandatory gates pass.

## Glossary

- **Candidate:** Immutable source revision and app-local dependency state proposed for release.
- **Release manifest:** Machine-readable inventory linking source, toolchains, shared schemas, runtime versions, packages, checksums, evidence, and approvals.
- **Evidence bundle:** Test, security, privacy, accessibility, performance, license, package, and demo records associated with a candidate.
- **Promotion:** Moving the same verified artifact to a wider distribution channel without rebuilding application bits.
- **Gate:** A required check with pass, fail, or explicitly permitted bounded-waiver outcome.
- **Waiver:** Time-bounded documented acceptance of a specific non-security release deviation.
- **Store metadata:** Descriptions, screenshots, declarations, privacy answers, age/content ratings, and support information submitted with a package.
- **Secret material:** Signing keys, passwords, tokens, store credentials, private endpoints, and protected identity certificates.
- **Rollback:** Halting distribution or returning users to a known safe version/configuration through supported channels.
- **Claim ledger:** Evidence mapping for every externally visible security, privacy, compatibility, originality, and performance statement.

## Requirements

### Requirement 1: Candidate identity and scope (R1)

**User Story:** As a release owner, I want one immutable candidate identity so that every test, package, and public claim refers to the same source.

#### Acceptance Criteria

1. WHEN a release candidate is created THE release process SHALL bind it to one source revision, version, tag, app-local lock state, shared schema set, platform target, and UTC build identifier.
2. WHEN Windows or Android is not fully implemented and gated THE release process SHALL label that platform as planned or prototype and SHALL exclude it from shipped-feature claims.
3. WHEN a candidate is rebuilt after any source, dependency, toolchain, configuration, or shared-artifact change THE release process SHALL assign new build identity and rerun affected gates.
4. WHEN version numbers are assigned THE release process SHALL keep package/store versions monotonic and map human-readable versions to platform-specific numeric versions.
5. WHEN release scope is approved THE release process SHALL freeze included features, known limitations, supported systems, runtime prerequisites, and distribution channels in the manifest.

### Requirement 2: Reproducible and attributable build inputs (R2)

**User Story:** As a maintainer or judge, I want traceable build inputs so that the submitted artifact can be tied to reviewed source and licenses.

#### Acceptance Criteria

1. WHEN a candidate build starts THE release process SHALL use a clean checkout and locked dependency restore without silently updating app or root lock state.
2. WHEN toolchains build a candidate THE release process SHALL record relevant SDK, compiler, packaging, operating-system image, and web-engine dependency versions.
3. WHEN a package is produced THE release process SHALL generate cryptographic checksums and an available software inventory or SBOM before signing/promotion.
4. WHEN third-party code, fonts, media, or services are included THE release process SHALL include applicable notices and SHALL verify distribution compatibility.
5. WHEN Dino's artwork and tracker starter set are submitted THE release process SHALL include their original-authorship and independent-compilation provenance notes plus the MIT License.
6. WHEN a build cannot be reproduced byte-for-byte due to platform signing or packaging metadata THE release process SHALL document the nondeterministic fields and verify equivalence of unsigned inputs.

### Requirement 3: Mandatory verification gates (R3)

**User Story:** As a release owner, I want explicit pass/fail gates so that schedule pressure does not turn incomplete behavior into a release.

#### Acceptance Criteria

1. WHEN a candidate enters verification THE release process SHALL run root validation and the platform's locked release build, static analysis, unit, contract, integration, UI, lifecycle, and packaging checks.
2. WHEN browser trust-boundary behavior is evaluated THE release process SHALL run the platform security matrix for TLS, mixed content, schemes, popups/intents, permissions, private writes, files, downloads, messages, and renderer failure.
3. WHEN accessibility is evaluated THE release process SHALL cover keyboard/touch or switch access, screen-reader semantics, focus, text scaling, contrast, reduced motion, and recovery dialogs on supported platform paths.
4. WHEN a mandatory test fails or is skipped THE release process SHALL stop promotion and SHALL not convert a security, privacy, signing, data-loss, install, or crash failure into a waiver.
5. WHEN a permitted non-security waiver is used THE release process SHALL record the failed gate, observed value, user effect, owner, approval, expiry, and follow-up issue.
6. WHEN all gates finish THE release process SHALL create a signed or integrity-protected summary that distinguishes pass, fail, not-applicable, and waived results.

### Requirement 4: Privacy, security, and legal review (R4)

**User Story:** As a user, I want release disclosures to match the actual packages so that I can make an informed installation and browsing decision.

#### Acceptance Criteria

1. WHEN release behavior changes data collection, retention, sharing, permissions, private sessions, diagnostics, or network endpoints THE release process SHALL update and review privacy documentation before promotion.
2. WHEN store privacy/security answers are prepared THE release process SHALL derive them from instrumented release behavior and package inspection rather than planned features.
3. WHEN a public release is prepared THE release process SHALL provide monitored support and private vulnerability-reporting routes.
4. WHEN legal/originality review runs THE release process SHALL verify the MIT notice, third-party notices, Dino non-affiliation statement, asset provenance, tracker provenance, and trademark-safe descriptive use.
5. WHEN a high-severity unresolved security issue, material disclosure mismatch, exposed secret, or unlicensed input is found THE release process SHALL block release and revoke/rotate affected material where needed.
6. WHEN private-mode or tracker claims appear in metadata THE release process SHALL use the qualified language defined by product steering and verified platform capability.

### Requirement 5: Signing and secret handling (R5)

**User Story:** As a release owner, I want protected signing and store credentials so that source contributors and build logs cannot leak release authority.

#### Acceptance Criteria

1. WHEN a candidate needs signing THE release process SHALL obtain secret material only inside protected release infrastructure from an approved secret store.
2. WHEN untrusted contribution code is built THE release process SHALL prevent it from accessing production signing and store credentials.
3. WHEN signing commands run THE release process SHALL avoid printing secret values, passwords, private key material, sensitive paths, or full credential-bearing command lines.
4. WHEN artifacts are signed THE release process SHALL verify signature identity, timestamp/validity where applicable, package identity, version, and checksum before upload.
5. WHEN a credential is suspected exposed THE release process SHALL stop promotion, preserve non-secret audit evidence, rotate or revoke the credential, and rebuild under a new candidate identity.
6. WHEN source or evidence is published THE release process SHALL scan it for secret patterns and manually inspect high-risk release/configuration files.

### Requirement 6: Store and package readiness (R6)

**User Story:** As a prospective user, I want accurate listings and installable packages so that the store experience matches the application.

#### Acceptance Criteria

1. WHEN a platform package is proposed THE release process SHALL install, launch, update, and uninstall it on clean supported reference devices using the intended distribution form.
2. WHEN store metadata is assembled THE release process SHALL keep name, version, icons, screenshots, capabilities, age/content ratings, privacy answers, support links, and feature descriptions consistent with the package.
3. WHEN requested capabilities or permissions are declared THE release process SHALL justify each from an implemented user flow and SHALL remove unused declarations.
4. WHEN screenshots or video are captured THE release process SHALL use fictional data, remove credentials and personal notifications, and show only candidate behavior.
5. WHEN a store validation warning or rejection occurs THE release process SHALL classify it, change source or metadata through review, create a new candidate when application bits change, and rerun affected checks.
6. WHEN an Android package is not release-ready THE release process SHALL omit Google Play submission rather than substituting Windows evidence or prototype screenshots.

### Requirement 7: Performance evidence and claims (R7)

**User Story:** As a judge or user, I want speed claims backed by comparable measurements rather than edited demonstrations.

#### Acceptance Criteria

1. WHEN release performance is measured THE release process SHALL use the candidate's optimized package, declared physical hardware, controlled fixtures, documented warm-up, and at least the required measured iterations.
2. WHEN results are summarized THE release process SHALL retain raw runs and report environment, failures, p50, p95, previous-candidate comparison, and absolute budget result.
3. WHEN an absolute budget or p95 regression threshold is missed THE release process SHALL block promotion or apply only a permitted bounded performance waiver.
4. WHEN a public speed statement is made THE release process SHALL link it in the claim ledger to a scenario, metric, percentile, device, runtime/provider, package, and evidence hash.
5. WHEN a demo uses an edited or fallback recording THE release process SHALL not present video timing as benchmark evidence.

### Requirement 8: Hackathon submission and demo resilience (R8)

**User Story:** As a presenter, I want a truthful, repeatable demo that survives network or venue failures.

#### Acceptance Criteria

1. WHEN the hackathon package is assembled THE release process SHALL include the category fit, concise pitch, setup/build instructions, architecture, privacy/security summary, originality/provenance, license, evidence summary, and runnable artifact or permitted access path.
2. WHEN the live demo is rehearsed THE release process SHALL verify fresh launch, score-100 awakening, returning launch, navigation, tabs, one safety/protection behavior, reduced motion, and measured evidence on the candidate.
3. WHEN venue networking is unavailable THE release process SHALL support the core demonstration through a deterministic local fixture and offline-cached presentation material.
4. WHEN live application behavior fails THE release process SHALL use a candidate-matched fallback recording and clearly identify the fallback before continuing.
5. WHEN submission text mentions Android THE release process SHALL state whether Android is architecture, prototype, test evidence, or shipped package.
6. WHEN final materials are uploaded THE release process SHALL verify links, access permissions, media playback, checksums, deadlines/time zones, and receipt without exposing private credentials.

### Requirement 9: Promotion, rollback, and post-release records (R9)

**User Story:** As a maintainer, I want controlled rollout and rollback records so that a harmful release can be stopped without losing accountability.

#### Acceptance Criteria

1. WHEN a verified artifact is promoted THE release process SHALL reuse the verified application bits and SHALL record channel, time, actor, artifact checksum, and metadata revision.
2. WHEN phased rollout is supported THE release process SHALL begin with the smallest practical audience and monitor only privacy-approved aggregate stability signals or explicit reports.
3. WHEN a severe crash, security issue, data-loss risk, disclosure mismatch, or installation failure appears THE release process SHALL halt rollout and invoke the documented channel-specific rollback or delisting path.
4. WHEN rollback changes source, dependencies, or package bits THE release process SHALL create and verify a new candidate rather than relabeling an untested artifact.
5. WHEN release activity concludes THE release process SHALL retain the non-secret manifest, approvals, checksums, gate summary, known limitations, waiver status, store receipts, and incident links according to the project retention policy.
6. WHEN a waiver expires THE release process SHALL block the next promotion until the linked issue is resolved or a newly reviewed bounded decision is recorded.
