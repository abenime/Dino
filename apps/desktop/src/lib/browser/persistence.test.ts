import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  LEGACY_DINO_IDS,
  LEGACY_THEME_IDS,
  createDefaultSnapshot,
  persistableSnapshot,
  sanitizeSnapshot,
} from './persistence';
import { createTab } from './tabs';

describe('browser persistence boundary', () => {
  it('never persists private tabs', () => {
    const snapshot = createDefaultSnapshot(100);
    snapshot.tabs.push(createTab({ id: 'tab-private', now: 100, isPrivate: true }));
    snapshot.downloads.push({
      id: 'download-private',
      tabId: 'tab-private',
      url: 'https://private.example/secret.zip',
      fileName: 'secret.zip',
      isPrivate: true,
      status: 'awaiting-confirmation',
      receivedBytes: 0,
      createdAt: 100,
    });
    const persisted = persistableSnapshot(snapshot);
    expect(persisted.tabs.every((tab) => !tab.isPrivate)).toBe(true);
    expect(persisted.tabs.some((tab) => tab.id === 'tab-private')).toBe(false);
    expect(persisted.downloads.some((download) => download.id === 'download-private')).toBe(false);
  });

  it('rejects privileged URLs from restored tabs and bookmarks', () => {
    const restored = sanitizeSnapshot({
      onboardingComplete: true,
      tabs: [{ id: 'tab-bad', url: 'file:///C:/secret.txt' }],
      bookmarks: [{ id: 'bad', title: 'bad', url: 'javascript:alert(1)' }],
    }, 100);
    expect(restored.tabs).toHaveLength(1);
    expect(restored.tabs[0].url).toBe('dino://newtab');
    expect(restored.bookmarks).toEqual([]);
  });

  it('migrates every schema-1 desktop theme and dinosaur ID deterministically', () => {
    for (const [legacyTheme, canonicalTheme] of Object.entries(LEGACY_THEME_IDS)) {
      const restored = sanitizeSnapshot({ schemaVersion: 1, settings: { themeId: legacyTheme } }, 100);
      expect(restored.settings.themeId).toBe(canonicalTheme);
    }
    for (const [legacyDino, canonicalDino] of Object.entries(LEGACY_DINO_IDS)) {
      const restored = sanitizeSnapshot({ schemaVersion: 1, settings: { dinoId: legacyDino } }, 100);
      expect(restored.settings.dinoId).toBe(canonicalDino);
    }
  });

  it('retains canonical IDs and completion while upgrading schema-less legacy state', () => {
    const restored = sanitizeSnapshot({
      onboardingComplete: true,
      settings: { themeId: 'cursed-jungle', dinoId: 'spinosaurus' },
    }, 100);
    expect(restored.schemaVersion).toBe(2);
    expect(restored.onboardingComplete).toBe(true);
    expect(restored.settings.themeId).toBe('cursed-jungle');
    expect(restored.settings.dinoId).toBe('spinosaurus');
  });

  it('upgrades an old session to a split pair and Google once', () => {
    const tabs = ['tab-a', 'tab-b', 'tab-c'].map((id) => ({ id, url: 'https://example.com/' }));
    const old = sanitizeSnapshot({
      schemaVersion: 2,
      settings: { searchEngine: 'duckduckgo' },
      tabs,
      activeTabId: 'tab-a',
      split: { enabled: true, secondaryTabId: 'tab-c', ratio: 0.4 },
    }, 100);
    expect(old.settings.searchEngine).toBe('google');
    expect(old.splits).toEqual([{ leftId: 'tab-a', rightId: 'tab-c', ratio: 0.4 }]);
    expect(old.tabs.map((tab) => tab.id)).toEqual(['tab-a', 'tab-c', 'tab-b']);

    const chosen = persistableSnapshot({ ...old, settings: { ...old.settings, searchEngine: 'duckduckgo' } });
    expect(chosen.settings.searchEngine).toBe('duckduckgo');
    expect(chosen.splits).toEqual(old.splits);
  });

  it('rejects unsupported persisted schema versions', () => {
    const restored = sanitizeSnapshot({ schemaVersion: 99, onboardingComplete: true }, 100);
    expect(restored.schemaVersion).toBe(2);
    expect(restored.onboardingComplete).toBe(false);
  });

  it('sanitizes arbitrary JSON-shaped input without throwing', () => {
    fc.assert(fc.property(fc.jsonValue(), (value) => {
      const snapshot = sanitizeSnapshot(value, 100);
      expect(snapshot.schemaVersion).toBe(2);
      expect(snapshot.tabs.length).toBeGreaterThan(0);
      expect(snapshot.tabs.some((tab) => tab.id === snapshot.activeTabId)).toBe(true);
    }));
  });
});
