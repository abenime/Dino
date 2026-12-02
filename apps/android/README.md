# Dino Android Browser

Dino is a Kotlin and Jetpack Compose Android browser shell around Android System WebView. It targets Android 9 and newer (`minSdk 28`) and builds one universal APK with no ABI or density splits.

Dino is an independent project and is not affiliated with or endorsed by Google or Chrome. Its artwork and interaction design are original.

## First-run experience

The first launch starts an original Canvas runner immediately. The browser is warmed only after the first game frame. Reaching score 100 starts the awakening transition. Dino records onboarding completion only after the browser shell has been laid out and a browser frame has been presented. A **Skip awakening** control appears after three collisions or 60 seconds of active, resumed gameplay. The transition respects Dino's reduced-motion setting and the system animator setting; awakening haptics can be muted. Settings can replay the experience without clearing prior completion.

## Browser features

- Shared-vector-tested URL/search routing with explicit blocked-scheme rejection and canonical localhost, IP, IPv6, and IDN handling
- Back, forward, reload/stop, progress, controlled local new-tab and offline pages
- Up to 20 tab records and an LRU cap of three live WebViews; inactive views are paused and low-memory callbacks evict background views
- Room-backed local bookmarks and a bounded 2,000-entry history
- Separate private activity in the `:private` process with a WebView data-directory suffix, no Room/DataStore container, screenshots blocked, startup cleanup barrier, and a cleanup-required marker
- AndroidX WebKit asset loading, Safe Browsing, TLS-error cancellation, no mixed content, no file/content access, and no third-party cookies
- Immutable in-memory tracker matcher generated from the canonical shared starter policy
- User-confirmed camera, microphone, and location requests bound to the active tab, WebView owner, origin, and document generation
- System file chooser and DownloadManager operations invalidated when their owning document becomes stale
- Find in page, per-tab desktop mode and text zoom, share/copy/open externally, and category-based data clearing
- Five canonical shared themes and eight canonical shared dinosaur identities

**Private tabs** open alongside normal tabs, from the menu or the tab list. They use their own WebView profile, so their cookies, site storage, and cache stay apart from normal tabs, and nothing from them is added to history or restored after a restart. While any are open, a notification offers **Close all private tabs**. Closing the last one deletes the profile; if Dino is stopped unexpectedly first, the next launch deletes it. While a private tab is on screen, Android shows a blank preview in recent apps and blocks screenshots.

Private tabs need a WebView with profile support. On phones with an older WebView, Dino opens private browsing in a separate private window and process instead. Private browsing does not hide you from websites or your network. Downloads, copied links, shared links, and external apps leave private browsing.

## Shared-contract generation

Gradle runs `generateSharedContracts` before Android resource processing and Kotlin compilation. The task validates the repository's versioned shared JSON and passive SVG inputs, copies their bytes into `app/build/generated/shared-contracts`, generates immutable last-known-good source data, and places all shared golden vectors in generated test resources. The task never writes to `shared/`.

Runtime loaders enforce schema version, byte, string, path, color, enum, reference, and collection bounds. Unsupported or malformed bundled resources select the generated safe fallback and emit a category-only diagnostic.

## Build

The checked-in `app/gradle.lockfile` pins the resolved app graph. Install Java 17 or newer and an Android SDK containing compile SDK 36.1 and Build Tools 36.1.0. Point an untracked `local.properties` at your SDK, for example:

```properties
sdk.dir=/path/to/Android/Sdk
```

From the repository root, keep Gradle's cache within the Android project when reproducing the strict workspace setup:

```bash
cd apps/android
GRADLE_USER_HOME="$PWD/.gradle-user-home" ./gradlew --no-daemon testDebugUnitTest lintDebug assembleDebug
```

Debug universal APK:

```text
app/build/outputs/apk/debug/app-debug.apk
```

Release creates a small, signed APK at `app/build/outputs/apk/release/app-release.apk`. See [Signing](#signing):

```bash
GRADLE_USER_HOME="$PWD/.gradle-user-home" ./gradlew --no-daemon lintRelease assembleRelease
```

## Tests

Local JUnit suites execute every shared omnibox, tracker, and awakening golden vector. They also cover malformed and unsupported contracts, safe fallback selection, canonical local-page origin checks, blocked-count concurrency, request-token identity, navigation denial and bounds, runner unlock/skip rules, and bounded tab behavior. The Gradle generator has Node tests for passive-SVG rejection.

## Validation still requiring a device

System WebView rendering, site-permission dialogs, file chooser results, DownloadManager destinations on Android 9, process/profile isolation after forced process death, renderer recovery, network-loss handling, accessibility/TalkBack, and release performance require emulator or physical-device checks. Final lifecycle and performance validation should include a low-memory Android 9 device and declared release-test hardware.

## Signing

Android refuses to install an unsigned APK. `./gradlew assembleRelease` now always creates a signed file at `app/build/outputs/apk/release/app-release.apk`:

- **With your private key**, when the `DINO_KEYSTORE_*` and `DINO_KEY_*` variables are set. Use this for every APK you share.
- **With this computer's debug key** otherwise. It installs fine for testing, but each computer has a different debug key.

An update only installs over an app signed with the **same key**. If Android says **App not installed** or mentions a conflict, uninstall the old Dino first. This deletes its data.

To set up your private key:

1. Run `bash scripts/create-release-key.sh`. It saves the key in `~/.dino-release-key`.
2. **Back up that folder somewhere private, and never add it to Git.** Without it, people would have to uninstall Dino to get a newer version.
3. On GitHub, open **Settings > Secrets and variables > Actions**. Add a repository secret for each `.txt` file, named after the file without `.txt`.

Each shared build also needs a higher `DINO_VERSION_CODE`. GitHub sets it automatically.

## Test on an emulator

With one emulator running, this installs the APK and uses it like a person would. **It removes any copy of Dino already on that emulator, along with its data.**

```bash
bash scripts/smoke-test.sh app/build/outputs/apk/release/app-release.apk
```
