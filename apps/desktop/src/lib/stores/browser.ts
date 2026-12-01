import { get, writable } from 'svelte/store';
import { desktopBridge, isTauriRuntime } from '../bridge/desktop';
import { DEFAULT_TRACKER_ENTRIES } from '../browser/blocking';
import { resolveOmniboxInput } from '../browser/omnibox';
import { createDefaultSnapshot, LEGACY_STORAGE_KEYS, persistableSnapshot, sanitizeSnapshot, STORAGE_KEY } from '../browser/persistence';
import {
  activateTab,
  closeTab as closeTabCollection,
  createTab,
  makeId,
  navigateTab,
  selectTabsToSleep,
  sleepTabs,
  updateTab,
} from '../browser/tabs';
import {
  LOCAL_NEW_TAB_URL,
  isInternalUrl,
  localPageTitle,
  type InternalUrl,
  type Bookmark,
  type BrowserEvent,
  type BrowserSettings,
  type BrowserSnapshot,
  type BrowserState,
  type BrowserTab,
  type PanelId,
  type WebviewGeometry,
} from '../browser/types';

function stateFromSnapshot(snapshot: BrowserSnapshot): BrowserState {
  return {
    ...snapshot,
    hydrated: true,
    panel: null,
    paletteOpen: false,
    permissionRequest: null,
    statusMessage: '',
    replayNonce: 0,
  };
}

function snapshotFromState(state: BrowserState): BrowserSnapshot {
  return {
    schemaVersion: 2,
    onboardingComplete: state.onboardingComplete,
    settings: state.settings,
    tabs: state.tabs,
    activeTabId: state.activeTabId,
    bookmarks: state.bookmarks,
    history: state.history,
    downloads: state.downloads,
    split: state.split,
  };
}

function titleForUrl(url: string): string {
  const local = localPageTitle(url);
  if (local) return local;
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'Untitled';
  }
}

const initial: BrowserState = {
  ...createDefaultSnapshot(),
  hydrated: false,
  panel: null,
  paletteOpen: false,
  permissionRequest: null,
  statusMessage: '',
  replayNonce: 0,
};

const store = writable<BrowserState>(initial);
let saveTimer: ReturnType<typeof setTimeout> | undefined;
let initialized = false;
let unlistenBrowserEvents: (() => void) | undefined;
let lastLayout: readonly WebviewGeometry[] = [];
let lastLayoutHidden = true;
let lastGeometryFailure = '';

function localLoad(): unknown | null {
  try {
    for (const key of [STORAGE_KEY, ...LEGACY_STORAGE_KEYS]) {
      const raw = localStorage.getItem(key);
      if (raw) return JSON.parse(raw);
    }
    return null;
  } catch {
    return null;
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const snapshot = persistableSnapshot(snapshotFromState(get(store)));
    if (!isTauriRuntime()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // A full or disabled localStorage must not interrupt preview browsing.
      }
    }
    void desktopBridge.saveState(snapshot).catch(() => {
      setStatus('Session could not be saved by the Windows runtime.');
    });
  }, 160);
}

function commit(update: (state: BrowserState) => BrowserState, persist = true): BrowserState {
  const next = update(get(store));
  store.set(next);
  if (persist && next.hydrated) scheduleSave();
  return next;
}

function setStatus(statusMessage: string): void {
  commit((state) => ({ ...state, statusMessage }), false);
}

function nativeErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message.slice(0, 240);
  if (typeof error === 'string' && error.trim()) return error.slice(0, 240);
  return fallback;
}

function surfaceNativeError(operation: string, error: unknown): void {
  setStatus(`${operation}: ${nativeErrorMessage(error, 'native operation failed')}`);
}

async function repeatLastGeometry(): Promise<void> {
  if (!lastLayout.length) return;
  const visibleTabIds = lastLayoutHidden ? [] : lastLayout.filter((entry) => entry.visible).map((entry) => entry.tabId);
  await desktopBridge.syncGeometry(lastLayout, visibleTabIds);
}

