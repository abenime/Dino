import type { TrackerPolicyEntry } from '../browser/blocking';
import type { BrowserEvent, BrowserSnapshot, WebviewGeometry } from '../browser/types';

export const isTauriRuntime = (): boolean => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);

type Unlisten = () => void;

async function invokeDesktop<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (!isTauriRuntime()) throw new Error('Desktop command requested outside Tauri');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

export const desktopBridge = {
  async loadState(): Promise<unknown | null> {
    if (!isTauriRuntime()) return null;
    return invokeDesktop<unknown | null>('load_state');
  },

  async saveState(snapshot: BrowserSnapshot): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('save_state', { snapshot });
  },

  async createTab(tabId: string, url: string, isPrivate: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('create_browser_tab', { tabId, url, isPrivate });
  },

  async closeTab(tabId: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('close_browser_tab', { tabId });
  },

  async navigate(tabId: string, url: string): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('navigate_browser_tab', { tabId, url });
  },

  async navigationAction(tabId: string, action: 'back' | 'forward' | 'reload' | 'stop'): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('browser_navigation_action', { tabId, action });
  },

  async syncGeometry(layout: readonly WebviewGeometry[], visibleTabIds: readonly string[]): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('set_browser_layout', { layout, visibleTabIds });
  },

  async sleepTabs(tabIds: readonly string[]): Promise<void> {
    if (!isTauriRuntime() || tabIds.length === 0) return;
    await invokeDesktop('sleep_browser_tabs', { tabIds });
  },

  async wakeTab(tabId: string, url: string, isPrivate: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('wake_browser_tab', { tabId, url, isPrivate });
  },

  async setBlocking(enabled: boolean, entries: readonly TrackerPolicyEntry[]): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('configure_blocking', { enabled, entries });
  },

  async clearBrowsingData(): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('clear_browser_data');
  },

  async decidePermission(requestId: string, decision: 'allow-once' | 'deny'): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('decide_permission', { requestId, decision });
  },

  async decideDownload(downloadId: string, allow: boolean): Promise<void> {
    if (!isTauriRuntime()) return;
    await invokeDesktop('decide_download', { downloadId, allow });
  },

  async listen(handler: (event: BrowserEvent) => void): Promise<Unlisten> {
    if (!isTauriRuntime()) return () => undefined;
    const { listen } = await import('@tauri-apps/api/event');
    return listen<BrowserEvent>('browser-event', ({ payload }) => handler(payload));
  },

  async windowAction(action: 'minimize' | 'toggle-maximize' | 'close'): Promise<void> {
    if (!isTauriRuntime()) return;
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const current = getCurrentWindow();
    if (action === 'minimize') await current.minimize();
    if (action === 'toggle-maximize') await current.toggleMaximize();
    if (action === 'close') await current.close();
  },
};
