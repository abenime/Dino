import { arrangeSplitTabs, clampRatio, findSplit, splitCandidates, splitPartnerId, visibleTabIds } from '../browser/splits';
import { get, writable } from 'svelte/store';
import { desktopBridge, isNativeRuntime, linuxBridge } from '../bridge/desktop';
import { DEFAULT_TRACKER_ENTRIES } from '../browser/blocking';
import { formatDisplayUrl, resolveOmniboxInput } from '../browser/omnibox';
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
  type PageAction,
  type PanelId,
  type WebviewGeometry,
} from '../browser/types';

function stateFromSnapshot(snapshot: BrowserSnapshot): BrowserState {
  return {
    ...snapshot,
    hydrated: true,
    panel: null,
    paletteOpen: false,
    splitPickerTabId: null,
    permissionRequest: null,
    screenRequest: null,
    loginRequest: null,
    pageMenu: null,
    find: null,
    closedUrls: [],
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
    splits: state.splits,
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
  splitPickerTabId: null,
  permissionRequest: null,
  screenRequest: null,
  loginRequest: null,
  pageMenu: null,
  find: null,
  closedUrls: [],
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

/** Wakes a sleeping tab that is about to be shown. */
function wakeIfDormant(tab: BrowserTab | undefined, operation: string): void {
  if (tab && (tab.lifecycle === 'sleeping' || tab.lifecycle === 'discarded')) void wakeDormantTab(tab, operation);
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    const snapshot = persistableSnapshot(snapshotFromState(get(store)));
    if (!isNativeRuntime()) {
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // A full or disabled localStorage must not interrupt preview browsing.
      }
    }
    void desktopBridge.saveState(snapshot).catch(() => {
      setStatus('Your session could not be saved.');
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
          displayUrl: formatDisplayUrl(event.url),
          loading: true,
          error: undefined,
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
      tabs: updateTab(state.tabs, event.tabId, {
        loading: false,
        // The Linux app hides its blank page, so Dino can explain what went wrong.
        ...(event.showPage ? { url: event.url, displayUrl: formatDisplayUrl(event.url), title: titleForUrl(event.url), error: event.reason } : {}),
      }),
      statusMessage: event.showPage ? '' : `Could not open ${titleForUrl(event.url)}: ${event.reason}`,
    }), false);
    return;
  }
  if (event.type === 'tab-focused') {
    // Clicking inside one half of a split makes that half active.
    const state = get(store);
    if (splitPartnerId(state.splits, state.activeTabId) === event.tabId) browserStore.activateTab(event.tabId);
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
    // Leave any open menu, so the question can be seen.
    commit((state) => ({ ...state, pageMenu: null, downloads: [event.download, ...state.downloads].slice(0, 100), panel: null, paletteOpen: false }));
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
    return;
  }
  handleLinuxEvent(event);
}

