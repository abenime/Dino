import { BrowserWindow, WebContentsView, dialog, session as sessions, webContents as allContents } from 'electron';
import type { BaseWindow, NavigationEntry, Rectangle, Session, WebContents, WebPreferences } from 'electron';
import { join } from 'node:path';
import type { ContextMenus } from './context-menu';
import type { Downloads } from './downloads';
import type { Emit } from './events';
import type { Permissions } from './permissions';
import { browserUserAgent, canNavigate, isBrowserShortcut, isLocalPage, loadErrorMessage, parseWebUrl, requireId, requireTarget, trackerPatterns } from './policy';

const MAX_TABS = 60;
/** Popups need recent input. Sign-in pages may take a moment before opening theirs. */
const POPUP_INPUT_MS = 5_000;
const MAX_POPUPS_PER_TAB = 5;
const BLOCKED_EVENT_MS = 300;

interface Tab {
  id: string;
  url: string;
  isPrivate: boolean;
  view: WebContentsView | null;
  /** Kept while a tab sleeps, so waking it restores its history, scroll position, and forms. */
  history: { entries: NavigationEntry[]; index: number } | null;
  failedUrl: string | null;
  blocked: number;
  blockedTimer: NodeJS.Timeout | null;
  lastInput: number;
  popups: Set<BrowserWindow>;
}

export type PageAction = 'zoom-in' | 'zoom-out' | 'zoom-reset' | 'print' | 'save-page' | 'devtools';

export class Tabs {
  private readonly tabs = new Map<string, Tab>();
  private readonly owners = new Map<number, string>();
  private readonly hardened = new Set<Session>();
  private bounds = new Map<string, Rectangle>();
  private visible = new Set<string>();
  private fullscreenTab: string | null = null;
  private overlay = false;
  private blocking: string[] = [];
  private privateSession: Session | null = null;
  /** The tab that has the keyboard, or null when Dino's interface has it. */
  private keyboardTab: string | null = null;

  permissions!: Permissions;
  downloads!: Downloads;
  menus!: ContextMenus;

  constructor(
    private readonly window: BaseWindow,
    private readonly shell: WebContentsView,
    private readonly emit: Emit,
  ) {
    shell.webContents.on('focus', () => { this.keyboardTab = null; });
  }

  /** Gives the keyboard back when the window becomes active. Electron does not do this for views. */
  restoreFocus(): void {
    const view = this.keyboardTab ? this.tabs.get(this.keyboardTab)?.view : null;
    if (view?.getVisible()) view.webContents.focus();
    else this.shell.webContents.focus();
  }

  ownerOf = (contents: WebContents | null): string | null => (contents ? this.owners.get(contents.id) ?? null : null);

  contentsForFrame = (frame: Electron.WebFrameMain): WebContents | null => {
    const top = frame.top ?? frame;
    return allContents.getAllWebContents().find((contents) => !contents.isDestroyed()
      && contents.mainFrame.processId === top.processId && contents.mainFrame.routingId === top.routingId) ?? null;
  };

  /** With `lazy`, nothing loads until the tab is first shown. */
  create(tabId: string, target: string, isPrivate: boolean, lazy: boolean): void {
    requireId(tabId);
    const url = requireTarget(target);
    if (this.tabs.has(tabId)) throw new Error('That tab already exists');
    if (this.tabs.size >= MAX_TABS) throw new Error('Too many tabs are open');
    const tab: Tab = {
      id: tabId, url, isPrivate, view: null, history: null, failedUrl: null,
      blocked: 0, blockedTimer: null, lastInput: 0, popups: new Set(),
    };
    this.tabs.set(tabId, tab);
    if (!lazy) this.load(tab);
  }

  close(tabId: string): void {
    const tab = this.require(tabId);
    this.unload(tab);
    for (const popup of tab.popups) popup.destroy();
    this.tabs.delete(tabId);
    this.visible.delete(tabId);
    this.bounds.delete(tabId);
    this.applyLayout();
    if (tab.isPrivate && ![...this.tabs.values()].some((other) => other.isPrivate)) void this.clearPrivate();
  }

  navigate(tabId: string, target: string): void {
    const tab = this.require(tabId);
    tab.url = requireTarget(target);
    tab.history = null;
    tab.failedUrl = null;
    if (isLocalPage(tab.url)) this.unload(tab);
    else if (tab.view) this.loadUrl(tab, tab.url);
    else this.load(tab);
    this.applyLayout();
  }

