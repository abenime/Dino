# Performance methodology

## Principle

Dino calls itself fast only when a reproducible release-build measurement supports the claim. Debug timings, emulator-only results, and a single best run are diagnostic data, not submission evidence. No retained native or device release measurement is currently recorded in this repository; the values below remain targets.

## Initial budgets

These budgets are targets for implementation and must be reviewed after the first baseline on declared reference hardware.

| Scenario | Windows reference target | Android reference target |
| --- | ---: | ---: |
| Cold launch to interactive returning-user chrome, p50 / p95 | 900 ms / 1,500 ms | 1,000 ms / 1,700 ms |
| First launch to playable game frame, p50 / p95 | 500 ms / 800 ms | 550 ms / 900 ms |
| Score trigger to interactive browser, p50 / p95 | 1,200 ms / 1,500 ms | 1,200 ms / 1,500 ms |
| Warm tab switch, p95 | 120 ms | 150 ms |
| Browser-chrome input response, p95 | 100 ms | 100 ms |
| Dropped/slow frames during normal browser-chrome interaction | under 1% | under 1% |

Normal browsing has no permanent animated scanline, blur, particle, or glitch overlay above the web surface. The awakening can use a bounded effect, and reduced-motion mode replaces it with a short crossfade.

## Reference environments

Every published result identifies:

- device model, CPU, RAM, storage class, display refresh rate, and power mode;
- operating-system version and patch level;
- WebView2 or Android System WebView version;
- app version, commit, architecture, and release/profile configuration;
- network profile and whether the measured page is local or remote;
- number of iterations, warm-up policy, median, p95, and failures.

Use one representative lower-spec supported device and one typical device per platform. Keep both in the report even when a newer flagship looks better.

## Test fixtures

Startup and UI benchmarks use deterministic local content. Navigation benchmarks use a versioned local HTTP test site with fixed assets and latency profiles. A separate exploratory run can use public pages, but it cannot replace controlled evidence because network and page changes make comparisons invalid.

Store raw machine-readable measurements as release artifacts, not in source control. Store the harness version, scenario definitions, summaries, and result hashes in the release evidence bundle.

## Measurement protocol

1. Build the exact release candidate with optimization, trimming/shrinking, and production logging settings.
2. Verify the package signature and commit identifier.
3. Reset only the state named by the scenario. Do not clear unrelated operating-system caches to manufacture results.
4. Run at least 5 warm-up iterations and 30 measured iterations for latency distributions.
5. Record failed and timed-out iterations instead of deleting them.
6. Compare p50 and p95 against the previous accepted release and the absolute budget.
7. Investigate a p95 regression over 10% even when the absolute budget still passes.

Windows should use suitable packaged-app startup and UI instrumentation plus Event Tracing for Windows when deeper diagnosis is needed. Android should use Macrobenchmark, Baseline Profiles, frame timing, and memory tools against release-like builds. Tool versions belong in app-local benchmark projects.

## Memory and tab pressure

Measure private and regular sessions with 1, 5, and 10 logical tabs. Report total process-set memory where the platform exposes it and note engine child processes. Exercise low-memory eviction and restore; a restored tab may reload, but selection and close actions must remain responsive and must not crash.

Set the live-engine limit from measured memory behavior rather than a hard-coded marketing target. The tab coordinator should suspend least-recently-used background tabs before the operating system kills the whole app.

## Energy and network

Verify that an idle new-tab page has no animation loop, polling timer, or tracker-list network request. Background work must be bounded and respect platform scheduling constraints. Record bytes requested by Dino-owned services separately from page traffic; the target is zero Dino-owned periodic traffic until an update service is explicitly designed and reviewed.

## Release gate and claims

A release fails its performance gate when an absolute budget is missed, p95 regresses by more than 10% without an accepted explanation, the renderer crashes during the scenario set, or evidence lacks environment metadata. A waiver names the metric, observed value, user effect, owner, expiry, and follow-up task.

Submission material may state measured values only with the device and build context nearby. Use “target” for unmeasured budgets and “measured” only for retained evidence.