function handleLinuxEvent(event: BrowserEvent): void {
  switch (event.type) {
    case 'navigation-state':
      commit((state) => ({ ...state, tabs: updateTab(state.tabs, event.tabId, { canGoBack: event.canGoBack, canGoForward: event.canGoForward }) }), false);
      break;
    case 'url-changed': {
      commit((state) => ({ ...state, tabs: updateTab(state.tabs, event.tabId, { url: event.url, displayUrl: formatDisplayUrl(event.url) }) }));
      const changed = get(store).tabs.find((tab) => tab.id === event.tabId);
      if (changed) recordVisit(changed);
      break;
    }
    case 'loading-stopped':
      commit((state) => ({ ...state, tabs: updateTab(state.tabs, event.tabId, { loading: false }) }), false);
      break;
    case 'open-tab':
      browserStore.newTab(event.isPrivate, event.url, event.background);
      break;
    case 'popup-blocked':
      setStatus('Dino blocked a popup. Click the page and try again if you wanted it.');
      break;
    case 'permission-closed':
      commit((state) => (state.permissionRequest?.id === event.requestId ? { ...state, permissionRequest: null } : state), false);
      break;
    case 'screen-requested':
      commit((state) => ({ ...state, screenRequest: event.request }), false);
      break;
    case 'screen-closed':
      commit((state) => (state.screenRequest?.id === event.requestId ? { ...state, screenRequest: null } : state), false);
      break;
    case 'login-requested':
      commit((state) => ({ ...state, loginRequest: event.request }), false);
      break;
    case 'login-closed':
      commit((state) => (state.loginRequest?.id === event.requestId ? { ...state, loginRequest: null } : state), false);
      break;
    case 'page-menu':
      commit((state) => ({ ...state, panel: null, paletteOpen: false, pageMenu: { id: event.menuId, items: event.items, x: event.x, y: event.y } }), false);
      break;
    case 'find-result':
      commit((state) => (state.find?.tabId === event.tabId ? { ...state, find: { ...state.find, current: event.current, total: event.total } } : state), false);
      break;
    case 'zoom-changed':
      setStatus(`Zoom ${event.percent}%`);
      break;
    case 'shortcut':
      // Goes through the same handler as keys pressed in Dino's own interface.
      window.dispatchEvent(new KeyboardEvent('keydown', {
        key: event.key, code: event.code, ctrlKey: event.ctrl, shiftKey: event.shift, altKey: event.alt, cancelable: true,
      }));
      break;
    case 'close-requested':
      void browserStore.flush().catch(() => undefined).finally(() => desktopBridge.windowAction('close'));
      break;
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

    const shown = visibleTabIds(snapshot.splits, snapshot.activeTabId);
    for (const tab of snapshot.tabs) {
      try {
        if (shown.includes(tab.id)) await desktopBridge.createTab(tab.id, tab.url, tab.isPrivate);
        else await desktopBridge.createTab(tab.id, tab.url, tab.isPrivate, true);
      } catch (error) {
        commit((state) => ({ ...state, tabs: updateTab(state.tabs, tab.id, { lifecycle: 'discarded', loading: false }) }), false);
        surfaceNativeError('A restored page could not be created', error);
      }
    }
    await linuxBridge.ready().catch(() => undefined);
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

  newTab(isPrivate = false, url: string = LOCAL_NEW_TAB_URL, background = false): string {
    const current = get(store);
    if (current.tabs.length >= 30) {
      setStatus('Close a tab before opening another. Dino caps sessions at 30 tabs.');
      return current.activeTabId;
    }
    const tab = createTab({ isPrivate, url });
    if (background) {
      const waiting = { ...tab, lifecycle: 'background' as const, lastBackgroundedAt: Date.now() };
      commit((state) => ({ ...state, tabs: [...state.tabs, waiting] }));
    } else commit((state) => {
      const collection = activateTab(
        { tabs: [...state.tabs, { ...tab, lifecycle: 'background' }], activeTabId: state.activeTabId },
        tab.id,
      );
      return { ...state, ...collection, panel: null, paletteOpen: false, splitPickerTabId: null };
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

    const closing = before.tabs.find((tab) => tab.id === tabId);
    const partnerId = splitPartnerId(before.splits, tabId);
    const next = commit((state) => {
      const current = { tabs: state.tabs, activeTabId: state.activeTabId };
      // Closing the active half of a split leaves you on the other half.
      const ready = partnerId && state.activeTabId === tabId ? activateTab(current, partnerId) : current;
      return {
        ...state,
        ...closeTabCollection(ready, tabId),
        splits: state.splits.filter((split) => split.leftId !== tabId && split.rightId !== tabId),
        splitPickerTabId: null,
        find: null,
        closedUrls: closing && !closing.isPrivate && closing.url !== LOCAL_NEW_TAB_URL
          ? [...state.closedUrls, closing.url].slice(-20)
          : state.closedUrls,
      };
    });

    const previousIds = new Set(before.tabs.map((tab) => tab.id));
    const replacement = next.tabs.find((tab) => !previousIds.has(tab.id));
    const selectedBeforeClose = before.tabs.find((tab) => tab.id === next.activeTabId);
    const selectedWasDormant = selectedBeforeClose
      && (selectedBeforeClose.lifecycle === 'sleeping' || selectedBeforeClose.lifecycle === 'discarded');
    const nextPartnerId = splitPartnerId(next.splits, next.activeTabId);
    const secondaryBeforeClose = before.tabs.find((tab) => tab.id === nextPartnerId);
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

  reopenTab(): void {
    const state = get(store);
    const url = state.closedUrls[state.closedUrls.length - 1];
    if (!url || state.tabs.length >= 30) return;
    commit((current) => ({ ...current, closedUrls: current.closedUrls.slice(0, -1) }), false);
    this.newTab(false, url);
  },

  /** Moves forward or back through tabs, and wraps around at the ends. */
  stepTab(step: 1 | -1): void {
    const { tabs, activeTabId } = get(store);
    const index = tabs.findIndex((tab) => tab.id === activeTabId);
    this.activateTab(tabs[(index + step + tabs.length) % tabs.length].id);
  },

  /** Tabs 1 to 8 by position. 9 is always the last tab. */
  selectTab(position: number): void {
    const { tabs } = get(store);
    const tab = position === 9 ? tabs[tabs.length - 1] : tabs[position - 1];
    if (tab) this.activateTab(tab.id);
  },

  activateTab(tabId: string): void {
    const state = get(store);
    const target = state.tabs.find((tab) => tab.id === tabId);
    if (!target) return;
    // Requests from a tab that stays on screen are kept, such as the other half of a split.
    const visible = visibleTabIds(state.splits, tabId);
    if (state.permissionRequest && !visible.includes(state.permissionRequest.tabId)) this.decidePermission('deny');
    if (tabId !== state.activeTabId) {
      for (const download of state.downloads) {
        if (download.status === 'awaiting-confirmation' && !visible.includes(download.tabId)) {
          this.decideDownload(download.id, false);
        }
      }
    }
    commit((current) => ({
      ...current,
      ...activateTab({ tabs: current.tabs, activeTabId: current.activeTabId }, tabId),
      panel: null,
      splitPickerTabId: null,
      find: current.find?.tabId === tabId ? current.find : null,
    }));
    for (const id of visible) {
      wakeIfDormant(state.tabs.find((tab) => tab.id === id), id === tabId ? 'Selected tab wake failed' : 'Split tab wake failed');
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
          error: undefined,
        }),
        panel: null,
        find: null,
        statusMessage: intent.kind === 'search' ? `Searching for “${intent.query}”` : '',
      };
    });
    void desktopBridge.navigate(targetId, url).catch((error: unknown) => setStatus(error instanceof Error ? error.message : 'Navigation failed.'));

    if (!isNativeRuntime() && url.startsWith('http')) {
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

  /** Shows the chooser beside a tab so its split partner can be picked. */
  openSplitPicker(tabId: string): void {
    const state = get(store);
    if (!state.tabs.some((tab) => tab.id === tabId) || findSplit(state.splits, tabId)) return;
    this.activateTab(tabId);
    commit((current) => ({ ...current, splitPickerTabId: tabId, paletteOpen: false }), false);
  },

  cancelSplitPicker(): void {
    commit((state) => ({ ...state, splitPickerTabId: null }), false);
  },

  createSplit(leftId: string, rightId: string): void {
    const state = get(store);
    if (!splitCandidates(state.tabs, state.splits, leftId).some((tab) => tab.id === rightId)) return;
    commit((current) => {
      const splits = [...current.splits, { leftId, rightId, ratio: 0.5 }];
      return { ...current, splits, tabs: arrangeSplitTabs(current.tabs, splits) };
    });
    this.activateTab(rightId);
  },

  splitWithNewTab(leftId: string): void {
    const before = get(store);
    const left = before.tabs.find((tab) => tab.id === leftId);
    if (!left || findSplit(before.splits, leftId)) return;
    const rightId = this.newTab(left.isPrivate);
    // At the tab limit no tab is added, so there is nothing to pair with.
    if (!before.tabs.some((tab) => tab.id === rightId)) this.createSplit(leftId, rightId);
  },

  /** Ends a split and keeps both tabs open. */
  separateSplit(tabId: string): void {
    commit((state) => ({ ...state, splits: state.splits.filter((split) => split.leftId !== tabId && split.rightId !== tabId) }));
  },

  swapSplit(tabId: string): void {
    commit((state) => {
      const splits = state.splits.map((split) => split.leftId === tabId || split.rightId === tabId
        ? { leftId: split.rightId, rightId: split.leftId, ratio: 1 - split.ratio }
        : split);
      return { ...state, splits, tabs: arrangeSplitTabs(state.tabs, splits) };
    });
  },

  closeSplit(tabId: string): void {
    const state = get(store);
    const split = findSplit(state.splits, tabId);
    if (!split) return;
    // Close the active half last, so the other half is never selected on the way.
    const ids = split.leftId === state.activeTabId ? [split.rightId, split.leftId] : [split.leftId, split.rightId];
    for (const id of ids) this.closeTab(id);
  },

  toggleSplit(): void {
    const state = get(store);
    if (findSplit(state.splits, state.activeTabId)) this.separateSplit(state.activeTabId);
    else if (state.splitPickerTabId) this.cancelSplitPicker();
    else this.openSplitPicker(state.activeTabId);
  },

  setSplitRatio(ratio: number): void {
    commit((state) => {
      const active = findSplit(state.splits, state.activeTabId);
      return { ...state, splits: state.splits.map((split) => (split === active ? { ...split, ratio: clampRatio(ratio) } : split)) };
    });
  },

  runSleepCycle(now = Date.now()): void {
    const state = get(store);
    const visible = new Set(visibleTabIds(state.splits, state.activeTabId));
    const ids = selectTabsToSleep(state.tabs, visible, now, state.settings.sleepAfterMinutes * 60_000, 5);
    if (!ids.length) return;
    commit((current) => ({ ...current, tabs: sleepTabs(current.tabs, new Set(ids)), statusMessage: `${ids.length} background tab${ids.length === 1 ? '' : 's'} put to sleep.` }));
    void desktopBridge.sleepTabs(ids)
      .then((kept) => {
        if (!kept.length) return;
        const now = Date.now();
        commit((current) => ({
          ...current,
          // Tabs in use are checked again after the usual wait, not straight away.
          tabs: current.tabs.map((tab) => (kept.includes(tab.id) && tab.lifecycle === 'sleeping'
            ? { ...tab, lifecycle: 'background' as const, lastBackgroundedAt: now, lastActiveAt: now }
            : tab)),
          statusMessage: kept.length === ids.length ? '' : current.statusMessage,
        }), false);
      })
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
      .then(() => setStatus(isNativeRuntime() ? 'Website cookies and storage cleared.' : 'Website data can only be cleared in the app.'))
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

  pageAction(action: PageAction): void {
    const { activeTabId } = get(store);
    void linuxBridge.pageAction(activeTabId, action).catch((error: unknown) => setStatus(nativeErrorMessage(error, 'That did not work on this page.')));
  },

  hardReload(): void {
    void linuxBridge.hardReload(get(store).activeTabId).catch(() => undefined);
  },

  openFind(): void {
    const { activeTabId, tabs } = get(store);
    if (!tabs.find((tab) => tab.id === activeTabId)?.url.startsWith('http')) return;
    commit((state) => ({ ...state, panel: null, find: state.find?.tabId === activeTabId ? state.find : { tabId: activeTabId, current: 0, total: 0 } }), false);
    // A closing menu gives the keyboard back to the page first, so take it after that.
    setTimeout(() => {
      void linuxBridge.focusShell().then(() => window.dispatchEvent(new Event('dino:focus-find')));
    });
  },

  findText(text: string, forward = true, next = false): void {
    const { find } = get(store);
    if (!find) return;
    if (!text) commit((state) => ({ ...state, find: { ...find, current: 0, total: 0 } }), false);
    void linuxBridge.find(find.tabId, text, forward, next).catch(() => undefined);
  },

  closeFind(): void {
    const { find } = get(store);
    if (!find) return;
    commit((state) => ({ ...state, find: null }), false);
    void linuxBridge.stopFind(find.tabId).catch(() => undefined);
  },

  closePageMenu(itemId?: string): void {
    const menu = get(store).pageMenu;
    commit((state) => ({ ...state, pageMenu: null }), false);
    if (menu && itemId) void linuxBridge.choosePageMenu(menu.id, itemId).catch(() => undefined);
  },

  chooseScreen(sourceId: string | null): void {
    const request = get(store).screenRequest;
    commit((state) => ({ ...state, screenRequest: null }), false);
    if (request) void linuxBridge.chooseScreen(request.id, sourceId).catch((error: unknown) => surfaceNativeError('Screen sharing did not start', error));
  },

  answerLogin(login: { username: string; password: string } | null): void {
    const request = get(store).loginRequest;
    commit((state) => ({ ...state, loginRequest: null }), false);
    if (request) void linuxBridge.answerLogin(request.id, login).catch((error: unknown) => surfaceNativeError('Sign-in failed', error));
  },

  cancelDownload(id: string): void {
    void linuxBridge.cancelDownload(id).catch(() => undefined);
  },

  openDownload(id: string, showOnly = false): void {
    void linuxBridge.openDownload(id, showOnly).catch((error: unknown) => setStatus(nativeErrorMessage(error, 'That file could not be opened.')));
  },

  dismissStatus(): void {
    setStatus('');
  },

  async flush(): Promise<void> {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = undefined;
    const snapshot = persistableSnapshot(snapshotFromState(get(store)));
    if (isNativeRuntime()) {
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
