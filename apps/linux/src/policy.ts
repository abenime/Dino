/** Security and naming rules with no Electron imports, so they can be unit tested. */
import { extname, join } from 'node:path';

export const SHELL_ORIGIN = 'dino-app://shell';
export const DESKTOP_FILE = 'dino-browser.desktop';

/** Keep in step with INTERNAL_PAGES in apps/desktop/src/lib/browser/types.ts. */
const LOCAL_PAGES = new Set([
  'dino://newtab',
  'dino://offline',
  'dino://settings',
  'dino://history',
  'dino://bookmarks',
  'dino://downloads',
]);

/** Links that may be handed to another app, after the user agrees. */
const EXTERNAL_SCHEMES = new Set([
  'mailto:', 'tel:', 'sms:', 'magnet:', 'zoommtg:', 'zoomus:', 'msteams:', 'slack:', 'discord:',
  'spotify:', 'tg:', 'whatsapp:', 'skype:', 'webex:', 'vscode:', 'steam:',
]);

/** Files that could run code, so Dino shows them in their folder instead of opening them. */
const RUNNABLE_EXTENSIONS = new Set([
  '.appimage', '.bash', '.bin', '.deb', '.desktop', '.exe', '.flatpakref', '.jar', '.js', '.msi',
  '.out', '.pl', '.py', '.rb', '.rpm', '.run', '.sh', '.snap', '.zsh',
]);

export function isLocalPage(url: string): boolean {
  return LOCAL_PAGES.has(url);
}

export function parseWebUrl(value: unknown): URL | null {
  if (typeof value !== 'string' || value.length > 4096 || /[\u0000-\u001F\u007F]/.test(value)) return null;
  try {
    const url = new URL(value);
    const web = url.protocol === 'http:' || url.protocol === 'https:';
    return web && url.hostname && !url.username && !url.password ? url : null;
  } catch {
    return null;
  }
}

/** Accepts websites and Dino's own pages. Throws for everything else. */
export function requireTarget(value: unknown): string {
  if (typeof value === 'string' && isLocalPage(value)) return value;
  const url = parseWebUrl(value);
  if (!url) throw new Error('Only HTTP, HTTPS, and Dino pages can be opened');
  return url.href;
}

export function requireId(value: unknown): string {
  if (typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(value)) throw new Error('Invalid identifier');
  return value;
}

/** Pages inside a tab may use these schemes. File, chrome, and shell addresses may not. */
export function canNavigate(value: string): boolean {
  if (value === 'about:blank' || value === 'about:srcdoc') return true;
  try {
    const { protocol } = new URL(value);
    if (protocol === 'blob:' || protocol === 'data:') return true;
    // Chromium turns these into a permission request, which asks before another app opens.
    return protocol === 'http:' || protocol === 'https:' || EXTERNAL_SCHEMES.has(protocol);
  } catch {
    return false;
  }
}

export function externalScheme(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 4096) return null;
  try {
    const { protocol } = new URL(value);
    return EXTERNAL_SCHEMES.has(protocol) ? protocol.slice(0, -1) : null;
  } catch {
    return null;
  }
}

/** Camera, location, and similar features need HTTPS, or a site on this computer. */
export function secureOrigin(value: string): string | null {
  const url = parseWebUrl(value);
  if (!url) return null;
  const local = url.hostname === 'localhost' || url.hostname.endsWith('.localhost')
    || url.hostname === '127.0.0.1' || url.hostname === '[::1]';
  return url.protocol === 'https:' || local ? url.origin : null;
}

/** Web links passed by another app when Dino is the default browser. */
export function urlsFromArguments(argv: readonly string[]): string[] {
  return argv.filter((value) => !value.startsWith('-')).flatMap((value) => {
    const url = /^https?:\/\//i.test(value) ? parseWebUrl(value) : null;
    return url ? [url.href] : [];
  }).slice(0, 10);
}

/** Removes the Electron and app names, leaving the normal Chromium identity. */
export function browserUserAgent(value: string): string {
  return value.replace(/\s(?:Electron|Dino|dino-browser)\/\S+/gi, '');
}

export function safeFileName(value: string): string {
  let cleaned = value.replace(/[\u0000-\u001F\u007F<>:"/\\|?*‪-‮⁦-⁩]/g, '_').trim();
  // A leading dot would hide the file.
  cleaned = cleaned.replace(/^\.+/, '').replace(/[. ]+$/, '');
  const extension = extname(cleaned).slice(0, 20);
  const stem = cleaned.slice(0, cleaned.length - extension.length);
  // Linux limits names to 255 bytes. Cut whole characters, and keep the extension.
  let kept = '';
  for (const character of stem) {
    if (Buffer.byteLength(kept + character + extension) > 200) break;
    kept += character;
  }
  return kept + extension || 'download';
}

export function availablePath(folder: string, fileName: string, taken: (path: string) => boolean): string {
  const safe = safeFileName(fileName);
  const extension = extname(safe);
  const stem = safe.slice(0, safe.length - extension.length);
  for (let copy = 0; copy < 10_000; copy += 1) {
    const path = join(folder, copy ? `${stem} (${copy})${extension}` : safe);
    if (!taken(path)) return path;
  }
  throw new Error('No free file name is available');
}

export function isRunnable(path: string, mode = 0): boolean {
  return (mode & 0o111) !== 0 || RUNNABLE_EXTENSIONS.has(extname(path).toLowerCase());
}

export interface TrackerRule {
  domain: string;
  includeSubdomains: boolean;
}

/** URL patterns that Chromium matches itself, so ordinary requests never reach JavaScript. */
export function trackerPatterns(value: unknown): string[] {
  if (!Array.isArray(value) || value.length > 10_000) throw new Error('Invalid tracker list');
  return value.map((entry) => {
    const { domain, includeSubdomains } = (entry ?? {}) as Partial<TrackerRule>;
    if (typeof domain !== 'string' || domain.length > 253 || !/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/.test(domain)) {
      throw new Error('Invalid tracker domain');
    }
    // In a match pattern, "*." also covers the domain itself.
    return `*://${includeSubdomains === true ? '*.' : ''}${domain}/*`;
  });
}

export interface KeyInput {
  key: string;
  control: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

const CONTROL_KEYS = new Set([
  'l', 't', 'w', 'q', 'h', 'j', 'd', 'f', 'p', 'r', 's', '+', '=', '-', '0', 'tab', '\\',
  '1', '2', '3', '4', '5', '6', '7', '8', '9',
]);
const CONTROL_SHIFT_KEYS = new Set(['n', 't', 'r', 'i', 'p', 'tab', '+', '_']);

/** Browser shortcuts that must work while a website has the keyboard. */
export function isBrowserShortcut({ key, control, shift, alt, meta }: KeyInput): boolean {
  const name = key.toLowerCase();
  if (meta) return false;
  if (control && !alt) return (shift ? CONTROL_SHIFT_KEYS : CONTROL_KEYS).has(name);
  if (alt && !control && !shift) return name === 'arrowleft' || name === 'arrowright';
  return !control && !alt && !shift && (name === 'f5' || name === 'f11' || name === 'f12');
}

export function loadErrorMessage(code: number, description: string): string {
  if (code === -105 || code === -137) return 'That address could not be found. Check the spelling.';
  if (code === -106) return 'You are offline. Check your internet connection.';
  if (code === -102) return 'The site refused to connect.';
  if (code === -118 || code === -7) return 'The site took too long to respond.';
  if (code <= -200 && code >= -299) return 'This site\'s security certificate is not valid, so Dino blocked it to protect you.';
  return `The page could not be loaded (${description || code}).`;
}