  action(tabId: string, action: string): void {
    const tab = this.require(tabId);
    const contents = tab.view?.webContents;
    if (!contents) return;
    const history = contents.navigationHistory;
    if (action === 'stop') contents.stop();
    else if (action === 'reload' || action === 'hard-reload') {
      if (tab.failedUrl) this.loadUrl(tab, tab.failedUrl);
      else if (action === 'reload') contents.reload();
      else contents.reloadIgnoringCache();
    } else if (action === 'back') {
      if (history.canGoBack()) history.goBack();
    } else if (action === 'forward') {
      if (history.canGoForward()) history.goForward();
    } else throw new Error('Unknown navigation action');
  }

  async pageAction(tabId: string, action: PageAction): Promise<void> {
    const contents = this.require(tabId).view?.webContents;
    if (!contents) return;
    if (action === 'print') contents.print();
    else if (action === 'devtools') contents.toggleDevTools();
    else if (action === 'save-page') await this.savePage(contents);
    else {
      // Chromium zoom levels are logarithmic. Half a level is about 10%.
      const level = action === 'zoom-reset' ? 0 : contents.getZoomLevel() + (action === 'zoom-in' ? 0.5 : -0.5);
      contents.setZoomLevel(Math.min(5, Math.max(-5, level)));
      this.emit({ type: 'zoom-changed', tabId, percent: Math.round(contents.getZoomFactor() * 100) });
    }
  }

  find(tabId: string, text: string, forward: boolean, next: boolean): void {
    const contents = this.require(tabId).view?.webContents;
    if (!contents) return;
    if (text) contents.findInPage(text.slice(0, 500), { forward, findNext: !next });
    else contents.stopFindInPage('clearSelection');
  }

  stopFind(tabId: string): void {
    const contents = this.tabs.get(tabId)?.view?.webContents;
    contents?.stopFindInPage('keepSelection');
    contents?.focus();
  }

