import { formatDisplayUrl } from './omnibox';
import { LOCAL_NEW_TAB_URL, type BrowserTab } from './types';

export interface TabCollection {
  tabs: BrowserTab[];
  activeTabId: string;
}

export function makeId(prefix = 'tab'): string {
  const random = typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${prefix}-${random}`;
}

export function createTab(options: {
  id?: string;
  now?: number;
  url?: string;
  title?: string;
  isPrivate?: boolean;
  active?: boolean;
} = {}): BrowserTab {
  const now = options.now ?? Date.now();
  const url = options.url ?? LOCAL_NEW_TAB_URL;
  return {
    id: options.id ?? makeId(),
    title: options.title ?? (url === LOCAL_NEW_TAB_URL ? 'New haunt' : 'Loading…'),
    url,
    displayUrl: formatDisplayUrl(url),
    isPrivate: options.isPrivate ?? false,
    isPinned: false,
    loading: false,
    canGoBack: false,
    canGoForward: false,
    lifecycle: options.active === false ? 'background' : 'active',
    createdAt: now,
    lastActiveAt: now,
    zoom: 1,
    blockedCount: 0,
  };
}

export function activateTab(collection: TabCollection, tabId: string, now = Date.now()): TabCollection {
  if (!collection.tabs.some((tab) => tab.id === tabId)) return collection;
  return {
    activeTabId: tabId,
    tabs: collection.tabs.map((tab) => {
      if (tab.id === tabId) {
        return { ...tab, lifecycle: 'active', lastActiveAt: now, lastBackgroundedAt: undefined };
      }
      if (tab.lifecycle === 'active') {
        return { ...tab, lifecycle: 'background', lastBackgroundedAt: now };
      }
      return tab;
    }),
  };
}

export function closeTab(collection: TabCollection, tabId: string, now = Date.now()): TabCollection {
  const index = collection.tabs.findIndex((tab) => tab.id === tabId);
  if (index < 0) return collection;

  const remaining = collection.tabs.filter((tab) => tab.id !== tabId);
  if (remaining.length === 0) {
    const replacement = createTab({ now });
    return { tabs: [replacement], activeTabId: replacement.id };
  }

  if (collection.activeTabId !== tabId) return { tabs: remaining, activeTabId: collection.activeTabId };
  const next = remaining[Math.min(index, remaining.length - 1)];
  return activateTab({ tabs: remaining, activeTabId: next.id }, next.id, now);
}

export function updateTab(tabs: readonly BrowserTab[], tabId: string, patch: Partial<BrowserTab>): BrowserTab[] {
  return tabs.map((tab) => (tab.id === tabId ? { ...tab, ...patch, id: tab.id } : tab));
}

export function navigateTab(tabs: readonly BrowserTab[], tabId: string, url: string): BrowserTab[] {
  return updateTab(tabs, tabId, {
    url,
    displayUrl: formatDisplayUrl(url),
    loading: url.startsWith('http'),
    title: url === LOCAL_NEW_TAB_URL ? 'New haunt' : 'Loading…',
  });
}

export function selectTabsToSleep(
  tabs: readonly BrowserTab[],
  visibleTabIds: ReadonlySet<string>,
  now: number,
  sleepAfterMs: number,
  maxLiveTabs = 5,
): string[] {
  const eligible = tabs
    .filter((tab) => !visibleTabIds.has(tab.id) && !tab.isPinned && tab.lifecycle !== 'sleeping' && tab.lifecycle !== 'discarded')
    .sort((a, b) => a.lastActiveAt - b.lastActiveAt);

  const stale = new Set(
    eligible
      .filter((tab) => now - (tab.lastBackgroundedAt ?? tab.lastActiveAt) >= sleepAfterMs)
      .map((tab) => tab.id),
  );

  const liveCount = tabs.filter((tab) => tab.lifecycle !== 'sleeping' && tab.lifecycle !== 'discarded').length;
  const overflow = Math.max(0, liveCount - Math.max(1, maxLiveTabs));
  for (const tab of eligible.slice(0, overflow)) stale.add(tab.id);
  return [...stale];
}

export function sleepTabs(tabs: readonly BrowserTab[], tabIds: ReadonlySet<string>): BrowserTab[] {
  return tabs.map((tab) => (tabIds.has(tab.id) ? { ...tab, lifecycle: 'sleeping', loading: false } : tab));
}

export function normalizeTabs(tabs: readonly BrowserTab[], activeTabId: string, now = Date.now()): TabCollection {
  const nonPrivate = tabs.filter((tab) => !tab.isPrivate);
  const restored = nonPrivate.length ? nonPrivate : [createTab({ now })];
  const nextActive = restored.some((tab) => tab.id === activeTabId) ? activeTabId : restored[0].id;
  return activateTab({ tabs: restored, activeTabId: nextActive }, nextActive, now);
}
