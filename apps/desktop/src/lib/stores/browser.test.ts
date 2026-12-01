import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BrowserEvent, BrowserSnapshot, BrowserState } from '../browser/types';

async function harness(snapshot?: BrowserSnapshot) {
  vi.resetModules();
  const { desktopBridge } = await import('../bridge/desktop');
  const { createDefaultSnapshot } = await import('../browser/persistence');
  const loaded = snapshot ?? createDefaultSnapshot(100);

  vi.spyOn(desktopBridge, 'loadState').mockResolvedValue(loaded);
  vi.spyOn(desktopBridge, 'saveState').mockResolvedValue(undefined);
  const createTab = vi.spyOn(desktopBridge, 'createTab').mockResolvedValue(undefined);
  const closeTab = vi.spyOn(desktopBridge, 'closeTab').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'navigate').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'navigationAction').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'syncGeometry').mockResolvedValue(undefined);
  const sleepTabs = vi.spyOn(desktopBridge, 'sleepTabs').mockResolvedValue([]);
  const wakeTab = vi.spyOn(desktopBridge, 'wakeTab').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'setBlocking').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'clearBrowsingData').mockResolvedValue(undefined);
  vi.spyOn(desktopBridge, 'decidePermission').mockResolvedValue(undefined);
  let emit: (event: BrowserEvent) => void = () => undefined;
  vi.spyOn(desktopBridge, 'listen').mockImplementation(async (handler) => {
    emit = handler;
    return () => undefined;
  });

  const { browserStore } = await import('./browser');
  let current!: BrowserState;
  const unsubscribe = browserStore.subscribe((state) => { current = state; });
  await browserStore.initialize();

  return {
    browserStore,
    bridge: desktopBridge,
    createTab,
    closeTab,
    wakeTab,
    sleepTabs,
    emit: (event: BrowserEvent) => emit(event),
    state: () => current,
    dispose: () => {
      unsubscribe();
      browserStore.dispose();
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('browser store native lifecycle coordination', () => {
  it('registers the event listener before creating restored native views', async () => {
    vi.resetModules();
    const { desktopBridge } = await import('../bridge/desktop');
    const { createDefaultSnapshot } = await import('../browser/persistence');
    const { createTab } = await import('../browser/tabs');
    const snapshot = createDefaultSnapshot(100);
    snapshot.onboardingComplete = true;
    snapshot.tabs = [createTab({ id: 'tab-restored', url: 'https://example.com/', now: 100 })];
    snapshot.activeTabId = 'tab-restored';
    const order: string[] = [];
    let handler: ((event: BrowserEvent) => void) | undefined;

    vi.spyOn(desktopBridge, 'loadState').mockResolvedValue(snapshot);
    vi.spyOn(desktopBridge, 'saveState').mockResolvedValue(undefined);
    vi.spyOn(desktopBridge, 'setBlocking').mockImplementation(async () => { order.push('blocking'); });
    vi.spyOn(desktopBridge, 'listen').mockImplementation(async (nextHandler) => {
      order.push('listen');
      handler = nextHandler;
      return () => undefined;
    });
    vi.spyOn(desktopBridge, 'createTab').mockImplementation(async (tabId, url) => {
      order.push('create');
      handler?.({ type: 'navigation-completed', tabId, url, title: 'Restored title' });
    });

    const { browserStore } = await import('./browser');
    let state!: BrowserState;
    const unsubscribe = browserStore.subscribe((value) => { state = value; });
    await browserStore.initialize();

    expect(order.indexOf('listen')).toBeLessThan(order.indexOf('create'));
    expect(state.tabs[0].title).toBe('Restored title');
    unsubscribe();
    browserStore.dispose();
  });

  it('opens built-in pages in one reusable tab and reaches them from the address bar', async () => {
    const test = await harness();
    const firstId = test.state().activeTabId;
    test.browserStore.openPage('dino://downloads');
    const pageId = test.state().activeTabId;
    expect(pageId).not.toBe(firstId);
    expect(test.state().tabs).toHaveLength(2);
    expect(test.state().tabs[1]).toMatchObject({ url: 'dino://downloads', displayUrl: 'dino://downloads', title: 'Downloads' });

    test.browserStore.activateTab(firstId);
    test.browserStore.openPage('dino://downloads');
    expect(test.state().activeTabId).toBe(pageId);
    expect(test.state().tabs).toHaveLength(2);

    test.browserStore.navigate('dino://settings', firstId);
    expect(test.state().tabs[0]).toMatchObject({ url: 'dino://settings', title: 'Settings', loading: false, canGoBack: false });
    test.dispose();
  });

  it('keeps a tab awake when the app says it is in use', async () => {
    const test = await harness();
    const first = test.state().activeTabId;
    const call = test.browserStore.newTab(false);
    const idle = test.browserStore.newTab(false);
    test.browserStore.activateTab(first);
    test.sleepTabs.mockResolvedValueOnce([call]);
    test.browserStore.runSleepCycle(Date.now() + 2_000_000);
    const lifecycle = (id: string) => test.state().tabs.find((tab) => tab.id === id)?.lifecycle;
    await vi.waitFor(() => expect(lifecycle(call)).toBe('background'));
    expect(lifecycle(idle)).toBe('sleeping');
    test.dispose();
  });

  it('loads only the tabs on screen when restoring a session', async () => {
    const { createDefaultSnapshot } = await import('../browser/persistence');
    const { createTab } = await import('../browser/tabs');
    const snapshot = createDefaultSnapshot(100);
    snapshot.tabs = ['tab-a', 'tab-b', 'tab-c', 'tab-d'].map((id) => createTab({ id, url: `https://${id}.example/`, now: 100 }));
    snapshot.activeTabId = 'tab-b';
    snapshot.splits = [{ leftId: 'tab-a', rightId: 'tab-b', ratio: 0.5 }];
    const test = await harness(snapshot);
    const lazy = Object.fromEntries(test.createTab.mock.calls.map(([id, , , later]) => [id, later === true]));
    expect(lazy).toEqual({ 'tab-a': false, 'tab-b': false, 'tab-c': true, 'tab-d': true });
    test.dispose();
  });

  it('opens links in the background, steps between tabs, and reopens closed ones', async () => {
    const test = await harness();
    const first = test.state().activeTabId;
    test.emit({ type: 'open-tab', url: 'https://one.example/', isPrivate: false, background: true });
    expect(test.state().activeTabId).toBe(first);
    test.emit({ type: 'open-tab', url: 'https://secret.example/', isPrivate: true, background: false });
    const secret = test.state().activeTabId;
    expect(test.state().tabs).toHaveLength(3);

    test.browserStore.stepTab(1);
    expect(test.state().activeTabId).toBe(first);
    test.browserStore.stepTab(-1);
    expect(test.state().activeTabId).toBe(secret);
    test.browserStore.selectTab(2);
    const normal = test.state().activeTabId;

    test.browserStore.closeTab(secret);
    test.browserStore.closeTab(normal);
    expect(test.state().closedUrls).toEqual(['https://one.example/']);
    test.browserStore.reopenTab();
    expect(test.state().tabs.at(-1)?.url).toBe('https://one.example/');
    expect(test.state().closedUrls).toEqual([]);
    test.dispose();
  });

  it('shows why a page failed, clears it on the next try, and never saves it', async () => {
    const test = await harness();
    const { persistableSnapshot } = await import('../browser/persistence');
    const tabId = test.state().activeTabId;
    test.emit({ type: 'navigation-failed', tabId, url: 'https://gone.example/', reason: 'Not found.', showPage: true });
    expect(test.state().tabs[0]).toMatchObject({ error: 'Not found.', displayUrl: 'gone.example', loading: false });
    expect(JSON.stringify(persistableSnapshot(test.state()))).not.toContain('Not found.');
    test.emit({ type: 'navigation-started', tabId, url: 'https://gone.example/' });
    expect(test.state().tabs[0].error).toBeUndefined();
    test.dispose();
  });

  it('closes a question that has expired, but not a newer one', async () => {
    const test = await harness();
    const request = { id: 'permission-2', tabId: test.state().activeTabId, origin: 'https://meet.example', kind: 'camera and microphone', requestedAt: 1 };
    test.emit({ type: 'permission-requested', request });
    test.emit({ type: 'permission-closed', requestId: 'permission-1' });
    expect(test.state().permissionRequest).toEqual(request);
    test.emit({ type: 'permission-closed', requestId: 'permission-2' });
    expect(test.state().permissionRequest).toBeNull();
    test.dispose();
  });

  it('keeps unfinished downloads when the list is cleared', async () => {
    const test = await harness();
    const base = { tabId: test.state().activeTabId, url: 'https://example.com/a.zip', fileName: 'a.zip', isPrivate: false, receivedBytes: 0, createdAt: 1 };
    test.emit({ type: 'download-created', download: { ...base, id: 'waiting', status: 'awaiting-confirmation' } });
    test.emit({ type: 'download-created', download: { ...base, id: 'done', status: 'complete' } });
    test.browserStore.openPage('dino://downloads');
    test.browserStore.clearDownloads();
    expect(test.state().downloads.map((item) => item.id)).toEqual(['waiting']);
    test.dispose();
  });

  it('registers the replacement native tab when the final tab closes', async () => {
    const test = await harness();
    test.createTab.mockClear();
    const oldId = test.state().activeTabId;

    test.browserStore.closeTab(oldId);
    await vi.waitFor(() => expect(test.createTab).toHaveBeenCalledTimes(1));

    const replacement = test.state().tabs[0];
    expect(replacement.id).not.toBe(oldId);
    expect(test.closeTab).toHaveBeenCalledWith(oldId);
    expect(test.createTab).toHaveBeenCalledWith(replacement.id, 'dino://newtab', false);
    test.dispose();
  });

  it('wakes a selected sleeping tab and replays its cached geometry', async () => {
    const test = await harness();
    const firstId = test.state().activeTabId;
    const secondId = test.browserStore.newTab(false);
    test.browserStore.activateTab(firstId);
    test.browserStore.runSleepCycle(Date.now() + 2_000_000);
    await vi.waitFor(() => expect(test.sleepTabs).toHaveBeenCalledWith([secondId]));

    test.browserStore.syncGeometry([
      { tabId: secondId, rect: { x: 0, y: 118, width: 800, height: 600 }, visible: true },
    ], false);
    test.wakeTab.mockClear();
    test.browserStore.activateTab(secondId);
    await vi.waitFor(() => expect(test.wakeTab).toHaveBeenCalledWith(secondId, 'dino://newtab', false));

    expect(test.state().activeTabId).toBe(secondId);
    expect(test.state().tabs.find((tab) => tab.id === secondId)?.lifecycle).toBe('active');
    expect(test.bridge.syncGeometry).toHaveBeenCalled();
    test.dispose();
  });

  it('keeps a split in place while other tabs are used, and wakes both halves on return', async () => {
    const test = await harness();
    const left = test.state().activeTabId;
    const other = test.browserStore.newTab(false);
    const right = test.browserStore.newTab(false);
    test.browserStore.openSplitPicker(left);
    expect(test.state()).toMatchObject({ activeTabId: left, splitPickerTabId: left });

    test.browserStore.createSplit(left, right);
    expect(test.state()).toMatchObject({ activeTabId: right, splitPickerTabId: null });
    expect(test.state().splits).toEqual([{ leftId: left, rightId: right, ratio: 0.5 }]);
    expect(test.state().tabs.map((tab) => tab.id)).toEqual([left, right, other]);

    test.browserStore.activateTab(other);
    expect(test.state().splits).toHaveLength(1);
    test.browserStore.runSleepCycle(Date.now() + 2_000_000);
    await vi.waitFor(() => expect(test.sleepTabs).toHaveBeenCalled());
    test.wakeTab.mockClear();
    test.browserStore.activateTab(left);
    await vi.waitFor(() => expect(test.wakeTab).toHaveBeenCalledTimes(2));
    expect(test.wakeTab.mock.calls.map(([id]) => id).sort()).toEqual([left, right].sort());
    test.dispose();
  });

  it('follows native focus only between the two halves on screen', async () => {
    const test = await harness();
    const left = test.state().activeTabId;
    const other = test.browserStore.newTab(false);
    test.browserStore.splitWithNewTab(left);
    const right = test.state().activeTabId;
    expect(test.state().splits).toEqual([{ leftId: left, rightId: right, ratio: 0.5 }]);
    test.emit({ type: 'tab-focused', tabId: left });
    expect(test.state().activeTabId).toBe(left);
    test.emit({ type: 'tab-focused', tabId: other });
    expect(test.state().activeTabId).toBe(left);
    test.dispose();
  });

  it('keeps a pending download when focus moves to the other half, but not when leaving the split', async () => {
    const test = await harness();
    const decide = vi.spyOn(test.bridge, 'decideDownload').mockResolvedValue(undefined);
    const left = test.state().activeTabId;
    const other = test.browserStore.newTab(false);
    test.browserStore.splitWithNewTab(left);
    const right = test.state().activeTabId;
    test.emit({ type: 'download-created', download: { id: 'file', tabId: right, url: 'https://example.com/a', fileName: 'a', isPrivate: false, status: 'awaiting-confirmation', receivedBytes: 0, createdAt: 1 } });
    test.browserStore.activateTab(left);
    expect(decide).not.toHaveBeenCalled();
    test.browserStore.activateTab(other);
    expect(decide).toHaveBeenCalledWith('file', false);
    test.dispose();
  });

  it('swaps, separates, and closes one or both halves', async () => {
    const test = await harness();
    const left = test.state().activeTabId;
    const other = test.browserStore.newTab(false);
    test.browserStore.splitWithNewTab(left);
    const right = test.state().activeTabId;
    test.browserStore.setSplitRatio(0.3);
    test.browserStore.swapSplit(left);
    expect(test.state().splits).toEqual([{ leftId: right, rightId: left, ratio: 0.7 }]);

    test.browserStore.separateSplit(left);
    expect(test.state().splits).toEqual([]);
    expect(test.state().tabs).toHaveLength(3);

    test.browserStore.createSplit(left, right);
    test.browserStore.closeTab(right);
    expect(test.state()).toMatchObject({ activeTabId: left, splits: [] });

    test.browserStore.splitWithNewTab(left);
    test.browserStore.closeSplit(left);
    expect(test.state().tabs.map((tab) => tab.id)).toEqual([other]);
    expect(test.state().splits).toEqual([]);
    test.dispose();
  });

  it('surfaces wake failures and leaves the tab retryable', async () => {
    const test = await harness();
    const firstId = test.state().activeTabId;
    const secondId = test.browserStore.newTab(false);
    test.browserStore.activateTab(firstId);
    test.browserStore.runSleepCycle(Date.now() + 2_000_000);
    await vi.waitFor(() => expect(test.sleepTabs).toHaveBeenCalled());
    test.wakeTab.mockRejectedValueOnce(new Error('child creation refused'));

    test.browserStore.activateTab(secondId);
    await vi.waitFor(() => expect(test.state().statusMessage).toContain('child creation refused'));
    expect(test.state().tabs.find((tab) => tab.id === secondId)?.lifecycle).toBe('discarded');
    test.dispose();
  });
});