  setLayout(layout: { tabId: string; rect: Rectangle; visible: boolean }[], visibleIds: string[]): void {
    if (layout.length > MAX_TABS || visibleIds.length > 2) throw new Error('Invalid layout');
    const next = new Map<string, Rectangle>();
    for (const { tabId, rect } of layout) {
      this.require(tabId);
      const values = [rect.x, rect.y, rect.width, rect.height];
      if (values.some((value) => !Number.isFinite(value) || Math.abs(value) > 100_000) || rect.width <= 0 || rect.height <= 0) {
        throw new Error('Invalid page size');
      }
      next.set(tabId, { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) });
    }
    if (visibleIds.some((id) => !next.has(id))) throw new Error('A visible tab has no size');
    this.bounds = next;
    this.visible = new Set(visibleIds);
    for (const id of visibleIds) {
      const tab = this.require(id);
      if (!tab.view) this.load(tab);
    }
    this.applyLayout();
  }

  /** Raises Dino's interface over live pages for menus, then puts it back. */
  setOverlay(open: boolean, activeTabId: string): void {
    if (this.overlay === open) return;
    this.overlay = open;
    this.order();
    if (open) this.shell.webContents.focus();
    else if (this.visible.has(activeTabId)) this.tabs.get(activeTabId)?.view?.webContents.focus();
  }

  /** Returns the tabs that were kept awake because they are in use. */
  sleep(tabIds: string[]): string[] {
    return tabIds.filter((id) => {
      const tab = this.require(id);
      if (this.visible.has(id) || this.isBusy(tab)) return true;
      const contents = tab.view?.webContents;
      if (contents) {
        tab.history = { entries: contents.navigationHistory.getAllEntries(), index: contents.navigationHistory.getActiveIndex() };
        tab.url = parseWebUrl(contents.getURL())?.href ?? tab.url;
        this.unload(tab);
      }
      return false;
    });
  }

  wake(tabId: string, target: string, isPrivate: boolean): void {
    const tab = this.tabs.get(requireId(tabId));
    if (!tab) return this.create(tabId, target, isPrivate, false);
    if (!tab.view) this.load(tab);
    this.applyLayout();
  }

  configureBlocking(enabled: boolean, rules: unknown): void {
    this.blocking = enabled ? trackerPatterns(rules) : [];
    for (const session of this.hardened) this.applyBlocking(session);
  }

  async clearData(): Promise<void> {
    for (const session of this.hardened) {
      await session.clearStorageData();
      await session.clearCache();
      await session.clearAuthCache();
    }
  }

  applyLayout(): void {
    if (this.window.isDestroyed()) return;
    const { width, height } = this.window.getContentBounds();
    for (const tab of this.tabs.values()) {
      if (!tab.view) continue;
      if (this.fullscreenTab === tab.id) {
        tab.view.setBounds({ x: 0, y: 0, width, height });
        tab.view.setVisible(true);
        continue;
      }
      const bounds = this.bounds.get(tab.id);
      const shown = this.visible.has(tab.id) && bounds !== undefined && !this.fullscreenTab && !tab.failedUrl;
      if (shown) tab.view.setBounds(bounds);
      tab.view.setVisible(shown);
    }
    // A page that closes or hides takes the keyboard with it, which would stop every shortcut.
    if (this.keyboardTab && !this.tabs.get(this.keyboardTab)?.view?.getVisible()) this.shell.webContents.focus();
  }

  leaveFullscreen(): void {
    const contents = this.fullscreenTab ? this.tabs.get(this.fullscreenTab)?.view?.webContents : null;
    if (contents) void contents.executeJavaScript('document.exitFullscreen?.()').catch(() => undefined);
  }

  closeAll(): void {
    for (const id of [...this.tabs.keys()]) this.close(id);
  }

  private require(tabId: string): Tab {
    const tab = this.tabs.get(requireId(tabId));
    if (!tab) throw new Error('That tab is not open');
    return tab;
  }

  private isBusy(tab: Tab): boolean {
    return this.permissions.usesMedia(tab.id)
      || tab.popups.size > 0
      || Boolean(tab.view && (tab.view.webContents.isCurrentlyAudible() || tab.view.webContents.isDevToolsOpened()));
  }

  private order(): void {
    const root = this.window.contentView;
    if (this.overlay && !this.fullscreenTab) root.addChildView(this.shell);
    else root.addChildView(this.shell, 0);
  }

  private sessionFor(isPrivate: boolean): Session {
    let session: Session;
    if (isPrivate) {
      // Without "persist:", this is kept in memory and never written to disk.
      this.privateSession ??= sessions.fromPartition('dino-private');
      session = this.privateSession;
    } else {
      session = sessions.fromPartition('persist:dino');
    }
    if (!this.hardened.has(session)) {
      this.hardened.add(session);
      session.setUserAgent(browserUserAgent(session.getUserAgent()));
      this.permissions.attach(session);
      this.downloads.attach(session, isPrivate);
      this.applyBlocking(session);
    }
    return session;
  }

  private applyBlocking(session: Session): void {
    if (!this.blocking.length) return session.webRequest.onBeforeRequest(null);
    session.webRequest.onBeforeRequest({ urls: this.blocking }, (details, callback) => {
      if (details.resourceType === 'mainFrame') return callback({});
      callback({ cancel: true });
      const tab = this.tabs.get(this.ownerOf(details.webContents ?? null) ?? '');
      if (!tab) return;
      tab.blocked += 1;
      // Busy pages block many requests at once, so send one combined update.
      tab.blockedTimer ??= setTimeout(() => {
        tab.blockedTimer = null;
        this.emit({ type: 'blocked', tabId: tab.id, count: tab.blocked });
      }, BLOCKED_EVENT_MS);
    });
  }

  private async clearPrivate(): Promise<void> {
    const session = this.privateSession;
    if (!session) return;
    await session.clearStorageData().catch(() => undefined);
    await session.clearCache().catch(() => undefined);
    await session.clearAuthCache().catch(() => undefined);
  }

  private preferences(isPrivate: boolean): WebPreferences {
    return {
      session: this.sessionFor(isPrivate),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      safeDialogs: true,
      spellcheck: true,
      // Chromium's built-in PDF viewer.
      plugins: true,
      autoplayPolicy: 'document-user-activation-required',
    };
  }

  private load(tab: Tab): void {
    if (tab.view || isLocalPage(tab.url)) return;
    const view = new WebContentsView({ webPreferences: this.preferences(tab.isPrivate) });
    view.setBackgroundColor('#FFFFFF');
    view.setVisible(false);
    tab.view = view;
    tab.failedUrl = null;
    this.window.contentView.addChildView(view);
    this.order();
    this.watchTab(tab, view.webContents);

    const { history } = tab;
    tab.history = null;
    if (history?.entries.length) {
      view.webContents.navigationHistory.restore(history).catch(() => undefined);
    } else {
      this.loadUrl(tab, tab.url);
    }
  }

  private loadUrl(tab: Tab, url: string): void {
    tab.failedUrl = null;
    // Failures are reported by did-fail-load.
    tab.view?.webContents.loadURL(url).catch(() => undefined);
    this.applyLayout();
  }

  private unload(tab: Tab): void {
    this.permissions.forget(tab.id);
    this.downloads.forget(tab.id);
    if (tab.blockedTimer) clearTimeout(tab.blockedTimer);
    tab.blockedTimer = null;
    if (this.fullscreenTab === tab.id) this.setPageFullscreen(null);
    const { view } = tab;
    tab.view = null;
    if (!view) return;
    this.owners.delete(view.webContents.id);
    this.window.contentView.removeChildView(view);
    view.webContents.close();
  }

  private setPageFullscreen(tabId: string | null): void {
    this.fullscreenTab = tabId;
    this.window.setFullScreen(tabId !== null);
    const view = tabId ? this.tabs.get(tabId)?.view : null;
    if (view) this.window.contentView.addChildView(view);
    this.order();
    this.applyLayout();
  }

  /** Rules shared by tabs and the popups they open. */
  private secure(tab: Tab, contents: WebContents): void {
    const { id } = contents;
    this.owners.set(id, tab.id);
    contents.once('destroyed', () => this.owners.delete(id));

    const guard = (event: { preventDefault(): void; url: string }): void => {
      if (!canNavigate(event.url)) event.preventDefault();
    };
    contents.on('will-navigate', guard);
    contents.on('will-frame-navigate', guard);
    contents.on('will-redirect', guard);
    contents.on('will-attach-webview', (event) => event.preventDefault());
    contents.on('input-event', (_event, input) => {
      if (['mouseDown', 'mouseUp', 'keyDown', 'rawKeyDown', 'touchEnd', 'gestureTap'].includes(input.type)) tab.lastInput = Date.now();
    });

    contents.setWindowOpenHandler(({ url, disposition, postBody, features }) => {
      const target = parseWebUrl(url);
      const blank = url === '' || url === 'about:blank' || url.startsWith('blob:');
      if (!target && !blank) return { action: 'deny' };
      if (Date.now() - tab.lastInput > POPUP_INPUT_MS) {
        this.emit({ type: 'popup-blocked', tabId: tab.id });
        return { action: 'deny' };
      }
      // Sign-in windows, empty windows, and submitted forms need a real link to the page that opened them.
      const needsWindow = disposition === 'new-window' || features !== '' || blank || Boolean(postBody);
      if (target && !needsWindow) {
        this.openFromPage(target.href, tab.id, disposition === 'background-tab');
        return { action: 'deny' };
      }
      if (tab.popups.size >= MAX_POPUPS_PER_TAB) return { action: 'deny' };
      return {
        action: 'allow',
        overrideBrowserWindowOptions: {
          autoHideMenuBar: true,
          backgroundColor: '#FFFFFF',
          icon: join(__dirname, 'icon.png'),
          webPreferences: this.preferences(tab.isPrivate),
        },
      };
    });

    contents.on('did-create-window', (popup) => {
      tab.popups.add(popup);
      popup.once('closed', () => tab.popups.delete(popup));
      popup.removeMenu();
      this.secure(tab, popup.webContents);
      // Popups have no address bar, so always show the site first to stop fake sign-in pages.
      const retitle = (): void => {
        if (popup.isDestroyed()) return;
        const host = parseWebUrl(popup.webContents.getURL())?.host ?? 'about:blank';
        popup.setTitle(`${host} - ${popup.webContents.getTitle()}`);
      };
      popup.on('page-title-updated', (event) => {
        event.preventDefault();
        retitle();
      });
      popup.webContents.on('did-navigate', retitle);
    });
  }

  openFromPage = (url: string, openerTabId: string, background = true): void => {
    const opener = this.tabs.get(openerTabId);
    this.emit({ type: 'open-tab', url, isPrivate: opener?.isPrivate ?? false, background });
  };

  private watchTab(tab: Tab, contents: WebContents): void {
    this.secure(tab, contents);
    const send = (type: string, data: Record<string, unknown> = {}): void => {
      // Ignore late events from a page that has already been closed or replaced.
      if (tab.view?.webContents === contents) this.emit({ type, tabId: tab.id, ...data });
    };
    const sendHistory = (): void => send('navigation-state', {
      canGoBack: contents.navigationHistory.canGoBack(),
      canGoForward: contents.navigationHistory.canGoForward(),
    });
    let site = '';

    contents.on('did-start-navigation', ({ isMainFrame, isSameDocument, url }) => {
      if (!isMainFrame || isSameDocument || !parseWebUrl(url)) return;
      tab.blocked = 0;
      this.permissions.forgetDenials(tab.id);
      if (tab.failedUrl) {
        tab.failedUrl = null;
        this.applyLayout();
      }
      send('navigation-started', { url });
    });
    contents.on('did-navigate', (_event, url) => {
      const next = parseWebUrl(url);
      if (next && next.origin !== site) {
        if (site) this.permissions.forget(tab.id);
        site = next.origin;
      }
      if (next) tab.url = next.href;
      sendHistory();
    });
    contents.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      const next = isMainFrame ? parseWebUrl(url) : null;
      if (!next) return;
      tab.url = next.href;
      send('url-changed', { url: next.href });
      sendHistory();
    });
    contents.on('did-stop-loading', () => {
      sendHistory();
      const url = parseWebUrl(contents.getURL());
      if (url && !tab.failedUrl) send('navigation-completed', { url: url.href, title: contents.getTitle().slice(0, 200) });
      else send('loading-stopped');
    });
    contents.on('page-title-updated', (_event, title) => send('title-changed', { title: title.slice(0, 200) }));
    contents.on('did-fail-load', (_event, code, description, url, isMainFrame) => {
      // -3 means the page was stopped or replaced, such as when a link starts a download.
      if (!isMainFrame || code === -3 || !parseWebUrl(url)) return;
      tab.failedUrl = url;
      this.applyLayout();
      send('navigation-failed', { url, reason: loadErrorMessage(code, description), showPage: true });
    });
    contents.on('render-process-gone', (_event, { reason }) => {
      if (reason !== 'clean-exit') send('renderer-failed', { reason: reason === 'oom' ? 'The page ran out of memory' : 'The page crashed' });
    });
    const focused = (): void => send('tab-focused');
    contents.on('focus', () => {
      if (tab.view?.webContents === contents) this.keyboardTab = tab.id;
      focused();
    });
    // A click sends no focus event when the page already had the keyboard.
    contents.on('input-event', (_event, { type }) => {
      if (type === 'mouseDown' || type === 'gestureTap') focused();
    });
    contents.on('found-in-page', (_event, result) => {
      if (result.finalUpdate) send('find-result', { current: result.activeMatchOrdinal, total: result.matches });
    });
    contents.on('context-menu', (_event, params) => {
      const { x, y } = tab.view?.getBounds() ?? { x: 0, y: 0 };
      if (this.fullscreenTab !== tab.id) this.menus.show(contents, tab.id, params, { x, y });
    });
    contents.on('enter-html-full-screen', () => this.setPageFullscreen(tab.id));
    contents.on('leave-html-full-screen', () => {
      if (this.fullscreenTab === tab.id) this.setPageFullscreen(null);
    });
    contents.on('before-input-event', (event, input) => {
      if (input.type !== 'keyDown' || !isBrowserShortcut(input)) return;
      event.preventDefault();
      if (this.fullscreenTab) return this.leaveFullscreen();
      send('shortcut', { key: input.key, code: input.code, ctrl: input.control, shift: input.shift, alt: input.alt });
    });
    contents.on('will-prevent-unload', (event) => {
      const choice = dialog.showMessageBoxSync({
        type: 'question',
        message: 'Leave this page?',
        detail: 'Changes you made may not be saved.',
        buttons: ['Leave', 'Stay'],
        defaultId: 1,
        cancelId: 1,
      });
      if (choice === 0) event.preventDefault();
    });
  }

  private async savePage(contents: WebContents): Promise<void> {
    const name = (contents.getTitle() || 'page').replace(/[/\\\0]/g, '_').slice(0, 100);
    const { canceled, filePath } = await dialog.showSaveDialog(this.window, {
      defaultPath: `${name}.html`,
      filters: [{ name: 'Web page', extensions: ['html'] }],
    });
    if (!canceled && filePath) await contents.savePage(filePath, 'HTMLComplete');
  }
}
