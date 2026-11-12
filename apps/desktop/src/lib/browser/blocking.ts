import { SHARED_TRACKER_POLICY } from '../generated/shared-contracts';

export interface TrackerPolicyEntry {
  domain: string;
  category: 'advertising' | 'analytics' | 'content-recommendation' | 'measurement' | 'session-replay';
  includeSubdomains: boolean;
  rationale: string;
}

export interface TrackerMatchResult {
  decision: 'allow' | 'block' | 'invalid';
  normalizedHost: string | null;
  matchedDomain: string | null;
}

export const DEFAULT_TRACKER_ENTRIES: readonly TrackerPolicyEntry[] = SHARED_TRACKER_POLICY.entries;

export function normalizeNetworkHost(rawUrl: string): string | null {
  if (rawUrl.length > 4096 || /[\u0000-\u0020\u007F]/.test(rawUrl)) return null;
  try {
    const url = new URL(rawUrl);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    const host = url.hostname.toLowerCase().replace(/\.$/, '');
    return host && host.length <= 253 ? host : null;
  } catch {
    return null;
  }
}

export function classifyTrackerUrl(
  rawUrl: string,
  entries: readonly TrackerPolicyEntry[] = DEFAULT_TRACKER_ENTRIES,
): TrackerMatchResult {
  const normalizedHost = normalizeNetworkHost(rawUrl);
  if (!normalizedHost) return { decision: 'invalid', normalizedHost: null, matchedDomain: null };

  const matched = entries.find((entry) =>
    normalizedHost === entry.domain
      || (entry.includeSubdomains && normalizedHost.endsWith(`.${entry.domain}`)),
  );

  return matched
    ? { decision: 'block', normalizedHost, matchedDomain: matched.domain }
    : { decision: 'allow', normalizedHost, matchedDomain: null };
}

export class TrackerMatcher {
  readonly entries: readonly TrackerPolicyEntry[];

  constructor(entries: readonly TrackerPolicyEntry[] = DEFAULT_TRACKER_ENTRIES) {
    this.entries = entries;
  }

  match(rawUrl: string): TrackerMatchResult {
    return classifyTrackerUrl(rawUrl, this.entries);
  }
}

export const defaultTrackerMatcher = new TrackerMatcher();
