---
inclusion: always
---
# Structure steering

## Repository boundaries

```text
.kiro/                 Project steering, specs, and non-mutating hooks
shared/                Versioned cross-platform data, passive art, and vectors
tools/                 Root validation tools and tests
docs/                  Architecture, security, privacy, performance, and submission guidance
apps/desktop/          Existing Windows Svelte/Tauri/Rust shell and packaging
apps/linux/            Electron host for the desktop shell and the .deb package
apps/android/          Existing Android-owned Gradle build and application
dino.txt               Optional project-intent record, protected when present
```

Do not edit `dino.txt` unless the user explicitly asks to revise the historical intent record. Do not create generated output in `shared/`, `.kiro/`, or `docs/`. Build reports and packages belong in ignored output directories or external release evidence storage.

## Ownership

- A platform app owns its source, generated resources, toolchain pins, lockfiles, tests, and packaging. Current app-local behavior that differs from `shared/` must converge through the applicable unchecked spec tasks.
- `shared/` owns only behavior and presentation inputs that both clients can consume without platform code.
- `tools/` may inspect the repository but must not rewrite source during validation.
- `.kiro/steering/` records durable project constraints; feature decisions live in the relevant spec.
- `docs/` explains current policy and methodology. Specs describe planned acceptance behavior.

Root package metadata exists only for foundation validation. Do not turn it into a JavaScript workspace, force Rust or Gradle dependencies into it, or let root installs alter either app-local lock/cache tree.

## Naming and formats

Use lowercase kebab-case for directories, shared IDs, SVG names, specs, and documentation links. Platform language symbols follow native conventions. JSON uses two spaces, UTF-8, LF, a final newline, stable field order, and no comments. Markdown uses descriptive links and relative repository paths.

Theme and dinosaur asset paths must equal their shared IDs. Root-relative shared paths use `/` on every platform. SVG geometry stays integer-aligned and passive. Domain entries are lowercase canonical hostnames without schemes, paths, wildcards, or ports.

## Change placement

Put platform-independent examples in golden vectors, not duplicated constants. Put engine calls in browser adapters, persistence in infrastructure, policy in domain/application services, and visual state in platform presentation models. Avoid a generic `utils` layer; place a helper beside the concept that owns it.

Keep files focused. Split a component when it mixes engine callbacks, policy, persistence, and UI state. Do not reorganize unrelated files while implementing a scoped requirement.

## Documentation and traceability

Requirement IDs begin with `W` for Windows, `L` for Linux, `A` for Android, and `R` for release. Design traceability maps every requirement group to components and tests. Task files stay unchecked until implementation and validation are complete. Shared contract changes cite affected vectors and both platform consumers.
