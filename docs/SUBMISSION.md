# Kiroween 2026 submission text

Copy-ready text for the Devpost form. The only item left to fill in is the demo video URL. Check each claim against [the claim rules](HACKATHON.md#honest-claims) before pasting.

## Basics

- **Project name:** Dino
- **Category:** Costume Contest
- **Repository:** https://github.com/abenime/Dino (MIT license, `.kiro/` committed and not ignored)
- **Working app:** https://github.com/abenime/Dino/releases (latest `Dino build <number>`: Windows installer, Linux `.deb`, Android APK)
- **Demo video:** `[public YouTube URL, under 3 minutes]`
- **Bonus prizes to select:** Best Demo (automatic). No other bonus prize applies.

## Elevator pitch (under 200 characters)

A browser you have to earn. Outrun a pixel T. rex, hit score 100, and watch Dino awaken into a real browser for Windows, Linux, and Android.

Shorter option: Survive a haunted pixel runner to unlock a real browser.

## About the project

### Inspiration

Browsers are the one app people open all day, and they look the same everywhere. The offline-dinosaur runner shows that a tiny game can make a plain tool memorable. We asked what happens if the game is the front door: you play first, and winning turns the costume into a working browser. The game never gets in the way afterward. It stays one tap away as free play.

### What it does

On first launch Dino shows a dark pixel runner. A scary T. rex chases a runaway through a haunted night of skulls, graves, coffins, and reapers. Reach score 100 and the chase ends with a short blood-red awakening transition. The real browser then appears.

After that, Dino opens straight to browsing. It has:

- Tabs, private tabs, bookmarks, history, and a new-tab page on all three apps
- Split view on Windows and Linux
- An omnibox that follows shared routing rules and rejects `javascript:`, `data:`, and `file:` addresses
- Optional tracker protection with a blocked count
- Permission prompts for camera, microphone, and location that default to deny
- Download prompts that ask first and clean up file names
- Reduced-motion, mute, replay, and reset controls

Replay the game from settings at any time.

Apps:

- **Windows:** Svelte 5, TypeScript, Tauri 2, Rust, and WebView2-backed child webviews
- **Linux:** the same interface hosted in Electron, packaged as a `.deb`. We chose Electron because Ubuntu's WebKitGTK cannot make video calls.
- **Android:** Kotlin, Jetpack Compose, and Android System WebView, with private tabs in a separate process

Dino uses maintained platform web engines. It does not ship a custom engine.

### How we built it

We used Kiro for spec-driven development, in this order:

1. **Steering first.** Five always-on files (`product`, `tech`, `structure`, `security`, `performance`) set the rules before any code: explicit `GAME -> TRANSFORMATION -> BROWSER` states, no custom engine, deny-by-default permissions, and no speed claim without release-build evidence.
2. **One spec per app.** Windows, Android, Linux, and release each have EARS requirements, a design with a traceability table, and a task plan.
3. **Shared contracts.** Themes, tracker rules, and golden test vectors live in `shared/` as passive JSON and SVG. Every app copies them and runs the same 36 vectors, so the omnibox, tracker matching, and awakening transitions behave the same way on each platform.
4. **Hooks as guardrails.** Save and task-complete hooks run the validators and never change files.
5. **Honest task files.** A task can be checked only with a direct evidence line. A custom validator enforces this.

### Challenges

- Ordinary iframes cannot show sites that refuse framing, so Windows uses Tauri's child-webview API. We pinned it, documented the risk, and gave remote pages no shell capability.
- Calls broke on Ubuntu's WebKitGTK, which led to the Electron Linux app. The Linux end-to-end run includes a real WebRTC call.
- Keeping a scary costume from becoming a burden. The effects are limited to the game, the transition, and the new-tab page. Normal browsing has no overlay.

### Accomplishments

- Three working apps from one set of contracts, built automatically on every push to `main`
- 36 shared golden vectors, 63 Windows-shell tests (last run 2026-11-12), 17 Linux unit tests, and 76 headless Linux end-to-end checks that pass
- Original art only: eight dinosaurs and five scenes as validated, script-free SVG
- Public claims that match what we measured. Windows launch behavior, device performance, and accessibility audits are not yet verified, and the docs say so.

### What we learned

Writing the security and product rules once as steering saved the most time. The agent kept refusing shortcuts, such as widening a remote page's permissions, because the steering said no. Task evidence rules also stopped us from calling work done too early.

### What's next

Verify the Windows build on clean Windows 10 and 11 machines, run the release benchmarks, add Android signing keys, and move the Linux package to a signed repository for updates.

### Built with

Kiro, Svelte 5, TypeScript, Tauri 2, Rust, WebView2, Electron, Kotlin, Jetpack Compose, Room, DataStore, Android System WebView, Vitest, fast-check, GitHub Actions, Node.js.

### Non-affiliation

The layout and default dark palette are inspired by Google Chrome. All sprites, icons, scenery, and game code are original. Dino is not affiliated with or endorsed by Google. The font is Pixelify Sans under the SIL Open Font License 1.1.

## Notes for judges (private field)

- No login. Download the latest build from the Releases page. Windows: run the installer (unsigned, so SmartScreen may warn). Linux: `sudo apt install ./dino-browser_1.0.0_amd64.deb`. Android: install the APK (Android 9 or newer).
- To pass the first game, reach score 100. On Android a **Skip awakening** control appears after three collisions or 60 seconds. Settings can replay the game.
- Validate source: `npm ci && npm run check` at the repository root. Linux app: `cd apps/desktop && npm ci`, then `cd ../linux && npm ci && npm run validate`.
- Start with `.kiro/steering/`, `.kiro/specs/`, and `.kiro/hooks/`.

## How we used Kiro

**Kiro CLI and Kiro IDE.** We used both. The CLI did most of the building.

- **CLI:** Faster to start and lighter on memory than an IDE window. We ran several CLI sessions at once, for example one on the Android app, one on the Linux app, and one on the shared validators, each in its own terminal. The CLI is also where we are most comfortable, so we stayed in flow. Steering, specs, and hooks load the same way in both, so every session followed the same rules.
- **IDE:** Used for the structured parts of the work: writing and reviewing the specs, steering, and hook files, and reading diffs before accepting them.

We did not use Kiro Web or Kiro Crew.

**Steering.** Five always-on files hold durable decisions. The biggest effect came from the `security` and `product` files. They are written as rules the agent can check, for example "Reject `javascript:`, `data:`, and `file:` from the omnibox" and "Do not claim anonymity." `tech` and `structure` kept three apps in separate folders with one shared contract. We updated them when Linux was added, instead of letting the code drift from them.

**Specs.** Four specs (`windows-browser`, `android-browser`, `linux-browser`, `release-and-submission`) hold about 200 EARS acceptance criteria. Each design ends with a requirements traceability table. Each task has a requirement marker, and a checked task needs an evidence marker that names a command or run. Compared with vibe coding, this made the agent stop at security boundaries and left a record of what was and was not verified. About 150 tasks and subtasks across the specs are still unchecked on purpose, because Windows launch, device, accessibility, signing, and benchmark evidence does not exist yet. Parallel CLI sessions worked well with specs, because each session could take a different spec or task without overlapping.

**Hooks.** Five hooks, all read-only:

- Validate Kiro files after saving a steering, spec, or hook file
- Validate shared assets after saving SVG, theme, blocklist, or vector files
- Run all root checks after a spec task finishes
- Type-check the Linux app after saving its TypeScript
- List overclaim words in public docs after saving them

The validators also reject hook commands that look destructive.

**Custom tooling.** `tools/validate-specs.mjs` checks spec structure, evidence markers, and hook safety. `tools/release/` writes non-signing release evidence. We did not use MCP servers, Kiro powers, or custom agents.

**Property-based testing.** The desktop shell uses fast-check for URL parsing, omnibox routing, geometry, tab ordering, persistence, tracker matching, and the game engine. These tests feed arbitrary and malformed input into code that handles untrusted addresses and stored state, which example-based tests tend to miss.
