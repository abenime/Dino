# Hackathon demo and submission

Dino is the browser you have to earn: outrun a pixel T. rex in an original runner, score 100, and watch the dinosaur awaken into a real browser. It ships for Windows, Linux, and Android on maintained platform web engines.

Dino is the browser you have to survive: score 100 in an original pixel runner, watch the dinosaur awaken, and reveal a Windows-first browser shell with an Android companion architecture.

## Demo contract

Prepare a deterministic release build with a local demo site and a reset control that clears only demo onboarding state. Keep a screen recording as a fallback. Do not depend on venue Wi-Fi for the core flow.

### Three-minute run of show

| Time | Action | Evidence shown |
| --- | --- | --- |
| 0:00–0:15 | State the problem and Windows-first approach | Trusted shell plus maintained engine |
| 0:15–0:50 | Launch, play to 100, trigger awakening | Original game/art and bounded transition |
| 0:50–1:25 | Navigate from the omnibox and switch tabs | Responsive reference-client fundamentals |
| 1:25–1:50 | Show one permission denial and tracker decision | Safe defaults and transparent controls |
| 1:50–2:10 | Enable reduced motion or replay the awakening | Accessibility and repeatability |
| 2:10–2:35 | Show the shared theme/vector contract in Android unit checks or a clearly labeled prototype | Portable contract and app-local cross-check |
| 2:35–3:00 | Show retained startup/tab results if release measurements exist, then close on the product line | Measured values with device/build context, or clearly labeled targets |

Never describe a planned Android feature as shipped. Label prototypes, targets, and measured release behavior clearly.

## Demo rehearsal

- Charge the device, disable unrelated notifications, and verify screen scaling and audio levels.
- Test fresh install, returning launch, reset-and-replay, offline mode, renderer recovery, and reduced motion.
- Pin the exact WebView runtime used in evidence where the platform permits; otherwise record its version immediately before the demo.
- Keep the local fixture, installer/package, runtime prerequisites, checksum file, and fallback video available offline.
- Rehearse a keyboard-only Windows path and an Android screen-reader path if Android UI is shown.
- Use fictional history, bookmarks, downloads, and accounts. Never demo personal browsing data or credentials.

## Submission checklist

### Identity and story

- [ ] Name, short description, costume-category fit, and one-sentence pitch agree everywhere.
- [ ] Screenshots and video show only implemented behavior.
- [ ] The Chrome/Google non-affiliation statement is visible in project notes where appropriate.
- [ ] Original artwork and tracker-data provenance are included.

### Build and source

- [ ] The submission commit is tagged and the working tree provenance is recorded.
- [ ] `npm ci && npm run check` passes from a clean checkout.
- [ ] Platform release tests, lint, security checks, and performance gates pass.
- [ ] Packages install on clean supported reference devices.
- [ ] Artifact checksums and an inventory/SBOM are retained with release evidence.
- [ ] No signing key, token, personal URL, or local path appears in source, logs, screenshots, or packages.

### Privacy, security, and stores

- [ ] Privacy statements match observed release behavior and store disclosures.
- [ ] A monitored support and private security contact are configured.
- [ ] Website permissions, private-mode wording, clear-data behavior, and tracker controls are demonstrated accurately.
- [ ] Microsoft Store and Google Play declarations match each platform package; unimplemented platforms are not submitted.
- [ ] Third-party notices include every app dependency and binary runtime requirement.

### Evidence bundle

The source-owned generator writes preliminary manifests under ignored `artifacts/release-verification/`. Move retained release evidence to access-controlled external storage when it contains packages, device data, screenshots, or other large artifacts:

```text
release-evidence/<version>/
  manifest.json
  evidence.json
  gates/
  checksums.txt
  test-summary/
  performance/raw/
  performance/summary.md
  security-review.md
  privacy-review.md
  screenshots/
  demo-video/
  sbom/
```

The current manifest generator records source identity, clean-tree status, source-file hashes, the shared-tree hash, and required lock presence. The current verification index records command gate outcomes and limitations. A final release bundle must separately add toolchain and WebView runtime versions, package identifiers and hashes, immutable CI links, device evidence, legal inventory, and approvals. No evidence record may contain secret values.

## Honest claims

Use “Windows-first” to describe priority, not platform exclusivity. Use “fast” next to a measured scenario, percentile, device, and build. Use “tracker protection” rather than “blocks all ads.” Use “private browsing avoids Dino-managed durable history” rather than “anonymous.”

## Failure plan

If the live transition fails, show the fallback recording, then continue in a pre-opened release build. If the network fails, use the local fixture and make offline resilience part of the story. If a store build is not approved, submit the signed or testable package allowed by the event and label store status accurately.

The detailed release gates and ownership model live in [the release-and-submission spec](../.kiro/specs/release-and-submission/requirements.md).