async function wakeDormantTab(tab: BrowserTab, operation: string): Promise<void> {
  try {
    await desktopBridge.wakeTab(tab.id, tab.url, tab.isPrivate);
    commit((state) => {
      if (!state.tabs.some((entry) => entry.id === tab.id)) return state;
      const lifecycle = state.activeTabId === tab.id ? 'active' : 'background';
      return { ...state, tabs: updateTab(state.tabs, tab.id, { lifecycle }) };
    }, false);
    await repeatLastGeometry();
  } catch (error) {
    commit((state) => ({ ...state, tabs: updateTab(state.tabs, tab.id, { lifecycle: 'discarded', loading: false }) }), false);
    surfaceNativeError(operation, error);
  }
}

function recordVisit(tab: BrowserTab, now = Date.now()): void {
  if (tab.isPrivate || !tab.url.startsWith('http')) return;
  commit((state) => ({
    ...state,
    history: [
      { id: makeId('history'), title: tab.title || titleForUrl(tab.url), url: tab.url, visitedAt: now },
      ...state.history.filter((entry) => entry.url !== tab.url),
    ].slice(0, 500),
  }));
}

function handleEvent(event: BrowserEvent): void {
  if (event.type === 'navigation-started') {
    commit((state) => {
      const previous = state.tabs.find((tab) => tab.id === event.tabId);
      const gainedHistory = Boolean(previous?.url.startsWith('http') && previous.url !== event.url);
      return {
        ...state,
        tabs: updateTab(state.tabs, event.tabId, {
          url: event.url,
          loading: true,
          blockedCount: 0,
          canGoBack: Boolean(previous?.canGoBack || gainedHistory),
        }),
      };
    }, false);
    return;
  }
  if (event.type === 'navigation-completed') {
    let completed: BrowserTab | undefined;
    commit((state) => {
      const title = event.title || titleForUrl(event.url);
      const tabs = updateTab(state.tabs, event.tabId, { url: event.url, title, loading: false });
      completed = tabs.find((tab) => tab.id === event.tabId);
      return { ...state, tabs };
    });
    if (completed) recordVisit(completed);
    return;
  }
  if (event.type === 'navigation-failed') {
    commit((state) => ({
      ...state,
      tabs: updateTab(state.tabs, event.tabId, { loading: false }),
      statusMessage: `Could not open ${titleForUrl(event.url)}: ${event.reason}`,
    }), false);
    return;
  }
  if (event.type === 'title-changed') {
    commit((state) => ({ ...state, tabs: updateTab(state.tabs, event.tabId, { title: event.title.slice(0, 200) }) }));
    return;
  }
  if (event.type === 'permission-requested') {
    commit((state) => ({ ...state, permissionRequest: event.request, statusMessage: `${event.request.origin} requested ${event.request.kind}.` }), false);
    return;
  }
  if (event.type === 'download-created') {
    commit((state) => ({ ...state, downloads: [event.download, ...state.downloads].slice(0, 100), panel: null, paletteOpen: false }));
    return;
  }
  if (event.type === 'download-progress') {
    commit((state) => ({
      ...state,
      downloads: state.downloads.map((download) => download.id === event.downloadId
        ? { ...download, status: 'downloading' as const, receivedBytes: event.receivedBytes, totalBytes: event.totalBytes }
        : download),
    }), false);
    return;
  }
  if (event.type === 'download-updated') {
    commit((state) => ({
      ...state,
      downloads: state.downloads.map((download) => download.id === event.downloadId
        ? { ...download, status: event.status, error: event.error }
        : download),
      statusMessage: event.status === 'complete' ? 'Download complete.' : state.statusMessage,
    }));
    return;
  }
  if (event.type === 'blocked') {
    commit((state) => ({
      ...state,
      tabs: updateTab(state.tabs, event.tabId, { blockedCount: event.count }),
    }), false);
    return;
  }
  if (event.type === 'renderer-failed') {
    commit((state) => ({
      ...state,
      tabs: updateTab(state.tabs, event.tabId, { loading: false }),
      statusMessage: `${event.reason}. Reload the affected tab to recover.`,
    }), false);
  }
}

