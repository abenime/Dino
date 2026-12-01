// Drives the real built app from its own main process. Nothing here ships in the package.
const { createServer } = require('node:http');
const { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } = require('node:fs');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { app, webContents, BaseWindow, BrowserWindow, session, desktopCapturer } = require('electron');

const folder = mkdtempSync(join(tmpdir(), 'dino-e2e-'));
const shots = process.env.DINO_SHOTS;
const headless = app.commandLine.getSwitchValue('ozone-platform') === 'headless';
app.setPath('userData', join(folder, 'profile'));
app.setPath('downloads', folder);
app.commandLine.appendSwitch('use-fake-device-for-media-stream');
app.commandLine.appendSwitch('host-resolver-rules', 'MAP *.test 127.0.0.1');
// Screen sharing needs a real desktop, so use two pretend sources.
process.env.XDG_SESSION_TYPE = 'x11';

const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
let passed = 0;
const failures = [];
function ok(name, value) {
  if (value) passed += 1;
  else failures.push(name);
  console.log(`${value ? 'PASS' : 'FAIL'} ${name}`);
}
async function until(check, ms = 8000) {
  const end = Date.now() + ms;
  for (;;) {
    const value = await Promise.resolve().then(check).catch(() => false);
    if (value || Date.now() > end) return value;
    await sleep(60);
  }
}

const PAGE = (title, body = '') => `<!doctype html><title>${title}</title><body style="margin:0;background:#2a9d8f;color:#fff;font:24px sans-serif"><h1>${title}</h1>${body}`;
let logins = 0;
const hits = [];
const server = createServer((request, response) => {
  const { pathname } = new URL(request.url, 'http://x');
  hits.push(`${request.headers.host}${pathname}`);
  const html = (text, status = 200, headers = {}) => response.writeHead(status, { 'content-type': 'text/html', ...headers }).end(text);
  if (pathname === '/file') return response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="../../evil.txt"' }).end('hello dino');
  if (pathname === '/slow') {
    response.writeHead(200, { 'content-type': 'application/octet-stream', 'content-disposition': 'attachment; filename="slow.bin"', 'content-length': '50000000' });
    const timer = setInterval(() => response.write(Buffer.alloc(20_000)), 50);
    return response.on('close', () => clearInterval(timer));
  }
  if (pathname === '/login') {
    const expected = `Basic ${Buffer.from('rex:roar').toString('base64')}`;
    if (request.headers.authorization === expected) { logins += 1; return html(PAGE('Welcome rex')); }
    return html('no', 401, { 'www-authenticate': 'Basic realm="Cave"' });
  }
  if (pathname === '/form') return html(PAGE('Form', '<textarea id=t></textarea><p style="height:3000px">tall</p>'));
  if (pathname === '/child') return html(PAGE('Child', '<script>window.opener && window.opener.postMessage("signed-in", "*")</script>'));
  if (pathname === '/main') return html(PAGE('Main page', `
    <p>dino dino dino</p><a id=tab href="/second" target=_blank>tab</a><a id=bad href="file:///etc/passwd">file</a>
    <button id=pop onclick="window.open('/child','signin','width=400,height=400')">popup</button>
    <button id=full onclick="document.documentElement.requestFullscreen()">full</button>
    <script>addEventListener('message', (e) => { window.message = e.data });
    window.blocked = 'waiting'; fetch('http://tracker.test:' + location.port + '/pixel', { mode: 'no-cors' }).then(() => blocked = 'no', () => blocked = 'yes')</script>`));
  return html(PAGE(pathname === '/' ? 'Home' : pathname.slice(1)));
});

