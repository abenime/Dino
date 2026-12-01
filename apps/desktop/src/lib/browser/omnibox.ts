import { LOCAL_NEW_TAB_URL, LOCAL_OFFLINE_URL, isInternalUrl, type SearchEngineId } from './types';

export type NavigationIntent =
  | { kind: 'local'; url: string }
  | { kind: 'url'; url: string }
  | { kind: 'search'; url: string; query: string }
  | { kind: 'rejected'; reason: OmniboxRejectReason };

export type OmniboxRejectReason =
  | 'empty'
  | 'control-character'
  | 'blocked-scheme'
  | 'unsupported-scheme'
  | 'invalid-url'
  | 'too-long';

export type OmniboxOutcome =
  | { action: 'navigate'; uri: string }
  | { action: 'search'; query: string; uri: string }
  | { action: 'reject'; reason: OmniboxRejectReason };

export const SEARCH_ENGINES: Readonly<Record<SearchEngineId, string>> = {
  google: 'Google',
  duckduckgo: 'DuckDuckGo',
  brave: 'Brave Search',
  bing: 'Bing',
};

const SEARCH_TEMPLATES: Record<SearchEngineId, string> = {
  google: 'https://www.google.com/search?q={query}',
  duckduckgo: 'https://duckduckgo.com/?q={query}',
  brave: 'https://search.brave.com/search?q={query}',
  bing: 'https://www.bing.com/search?q={query}',
};

const EXPLICIT_SCHEME = /^([a-z][a-z\d+.-]*):/i;
const IPV4_WITH_OPTIONAL_PORT = /^(\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?(?:[/?#]|$)/;
const LOCALHOST_WITH_OPTIONAL_PORT = /^localhost(?::\d{1,5})?(?:[/?#]|$)/i;
const BRACKETED_IPV6_WITH_OPTIONAL_PORT = /^\[[0-9a-f:.]+](?::\d{1,5})?(?:[/?#]|$)/i;
const DNS_LABEL = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;

function toWellFormed(value: string): string {
  return Array.from(value, (character) => {
    const code = character.charCodeAt(0);
    return character.length === 1 && code >= 0xd800 && code <= 0xdfff ? '\ufffd' : character;
  }).join('');
}

function normalizedHttpUrl(candidate: string): string | null {
  try {
    const url = new URL(candidate);
    return (url.protocol === 'https:' || url.protocol === 'http:') && Boolean(url.hostname) ? url.href : null;
  } catch {
    return null;
  }
}

function isValidIpv4(host: string): boolean {
  const octets = host.split('.').map(Number);
  return octets.length === 4 && octets.every((octet) => Number.isInteger(octet) && octet >= 0 && octet <= 255);
}

function inferredLocalUrl(value: string): string | null {
  if (LOCALHOST_WITH_OPTIONAL_PORT.test(value) || BRACKETED_IPV6_WITH_OPTIONAL_PORT.test(value)) {
    return normalizedHttpUrl(`http://${value}`);
  }
  const ipv4 = value.match(IPV4_WITH_OPTIONAL_PORT);
  if (ipv4 && isValidIpv4(ipv4[1])) return normalizedHttpUrl(`http://${value}`);
  return null;
}

function inferredDnsUrl(value: string): string | null {
  if (/\s/.test(value)) return null;
  try {
    const url = new URL(`https://${value}`);
    if (url.username || url.password || !url.hostname.includes('.') || url.hostname.length > 253) return null;
    const labels = url.hostname.toLowerCase().replace(/\.$/, '').split('.');
    if (labels.some((label) => !DNS_LABEL.test(label))) return null;
    return url.href;
  } catch {
    return null;
  }
}

export function routeOmnibox(input: string, searchTemplate = SEARCH_TEMPLATES.duckduckgo): OmniboxOutcome {
  if (/[\u0000-\u001F\u007F]/.test(input)) return { action: 'reject', reason: 'control-character' };
  const value = input.trim();
  if (!value) return { action: 'reject', reason: 'empty' };
  if (value.length > 2048) return { action: 'reject', reason: 'too-long' };

  if (/^https?:\/\//i.test(value)) {
    const uri = normalizedHttpUrl(value);
    return uri ? { action: 'navigate', uri } : { action: 'reject', reason: 'invalid-url' };
  }

  const localUri = inferredLocalUrl(value);
  if (localUri) return { action: 'navigate', uri: localUri };

  const dnsUri = inferredDnsUrl(value);
  if (dnsUri) return { action: 'navigate', uri: dnsUri };

  const explicitScheme = value.match(EXPLICIT_SCHEME);
  if (explicitScheme) {
    const blocked = new Set(['javascript', 'data', 'file']);
    return {
      action: 'reject',
      reason: blocked.has(explicitScheme[1].toLowerCase()) ? 'blocked-scheme' : 'unsupported-scheme',
    };
  }

  const query = toWellFormed(value);
  return {
    action: 'search',
    query,
    uri: searchTemplate.replace('{query}', encodeURIComponent(query)),
  };
}

export function resolveOmniboxInput(rawInput: string, engine: SearchEngineId): NavigationIntent {
  const local = rawInput.trim().toLowerCase();
  if (local === LOCAL_NEW_TAB_URL || isInternalUrl(local)) return { kind: 'local', url: local };
  const outcome = routeOmnibox(rawInput, SEARCH_TEMPLATES[engine]);
  if (outcome.action === 'reject') return { kind: 'rejected', reason: outcome.reason };
  if (outcome.action === 'search') return { kind: 'search', query: outcome.query, url: outcome.uri };
  return { kind: 'url', url: outcome.uri };
}

export function formatDisplayUrl(url: string): string {
  if (url === LOCAL_NEW_TAB_URL) return '';
  if (url === LOCAL_OFFLINE_URL) return 'Offline';
  if (isInternalUrl(url)) return url;

  try {
    const parsed = new URL(url);
    const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
    return `${parsed.host}${path === '/' ? '' : path}`;
  } catch {
    return url;
  }
}

export function isNavigableRemoteUrl(url: string): boolean {
  return normalizedHttpUrl(url) !== null;
}
