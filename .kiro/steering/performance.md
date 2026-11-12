---
inclusion: always
---
# Performance steering

## Measurement rule

Performance statements require release-build evidence on declared hardware. Use medians and p95 across retained iterations. Do not use debug builds, the fastest run, or an emulator-only result in product claims.

`docs/PERFORMANCE.md` defines initial budgets and the benchmark protocol. Investigate an absolute budget miss or p95 regression over 10 percent. A waiver names the scenario, measured value, user effect, owner, expiry, and follow-up work.

## Startup

Render the first useful native frame before optional database, network, thumbnail, or diagnostics work. First launch prioritizes the playable game frame; returning launch prioritizes interactive browser chrome. Warm one browser environment behind the opaque game when measurement shows a net benefit, but do not construct every tab or read full history at startup.

Persist onboarding completion only after the browser is visible. Keep the awakening bounded to 1.5 seconds and provide a short reduced-motion crossfade.

## Runtime

- Keep blocking work off the UI thread and make expensive work cancellable.
- Disable decorative continuous effects during normal browsing.
- Virtualize history, bookmark, download, and tab lists.
- Debounce persisted omnibox/history updates without delaying navigation.
- Keep tracker domains in a prebuilt in-memory lookup; never perform network or disk I/O inside request interception.
- Bound live engine instances and suspend least-recently-used background tabs based on measured memory pressure.
- Coalesce thumbnail capture and avoid capturing hidden/private tabs without a documented need.
- Use local precomputed new-tab content with no periodic network request or animation loop.

## Benchmark ownership

Windows app code owns packaged release startup, UI response, tab switching, renderer recovery, and memory scenarios. Android app code owns Macrobenchmark, Baseline Profile generation, frame timing, startup, and low-memory scenarios. Both use versioned local fixtures and preserve environment metadata.

Performance optimization must preserve security checks, accessibility, cancellation, and correct state. Prefer tracing and measurement over speculative caching. Remove an optimization that cannot demonstrate a useful effect or that makes lifecycle recovery unsafe.
