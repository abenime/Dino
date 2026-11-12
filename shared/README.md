# Shared contracts

`shared/` contains the executable clients' common source inputs. It contains no runtime JavaScript, platform UI, secrets, remote configuration, or generated binaries.

## Compatibility policy

Every JSON document has an integer `schemaVersion`. A consumer must support that exact version or use its bundled last-known-good document. Unknown optional object properties may be ignored, but unknown enum values and missing required fields are errors. A semantic change to matching, state transitions, required fields, or field meaning requires a schema-version increment and updated golden vectors.

Root-relative paths use `/` separators and must remain within `shared/`. App build tasks copy validated artifacts into platform-owned resource locations without editing the source files.

## Contents

- [`assets/`](assets/README.md): original, passive, integer-grid pixel SVGs.
- [`themes/themes.json`](themes/themes.json): five theme identities, semantic color tokens, featured dinosaurs, and bounded transition choices.
- [`blocklists/starter-trackers.json`](blocklists/starter-trackers.json): conservative host-suffix policy data with independent provenance notes.
- [`test-vectors/`](test-vectors/): normative examples for tracker matching, omnibox routing, and awakening-state transitions.

## Consumer obligations

1. Validate bundled files during the platform build and validate again when decoding into typed models.
2. Apply size and item-count limits before allocating large collections.
3. Never interpret a shared string as code, a shell command, an unrestricted path, or active browser markup.
4. Run the same golden vectors in Windows and Android tests.
5. Record the accepted schema versions in diagnostic build metadata without recording browsing data.
6. Fail to bundled safe defaults with a visible diagnostic event when a contract is invalid.

Run `npm run check:assets` from the repository root before proposing changes.
