import { DEFAULT_SETTINGS, DINO_IDS, THEME_IDS } from './themes';
import { SEARCH_ENGINES } from './omnibox';
import { arrangeSplitTabs, cleanSplits } from './splits';
import { createTab, normalizeTabs } from './tabs';
import {
  LOCAL_NEW_TAB_URL,
  isInternalUrl,
  localPageTitle,
  type Bookmark,
  type BrowserSettings,
  type BrowserSnapshot,
  type BrowserTab,
  type DinoId,
  type DownloadRecord,
  type HistoryEntry,
  type ThemeId,
} from './types';

export const STORAGE_KEY = 'dino.browser.snapshot.v2';
export const LEGACY_STORAGE_KEYS = ['dino.browser.snapshot.v1'] as const;
const MAX_HISTORY = 500;
const MAX_BOOKMARKS = 250;
const MAX_DOWNLOADS = 100;
const VALID_THEMES = new Set<string>(THEME_IDS);
const VALID_DINOS = new Set<string>(DINO_IDS);
const VALID_ENGINES = new Set(Object.keys(SEARCH_ENGINES));

// Schema 1 used fictional desktop-only IDs. This fixed table preserves each user's
// selection while moving persisted state to the canonical shared contract.
export const LEGACY_THEME_IDS: Readonly<Record<string, ThemeId>> = {
  graveyard: 'haunted-graveyard',
  'blood-moon': 'meteor-wasteland',
  phantom: 'fossil-laboratory',
  'toxic-crypt': 'cursed-jungle',
  'midnight-arcade': 'midnight-museum',
};

export const LEGACY_DINO_IDS: Readonly<Record<string, DinoId>> = {
  bonebite: 'tyrannosaurus',
  emberjaw: 'triceratops',
  mossback: 'velociraptor',
  voidling: 'stegosaurus',
  specter: 'ankylosaurus',
  pumpkin: 'spinosaurus',
  frostfang: 'parasaurolophus',
  glitch: 'brachiosaurus',
};

function record(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}

function finiteNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function safeRemoteUrl(value: unknown): string | null {
  if (value === LOCAL_NEW_TAB_URL) return value;
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

function canonicalThemeId(value: unknown, legacy: boolean): ThemeId {
  const id = typeof value === 'string' ? value : '';
  if (VALID_THEMES.has(id)) return id as ThemeId;
  if (legacy && id in LEGACY_THEME_IDS) return LEGACY_THEME_IDS[id];
  return DEFAULT_SETTINGS.themeId;
}

function canonicalDinoId(value: unknown, legacy: boolean): DinoId {
  const id = typeof value === 'string' ? value : '';
  if (VALID_DINOS.has(id)) return id as DinoId;
  if (legacy && id in LEGACY_DINO_IDS) return LEGACY_DINO_IDS[id];
  return DEFAULT_SETTINGS.dinoId;
}

function cleanSettings(value: unknown, legacy: boolean): BrowserSettings {
  const source = record(value) ?? {};
  return {
    themeId: canonicalThemeId(source.themeId, legacy),
    dinoId: canonicalDinoId(source.dinoId, legacy),
    searchEngine: VALID_ENGINES.has(String(source.searchEngine)) ? source.searchEngine as BrowserSettings['searchEngine'] : DEFAULT_SETTINGS.searchEngine,
    homepage: safeRemoteUrl(source.homepage) ?? DEFAULT_SETTINGS.homepage,
    reducedMotion: source.reducedMotion === true,
    muted: source.muted === true,
    blockingEnabled: source.blockingEnabled !== false,
    sleepAfterMinutes: Math.min(120, Math.max(1, finiteNumber(source.sleepAfterMinutes, DEFAULT_SETTINGS.sleepAfterMinutes))),
    restoreSession: source.restoreSession !== false,
    showFavorites: source.showFavorites !== false,
  };
}

function cleanTab(value: unknown, now: number): BrowserTab | null {
  const source = record(value);
  if (!source || source.isPrivate === true) return null;
  const url = typeof source.url === 'string' && isInternalUrl(source.url) ? source.url : safeRemoteUrl(source.url);
  if (!url) return null;
  const id = typeof source.id === 'string' && /^tab-[a-z\d-]+$/i.test(source.id) && source.id.length <= 100 ? source.id : undefined;
  return createTab({
    id,
    now: finiteNumber(source.createdAt, now),
    url,
    title: localPageTitle(url) === null && typeof source.title === 'string' ? source.title.slice(0, 200) : undefined,
    active: false,
  });
}

function cleanHistory(value: unknown): HistoryEntry | null {
  const source = record(value);
  const url = safeRemoteUrl(source?.url);
  if (!source || !url || url === LOCAL_NEW_TAB_URL) return null;
  return {
    id: typeof source.id === 'string' ? source.id.slice(0, 100) : `history-${finiteNumber(source.visitedAt, Date.now())}`,
    title: typeof source.title === 'string' ? source.title.slice(0, 200) : url,
    url,
    visitedAt: finiteNumber(source.visitedAt, Date.now()),
  };
}

function cleanBookmark(value: unknown): Bookmark | null {
  const source = record(value);
  const url = safeRemoteUrl(source?.url);
  if (!source || !url || url === LOCAL_NEW_TAB_URL) return null;
  return {
    id: typeof source.id === 'string' ? source.id.slice(0, 100) : `bookmark-${Date.now()}`,
    title: typeof source.title === 'string' ? source.title.slice(0, 200) : url,
    url,
    createdAt: finiteNumber(source.createdAt, Date.now()),
  };
}

function cleanDownload(value: unknown): DownloadRecord | null {
  const source = record(value);
  const url = safeRemoteUrl(source?.url);
  if (!source || source.isPrivate === true || !url || typeof source.fileName !== 'string') return null;
  const allowed = new Set(['pending', 'awaiting-confirmation', 'downloading', 'complete', 'cancelled', 'failed']);
  return {
    id: typeof source.id === 'string' ? source.id.slice(0, 100) : `download-${Date.now()}`,
    tabId: typeof source.tabId === 'string' && /^tab-[a-z\d-]+$/i.test(source.tabId) && source.tabId.length <= 100
      ? source.tabId
      : 'tab-closed',
    url,
    fileName: source.fileName.replace(/[<>:"/\\|?*\x00-\x1f]/g, '_').slice(0, 180) || 'download',
    isPrivate: false,
    status: allowed.has(String(source.status)) ? source.status as DownloadRecord['status'] : 'failed',
    receivedBytes: Math.max(0, finiteNumber(source.receivedBytes, 0)),
    totalBytes: typeof source.totalBytes === 'number' ? Math.max(0, source.totalBytes) : undefined,
    createdAt: finiteNumber(source.createdAt, Date.now()),
    error: typeof source.error === 'string' ? source.error.slice(0, 500) : undefined,
  };
}

export function createDefaultSnapshot(now = Date.now()): BrowserSnapshot {
  const tab = createTab({ now });
  return {
    schemaVersion: 2,
    onboardingComplete: false,
    settings: { ...DEFAULT_SETTINGS },
    tabs: [tab],
    activeTabId: tab.id,
    bookmarks: [],
    history: [],
    downloads: [],
    splits: [],
  };
}

export function sanitizeSnapshot(value: unknown, now = Date.now()): BrowserSnapshot {
  const defaults = createDefaultSnapshot(now);
  const source = record(value);
  if (!source) return defaults;
  const version = source.schemaVersion;
  if (version !== undefined && version !== 1 && version !== 2) return defaults;
  const legacy = version !== 2;
  const settings = cleanSettings(source.settings, legacy);
  const rawTabs = Array.isArray(source.tabs) ? source.tabs.map((tab) => cleanTab(tab, now)).filter((tab): tab is BrowserTab => tab !== null) : [];
  const tabsToRestore = settings.restoreSession ? rawTabs.slice(0, 30) : [];
  const normalized = normalizeTabs(tabsToRestore, typeof source.activeTabId === 'string' ? source.activeTabId : '', now);
  const cleanList = <T>(raw: unknown, cleaner: (entry: unknown) => T | null, max: number): T[] =>
    Array.isArray(raw) ? raw.map(cleaner).filter((entry): entry is T => entry !== null).slice(0, max) : [];
  // Sessions saved before split pairs have a single `split` that followed the active tab.
  const oldSplit = record(source.split);
  const oldPair = oldSplit?.enabled === true
    ? [{ leftId: normalized.activeTabId, rightId: oldSplit.secondaryTabId, ratio: oldSplit.ratio }]
    : [];
  const splits = cleanSplits(source.splits ?? oldPair, normalized.tabs);
  // Those sessions also saved DuckDuckGo as the default, so move them to Google once.
  if (oldSplit && settings.searchEngine === 'duckduckgo') settings.searchEngine = 'google';

  return {
    schemaVersion: 2,
    onboardingComplete: source.onboardingComplete === true,
    settings,
    tabs: arrangeSplitTabs(normalized.tabs, splits),
    activeTabId: normalized.activeTabId,
    bookmarks: cleanList(source.bookmarks, cleanBookmark, MAX_BOOKMARKS),
    history: cleanList(source.history, cleanHistory, MAX_HISTORY),
    downloads: cleanList(source.downloads, cleanDownload, MAX_DOWNLOADS),
    splits,
  };
}

export function persistableSnapshot(snapshot: BrowserSnapshot): BrowserSnapshot {
  return sanitizeSnapshot({
    ...snapshot,
    tabs: snapshot.tabs.filter((tab) => !tab.isPrivate),
    history: snapshot.history.slice(0, MAX_HISTORY),
    bookmarks: snapshot.bookmarks.slice(0, MAX_BOOKMARKS),
    downloads: snapshot.downloads
      .filter((download) => !download.isPrivate && !['pending', 'awaiting-confirmation'].includes(download.status))
      .slice(0, MAX_DOWNLOADS),
  });
}
