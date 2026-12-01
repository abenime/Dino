import type { TrackerPolicyEntry } from '../browser/blocking';
import type { BrowserEvent, BrowserSnapshot, PageAction, WebviewGeometry } from '../browser/types';

const isTauriRuntime = (): boolean => typeof window !== 'undefined' && Boolean(window.__TAURI_INTERNALS__);

/** The Linux app. It has extra features, and can draw menus above live pages. */
export const isLinuxRuntime = (): boolean => typeof window !== 'undefined' && Boolean(window.dinoHost);

/** True in the Windows and Linux apps, and false in the browser preview. */
export const isNativeRuntime = (): boolean => isTauriRuntime() || isLinuxRuntime();

type Unlisten = () => void;

async function invokeDesktop<T>(command: string, args: Record<string, unknown> = {}): Promise<T> {
  if (window.dinoHost) {
    try {
      return await window.dinoHost.invoke(command, args) as T;
    } catch (error) {
      // Electron adds its own prefix to messages meant for the user.
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(message.replace(/^Error invoking remote method '[^']*': (?:\w*Error: )?/, ''));
    }
  }
  if (!isTauriRuntime()) throw new Error('Desktop command requested outside the app');
  const { invoke } = await import('@tauri-apps/api/core');
  return invoke<T>(command, args);
}

export const desktopBridge = {
  async loadState(): Promise<unknown | null> {
    if (!isNativeRuntime()) return null;
    return invokeDesktop<unknown | null>('load_state');
  },

  async saveState(snapshot: BrowserSnapshot): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('save_state', { snapshot });
  },

  /** With `lazy`, the Linux app waits to load the page until the tab is shown. */
  async createTab(tabId: string, url: string, isPrivate: boolean, lazy = false): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('create_browser_tab', { tabId, url, isPrivate, ...(isLinuxRuntime() ? { lazy } : {}) });
  },

  async closeTab(tabId: string): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('close_browser_tab', { tabId });
  },

  async navigate(tabId: string, url: string): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('navigate_browser_tab', { tabId, url });
  },

  async navigationAction(tabId: string, action: 'back' | 'forward' | 'reload' | 'stop'): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('browser_navigation_action', { tabId, action });
  },

  async syncGeometry(layout: readonly WebviewGeometry[], visibleTabIds: readonly string[]): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('set_browser_layout', { layout, visibleTabIds });
  },

  /** Returns tabs that stayed awake because they are in use, such as for a call. */
  async sleepTabs(tabIds: readonly string[]): Promise<readonly string[]> {
    if (!isNativeRuntime() || tabIds.length === 0) return [];
    const kept = await invokeDesktop<unknown>('sleep_browser_tabs', { tabIds });
    return Array.isArray(kept) ? kept : [];
  },

  async wakeTab(tabId: string, url: string, isPrivate: boolean): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('wake_browser_tab', { tabId, url, isPrivate });
  },

  async setBlocking(enabled: boolean, entries: readonly TrackerPolicyEntry[]): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('configure_blocking', { enabled, entries });
  },

  async clearBrowsingData(): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('clear_browser_data');
  },

  async decidePermission(requestId: string, decision: 'allow-once' | 'deny'): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('decide_permission', { requestId, decision });
  },

  async decideDownload(downloadId: string, allow: boolean): Promise<void> {
    if (!isNativeRuntime()) return;
    await invokeDesktop('decide_download', { downloadId, allow });
  },

  async listen(handler: (event: BrowserEvent) => void): Promise<Unlisten> {
    if (!isNativeRuntime()) return () => undefined;
    if (window.dinoHost) return window.dinoHost.listen((event) => handler(event as BrowserEvent));
    const { listen } = await import('@tauri-apps/api/event');
    return listen<BrowserEvent>('browser-event', ({ payload }) => handler(payload));
  },

  async windowAction(action: 'minimize' | 'toggle-maximize' | 'close'): Promise<void> {
    if (!isNativeRuntime()) return;
    if (isLinuxRuntime()) return invokeDesktop('window_action', { action });
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    const current = getCurrentWindow();
    if (action === 'minimize') await current.minimize();
    if (action === 'toggle-maximize') await current.toggleMaximize();
    if (action === 'close') await current.close();
  },
};

async function invokeLinux<T = void>(command: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
  return isLinuxRuntime() ? invokeDesktop<T>(command, args) : undefined;
}

/** Features that only the Linux app has. Each does nothing anywhere else. */
export const linuxBridge = {
  ready: () => invokeLinux('ready'),
  /** Closing it gives the keyboard back to the active page. */
  setOverlay: (open: boolean, activeTabId: string) => invokeLinux('set_overlay', { open, activeTabId }),
  pageAction: (tabId: string, action: PageAction) => invokeLinux('page_action', { tabId, action }),
  hardReload: (tabId: string) => invokeLinux('browser_navigation_action', { tabId, action: 'hard-reload' }),
  toggleFullscreen: () => invokeLinux('window_action', { action: 'toggle-fullscreen' }),
  find: (tabId: string, text: string, forward: boolean, next: boolean) => invokeLinux('find_in_page', { tabId, text, forward, next }),
  stopFind: (tabId: string) => invokeLinux('stop_find', { tabId }),
  focusShell: () => invokeLinux('focus_shell'),
  choosePageMenu: (menuId: string, itemId: string) => invokeLinux('choose_page_menu', { menuId, itemId }),
  chooseScreen: (requestId: string, sourceId: string | null) => invokeLinux('choose_screen', { requestId, sourceId }),
  answerLogin: (requestId: string, login: { username: string; password: string } | null) => invokeLinux('answer_login', { requestId, login }),
  cancelDownload: (downloadId: string) => invokeLinux('cancel_download', { downloadId }),
  openDownload: (downloadId: string, showOnly: boolean) => invokeLinux('open_download', { downloadId, showOnly }),
  isDefaultBrowser: () => invokeLinux<boolean>('default_browser_status'),
  makeDefaultBrowser: () => invokeLinux('make_default_browser'),
};
