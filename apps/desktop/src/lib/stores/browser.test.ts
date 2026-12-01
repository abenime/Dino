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
  const sleepTabs = vi.spyOn(desktopBridge, 'sleepTabs').mockResolvedValue(undefined);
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

  it('wakes a dormant split secondary and swaps pane roles when it is activated', async () => {
    const test = await harness();
    const primaryId = test.state().activeTabId;
    const secondaryId = test.browserStore.newTab(false);
    test.browserStore.activateTab(primaryId);
    test.browserStore.runSleepCycle(Date.now() + 2_000_000);
    await vi.waitFor(() => expect(test.sleepTabs).toHaveBeenCalledWith([secondaryId]));

    test.wakeTab.mockClear();
    test.browserStore.chooseSplitTab(secondaryId);
    await vi.waitFor(() => expect(test.wakeTab).toHaveBeenCalledWith(secondaryId, 'dino://newtab', false));
    expect(test.state().activeTabId).toBe(primaryId);
    expect(test.state().split.secondaryTabId).toBe(secondaryId);

    test.browserStore.activateTab(secondaryId);
    expect(test.state().activeTabId).toBe(secondaryId);
    expect(test.state().split.secondaryTabId).toBe(primaryId);
    expect(test.state().split.enabled).toBe(true);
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
