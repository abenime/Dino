import { enableCompileCache } from 'node:module';
import { join, normalize, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { BaseWindow, WebContentsView, Menu, app, dialog, ipcMain, net, protocol, screen, session as sessions } from 'electron';
import { LoginPrompts } from './auth';
import { ContextMenus } from './context-menu';
import { isDefaultBrowser, makeDefaultBrowser } from './default-browser';
import { Downloads } from './downloads';
import type { Emit } from './events';
import { JsonFile } from './files';
import { Permissions } from './permissions';
import { DESKTOP_FILE, SHELL_ORIGIN, browserUserAgent, requireId, urlsFromArguments } from './policy';
import { Tabs, type PageAction } from './tabs';

const CLOSE_GRACE_MS = 1_500;
const BACKGROUND = '#202124';
const PAGE_ACTIONS = new Set(['zoom-in', 'zoom-out', 'zoom-reset', 'print', 'save-page', 'devtools']);
const CSP = [
  "default-src 'self'", "base-uri 'none'", "object-src 'none'", "frame-src 'none'", "form-action 'none'", "script-src 'self'",
  "style-src 'self' 'unsafe-inline'", "img-src 'self' data:", "font-src 'self'", "connect-src 'self'",
].join('; ');

enableCompileCache(join(app.getPath('userData'), 'compile-cache'));
// Matches the window to its launcher icon, and names the app in desktop dialogs.
process.env.CHROME_DESKTOP = DESKTOP_FILE;
app.userAgentFallback = browserUserAgent(app.userAgentFallback);
protocol.registerSchemesAsPrivileged([{ scheme: 'dino-app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

let pendingUrls = urlsFromArguments(process.argv.slice(1));
let openUrls: (() => void) | null = null;
let focusWindow: (() => void) | null = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_event, argv) => {
    pendingUrls.push(...urlsFromArguments(argv.slice(1)));
    openUrls?.();
    focusWindow?.();
  });
  app.on('window-all-closed', () => app.quit());
  // Invalid certificates are always refused. There is no "continue anyway".
  app.on('certificate-error', (event, _contents, _url, _error, _certificate, callback) => {
    event.preventDefault();
    callback(false);
  });
  void app.whenReady().then(start).catch((error: unknown) => {
    dialog.showErrorBox('Dino could not start', error instanceof Error ? error.message : String(error));
    app.exit(1);
  });
}

/** Serves only Dino's bundled interface, in a session that websites never use. */
function shellSession(): Electron.Session {
  const session = sessions.fromPartition('dino-shell');
  const root = join(__dirname, 'ui');
  session.protocol.handle('dino-app', async (request) => {
    const url = new URL(request.url);
    const path = normalize(join(root, decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname)));
    if (request.method !== 'GET' || url.host !== 'shell' || !path.startsWith(root + sep)) return new Response(null, { status: 404 });
    const response = await net.fetch(pathToFileURL(path).href).catch(() => null);
    if (!response?.ok) return new Response(null, { status: 404 });
    const headers = new Headers(response.headers);
    headers.set('Content-Security-Policy', CSP);
    headers.set('X-Content-Type-Options', 'nosniff');
    return new Response(response.body, { headers });
  });
  session.setPermissionRequestHandler((_contents, _permission, callback) => callback(false));
  session.setPermissionCheckHandler(() => false);
  return session;
}

interface SavedWindow {
  x: number;
  y: number;
  width: number;
  height: number;
  maximized: boolean;
}

function windowPlace(value: unknown): Partial<SavedWindow> {
  const saved = (typeof value === 'object' && value !== null ? value : {}) as Partial<SavedWindow>;
  const { x, y, width, height } = saved;
  if (![x, y, width, height].every((item) => typeof item === 'number' && Number.isFinite(item))) return {};
  const area = screen.getDisplayMatching({ x: x!, y: y!, width: width!, height: height! }).workArea;
  const size = { width: Math.min(Math.max(width!, 720), area.width), height: Math.min(Math.max(height!, 520), area.height) };
  const onScreen = x! < area.x + area.width - 100 && x! + size.width > area.x + 100 && y! >= area.y && y! < area.y + area.height - 100;
  return { ...size, ...(onScreen ? { x, y } : {}), maximized: saved.maximized === true };
}

