import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  availablePath, browserUserAgent, canNavigate, externalScheme, isBrowserShortcut, isLocalPage, isRunnable,
  loadErrorMessage, parseWebUrl, requireId, requireTarget, safeFileName, secureOrigin, trackerPatterns, urlsFromArguments,
} from '../src/policy';

describe('addresses', () => {
  it('opens websites and Dino pages only', () => {
    expect(requireTarget('https://example.com')).toBe('https://example.com/');
    expect(requireTarget('dino://settings')).toBe('dino://settings');
    for (const bad of ['file:///etc/passwd', 'javascript:alert(1)', 'dino://unknown', 'dino-app://shell/', 'chrome://gpu', 'https://user:pass@example.com', 'data:text/html,x', '', null, 5]) {
      expect(() => requireTarget(bad)).toThrow();
    }
  });

  it('knows every page the shared interface can open', () => {
    const source = readFileSync(new URL('../../desktop/src/lib/browser/types.ts', import.meta.url), 'utf8');
    const pages = [...source.matchAll(/'(dino:\/\/[a-z]+)'/g)].map((match) => match[1]!);
    expect(pages.length).toBeGreaterThan(5);
    for (const page of pages) expect(isLocalPage(page)).toBe(true);
  });

  it('keeps pages away from files and privileged addresses', () => {
    for (const good of ['https://a.com', 'http://a.com', 'about:blank', 'blob:https://a.com/1', 'mailto:a@b.c', 'zoommtg://join']) expect(canNavigate(good)).toBe(true);
    for (const bad of ['file:///etc/passwd', 'dino-app://shell/index.html', 'chrome://settings', 'devtools://x', 'javascript:1', 'ftp://a', 'nonsense']) expect(canNavigate(bad)).toBe(false);
  });

  it('hands only known link types to other apps', () => {
    expect(externalScheme('mailto:a@b.c')).toBe('mailto');
    for (const bad of ['file:///x', 'https://a.com', 'javascript:1', 'smb://host', 'ssh://host', undefined]) expect(externalScheme(bad)).toBeNull();
  });

  it('allows device features on secure or local sites only', () => {
    expect(secureOrigin('https://meet.example/room')).toBe('https://meet.example');
    expect(secureOrigin('http://localhost:3000/')).toBe('http://localhost:3000');
    expect(secureOrigin('http://127.0.0.1:8080/a')).toBe('http://127.0.0.1:8080');
    for (const bad of ['http://example.com', 'http://localhost.evil.com', 'http://127.0.0.1.evil.com', 'null', 'file:///x']) expect(secureOrigin(bad)).toBeNull();
  });

  it('reads only web links from another app', () => {
    expect(urlsFromArguments(['/opt/Dino/dino-browser', '--flag=https://no.example', 'https://yes.example/a?b=1', 'file:///etc/passwd', 'javascript:1', 'plain'])).toEqual(['https://yes.example/a?b=1']);
    expect(urlsFromArguments(Array.from({ length: 50 }, () => 'https://a.example'))).toHaveLength(10);
    expect(parseWebUrl('https://a.example/\u0000')).toBeNull();
  });

  it('rejects ids that could be used as paths or markup', () => {
    expect(requireId('tab-1_A')).toBe('tab-1_A');
    for (const bad of ['', '../x', 'a b', '<x>', 'a'.repeat(101), {}]) expect(() => requireId(bad)).toThrow();
  });

  it('identifies as normal Chromium', () => {
    expect(browserUserAgent('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Dino/1.0.0 Chrome/156.0.0.0 Electron/45.5.0 Safari/537.36'))
      .toBe('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/156.0.0.0 Safari/537.36');
  });
});

describe('downloads', () => {
  it('makes safe names that stay inside the folder', () => {
    expect(safeFileName('../../.bashrc')).toBe('_.._.bashrc');
    expect(safeFileName('/etc/passwd')).toBe('_etc_passwd');
    expect(safeFileName('photo‮gpj.sh')).toBe('photo_gpj.sh');
    expect(safeFileName('...')).toBe('download');
    expect(safeFileName('')).toBe('download');
    const long = safeFileName(`${'ሀ'.repeat(300)}.pdf`);
    expect(Buffer.byteLength(long)).toBeLessThanOrEqual(200);
    expect(long.endsWith('ሀ.pdf')).toBe(true);
  });

  it('never reuses an existing name', () => {
    const taken = new Set(['/d/a.txt', '/d/a (1).txt']);
    expect(availablePath('/d', 'a.txt', (path) => taken.has(path))).toBe('/d/a (2).txt');
  });

  it('does not open anything that could run', () => {
    for (const bad of ['/d/a.sh', '/d/A.DESKTOP', '/d/a.deb', '/d/a.AppImage']) expect(isRunnable(bad)).toBe(true);
    expect(isRunnable('/d/tool', 0o755)).toBe(true);
    expect(isRunnable('/d/a.pdf', 0o644)).toBe(false);
  });
});

describe('tracker rules', () => {
  it('turns domains into patterns and rejects anything else', () => {
    expect(trackerPatterns([{ domain: 'ads.example', includeSubdomains: true }, { domain: 'one.example', includeSubdomains: false }]))
      .toEqual(['*://*.ads.example/*', '*://one.example/*']);
    for (const bad of [null, [{ domain: '*' }], [{ domain: 'a.com/*' }], [{ domain: 'localhost' }], [null]]) expect(() => trackerPatterns(bad)).toThrow();
  });
});

describe('shortcuts', () => {
  const press = (key: string, modifiers = {}) => isBrowserShortcut({ key, control: false, shift: false, alt: false, meta: false, ...modifiers });
  it('takes browser shortcuts and leaves typing alone', () => {
    for (const key of ['t', 'T', 'l', 'f', 'Tab', '1', '=']) expect(press(key, { control: true })).toBe(true);
    expect(press('T', { control: true, shift: true })).toBe(true);
    expect(press('ArrowLeft', { alt: true })).toBe(true);
    expect(press('F5')).toBe(true);
    for (const key of ['a', 'c', 'v', 'x', 'z', 'k', 'Enter']) expect(press(key, { control: true })).toBe(false);
    for (const key of ['t', ' ', 'Escape', 'ArrowLeft']) expect(press(key)).toBe(false);
    // AltGr arrives as Ctrl+Alt on many keyboards.
    expect(press('\\', { control: true, alt: true })).toBe(false);
  });
});

it('explains load errors in plain words', () => {
  expect(loadErrorMessage(-105, 'ERR_NAME_NOT_RESOLVED')).toContain('could not be found');
  expect(loadErrorMessage(-202, 'ERR_CERT_AUTHORITY_INVALID')).toContain('certificate');
  expect(loadErrorMessage(-999, 'ERR_ODD')).toContain('ERR_ODD');
});
