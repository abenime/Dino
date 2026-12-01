# Third-party software inventory

The submission build resolves these pinned direct dependencies from Google Maven or Maven Central. Transitive versions are constrained by the listed artifacts and the Compose BOM.

| Component | Version | License |
|---|---:|---|
| Android Gradle Plugin | 9.5.1 | Apache License 2.0 |
| Gradle wrapper/distribution | 9.6.0 | Apache License 2.0 |
| Kotlin Compose compiler plugin | 2.4.21 | Apache License 2.0 |
| Kotlin Symbol Processing | 2.3.10 | Apache License 2.0 |
| Compose BOM | 2026.04.01 | Apache License 2.0 |
| AndroidX Activity Compose | 1.12.4 | Apache License 2.0 |
| AndroidX Core KTX | 1.17.0 | Apache License 2.0 |
| AndroidX Lifecycle | 2.10.0 | Apache License 2.0 |
| AndroidX DataStore | 1.3.0 | Apache License 2.0 |
| AndroidX Room | 2.8.5 | Apache License 2.0 |
| AndroidX WebKit | 1.18.0 | Apache License 2.0 |
| kotlinx-coroutines | 1.10.2 | Apache License 2.0 |
| kotlinx-serialization JSON | 1.8.1 | Apache License 2.0 |
| Pixelify Sans (`assets/fonts`, licence in `assets/licenses`) | Variable | SIL Open Font License 1.1 |
| JUnit 4 (tests only) | 4.13.2 | Eclipse Public License 1.0 |

Android System WebView is supplied and maintained by the device. Dino does not bundle or fork a browser engine. Verify the generated release dependency report and packaged notices before distribution.