export const browserStore = {
  subscribe: store.subscribe,

  async initialize(): Promise<void> {
    if (initialized) return;
    initialized = true;
    const local = localLoad();
    let persisted: unknown | null = null;
    let loadFailure: unknown | null = null;
    try {
      persisted = await desktopBridge.loadState();
    } catch (error) {
      loadFailure = error;
    }
    const snapshot = sanitizeSnapshot(persisted ?? local);
    store.set(stateFromSnapshot(snapshot));

    try {
      unlistenBrowserEvents = await desktopBridge.listen(handleEvent);
    } catch (error) {
      initialized = false;
      surfaceNativeError('Browser event connection failed; restored pages were not created', error);
      return;
    }

    if (loadFailure) surfaceNativeError('Native session restore failed; local state was used', loadFailure);

    try {
      await desktopBridge.setBlocking(snapshot.settings.blockingEnabled, DEFAULT_TRACKER_ENTRIES);
    } catch (error) {
      surfaceNativeError('Tracker policy setup failed', error);
    }

    for (const tab of snapshot.tabs) {
      try {
        await desktopBridge.createTab(tab.id, tab.url, tab.isPrivate);
      } catch (error) {
        commit((state) => ({ ...state, tabs: updateTab(state.tabs, tab.id, { lifecycle: 'discarded', loading: false }) }), false);
        surfaceNativeError('A restored page could not be created', error);
      }
    }
  },

  completeOnboarding(): void {
    commit((state) => ({ ...state, onboardingComplete: true, statusMessage: 'The browser is awake.' }));
  },

  replayAwakening(): void {
    commit((state) => ({ ...state, replayNonce: state.replayNonce + 1, panel: null, paletteOpen: false }), false);
  },

  awakeningFailed(): void {
    setStatus('The awakening could not finish. The trial is ready to retry.');
  },

  /** Opens a built-in page in its own tab, or switches to it when it is already open. */
  openPage(url: InternalUrl): void {
    const open = get(store).tabs.find((tab) => tab.url === url && !tab.isPrivate);
    if (open) {
      this.activateTab(open.id);
      commit((state) => ({ ...state, panel: null, paletteOpen: false }), false);
      return;
    }
    this.newTab(false, url);
  },

  newTab(isPrivate = false, url: string = LOCAL_NEW_TAB_URL): string {
    const current = get(store);
    if (current.tabs.length >= 30) {
      setStatus('Close a tab before opening another. Dino caps sessions at 30 tabs.');
      return current.activeTabId;
    }
    const tab = createTab({ isPrivate, url });
    commit((state) => {
      const collection = activateTab(
        { tabs: [...state.tabs, { ...tab, lifecycle: 'background' }], activeTabId: state.activeTabId },
        tab.id,
      );
      return { ...state, ...collection, panel: null, paletteOpen: false };
    });
    void desktopBridge.createTab(tab.id, tab.url, isPrivate)
      .catch((error: unknown) => {
        commit((state) => ({ ...state, tabs: updateTab(state.tabs, tab.id, { lifecycle: 'discarded' }) }), false);
        surfaceNativeError('New tab creation failed', error);
      });
    return tab.id;
  },

  closeTab(tabId: string): void {
    const before = get(store);
    if (!before.tabs.some((tab) => tab.id === tabId)) return;

    const next = commit((state) => {
      const collection = closeTabCollection({ tabs: state.tabs, activeTabId: state.activeTabId }, tabId);
      let secondaryTabId = state.split.secondaryTabId === tabId ? null : state.split.secondaryTabId;
      if (secondaryTabId === collection.activeTabId) {
        secondaryTabId = collection.tabs.find((tab) => tab.id !== collection.activeTabId)?.id ?? null;
      }
      const splitEnabled = state.split.enabled && Boolean(secondaryTabId);
      return {
        ...state,
        ...collection,
        split: {
          ...state.split,
          enabled: splitEnabled,
          secondaryTabId: splitEnabled ? secondaryTabId : null,
        },
      };
    });

    const previousIds = new Set(before.tabs.map((tab) => tab.id));
    const replacement = next.tabs.find((tab) => !previousIds.has(tab.id));
    const selectedBeforeClose = before.tabs.find((tab) => tab.id === next.activeTabId);
    const selectedWasDormant = selectedBeforeClose
      && (selectedBeforeClose.lifecycle === 'sleeping' || selectedBeforeClose.lifecycle === 'discarded');
    const secondaryBeforeClose = next.split.enabled
      ? before.tabs.find((tab) => tab.id === next.split.secondaryTabId)
      : undefined;
    const secondaryWasDormant = secondaryBeforeClose
      && secondaryBeforeClose.id !== selectedBeforeClose?.id
      && (secondaryBeforeClose.lifecycle === 'sleeping' || secondaryBeforeClose.lifecycle === 'discarded');

    void (async () => {
      try {
        await desktopBridge.closeTab(tabId);
      } catch (error) {
        surfaceNativeError('Tab close failed', error);
      }
      if (replacement) {
        try {
          await desktopBridge.createTab(replacement.id, replacement.url, replacement.isPrivate);
        } catch (error) {
          commit((state) => ({ ...state, tabs: updateTab(state.tabs, replacement.id, { lifecycle: 'discarded' }) }), false);
          surfaceNativeError('Replacement tab creation failed', error);
        }
      }
      if (selectedBeforeClose && selectedWasDormant) {
        await wakeDormantTab(selectedBeforeClose, 'Selected tab wake failed');
      }
      if (secondaryBeforeClose && secondaryWasDormant) {
        await wakeDormantTab(secondaryBeforeClose, 'Split tab wake failed');
      }
    })();
  },

  activateTab(tabId: string): void {
    const state = get(store);
    const target = state.tabs.find((tab) => tab.id === tabId);
    if (!target) return;
    if (tabId !== state.activeTabId) {
      if (state.permissionRequest && state.permissionRequest.tabId !== tabId) {
        this.decidePermission('deny');
      }
      for (const download of state.downloads) {
        if (download.status === 'awaiting-confirmation' && download.tabId !== tabId) {
          this.decideDownload(download.id, false);
        }
      }
    }
    const previousPrimary = state.activeTabId;
    const activatingSecondary = state.split.enabled && state.split.secondaryTabId === tabId;
    commit((current) => ({
      ...current,
      ...activateTab({ tabs: current.tabs, activeTabId: current.activeTabId }, tabId),
      split: activatingSecondary
        ? { ...current.split, secondaryTabId: previousPrimary }
        : current.split,
      panel: null,
    }));
    if (target.lifecycle === 'sleeping' || target.lifecycle === 'discarded') {
      void wakeDormantTab(target, 'Selected tab wake failed');
    }
  },

  navigate(rawInput: string, tabId?: string): void {
    const state = get(store);
    const targetId = tabId ?? state.activeTabId;
    if (state.permissionRequest?.tabId === targetId) this.decidePermission('deny');
    for (const download of state.downloads) {
      if (download.status === 'awaiting-confirmation' && download.tabId === targetId) {
        this.decideDownload(download.id, false);
      }
    }
    const intent = resolveOmniboxInput(rawInput, state.settings.searchEngine);
    if (intent.kind === 'rejected') {
      setStatus(intent.reason);
      return;
    }
    const url = intent.url;
    commit((current) => {
      const previous = current.tabs.find((tab) => tab.id === targetId);
      const gainedHistory = Boolean(previous?.url.startsWith('http') && previous.url !== url);
      return {
        ...current,
        tabs: updateTab(navigateTab(current.tabs, targetId, url), targetId, {
          // Leaving a website for a built-in page closes its native view, so there is no history left.
          canGoBack: intent.kind !== 'local' && Boolean(previous?.canGoBack || gainedHistory),
          canGoForward: false,
        }),
        panel: null,
        statusMessage: intent.kind === 'search' ? `Searching for “${intent.query}”` : '',
      };
    });
    void desktopBridge.navigate(targetId, url).catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Navigation failed.'));

    if (!isTauriRuntime() && url.startsWith('http')) {
      setTimeout(() => {
        let completed: BrowserTab | undefined;
        commit((current) => {
          const tabs = updateTab(current.tabs, targetId, { title: titleForUrl(url), loading: false });
          completed = tabs.find((tab) => tab.id === targetId);
          return { ...current, tabs };
        });
        if (completed) recordVisit(completed);
      }, 450);
    }
  },

  navigationAction(action: 'back' | 'forward' | 'reload' | 'stop'): void {
    const state = get(store);
    const current = state.tabs.find((tab) => tab.id === state.activeTabId);
    if (current && (current.url === LOCAL_NEW_TAB_URL || isInternalUrl(current.url))) return;
    if (action === 'stop') commit((current) => ({ ...current, tabs: updateTab(current.tabs, current.activeTabId, { loading: false }) }), false);
    if (action === 'reload') commit((current) => ({ ...current, tabs: updateTab(current.tabs, current.activeTabId, { loading: true }) }), false);
    if (action === 'back') commit((current) => ({ ...current, tabs: updateTab(current.tabs, current.activeTabId, { canGoForward: true }) }), false);
    if (action === 'forward') commit((current) => ({ ...current, tabs: updateTab(current.tabs, current.activeTabId, { canGoBack: true, canGoForward: false }) }), false);
    void desktopBridge.navigationAction(state.activeTabId, action)
      .catch((error: unknown) => surfaceNativeError(`Navigation ${action} failed`, error));
  },

  toggleBookmark(tabId?: string): void {
    commit((state) => {
      const tab = state.tabs.find((entry) => entry.id === (tabId ?? state.activeTabId));
      if (!tab || !tab.url.startsWith('http')) return state;
      const existing = state.bookmarks.find((bookmark) => bookmark.url === tab.url);
      const bookmarks: Bookmark[] = existing
        ? state.bookmarks.filter((bookmark) => bookmark.id !== existing.id)
        : [{ id: makeId('bookmark'), title: tab.title, url: tab.url, createdAt: Date.now() }, ...state.bookmarks].slice(0, 250);
      return { ...state, bookmarks, statusMessage: existing ? 'Bookmark removed.' : 'Bookmark saved.' };
    });
  },

  removeBookmark(id: string): void {
    commit((state) => ({ ...state, bookmarks: state.bookmarks.filter((bookmark) => bookmark.id !== id) }));
  },

  setPanel(panel: PanelId): void {
    commit((state) => ({ ...state, panel: state.panel === panel ? null : panel, paletteOpen: false }), false);
  },

  setPalette(open: boolean): void {
    commit((state) => ({ ...state, paletteOpen: open, panel: open ? null : state.panel }), false);
  },

  updateSettings(patch: Partial<BrowserSettings>): void {
    const next = commit((state) => ({ ...state, settings: { ...state.settings, ...patch } }));
    if ('blockingEnabled' in patch) {
      void desktopBridge.setBlocking(next.settings.blockingEnabled, DEFAULT_TRACKER_ENTRIES)
        .catch((error: unknown) => surfaceNativeError('Tracker policy update failed', error));
    }
  },

  toggleSplit(): void {
    const state = get(store);
    if (state.split.enabled) {
      commit((current) => ({ ...current, split: { ...current.split, enabled: false, secondaryTabId: null } }));
      return;
    }
    let secondary = state.tabs.find((tab) => tab.id !== state.activeTabId);
    if (!secondary) {
      const id = this.newTab(false);
      this.activateTab(state.activeTabId);
      secondary = get(store).tabs.find((tab) => tab.id === id);
    }
    if (secondary) {
      commit((current) => ({ ...current, split: { enabled: true, secondaryTabId: secondary?.id ?? null, ratio: 0.5 } }));
      if (secondary.lifecycle === 'sleeping' || secondary.lifecycle === 'discarded') {
        void wakeDormantTab(secondary, 'Split tab wake failed');
      }
    }
  },

  setSplitRatio(ratio: number): void {
    commit((state) => ({ ...state, split: { ...state.split, ratio: Math.min(0.75, Math.max(0.25, ratio)) } }));
  },

  chooseSplitTab(tabId: string): void {
    const state = get(store);
    const target = state.tabs.find((tab) => tab.id === tabId);
    if (tabId === state.activeTabId || !target) return;
    commit((current) => ({ ...current, split: { ...current.split, enabled: true, secondaryTabId: tabId } }));
    if (target.lifecycle === 'sleeping' || target.lifecycle === 'discarded') {
      void wakeDormantTab(target, 'Split tab wake failed');
    }
  },

  runSleepCycle(now = Date.now()): void {
    const state = get(store);
    const visible = new Set([state.activeTabId, ...(state.split.enabled && state.split.secondaryTabId ? [state.split.secondaryTabId] : [])]);
    const ids = selectTabsToSleep(state.tabs, visible, now, state.settings.sleepAfterMinutes * 60_000, 5);
    if (!ids.length) return;
    commit((current) => ({ ...current, tabs: sleepTabs(current.tabs, new Set(ids)), statusMessage: `${ids.length} background tab${ids.length === 1 ? '' : 's'} put to sleep.` }));
    void desktopBridge.sleepTabs(ids)
      .catch((error: unknown) => {
        commit((current) => ({
          ...current,
          tabs: current.tabs.map((tab) => ids.includes(tab.id) && tab.lifecycle === 'sleeping'
            ? { ...tab, lifecycle: 'background' as const }
            : tab),
        }), false);
        surfaceNativeError('Background tab sleep failed', error);
      });
  },

  syncGeometry(layout: readonly WebviewGeometry[], hidden: boolean): void {
    lastLayout = layout;
    lastLayoutHidden = hidden;
    const visibleTabIds = hidden ? [] : layout.filter((entry) => entry.visible).map((entry) => entry.tabId);
    void desktopBridge.syncGeometry(layout, visibleTabIds)
      .then(() => { lastGeometryFailure = ''; })
      .catch((error: unknown) => {
        const message = nativeErrorMessage(error, 'native geometry update failed');
        if (message !== lastGeometryFailure) {
          lastGeometryFailure = message;
          setStatus(`Page layout update failed: ${message}`);
        }
      });
  },

  clearBrowserData(): void {
    void desktopBridge.clearBrowsingData()
      .then(() => setStatus(isTauriRuntime() ? 'Website cookies and storage cleared.' : 'Website data clearing is available in the Windows build.'))
      .catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Website data could not be cleared.'));
  },

  clearHistory(): void {
    commit((state) => ({ ...state, history: [], statusMessage: 'Local history cleared.' }));
  },

  clearDownloads(): void {
    commit((state) => ({ ...state, downloads: state.downloads.filter((item) => ['downloading', 'pending', 'awaiting-confirmation'].includes(item.status)) }));
  },

  decidePermission(decision: 'allow-once' | 'deny'): void {
    const request = get(store).permissionRequest;
    if (!request) return;
    commit((state) => ({ ...state, permissionRequest: null, statusMessage: decision === 'deny' ? 'Permission denied.' : 'Permission allowed once.' }), false);
    void desktopBridge.decidePermission(request.id, decision)
      .catch((error: unknown) => surfaceNativeError('Permission response failed', error));
  },

  decideDownload(downloadId: string, allow: boolean): void {
    const item = get(store).downloads.find((download) => download.id === downloadId);
    if (!item || item.status !== 'awaiting-confirmation') return;
    void desktopBridge.decideDownload(downloadId, allow)
      .then(() => {
        commit((state) => ({
          ...state,
          downloads: state.downloads.map((download) => download.id === downloadId
            ? { ...download, status: allow ? 'downloading' as const : 'cancelled' as const }
            : download),
          statusMessage: allow ? `Downloading ${item.fileName}` : 'Download cancelled.',
        }));
      })
      .catch((error: unknown) => {
        commit((state) => ({
          ...state,
          downloads: state.downloads.map((download) => download.id === downloadId
            ? { ...download, status: 'failed' as const, error: nativeErrorMessage(error, 'Download could not start') }
            : download),
        }));
        surfaceNativeError('Download decision failed', error);
      });
  },

  dismissStatus(): void {
    setStatus('');
  },

  async flush(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
    const snapshot = persistableSnapshot(snapshotFromState(get(store)));
    if (isTauriRuntime()) {
      await desktopBridge.saveState(snapshot);
      return;
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  },

  dispose(): void {
    unlistenBrowserEvents?.();
    unlistenBrowserEvents = undefined;
    initialized = false;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
  },
};