async function run() {
  await new Promise((done) => server.listen(0, '127.0.0.1', done));
  const port = server.address().port;
  const base = `http://localhost:${port}`;
  process.argv.push(`${base}/from-another-app`);
  const started = Date.now();
  require('../dist/main.cjs');
  await app.whenReady();

  const shell = await until(() => webContents.getAllWebContents().find((item) => item.getURL().startsWith('dino-app://shell')));
  ok('interface opens', Boolean(shell));
  const errors = [];
  shell.on('console-message', (event) => { if (event.level === 'error') errors.push(event.message); });
  const ui = (code) => shell.executeJavaScript(code, true);
  const text = (selector) => ui(`document.querySelector(${JSON.stringify(selector)})?.textContent ?? ''`);
  const count = (selector) => ui(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
  const press = (selector) => ui(`(() => { const e = document.querySelector(${JSON.stringify(selector)}); e?.click(); return Boolean(e); })()`);
  const button = (label) => ui(`(() => { const e = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)}); e?.click(); return Boolean(e); })()`);
  const key = (options) => ui(`window.dispatchEvent(new KeyboardEvent('keydown', { cancelable: true, ...${JSON.stringify(options)} }))`);
  const page = (path) => webContents.getAllWebContents().find((item) => item !== shell && !item.isDestroyed() && item.getURL().startsWith(`${base}${path}`));
  const window = BaseWindow.getAllWindows()[0];
  const shown = () => window.contentView.children.filter((view) => view.webContents !== shell && view.getVisible()).map((view) => view.webContents.getURL());
  const top = () => window.contentView.children.at(-1).webContents === shell;
  const go = (url) => ui(`(() => { const i = document.querySelector('.omnibox input'); i.value = ${JSON.stringify(url)}; i.dispatchEvent(new Event('input', { bubbles: true })); i.form.requestSubmit(); })()`);
  const click = (contents, x, y) => {
    for (const type of ['mouseDown', 'mouseUp']) contents.sendInputEvent({ type, x, y, button: 'left', clickCount: 1 });
  };
  const clickOn = async (contents, id) => {
    const at = await contents.executeJavaScript(`(() => { const e = document.getElementById('${id}'); e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); return { x: Math.round(r.x + 5), y: Math.round(r.y + 5) }; })()`);
    contents.focus();
    click(contents, at.x, at.y);
  };
  const shot = async (name) => {
    if (!shots) return;
    writeFileSync(join(shots, `${name}-ui.png`), (await shell.capturePage()).toPNG());
  };

  await until(() => count('.runner, .browser-shell'));
  ok('starts with the game', (await count('.runner')) === 1);
  console.log(`INFO interface ready in ${Date.now() - started} ms`);
  ok('sandbox is on for the interface', await ui(`typeof require === 'undefined' && typeof process === 'undefined' && typeof window.dinoHost.invoke === 'function'`));
  ok('a link from another app opens a tab', Boolean(await until(() => page('/from-another-app'))));
  ok('keyboard works right after launch', Boolean(await until(() => shell.isFocused())));
  ok('websites stay hidden behind the game', shown().length === 0);

  // Finish the first run by saving it as done, then reload the interface like a restart.
  await until(() => ui(`window.dinoHost.invoke('load_state', {}).then(Boolean)`));
  await sleep(400);
  await ui(`window.dinoHost.invoke('load_state', {}).then((s) => window.dinoHost.invoke('save_state', { snapshot: { ...s, onboardingComplete: true } }))`);
  await sleep(300);
  shell.forcefullyCrashRenderer();
  await until(async () => (await count('.omnibox')) === 1 && (await count('.runner')) === 0, 10000);
  ok('interface recovers from a crash with its tabs', (await count('.tab')) === 2);
  ok('only the tab on screen is loaded', Boolean(await until(() => page('/from-another-app'))) && webContents.getAllWebContents().length === 2);

  await go(`${base}/main`);
  let main = await until(() => page('/main'));
  await until(() => main.executeJavaScript('document.readyState === "complete"'));
  await until(async () => (await text('.tab.active .tab-title')) === 'Main page');
  ok('opens a website and shows its title', (await text('.tab.active .tab-title')) === 'Main page' && shown().length === 1);
  const pane = await ui(`(() => { const r = document.querySelector('[data-tab-id]').getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(); })()`);
  const view = window.contentView.children.find((item) => item.webContents === main);
  ok('website fits its space exactly', pane === Object.values(view.getBounds()).join() || pane === (({ x, y, width, height }) => [x, y, width, height].join())(view.getBounds()));

  ok('website cannot reach Dino or Node', await main.executeJavaScript(`typeof window.dinoHost === 'undefined' && typeof require === 'undefined' && typeof process === 'undefined'`));
  ok('looks like normal Chrome', await main.executeJavaScript(`!/electron|dino/i.test(navigator.userAgent) && /Chrome\\//.test(navigator.userAgent)`));
  await main.executeJavaScript(`document.getElementById('bad').click(); location.href = 'dino-app://shell/'`, true).catch(() => undefined);
  await sleep(300);
  ok('website cannot open files or Dino pages', main.getURL().startsWith(`${base}/main`));
  ok('website cannot read Dino pages', (await main.executeJavaScript(`fetch('dino-app://shell/index.html').then(() => 'read', () => 'blocked')`)) === 'blocked');
  ok('unknown commands are refused', /Unknown command/.test(await ui(`window.dinoHost.invoke('toString', {}).then(() => 'ran', (e) => e.message)`)));
  ok('unsafe addresses are refused', /Only HTTP/.test(await ui(`window.dinoHost.invoke('create_browser_tab', { tabId: 'x', url: 'file:///etc/passwd' }).then(() => 'ran', (e) => e.message)`)));

  // Tracker blocking, using a pretend tracker added to the real list.
  await ui(`window.dinoHost.invoke('configure_blocking', { enabled: true, entries: [{ domain: 'tracker.test', includeSubdomains: true }] })`);
  await key({ key: 'r', ctrlKey: true });
  ok('tracker is blocked', Boolean(await until(() => main.executeJavaScript(`window.blocked === 'yes'`))));
  ok('blocked count shows', Boolean(await until(async () => /1 blocked/.test(await text('.omnibox')))));

  // Menus sit above live pages.
  ok('page is on top normally', !top());
  await press('[aria-label="Browser menu"]');
  await until(() => top());
  ok('menu opens above the live page', top() && shown().length === 1 && (await count('.app-menu')) === 1);
  ok('interface is see-through around the menu', (await ui(`['.app-theme', '.browser-shell', '.content-area', '.page-pane', '.preview'].every((s) => getComputedStyle(document.querySelector(s)).backgroundColor === 'rgba(0, 0, 0, 0)')`)));
  await shot('menu');
  await press('.menu-backdrop');
  await until(() => !top());
  ok('page returns to the top after', !top());

  main.sendInputEvent({ type: 'mouseDown', x: 30, y: 400, button: 'right', clickCount: 1 });
  main.sendInputEvent({ type: 'mouseUp', x: 30, y: 400, button: 'right', clickCount: 1 });
  ok('right-click menu opens', Boolean(await until(async () => /Reload.*Print.*Inspect/.test(await text('.popup')))));
  await shot('page-menu');
  hits.length = 0;
  await button('Reload');
  ok('right-click menu works', Boolean(await until(() => hits.some((hit) => hit.endsWith('/main')))) && (await count('.popup')) === 0);
  await until(() => main.executeJavaScript('document.readyState === "complete"'));

  // Keyboard shortcuts while a website has focus.
  main.focus();
  for (const type of ['keyDown', 'keyUp']) main.sendInputEvent({ type, keyCode: 'F', modifiers: ['control'] });
  ok('Ctrl+F works inside a website', Boolean(await until(() => count('.find-bar'))));
  await ui(`(() => { const i = document.querySelector('.find-bar input'); i.value = 'dino'; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  ok('find counts matches', Boolean(await until(async () => /1 of 3/.test(await text('.find-bar')))));
  await press('[aria-label="Next match"]');
  ok('find moves to the next match', Boolean(await until(async () => /2 of 3/.test(await text('.find-bar')))));
  await shot('find');
  await press('[aria-label="Close find"]');
  await press('[aria-label="Browser menu"]');
  await until(() => top());
  await ui(`[...document.querySelectorAll('.app-menu .main button')].find((b) => b.textContent.trim().startsWith('Page')).click()`);
  await until(() => count('.flyout'));
  await ui(`[...document.querySelectorAll('.flyout button')].find((b) => b.textContent.includes('Find in page')).click()`);
  await until(() => !top());
  await sleep(400);
  ok('find from the menu keeps the keyboard', shell.isFocused() && !main.isFocused() && (await ui(`document.activeElement.closest('.find-bar') !== null`)));
  await press('[aria-label="Close find"]');
  await key({ key: '+', ctrlKey: true });
  ok('zoom in works', Boolean(await until(() => main.getZoomFactor() > 1.05)));
  await key({ key: '0', ctrlKey: true });
  ok('zoom reset works', Boolean(await until(() => Math.abs(main.getZoomFactor() - 1) < 0.01)));

  // Links and popups.
  let tabs = await count('.tab');
  ok('popup without a click is blocked', await (async () => {
    await sleep(5200);
    await main.executeJavaScript(`window.open('/child', 'x', 'width=200,height=200')`);
    await sleep(300);
    return BrowserWindow.getAllWindows().length === 0;
  })());
  await clickOn(main, 'pop');
  const popup = await until(() => BrowserWindow.getAllWindows()[0]);
  ok('sign-in popup opens and can answer its page', Boolean(popup) && Boolean(await until(() => main.executeJavaScript(`window.message === 'signed-in'`))));
  ok('popup shows its real site', Boolean(await until(() => popup.getTitle().startsWith(`localhost:${port} - `))));
  ok('popup is locked down too', await popup.webContents.executeJavaScript(`typeof require === 'undefined' && typeof window.dinoHost === 'undefined'`));
  popup.destroy();
  await clickOn(main, 'tab');
  ok('new-tab link opens a Dino tab', Boolean(await until(async () => (await count('.tab')) === tabs + 1 && page('/second'))));
  const second = page('/second');
  second.focus();
  await until(() => second.isFocused());
  for (const type of ['keyDown', 'keyUp']) second.sendInputEvent({ type, keyCode: 'W', modifiers: ['control'] });
  await until(async () => (await count('.tab')) === tabs);
  ok('keyboard still works after a website closes itself', Boolean(await until(() => shell.isFocused() || shown().length > 0 && page('/main')?.isFocused())));
  await key({ key: 'T', ctrlKey: true, shiftKey: true });
  ok('closed tab reopens', Boolean(await until(async () => (await count('.tab')) === tabs + 1 && page('/second'))));
  await key({ key: 'w', ctrlKey: true });
  await until(async () => (await count('.tab')) === tabs);
  await go(`${base}/main`);
  main = await until(() => page('/main'));
  await until(() => main.executeJavaScript('document.readyState === "complete"'));

  // Downloads.
  const askDownload = async (path) => {
    main.downloadURL(`${base}${path}`);
    return until(() => count('[role=alertdialog]'));
  };
  ok('download asks first, above the live page', Boolean(await askDownload('/file')) && Boolean(await until(() => top())) && shown().length === 1);
  await shot('download');
  ok('file name cannot leave the folder', /Save _?\.?_?evil\.txt|Save .*evil\.txt/.test(await text('[role=alertdialog]')) && !existsSync(join(folder, '..', '..', 'evil.txt')));
  await button('Cancel');
  await sleep(500);
  ok('cancelled download leaves nothing behind', !require('node:fs').readdirSync(folder).some((name) => name.includes('evil')));
  await askDownload('/file');
  await button('Save');
  const saved = await until(() => require('node:fs').readdirSync(folder).find((name) => name.endsWith('evil.txt')));
  ok('saved download has the right contents', Boolean(await until(() => readFileSync(join(folder, saved), 'utf8') === 'hello dino')));
  await askDownload('/slow');
  await button('Save');
  await key({ key: 'j', ctrlKey: true });
  ok('downloads page shows progress', Boolean(await until(() => count('.download .bar'))));
  ok('finished download can be opened', /Show in folder.*Open/.test(await text('.internal')));
  await shot('downloads');
  await ui(`[...document.querySelectorAll('.download')].find((d) => d.textContent.includes('slow.bin')).querySelector('button').click()`);
  ok('running download can be cancelled', Boolean(await until(async () => /slow\.bin[\s\S]*Cancelled/.test(await text('.internal')))) && !existsSync(join(folder, 'slow.bin')));
  await key({ key: 'w', ctrlKey: true });

  // A real call between two connections, using Chromium's fake camera and microphone.
  await ui(`[...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Main page')).click()`);
  await until(() => shown().length === 1);
  const media = main.executeJavaScript(`navigator.mediaDevices.getUserMedia({ audio: true, video: true }).then((s) => { window.stream = s; return s.getTracks().length; }, (e) => e.name)`, true);
  ok('camera and microphone ask together', Boolean(await until(async () => /Allow camera and microphone\?/.test(await text('[role=alertdialog]')))));
  await shot('permission');
  await button('Allow once');
  ok('camera and microphone start after allowing', (await media) === 2);
  const call = await main.executeJavaScript(`(async () => {
    const a = new RTCPeerConnection(), b = new RTCPeerConnection();
    a.onicecandidate = (e) => e.candidate && b.addIceCandidate(e.candidate);
    b.onicecandidate = (e) => e.candidate && a.addIceCandidate(e.candidate);
    const video = document.createElement('video'); video.muted = true; video.autoplay = true; document.body.prepend(video);
    b.ontrack = (e) => { video.srcObject = e.streams[0]; };
    for (const track of stream.getTracks()) a.addTrack(track, stream);
    await a.setLocalDescription(await a.createOffer()); await b.setRemoteDescription(a.localDescription);
    await b.setLocalDescription(await b.createAnswer()); await a.setRemoteDescription(b.localDescription);
    window.call = { a, b, video };
    for (let i = 0; i < 100; i += 1) {
      const stats = [...(await b.getStats()).values()];
      const got = (kind) => stats.find((s) => s.type === 'inbound-rtp' && s.kind === kind);
      if (video.videoWidth > 0 && got('video')?.framesDecoded > 5 && got('audio')?.packetsReceived > 5) return { state: b.connectionState, frames: got('video').framesDecoded };
      await new Promise((r) => setTimeout(r, 100));
    }
    return { state: b.connectionState };
  })()`);
  ok('video call sends real picture and sound', call.state === 'connected' && call.frames > 5);
  ok('rejoining does not ask again', (await main.executeJavaScript(`navigator.mediaDevices.getUserMedia({ audio: true }).then(() => 'ok', (e) => e.name)`)) === 'ok' && (await count('[role=alertdialog]')) === 0);
  ok('device names are available for choosing', await main.executeJavaScript(`navigator.mediaDevices.enumerateDevices().then((d) => d.some((x) => x.kind === 'videoinput' && x.label))`));
  const framesBefore = await main.executeJavaScript(`call.video.getVideoPlaybackQuality().totalVideoFrames`);
  await press('[aria-label="Browser menu"]');
  await sleep(1500);
  ok('call keeps playing while a menu is open', (await main.executeJavaScript(`call.video.getVideoPlaybackQuality().totalVideoFrames`)) > framesBefore + 5);
  await press('.menu-backdrop');
  const deniedPromise = main.executeJavaScript(`navigator.geolocation.getCurrentPosition(() => window.place = 'ok', (e) => window.place = e.code); true`, true);
  await deniedPromise;
  await until(async () => /Allow location\?/.test(await text('[role=alertdialog]')));
  await button('Deny');
  await sleep(400);
  ok('denied permission is respected', Boolean(await until(() => main.executeJavaScript('window.place === 1'))));
  await main.executeJavaScript(`navigator.geolocation.getCurrentPosition(() => window.place = 'ok', (e) => window.place = 'again' + e.code); true`, true);
  ok('a site cannot keep asking after no', Boolean(await until(() => main.executeJavaScript(`window.place === 'again1'`))) && (await count('[role=alertdialog]')) === 0);

  // Screen sharing with the two pretend sources.
  const { nativeImage } = require('electron');
  const thumbnail = nativeImage.createFromPath(join(__dirname, '../dist/icon.png'));
  desktopCapturer.getSources = async () => [{ id: 'screen:1:0', name: 'Whole screen', thumbnail }, { id: 'window:2:0', name: 'Notes', thumbnail }];
  const share = () => main.executeJavaScript(`navigator.mediaDevices.getDisplayMedia({ video: true }).then(() => 'shared', (e) => e.name)`, true);
  let sharing = share();
  ok('screen sharing shows a picker', Boolean(await until(async () => (await count('.sources button')) === 2)));
  await shot('screen');
  await button('Cancel');
  ok('cancelled screen sharing shares nothing', /Error/.test(await sharing));

  // Sleeping tabs.
  const tabIds = await ui(`window.dinoHost.invoke('load_state', {}).then((s) => Object.fromEntries(s.tabs.map((t) => [t.url, t.id])))`);
  const callTab = tabIds[`${base}/main`];
  await key({ key: 't', ctrlKey: true });
  await until(() => shown().length === 0);
  ok('tab on a call is never put to sleep', (await ui(`window.dinoHost.invoke('sleep_browser_tabs', { tabIds: ['${callTab}'] })`)).includes(callTab) && page('/main') === main);
  ok('call continues in the background', await (async () => {
    const before = await main.executeJavaScript(`call.b.getStats().then((s) => [...s.values()].find((x) => x.type === 'inbound-rtp' && x.kind === 'audio').packetsReceived)`);
    await sleep(1500);
    return (await main.executeJavaScript(`call.b.getStats().then((s) => [...s.values()].find((x) => x.type === 'inbound-rtp' && x.kind === 'audio').packetsReceived)`)) > before + 20;
  })());
  await go(`${base}/first`);
  await until(() => page('/first'));
  await until(async () => (await text('.tab.active .tab-title')) === 'first');
  await go(`${base}/form`);
  const form = await until(() => page('/form'));
  await until(async () => (await text('.tab.active .tab-title')) === 'Form');
  await form.executeJavaScript(`document.getElementById('t').value = 'half-written note'; scrollTo(0, 900)`);
  await sleep(1500);
  const formTab = await ui(`document.querySelector('[data-tab-id]').dataset.tabId`);
  await ui(`[...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Main page')).click()`);
  await until(() => shown()[0]?.endsWith('/main'));
  const before = webContents.getAllWebContents().length;
  await ui(`window.dinoHost.invoke('sleep_browser_tabs', { tabIds: ['${formTab}'] })`);
  ok('sleeping tab is fully unloaded', Boolean(await until(() => webContents.getAllWebContents().length === before - 1)));
  await ui(`[...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Form')).click()`);
  const woken = await until(() => page('/form'));
  ok('woken tab keeps its form, scroll, and history', Boolean(await until(() => woken.executeJavaScript(`document.getElementById('t').value === 'half-written note' && scrollY > 500`))) && woken.navigationHistory.canGoBack());
  ok('back button works', Boolean(await until(() => ui(`!document.querySelector('[aria-label="Go back"]').disabled`))) && (await press('[aria-label="Go back"]')) && Boolean(await until(() => woken.getURL().endsWith('/first'))));

  // Split view.
  await key({ key: '\\', ctrlKey: true });
  await until(() => count('.picker'));
  await ui(`[...document.querySelectorAll('.choice')].find((c) => c.textContent.includes('Main page')).click()`);
  ok('split view shows two live websites', Boolean(await until(() => shown().length === 2)));
  const boxes = window.contentView.children.filter((item) => item.webContents !== shell && item.getVisible()).map((item) => item.getBounds()).sort((a, b) => a.x - b.x);
  ok('split pages never overlap', boxes[0].x + boxes[0].width <= boxes[1].x);
  woken.focus();
  click(woken, 20, 300);
  const leftId = await ui(`document.querySelector('[data-tab-id]').dataset.tabId`);
  ok('clicking a website makes its side active', Boolean(await until(() => ui(`document.querySelector('.page-pane.focused [data-tab-id]').dataset.tabId === '${leftId}'`))));
  await press('[aria-label="Browser menu"]');
  await until(() => top());
  await sleep(400);
  ok('menu works above both split pages', top() && shown().length === 2 && (await count('.app-menu')) === 1 && (await ui(`[...document.querySelectorAll('.page-pane')].every((p) => getComputedStyle(p).backgroundColor === 'rgba(0, 0, 0, 0)')`)));
  await shot('split-menu');
  await press('.menu-backdrop');
  await key({ key: '\\', ctrlKey: true });
  await until(() => shown().length === 1);

  // Full screen video.
  await ui(`[...document.querySelectorAll('.tab')].find((t) => t.textContent.includes('Main page')).click()`);
  await until(() => shown()[0]?.endsWith('/main'));
  await clickOn(main, 'full');
  const mainView = window.contentView.children.find((item) => item.webContents === main);
  ok('full screen covers everything', Boolean(await until(() => mainView.getBounds().y === 0 && mainView.getBounds().width === window.getContentBounds().width)) && window.contentView.children.at(-1) === mainView);
  await main.executeJavaScript('document.exitFullscreen()');
  ok('full screen ends cleanly', Boolean(await until(() => mainView.getBounds().y > 0)));

  if (headless) {
    console.log('INFO F11 checks skipped: they need a real screen and window manager');
  } else {
    await key({ key: 'F11' });
    ok('F11 fills the screen', Boolean(await until(() => window.isFullScreen())));
    await sleep(500);
    await key({ key: 'F11' });
    ok('F11 goes back', Boolean(await until(() => !window.isFullScreen())));
    await sleep(500);
    main.focus();
    let changes = 0;
    const changed = () => { changes += 1; };
    window.on('enter-full-screen', changed);
    for (const type of ['rawKeyDown', 'keyUp']) main.sendInputEvent({ type, keyCode: 'F11' });
    ok('F11 works once from inside a website', Boolean(await until(() => window.isFullScreen())) && (await sleep(600), window.isFullScreen()) && changes === 1);
    window.setFullScreen(false);
    await until(() => !window.isFullScreen());
  }

  // Sign-in prompts, errors, and private tabs.
  await go(`${base}/login`);
  ok('site password prompt appears', Boolean(await until(async () => /localhost/.test(await text('[role=dialog]')))));
  await shot('login');
  await ui(`(() => { const [u, p] = document.querySelectorAll('[role=dialog] input'); for (const [i, v] of [[u, 'rex'], [p, 'roar']]) { i.value = v; i.dispatchEvent(new Event('input', { bubbles: true })); } u.form.requestSubmit(); })()`);
  ok('site password works', Boolean(await until(() => logins > 0 && page('/login')?.getTitle() === 'Welcome rex')));
  const spare = createServer();
  await new Promise((done) => spare.listen(0, '127.0.0.1', done));
  const closedPort = spare.address().port;
  await new Promise((done) => spare.close(done));
  await go(`http://localhost:${closedPort}/`);
  ok('failed page explains the problem', Boolean(await until(async () => /refused to connect/.test(await text('.offline')))) && shown().length === 0);
  await shot('error');
  await go(`${base}/recovered`);
  ok('working page shows after an error', Boolean(await until(() => shown()[0]?.endsWith('/recovered'))) && (await count('.offline')) === 0);

  await session.fromPartition('persist:dino').cookies.set({ url: base, name: 'normal', value: '1' });
  await key({ key: 'N', ctrlKey: true, shiftKey: true });
  await until(() => count('.private-badge'));
  await go(`${base}/secret`);
  const secret = await until(() => page('/secret'));
  await until(() => secret.executeJavaScript('document.readyState === "complete"'));
  ok('private tab cannot see normal cookies', (await secret.executeJavaScript('document.cookie')) === '' && !secret.session.isPersistent());
  await secret.executeJavaScript(`localStorage.setItem('trace', '1')`);
  await sleep(500);
  ok('private tab is never saved', !JSON.stringify(await ui(`window.dinoHost.invoke('load_state', {})`)).includes('/secret'));
  await key({ key: 'w', ctrlKey: true });
  await until(() => !page('/secret'));
  await sleep(500);
  await key({ key: 'N', ctrlKey: true, shiftKey: true });
  await until(() => count('.private-badge'));
  await go(`${base}/again`);
  const again = await until(() => page('/again'));
  await until(() => again.executeJavaScript('document.readyState === "complete"'));
  ok('private data is gone after closing', (await again.executeJavaScript(`localStorage.getItem('trace')`)) === null);

  await key({ key: 'w', ctrlKey: true });
  await ui(`window.dinoHost.invoke('navigate_browser_tab', { tabId: document.querySelector('[data-tab-id]').dataset.tabId, url: 'dino://settings' })`);
  await go('dino://settings');
  ok('settings offers to be the default browser', Boolean(await until(async () => /[Dd]efault browser/.test(await text('.internal')))));
  await shot('settings');
  ok('no interface errors', errors.length === 0);
  if (errors.length) console.log('ERRORS', errors.slice(0, 5));

  const memory = app.getAppMetrics().reduce((sum, item) => sum + item.memory.workingSetSize, 0);
  console.log(`INFO ${app.getAppMetrics().length} processes, about ${Math.round(memory / 1024)} MB including shared memory`);

  const closed = new Promise((done) => window.once('closed', () => done(true)));
  window.close();
  ok('closes cleanly', await Promise.race([closed, sleep(4000).then(() => false)]));
  ok('session is saved', existsSync(join(folder, 'profile', 'state.json')) && readFileSync(join(folder, 'profile', 'state.json'), 'utf8').includes('"onboardingComplete":true'));
}

app.on('will-quit', (event) => event.preventDefault());
run().catch((error) => {
  console.log('CRASH', error);
  failures.push('test script');
}).finally(() => {
  console.log(`RESULT ${passed} passed, ${failures.length} failed${failures.length ? `: ${failures.join('; ')}` : ''}`);
  server.closeAllConnections();
  rmSync(folder, { recursive: true, force: true });
  app.exit(failures.length ? 1 : 0);
});