async function start(): Promise<void> {
  Menu.setApplicationMenu(null);
  const data = app.getPath('userData');
  const stateFile = new JsonFile(join(data, 'state.json'));
  const windowFile = new JsonFile(join(data, 'window.json'));
  const { maximized, ...place } = windowPlace(await windowFile.read());

  const window = new BaseWindow({
    width: 1280,
    height: 820,
    minWidth: 720,
    minHeight: 520,
    ...place,
    title: 'Dino',
    frame: false,
    show: false,
    backgroundColor: BACKGROUND,
    icon: join(__dirname, 'icon.png'),
  });
  const shell = new WebContentsView({
    webPreferences: {
      session: shellSession(),
      preload: join(__dirname, 'preload.cjs'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      webviewTag: false,
      spellcheck: false,
    },
  });
  // Transparent, so live pages show through while a menu is open above them.
  shell.setBackgroundColor('#00000000');
  window.contentView.addChildView(shell);
  const ui = shell.webContents;

  const emit: Emit = (event) => {
    if (!ui.isDestroyed()) ui.send('browser-event', event);
  };
  const tabs = new Tabs(window, shell, emit);
  const permissions = new Permissions(emit, tabs.ownerOf);
  permissions.contentsFor = tabs.contentsForFrame;
  const downloads = new Downloads(emit, tabs.ownerOf, new JsonFile(join(data, 'downloads.json')));
  const menus = new ContextMenus(emit, (url, opener) => tabs.openFromPage(url, opener));
  const logins = new LoginPrompts(emit, tabs.ownerOf);
  Object.assign(tabs, { permissions, downloads, menus });

  ui.setWindowOpenHandler(() => ({ action: 'deny' }));
  ui.on('will-navigate', (event) => event.preventDefault());
  ui.on('render-process-gone', (_event, { reason }) => {
    // Pages live in separate views. Start them again along with the interface.
    if (reason === 'clean-exit' || window.isDestroyed()) return;
    ready = false;
    tabs.closeAll();
    void ui.loadURL(`${SHELL_ORIGIN}/`);
  });

  let ready = false;
  let closing = false;
  let closeTimer: NodeJS.Timeout | undefined;
  openUrls = () => {
    if (!ready) return;
    for (const url of pendingUrls.splice(0)) emit({ type: 'open-tab', url, isPrivate: false, background: false });
  };
  focusWindow = () => {
    if (window.isMinimized()) window.restore();
    window.show();
    window.focus();
  };

  const resize = (): void => {
    const { width, height } = window.getContentBounds();
    shell.setBounds({ x: 0, y: 0, width, height });
    tabs.applyLayout();
  };
  let saveTimer: NodeJS.Timeout | undefined;
  const saveWindow = (): void => {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (window.isDestroyed() || window.isFullScreen()) return;
      void windowFile.write({ ...window.getNormalBounds(), maximized: window.isMaximized() }).catch(() => undefined);
    }, 500);
  };
  window.on('resize', resize);
  window.on('resize', saveWindow);
  window.on('move', saveWindow);
  window.on('focus', () => tabs.restoreFocus());
  window.on('leave-full-screen', () => tabs.leaveFullscreen());
  window.on('close', (event) => {
    if (closing) return;
    event.preventDefault();
    // Let the interface save first. Close anyway if it does not answer.
    emit({ type: 'close-requested' });
    clearTimeout(closeTimer);
    closeTimer = setTimeout(finishClose, CLOSE_GRACE_MS);
  });
  window.on('closed', () => {
    openUrls = null;
    focusWindow = null;
    if (!ui.isDestroyed()) ui.close();
  });

  function finishClose(): void {
    // Only ask once, even if the interface answers before the time limit.
    clearTimeout(closeTimer);
    if (closing || window.isDestroyed()) return;
    if (downloads.activeCount > 0) {
      const choice = dialog.showMessageBoxSync(window, {
        type: 'question',
        message: 'Close Dino and stop your downloads?',
        detail: `${downloads.activeCount} still in progress.`,
        buttons: ['Close', 'Keep open'],
        defaultId: 1,
        cancelId: 1,
      });
      if (choice !== 0) return;
    }
    closing = true;
    tabs.closeAll();
    window.close();
  }

  type Arguments = Record<string, any>;
  const commands: Record<string, (args: Arguments) => unknown> = {
    load_state: () => stateFile.read(),
    save_state: ({ snapshot }) => {
      if (typeof snapshot !== 'object' || snapshot === null || snapshot.schemaVersion !== 2) throw new Error('Invalid session data');
      return stateFile.write(snapshot);
    },
    ready: () => {
      ready = true;
      openUrls?.();
    },
    create_browser_tab: ({ tabId, url, isPrivate, lazy }) => tabs.create(tabId, url, isPrivate === true, lazy === true),
    close_browser_tab: ({ tabId }) => tabs.close(tabId),
    navigate_browser_tab: ({ tabId, url }) => tabs.navigate(tabId, url),
    browser_navigation_action: ({ tabId, action }) => tabs.action(tabId, action),
    set_browser_layout: ({ layout, visibleTabIds }) => tabs.setLayout(layout, visibleTabIds),
    set_overlay: ({ open, activeTabId }) => tabs.setOverlay(open === true, String(activeTabId)),
    sleep_browser_tabs: ({ tabIds }) => tabs.sleep(tabIds),
    wake_browser_tab: ({ tabId, url, isPrivate }) => tabs.wake(tabId, url, isPrivate === true),
    configure_blocking: ({ enabled, entries }) => tabs.configureBlocking(enabled === true, entries),
    clear_browser_data: () => tabs.clearData(),
    decide_permission: ({ requestId, decision }) => permissions.answer(requireId(requestId), decision === 'allow-once'),
    choose_screen: ({ requestId, sourceId }) => permissions.chooseScreen(requireId(requestId), typeof sourceId === 'string' ? sourceId : null),
    answer_login: ({ requestId, login }) => {
      const valid = typeof login?.username === 'string' && typeof login?.password === 'string';
      logins.answer(requireId(requestId), valid ? { username: login.username, password: login.password } : null);
    },
    decide_download: ({ downloadId, allow }) => downloads.decide(requireId(downloadId), allow === true),
    cancel_download: ({ downloadId }) => downloads.cancel(requireId(downloadId)),
    open_download: ({ downloadId, showOnly }) => downloads.open(requireId(downloadId), showOnly === true),
    page_action: ({ tabId, action }) => {
      if (!PAGE_ACTIONS.has(action)) throw new Error('Unknown page action');
      return tabs.pageAction(tabId, action as PageAction);
    },
    find_in_page: ({ tabId, text, forward, next }) => tabs.find(tabId, String(text), forward !== false, next === true),
    stop_find: ({ tabId }) => tabs.stopFind(tabId),
    focus_shell: () => ui.focus(),
    choose_page_menu: ({ menuId, itemId }) => menus.choose(requireId(menuId), requireId(itemId)),
    default_browser_status: () => isDefaultBrowser(),
    make_default_browser: () => makeDefaultBrowser(),
    window_action: ({ action }) => {
      if (action === 'minimize') window.minimize();
      else if (action === 'toggle-maximize') window.isMaximized() ? window.unmaximize() : window.maximize();
      else if (action === 'toggle-fullscreen') window.setFullScreen(!window.isFullScreen());
      else if (action === 'close') finishClose();
      else throw new Error('Unknown window action');
    },
  };

  ipcMain.handle('dino', async (event, command: unknown, args: unknown) => {
    // Only the top page of Dino's own interface may send commands.
    const trusted = event.sender === ui && event.senderFrame === ui.mainFrame && event.senderFrame?.origin === SHELL_ORIGIN;
    if (!trusted) throw new Error('Not allowed');
    if (typeof command !== 'string' || !Object.hasOwn(commands, command)) throw new Error('Unknown command');
    return commands[command]!((typeof args === 'object' && args !== null ? args : {}) as Arguments);
  });

  resize();
  ui.once('did-finish-load', () => {
    if (maximized) window.maximize();
    window.show();
    tabs.restoreFocus();
  });
  await Promise.all([ui.loadURL(`${SHELL_ORIGIN}/`), downloads.load()]);
}
