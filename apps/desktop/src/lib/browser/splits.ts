import type { BrowserTab, SplitPair } from './types';

export const MIN_SPLIT_RATIO = 0.25;
export const MAX_SPLIT_RATIO = 0.75;

export function clampRatio(ratio: number): number {
  return Number.isFinite(ratio) ? Math.min(MAX_SPLIT_RATIO, Math.max(MIN_SPLIT_RATIO, ratio)) : 0.5;
}

export function findSplit(splits: readonly SplitPair[], tabId: string): SplitPair | null {
  return splits.find((split) => split.leftId === tabId || split.rightId === tabId) ?? null;
}

export function splitPartnerId(splits: readonly SplitPair[], tabId: string): string | null {
  const split = findSplit(splits, tabId);
  if (!split) return null;
  return split.leftId === tabId ? split.rightId : split.leftId;
}

/** The tab itself, plus the tab shown beside it. */
export function visibleTabIds(splits: readonly SplitPair[], tabId: string): string[] {
  const partner = splitPartnerId(splits, tabId);
  return partner ? [tabId, partner] : [tabId];
}

/** Only free tabs with the same privacy can share a split. */
export function splitCandidates(
  tabs: readonly BrowserTab[],
  splits: readonly SplitPair[],
  tabId: string,
): BrowserTab[] {
  const source = tabs.find((tab) => tab.id === tabId);
  if (!source || findSplit(splits, tabId)) return [];
  return tabs.filter((tab) => tab.id !== tabId && tab.isPrivate === source.isPrivate && !findSplit(splits, tab.id));
}

/** Keeps each right-hand tab directly after its left-hand tab. */
export function arrangeSplitTabs(tabs: readonly BrowserTab[], splits: readonly SplitPair[]): BrowserTab[] {
  return tabs.flatMap((tab) => {
    const split = findSplit(splits, tab.id);
    if (!split) return [tab];
    if (split.rightId === tab.id) return [];
    const right = tabs.find((candidate) => candidate.id === split.rightId);
    return right ? [tab, right] : [tab];
  });
}

/** Drops saved pairs that point at missing tabs or reuse a tab. */
export function cleanSplits(value: unknown, tabs: readonly BrowserTab[]): SplitPair[] {
  if (!Array.isArray(value)) return [];
  const free = new Set(tabs.map((tab) => tab.id));
  const result: SplitPair[] = [];
  for (const entry of value) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { leftId, rightId, ratio } = entry as Record<string, unknown>;
    if (typeof leftId !== 'string' || typeof rightId !== 'string' || leftId === rightId) continue;
    if (!free.has(leftId) || !free.has(rightId)) continue;
    free.delete(leftId);
    free.delete(rightId);
    result.push({ leftId, rightId, ratio: typeof ratio === 'number' ? clampRatio(ratio) : 0.5 });
  }
  return result;
}
