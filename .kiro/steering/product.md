---
inclusion: always
---
# Product steering

## Product definition

Dino is a Windows-first browser shell with an Android companion. On first launch, an original pixel runner asks the player to reach score 100. A short awakening transition then reveals the real browser. Returning launches prioritize immediate browsing, and users can replay the sequence from settings.

Dino uses original art and interaction design. Never copy Chrome Dino sprites, sounds, animation frames, level layouts, UI trade dress, or wording. Keep the non-affiliation statement in public project material.

## User promise

- The costume is memorable but never blocks ongoing use after onboarding.
- Core browsing controls are platform-integrated, readable, keyboard/touch accessible, and faster to reach than decorative controls.
- “Fast,” “private,” and “tracker protection” claims match measured or documented behavior.
- Reduced motion, mute, replay, and reset controls are first-class behavior.
- A user can deny permissions, clear data by category, and disable protection for a broken site.
- Failure states explain what happened and provide a safe recovery action.

## Priority order

1. Safe, correct navigation and permission behavior.
2. Reliable game-to-browser vertical slice on Windows.
3. Measured startup, transition, tab, and memory performance.
4. Browser fundamentals: omnibox, tabs, history, bookmarks, downloads, uploads, find, share, zoom, and clear data.
5. Android parity through the shared behavior contracts.
6. Optional protection and visual polish.

Do not trade items 1–4 for more themes, continuous effects, account sync, extensions, a custom engine, a password manager, a VPN, or an AI assistant.

## Experience rules

The state machine is explicit: `GAME -> TRANSFORMATION -> BROWSER`. Persist onboarding completion only after the browser is visible. Score events at or above 100 trigger at most one transition. A failed transition recovers without marking onboarding complete.

Decorative pixel treatments may appear in the game, bounded transition, new-tab page, and noncritical accents. Body text, permission prompts, warnings, forms, and browser controls use accessible platform semantics and legible typography. Normal web browsing has no persistent shader, scanline, blur, or particle overlay.

## Platform position

Windows is the reference behavior and first complete release. Android follows the same theme IDs, state transitions, omnibox decisions, and tracker matching while using Android-native lifecycle and permission patterns. Never present unimplemented Android behavior as shipped.

## Product language

Use “Windows-first,” “maintained platform web engine,” “private browsing avoids Dino-managed durable history,” and “optional tracker protection.” Do not claim anonymity, perfect blocking, a custom browser engine, or universal speed improvements to third-party pages.
